import { ConflictException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PrismaService } from '../prisma/prisma.service.js';
import { EmpresasService } from '../empresas/empresas.service.js';
import { AgendamentosService } from './agendamentos.service.js';

describe('AgendamentosService', () => {
  const prismaMock = {
    agendamento: {
      findMany: vi.fn(),
      findFirst: vi.fn(),
      update: vi.fn(),
    },
    profissional: { findFirst: vi.fn() },
    servico: { findMany: vi.fn() },
  };
  const empresasMock = { validarEmpresaAtiva: vi.fn() };
  let service: AgendamentosService;

  beforeEach(() => {
    vi.clearAllMocks();
    empresasMock.validarEmpresaAtiva.mockResolvedValue({ id: 8 });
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
      timezoneOffset: 180,
    });

    expect(result.horarios).toHaveLength(33);
    expect(result.horarios[0]).toBe('2099-12-31T12:00:00.000Z');
    expect(result.horarios[result.horarios.length - 1]).toBe('2099-12-31T20:00:00.000Z');
  });

  it('records a final status for an open appointment', async () => {
    prismaMock.agendamento.findFirst.mockResolvedValue({ id: 12, status: 'AGENDADO' });
    prismaMock.agendamento.update.mockResolvedValue({ id: 12, status: 'CONCLUIDO' });

    await service.atualizarStatus(8, 12, { status: 'CONCLUIDO' });

    expect(prismaMock.agendamento.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 12, empresaId: 8 } }),
    );
    expect(prismaMock.agendamento.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 12, empresaId: 8 },
        data: { status: 'CONCLUIDO' },
      }),
    );
  });

  it('refuses to change an appointment that was already finalized', async () => {
    prismaMock.agendamento.findFirst.mockResolvedValue({ id: 12, status: 'CANCELADO' });

    await expect(service.atualizarStatus(8, 12, { status: 'CONCLUIDO' }))
      .rejects.toThrow(ConflictException);

    expect(prismaMock.agendamento.update).not.toHaveBeenCalled();
  });
});
