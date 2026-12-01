import { ConflictException } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { cnpjValido } from '../public/cnpj.js';
import { AppModule } from '../dist/app.module.js';
import { AgendamentosService } from '../dist/agendamentos/agendamentos.service.js';
import { dataNoFuso, instanteLocal } from '../dist/agendamentos/horarios.js';
import { PrismaService } from '../dist/prisma/prisma.service.js';

const unidades = [
  {
    empresa: { nome: 'Barbearia Navalha Centro', cnpj: '12345678000195', telefone: '(11) 3333-1010' },
    clientes: [
      { nome: 'Rafael Souza', telefone: '11987654321' },
      { nome: 'Marina Costa', telefone: '11976543210' },
    ],
    profissionais: ['André Lima', 'Caio Mendes'],
    servicos: [
      { nome: 'Corte clássico', preco: 45, duracaoMin: 30 },
      { nome: 'Barba', preco: 35, duracaoMin: 30 },
    ],
    horario: '10:00',
  },
  {
    empresa: { nome: 'Barbearia Navalha Norte', cnpj: '12345678000276', telefone: '(11) 3333-2020' },
    clientes: [{ nome: 'Lucas Almeida', telefone: '11965432109' }],
    profissionais: ['Bruno Rocha'],
    servicos: [{ nome: 'Corte e barba', preco: 70, duracaoMin: 60 }],
    horario: '11:00',
  },
];

async function prepararUnidade(prisma, unidade) {
  return prisma.$transaction(async (tx) => {
    const empresa = await tx.empresa.upsert({
      where: { cnpj: unidade.empresa.cnpj },
      create: unidade.empresa,
      update: {},
    });
    const empresaId = empresa.id;
    await tx.$queryRaw`SELECT id FROM empresas WHERE id = ${empresaId} FOR UPDATE`;

    const clientes = [];
    for (const cliente of unidade.clientes) {
      clientes.push(await tx.cliente.upsert({
        where: { empresaId_telefone: { empresaId, telefone: cliente.telefone } },
        create: { ...cliente, empresaId },
        update: {},
      }));
    }
    const profissionais = [];
    for (const nome of unidade.profissionais) {
      const existente = await tx.profissional.findFirst({ where: { empresaId, nome }, orderBy: { id: 'asc' } });
      profissionais.push(existente ?? await tx.profissional.create({ data: { empresaId, nome } }));
    }
    const servicos = [];
    for (const servico of unidade.servicos) {
      const existente = await tx.servico.findFirst({ where: { empresaId, nome: servico.nome }, orderBy: { id: 'asc' } });
      servicos.push(existente ?? await tx.servico.create({ data: { empresaId, ...servico } }));
    }
    return { empresa, cliente: clientes[0], profissional: profissionais[0], servico: servicos[0] };
  });
}

async function popular(prisma, agenda, unidade) {
  const { empresa, cliente, profissional, servico } = await prepararUnidade(prisma, unidade);
  if (!empresa.ativa || !profissional.ativo) {
    console.log('Unidade demonstrativa ou profissional inativo. Cadastro preservado.');
    return;
  }
  const dia = dataNoFuso(new Date(), empresa.fusoHorario).add({ days: 1 });
  const inicio = instanteLocal(dia, empresa.fusoHorario, unidade.horario);
  const existente = await prisma.agendamento.findFirst({
    where: {
      empresaId: empresa.id,
      inicio,
      clienteId: cliente.id,
      profissionalId: profissional.id,
      servicos: { some: { servicoId: servico.id } },
    },
    select: { id: true },
  });
  if (existente) return;

  try {
    await agenda.create(empresa.id, {
      clienteId: cliente.id,
      profissionalId: profissional.id,
      inicio: inicio.toISOString(),
      servicoIds: [servico.id],
    });
  } catch (erro) {
    if (!(erro instanceof ConflictException)) throw erro;
    console.log('Horário demonstrativo indisponível. Agenda preservada.');
  }
}

let app;
try {
  if (!unidades.every(({ empresa }) => cnpjValido(empresa.cnpj))) {
    throw new Error('CNPJ demonstrativo inválido.');
  }
  app = await NestFactory.createApplicationContext(AppModule, { logger: false, abortOnError: false });
  const prisma = app.get(PrismaService);
  const agenda = app.get(AgendamentosService);
  for (const unidade of unidades) await popular(prisma, agenda, unidade);
  console.log('Dados demonstrativos preparados.');
} catch (erro) {
  const erroAplicacao = typeof erro.getStatus === 'function';
  console.error(erroAplicacao ? erro.message : 'Falha ao popular o banco de demonstração. Confira o build, a conexão e as migrations.');
  process.exitCode = 1;
} finally {
  await app?.close();
}
