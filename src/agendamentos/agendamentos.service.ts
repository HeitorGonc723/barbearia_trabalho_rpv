import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { EmpresasService } from '../empresas/empresas.service.js';
import type { CreateAgendamentoDto } from './dto/create-agendamento.dto.js';
import type { AgendaQueryDto } from './dto/agenda-query.dto.js';
import {
  STATUS_FINAIS,
  type UpdateStatusDto,
} from './dto/update-status.dto.js';
import {
  dataCalendario,
  dataNoFuso,
  expediente,
  horaNoFuso,
  instanteLocal,
  interpretarInstante,
  MINUTO_MS,
} from './horarios.js';

function detalhes(empresaId: number) {
  return {
    cliente: {
      where: { empresaId },
      select: { id: true, nome: true, telefone: true },
    },
    profissional: { where: { empresaId }, select: { id: true, nome: true } },
    servicos: {
      where: { servico: { is: { empresaId } } },
      include: {
        servico: { select: { id: true, nome: true, duracaoMin: true } },
      },
    },
  } satisfies Prisma.AgendamentoInclude;
}

function agendamentoPublico(
  agendamento: Prisma.AgendamentoGetPayload<{
    include: ReturnType<typeof detalhes>;
  }>,
) {
  return {
    ...agendamento,
    clienteId: agendamento.cliente?.id ?? null,
    profissionalId: agendamento.profissional?.id ?? null,
  };
}

function statusValido(
  status: string,
): status is 'AGENDADO' | (typeof STATUS_FINAIS)[number] {
  return (
    status === 'AGENDADO' || STATUS_FINAIS.some((final) => final === status)
  );
}

function erroPrisma(erro: unknown, codigo: string) {
  return (
    erro instanceof Prisma.PrismaClientKnownRequestError && erro.code === codigo
  );
}

