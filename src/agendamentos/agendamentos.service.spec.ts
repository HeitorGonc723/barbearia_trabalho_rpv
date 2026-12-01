import { ConflictException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PrismaService } from '../prisma/prisma.service.js';
import { EmpresasService } from '../empresas/empresas.service.js';
import { AgendamentosService } from './agendamentos.service.js';

describe('AgendamentosService', () => {
  const prismaMock = {
    agendamento: {
      findMany: vi.fn(),
      findUnique: vi.fn(),
      updateMany: vi.fn(),
    },
    profissional: { findFirst: vi.fn() },
    servico: { findMany: vi.fn() },
  };
  const empresasMock = { validarEmpresaAtiva: vi.fn() };
  let service: AgendamentosService;

  beforeEach(() => {
    vi.resetAllMocks();
    empresasMock.validarEmpresaAtiva.mockResolvedValue({
      id: 8,
      fusoHorario: 'America/Sao_Paulo',
    });
    prismaMock.agendamento.findMany.mockResolvedValue([]);
    prismaMock.profissional.findFirst.mockResolvedValue({ id: 4 });
    prismaMock.servico.findMany.mockResolvedValue([{ duracaoMin: 60 }]);
    service = new AgendamentosService(
      prismaMock as unknown as PrismaService,
      empresasMock as unknown as EmpresasService,
    );
  });

  it('scopes the agenda to the selected company', async () => {
    await service.findAll(8);

    expect(empresasMock.validarEmpresaAtiva).toHaveBeenCalledWith(8);
    expect(prismaMock.agendamento.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { empresaId: 8 } }),
    );
  });

  it('returns availability on the selected local date and business hours', async () => {
    const result = await service.disponibilidade(8, {
      profissionalId: 4,
      data: '2099-12-31',
      servicoIds: [9],
    });

    expect(result.horarios).toHaveLength(33);
    expect(result.horarios[0]).toBe('2099-12-31T12:00:00.000Z');
    expect(result.horarios[result.horarios.length - 1]).toBe(
      '2099-12-31T20:00:00.000Z',
    );
  });

  it('converte o intervalo de um dia local com mudança de offset', async () => {
    empresasMock.validarEmpresaAtiva.mockResolvedValue({
      id: 8,
      fusoHorario: 'America/New_York',
    });
    await service.findAll(8, '2027-03-14', 'AGENDADO');
    expect(prismaMock.agendamento.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          empresaId: 8,
          status: 'AGENDADO',
          inicio: {
            gte: new Date('2027-03-14T05:00:00Z'),
            lt: new Date('2027-03-15T04:00:00Z'),
          },
        },
      }),
    );
  });

  it('records a final status for an open appointment', async () => {
    prismaMock.agendamento.updateMany.mockResolvedValue({ count: 1 });
    prismaMock.agendamento.findUnique.mockResolvedValue({
      id: 12,
      status: 'CONCLUIDO',
    });

    await service.atualizarStatus(8, 12, { status: 'CONCLUIDO' });

    expect(prismaMock.agendamento.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 12, empresaId: 8, status: 'AGENDADO' },
        data: { status: 'CONCLUIDO' },
      }),
    );
  });

  it('refuses to change an appointment that was already finalized', async () => {
    prismaMock.agendamento.findUnique.mockResolvedValue({ id: 12 });
    prismaMock.agendamento.updateMany.mockResolvedValue({ count: 0 });

    await expect(
      service.atualizarStatus(8, 12, { status: 'CONCLUIDO' }),
    ).rejects.toThrow(ConflictException);

    expect(prismaMock.agendamento.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 12, empresaId: 8 },
      }),
    );
  });
});
