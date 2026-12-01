import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '../generated/prisma/client.js';
import { CreateEmpresaDto } from './dto/create-empresa.dto.js';
import { UpdateEmpresaDto } from './dto/update-empresa.dto.js';
import { PrismaService } from '../prisma/prisma.service.js';

function tratarConflito(erro: unknown): never {
  if (
    erro instanceof Prisma.PrismaClientKnownRequestError &&
    erro.code === 'P2002'
  ) {
    throw new ConflictException('Já existe empresa com este CNPJ');
  }
  throw erro;
}

@Injectable()
export class EmpresasService {
  constructor(private readonly prisma: PrismaService) {}

  async create(usuarioId: number, dto: CreateEmpresaDto) {
    try {
      const empresa = await this.prisma.empresa.create({
        data: {
          ...dto,
          fusoHorario: dto.fusoHorario ?? undefined,
          membros: { create: { usuarioId, papel: 'ADMIN' } },
        },
      });
      return { ...empresa, papel: 'ADMIN' as const };
    } catch (erro) {
      tratarConflito(erro);
    }
  }

  async findAll(usuarioId: number) {
    const membros = await this.prisma.membroEmpresa.findMany({
      where: { usuarioId },
      select: { empresa: true, papel: true },
      orderBy: { empresa: { nome: 'asc' } },
    });
    return membros.map(({ empresa, papel }) => ({ ...empresa, papel }));
  }

  async findOne(id: number, db: Pick<PrismaService, 'empresa'> = this.prisma) {
    const empresa = await db.empresa.findUnique({ where: { id } });
    if (!empresa) throw new NotFoundException('Empresa não encontrada');
    return empresa;
  }

  async update(id: number, dto: UpdateEmpresaDto) {
    await this.findOne(id);
    try {
      return await this.prisma.empresa.update({
        where: { id },
        data: { ...dto, fusoHorario: dto.fusoHorario ?? undefined },
      });
    } catch (erro) {
      tratarConflito(erro);
    }
  }

  async validarEmpresaAtiva(
    id: number,
    db: Pick<PrismaService, 'empresa'> = this.prisma,
  ) {
    const empresa = await this.findOne(id, db);
    if (!empresa.ativa) throw new BadRequestException('Empresa inativa');

    return empresa;
  }
}