@Injectable()
export class AgendamentosService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly empresas: EmpresasService,
  ) {}

  async create(empresaId: number, dto: CreateAgendamentoDto) {
    const inicio = interpretarInstante(dto.inicio);
    for (let tentativa = 1; ; tentativa++) {
      try {
        return await this.prisma.$transaction(
          (tx) => this.reservar(tx, empresaId, dto, inicio),
          { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted },
        );
      } catch (erro) {
        if (!erroPrisma(erro, 'P2034')) throw erro;
        if (tentativa >= 3)
          throw new ConflictException(
            'A agenda foi atualizada. Consulte os horários novamente.',
          );
      }
    }
  }

  private async reservar(
    tx: Prisma.TransactionClient,
    empresaId: number,
    dto: CreateAgendamentoDto,
    inicio: Date,
  ) {
    const [empresa] = await tx.$queryRaw<
      { ativa: boolean; fusoHorario: string }[]
    >`
      SELECT ativa, fusoHorario FROM empresas WHERE id = ${empresaId} LOCK IN SHARE MODE
    `;
    if (!empresa) throw new NotFoundException('Empresa não encontrada');
    if (!empresa.ativa) throw new BadRequestException('Empresa inativa');

    // A linha do profissional existe mesmo quando a agenda está vazia.
    const [profissional] = await tx.$queryRaw<
      { nome: string; ativo: boolean }[]
    >`
      SELECT nome, ativo FROM profissionais
      WHERE id = ${dto.profissionalId} AND empresaId = ${empresaId} FOR UPDATE
    `;
    if (!profissional)
      throw new NotFoundException('Profissional não encontrado nesta empresa');
    if (!profissional.ativo)
      throw new NotFoundException(
        'Profissional inativo não recebe agendamentos',
      );

    if (inicio <= new Date())
      throw new BadRequestException('Não é possível agendar numa data antiga');

    const [cliente] = await tx.$queryRaw<{ id: number }[]>`
      SELECT id FROM clientes WHERE id = ${dto.clienteId} AND empresaId = ${empresaId} LOCK IN SHARE MODE
    `;
    if (!cliente)
      throw new NotFoundException('Cliente não encontrado nesta empresa');

    const servicos = await tx.$queryRaw<
      { id: number; preco: number; duracaoMin: number }[]
    >`
      SELECT id, preco, duracaoMin FROM servicos
      WHERE empresaId = ${empresaId} AND id IN (${Prisma.join(dto.servicoIds)})
      ORDER BY id LOCK IN SHARE MODE
    `;
    if (servicos.length !== dto.servicoIds.length) {
      throw new NotFoundException('Serviço não encontrado nesta empresa');
    }

    const { fusoHorario } = empresa;
    const duracaoMin = servicos.reduce(
      (total, servico) => total + servico.duracaoMin,
      0,
    );
    const fim = new Date(inicio.getTime() + duracaoMin * MINUTO_MS);
    const { abertura, fechamento } = expediente(
      dataNoFuso(inicio, fusoHorario),
      fusoHorario,
    );
    if (inicio < abertura || fim > fechamento) {
      throw new BadRequestException(
        'Agendamentos devem ocorrer entre 09:00 e 18:00 no fuso da empresa',
      );
    }

    const conflito = await tx.agendamento.findFirst({
      where: {
        empresaId,
        profissionalId: dto.profissionalId,
        status: 'AGENDADO',
        inicio: { lt: fim },
        fim: { gt: inicio },
      },
      select: { inicio: true, fim: true },
    });
    if (conflito) {
      const periodo =
        horaNoFuso(conflito.inicio, fusoHorario) +
        ' às ' +
        horaNoFuso(conflito.fim, fusoHorario);
      throw new ConflictException(
        profissional.nome + ' já tem atendimento das ' + periodo,
      );
    }

    const agendamento = await tx.agendamento.create({
      data: {
        inicio,
        fim,
        empresaId,
        clienteId: dto.clienteId,
        profissionalId: dto.profissionalId,
        servicos: {
          create: servicos.map((servico) => ({
            servicoId: servico.id,
            precoCobrado: servico.preco,
          })),
        },
      },
      include: detalhes(empresaId),
    });
    return agendamentoPublico(agendamento);
  }

  async findAll(empresaId: number, data?: string, status?: string) {
    const { fusoHorario } = await this.empresas.validarEmpresaAtiva(empresaId);
    const where: Prisma.AgendamentoWhereInput = { empresaId };
    if (status !== undefined) {
      if (!statusValido(status))
        throw new BadRequestException('Status de agendamento inválido');
      where.status = status;
    }
    if (data !== undefined) {
      const dia = dataCalendario(data);
      where.inicio = {
        gte: instanteLocal(dia, fusoHorario),
        lt: instanteLocal(dia.add({ days: 1 }), fusoHorario),
      };
    }

    const agendamentos = await this.prisma.agendamento.findMany({
      where,
      include: detalhes(empresaId),
      orderBy: { inicio: 'asc' },
    });
    return agendamentos.map(agendamentoPublico);
  }

  async findOne(empresaId: number, id: number) {
    await this.empresas.validarEmpresaAtiva(empresaId);
    const agendamento = await this.prisma.agendamento.findUnique({
      where: { id, empresaId },
      include: detalhes(empresaId),
    });
    if (!agendamento) throw new NotFoundException('Agendamento não encontrado');
    return agendamentoPublico(agendamento);
  }

  async atualizarStatus(empresaId: number, id: number, dto: UpdateStatusDto) {
    await this.empresas.validarEmpresaAtiva(empresaId);
    const { count } = await this.prisma.agendamento.updateMany({
      where: { id, empresaId, status: 'AGENDADO' },
      data: { status: dto.status },
    });
    const agendamento = await this.prisma.agendamento.findUnique({
      where: { id, empresaId },
      include: detalhes(empresaId),
    });
    if (!agendamento) throw new NotFoundException('Agendamento não encontrado');
    if (count === 0)
      throw new ConflictException('Este agendamento já foi finalizado');
    return agendamentoPublico(agendamento);
  }

  async disponibilidade(empresaId: number, query: AgendaQueryDto) {
    const { fusoHorario } = await this.empresas.validarEmpresaAtiva(empresaId);
    const dia = dataCalendario(query.data);
    const { abertura, fechamento } = expediente(dia, fusoHorario);
    const profissional = await this.prisma.profissional.findFirst({
      where: { id: query.profissionalId, empresaId, ativo: true },
    });
    if (!profissional)
      throw new NotFoundException(
        'Profissional ativo não encontrado nesta empresa',
      );

    const servicos = await this.prisma.servico.findMany({
      where: { id: { in: query.servicoIds }, empresaId },
      select: { duracaoMin: true },
    });
    if (servicos.length !== query.servicoIds.length) {
      throw new NotFoundException('Serviço não encontrado nesta empresa');
    }
    const duracaoMin = servicos.reduce(
      (total, servico) => total + servico.duracaoMin,
      0,
    );
    const agendamentos = await this.prisma.agendamento.findMany({
      where: {
        empresaId,
        profissionalId: query.profissionalId,
        status: 'AGENDADO',
        inicio: { lt: fechamento },
        fim: { gt: abertura },
      },
      select: { inicio: true, fim: true },
    });
    const horarios: string[] = [];
    const agora = Date.now();
    const duracaoMs = duracaoMin * MINUTO_MS;
    for (
      let horario = abertura.getTime();
      horario + duracaoMs <= fechamento.getTime();
      horario += 15 * MINUTO_MS
    ) {
      const ocupado = agendamentos.some(
        (agendamento) =>
          agendamento.inicio.getTime() < horario + duracaoMs &&
          agendamento.fim.getTime() > horario,
      );
      if (!ocupado && horario > agora)
        horarios.push(new Date(horario).toISOString());
    }

    return {
      data: query.data,
      profissionalId: profissional.id,
      duracaoMin,
      horarios,
    };
  }

  remove(empresaId: number, id: number) {
    return this.atualizarStatus(empresaId, id, { status: 'CANCELADO' });
  }
}
