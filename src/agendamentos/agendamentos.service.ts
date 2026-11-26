import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { CreateAgendamentoDto } from './dto/create-agendamento.dto.js';
import { UpdateStatusDto } from './dto/update-status.dto.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { EmpresasService } from '../empresas/empresas.service.js';
import { AgendaQueryDto } from './dto/agenda-query.dto.js';

const DETALHES = {
  cliente: { select: { id: true, nome: true, telefone: true } },
  profissional: { select: { id: true, nome: true } },
  servicos: {
    include: {
      servico: { select: { id: true, nome: true, duracaoMin: true } },
    }
  }

}

const hora = (d: Date) =>
  d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })

const statusFinais = ['CANCELADO', 'CONCLUIDO', 'FALTOU'] as const;
const statusValido = (status: string): status is 'AGENDADO' | (typeof statusFinais)[number] =>
  status === 'AGENDADO' || statusFinais.some((statusFinal) => statusFinal === status);

@Injectable()
export class AgendamentosService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly empresas: EmpresasService
  ) { }

  async create(empresaId: number, dto: CreateAgendamentoDto) {
    await this.empresas.validarEmpresaAtiva(empresaId)

    const inicio = new Date(dto.inicio)
    if (Number.isNaN(inicio.getTime())) {
      throw new BadRequestException('Data de início inválida')
    }
    if (inicio <= new Date()) {
      throw new BadRequestException('Não é possível agendar numa data antiga')
    }

    const cliente = await this.prisma.cliente.findFirst({
      where: { empresaId, id: dto.clienteId }
    })

    if (!cliente) {
      throw new NotFoundException("Cliente não encontrado nesta empresa")
    }

    const profissional = await this.prisma.profissional.findFirst({
      where: { id: dto.profissionalId, empresaId }
    })

    if (!profissional) {
      throw new NotFoundException("Profissional não encontrado nesta empresa")
    }

    if (!profissional.ativo) {
      throw new NotFoundException("Profissional inativo não recebe agendamentos")
    }

    const servicos = await this.prisma.servico.findMany({
      where: { empresaId, id: { in: dto.servicoIds } }
    })

    if (servicos.length !== dto.servicoIds.length) {
      throw new NotFoundException("Serviço não encontrado nesta empresa")
    }

    const duracaoTotal = servicos.reduce((soma, s) => soma + s.duracaoMin, 0)
    const fim = new Date(inicio.getTime() + duracaoTotal * 60_000)
    const inicioLocal = new Date(inicio.getTime() - dto.timezoneOffset * 60_000);
    const minutoLocal = inicioLocal.getUTCHours() * 60 + inicioLocal.getUTCMinutes();
    if (minutoLocal < 9 * 60 || minutoLocal + duracaoTotal > 18 * 60) {
      throw new BadRequestException('Agendamentos devem ocorrer entre 09:00 e 18:00')
    }

    const conflito = await this.prisma.agendamento.findFirst({
      where: {
        empresaId,
        profissionalId: dto.profissionalId,
        status: 'AGENDADO',
        inicio: { lt: fim },
        fim: { gt: inicio }
      }
    })

    if (conflito) {
      throw new ConflictException(
        `${profissional.nome} já tem atendimento das ` + `${hora(conflito.inicio)} às ${hora(conflito.fim)}`
      )
    }

    return this.prisma.agendamento.create({
      data: {
        inicio,
        fim,
        empresaId,
        clienteId: dto.clienteId,
        profissionalId: dto.profissionalId,
        servicos: {
          create: servicos.map((s) => ({
            servicoId: s.id,
            precoCobrado: s.preco
          }))
        }
      },
      include: DETALHES
    });
  }

  async findAll(empresaId: number, data?: string, status?: string) {
    await this.empresas.validarEmpresaAtiva(empresaId);
    if (data && !/^\d{4}-\d{2}-\d{2}$/.test(data)) {
      throw new BadRequestException('data deve estar no formato AAAA-MM-DD')
    }
    const where: {
      empresaId: number;
      status?: 'AGENDADO' | 'CONCLUIDO' | 'CANCELADO' | 'FALTOU';
      inicio?: { gte: Date; lt: Date };
    } = { empresaId };
    if (status) {
      if (!statusValido(status)) {
        throw new BadRequestException('Status de agendamento inválido')
      }
      where.status = status;
    }
    if (data) {
      const inicio = new Date(`${data}T00:00:00`);
      if (Number.isNaN(inicio.getTime()) || inicio.toISOString().slice(0, 10) !== data) {
        throw new BadRequestException('Data inválida')
      }
      const fim = new Date(inicio);
      fim.setDate(fim.getDate() + 1);
      where.inicio = { gte: inicio, lt: fim };
    }

    return this.prisma.agendamento.findMany({
      where,
      include: DETALHES,
      orderBy: { inicio: 'asc' },
    });
  }

  async findOne(empresaId: number, id: number) {
    await this.empresas.validarEmpresaAtiva(empresaId);
    const agendamento = await this.prisma.agendamento.findFirst({
      where: { id, empresaId },
      include: DETALHES,
    });
    if (!agendamento) throw new NotFoundException('Agendamento não encontrado');
    return agendamento;
  }

  async atualizarStatus(empresaId: number, id: number, dto: UpdateStatusDto) {
    await this.empresas.validarEmpresaAtiva(empresaId);
    const agendamento = await this.findOne(empresaId, id);
    if (agendamento.status !== 'AGENDADO') {
      throw new ConflictException('Este agendamento já foi finalizado')
    }

    return this.prisma.agendamento.update({
      where: { id, empresaId },
      data: { status: dto.status },
      include: DETALHES,
    });
  }

  async disponibilidade(empresaId: number, query: AgendaQueryDto) {
    await this.empresas.validarEmpresaAtiva(empresaId);
    const [ano, mes, dia] = query.data.split('-').map(Number);
    const dataInicioUtc = new Date(Date.UTC(ano, mes - 1, dia));
    if (dataInicioUtc.toISOString().slice(0, 10) !== query.data) {
      throw new BadRequestException('Data inválida')
    }
    const timezoneOffset = query.timezoneOffset;
    const dataInicio = new Date(dataInicioUtc.getTime() + timezoneOffset * 60_000);
    const dataFim = new Date(dataInicio.getTime() + 24 * 60 * 60_000);

    const profissional = await this.prisma.profissional.findFirst({
      where: { id: query.profissionalId, empresaId, ativo: true },
    });
    if (!profissional) throw new NotFoundException('Profissional ativo não encontrado nesta empresa');

    const servicos = await this.prisma.servico.findMany({
      where: { id: { in: query.servicoIds }, empresaId },
    });
    if (servicos.length !== query.servicoIds.length) {
      throw new NotFoundException('Serviço não encontrado nesta empresa');
    }
    const duracaoMin = servicos.reduce((total, servico) => total + servico.duracaoMin, 0);

    const agendamentos = await this.prisma.agendamento.findMany({
      where: {
        empresaId,
        profissionalId: query.profissionalId,
        status: 'AGENDADO',
        inicio: { lt: dataFim },
        fim: { gt: dataInicio },
      },
      select: { inicio: true, fim: true },
    });

    const horarios: string[] = [];
    for (let minuto = 9 * 60; minuto + duracaoMin <= 18 * 60; minuto += 15) {
      const inicio = new Date(dataInicioUtc.getTime() + (minuto + timezoneOffset) * 60_000);
      const fim = new Date(inicio.getTime() + duracaoMin * 60_000);
      const ocupado = agendamentos.some((agendamento) =>
        agendamento.inicio < fim && agendamento.fim > inicio
      );
      if (!ocupado && inicio > new Date()) horarios.push(inicio.toISOString());
    }

    return { data: query.data, profissionalId: profissional.id, duracaoMin, horarios };
  }

  async remove(empresaId: number, id: number) {
    await this.empresas.validarEmpresaAtiva(empresaId);
    const agendamento = await this.findOne(empresaId, id);
    if (agendamento.status !== 'AGENDADO') {
      throw new ConflictException('Agendamentos finalizados não podem ser excluídos')
    }
    return this.prisma.agendamento.update({
      where: { id, empresaId },
      data: { status: 'CANCELADO' },
      include: DETALHES,
    });
  }
}
