import { randomBytes, randomInt, randomUUID } from 'node:crypto';
import type { Server } from 'node:http';
import { ValidationPipe, type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { criarHashSenha } from '../src/auth/senhas.js';
import { dataNoFuso, instanteLocal } from '../src/agendamentos/horarios.js';
import { PrismaService } from '../src/prisma/prisma.service.js';

function cnpjFixture(numerico = false) {
  const base = numerico
    ? String(randomInt(1_000_000_000_000)).padStart(12, '0')
    : randomBytes(6).toString('hex').toUpperCase();
  function digito(texto: string) {
    const soma = [...texto]
      .reverse()
      .reduce(
        (total, char, i) => total + (char.charCodeAt(0) - 48) * ((i % 8) + 2),
        0,
      );
    const resto = soma % 11;
    return resto < 2 ? '0' : String(11 - resto);
  }
  const primeiro = digito(base);
  return base + primeiro + digito(base + primeiro);
}

describe('Navalha com MariaDB (e2e)', () => {
  let app: INestApplication<Server>;
  let prisma: PrismaService;
  let api: ReturnType<typeof request>;
  let centro: number;
  let outra: number;
  let clienteId: number;
  let profissionalId: number;
  let servicoId: number;
  let clienteOutra: number;
  let profissionalOutra: number;
  let servicoOutra: number;
  let adminCookie: string;
  let recepcaoCookie: string;
  let loginAdmin: () => Promise<string>;
  const dia = dataNoFuso(new Date(), 'America/Sao_Paulo').add({ days: 2 });
  const csrf = { 'x-navalha-request': '1' };

  const escopo = (cookie: string, empresaId: number) => ({
    ...csrf,
    Cookie: cookie,
    'x-empresa-id': String(empresaId),
  });
  const inicio = (hora: string) =>
    instanteLocal(dia, 'America/Sao_Paulo', hora).toISOString();
  const marcar = (hora: string) =>
    api
      .post('/agendamentos')
      .set(escopo(recepcaoCookie, centro))
      .send({
        clienteId,
        profissionalId,
        servicoIds: [servicoId],
        inicio: inicio(hora),
      });

  beforeAll(async () => {
    const databaseUrl = process.env.DATABASE_URL_TEST;
    if (!databaseUrl)
      throw new Error(
        'Configure DATABASE_URL_TEST para um banco descartável de testes com as migrations aplicadas.',
      );
    process.env.DATABASE_URL = databaseUrl;

    const module = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = module.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, transform: true }),
    );
    await app.init();
    prisma = app.get(PrismaService);
    api = request(app.getHttpServer());

    const chave = randomUUID();
    const [empresaA, empresaB] = await Promise.all([
      prisma.empresa.create({
        data: { nome: 'Centro teste ' + chave, cnpj: cnpjFixture() },
      }),
      prisma.empresa.create({
        data: {
          nome: 'Norte teste ' + chave,
          cnpj: cnpjFixture(),
          fusoHorario: 'Asia/Tokyo',
        },
      }),
    ]);
    centro = empresaA.id;
    outra = empresaB.id;
    async function prepararEmpresa(empresaId: number) {
      const [cliente, profissional, servico] = await Promise.all([
        prisma.cliente.create({
          data: {
            empresaId,
            nome: 'Cliente fictício',
            telefone: '11990001001',
          },
        }),
        prisma.profissional.create({
          data: { empresaId, nome: 'Profissional fictício' },
        }),
        prisma.servico.create({
          data: {
            empresaId,
            nome: 'Corte fictício',
            preco: 50,
            duracaoMin: 30,
          },
        }),
      ]);
      return {
        cliente: cliente.id,
        profissional: profissional.id,
        servico: servico.id,
      };
    }
    const a = await prepararEmpresa(centro);
    const b = await prepararEmpresa(outra);
    ({
      cliente: clienteId,
      profissional: profissionalId,
      servico: servicoId,
    } = a);
    ({
      cliente: clienteOutra,
      profissional: profissionalOutra,
      servico: servicoOutra,
    } = b);

    const senha = randomBytes(24).toString('base64url');
    const senhaHash = await criarHashSenha(senha);
    const emailAdmin = 'admin-' + chave + '@example.test';
    const emailRecepcao = 'recepcao-' + chave + '@example.test';
    await prisma.usuario.create({
      data: {
        email: emailAdmin,
        senhaHash,
        podeCriarEmpresa: true,
        membros: {
          create: [
            { empresaId: centro, papel: 'ADMIN' },
            { empresaId: outra, papel: 'ADMIN' },
          ],
        },
      },
    });
    await prisma.usuario.create({
      data: {
        email: emailRecepcao,
        senhaHash,
        membros: { create: { empresaId: centro, papel: 'RECEPCAO' } },
      },
    });

    async function entrar(email: string) {
      const res = await api
        .post('/auth/login')
        .set(csrf)
        .send({ email, senha })
        .expect(200);
      const cookie =
        (res.headers['set-cookie'] as unknown as string[])[0] ?? '';
      expect(/HttpOnly/i.test(cookie)).toBe(true);
      expect(/SameSite=Strict/i.test(cookie)).toBe(true);
      expect(res.body).not.toHaveProperty('senhaHash');
      expect(res.body).not.toHaveProperty('token');
      return cookie.split(';')[0];
    }
    loginAdmin = () => entrar(emailAdmin);
    adminCookie = await loginAdmin();
    recepcaoCookie = await entrar(emailRecepcao);
  }, 30_000);

  afterAll(async () => {
    await app?.close();
  });

  it('mantém a raiz pública e exige sessão nas rotas administrativas e operacionais', async () => {
    await api.get('/').expect(200).expect('Hello World!');
    const rotas = [
      '/auth/sessao',
      '/empresas',
      '/clientes',
      '/profissionais',
      '/servicos',
      '/agendamentos',
    ];
    await Promise.all(
      rotas.map((rota) =>
        api.get(rota).set('x-empresa-id', String(centro)).expect(401),
      ),
    );
    await api
      .post('/auth/login')
      .send({ email: 'conta@example.test', senha: 'invalida' })
      .expect(403);
    await api
      .post('/auth/login')
      .set(csrf)
      .send({ email: 'conta@example.test', senha: 'invalida' })
      .expect(401);
  });

  it('aplica o vínculo de empresa a todas as famílias de rotas', async () => {
    const res = await api
      .get('/empresas')
      .set('Cookie', recepcaoCookie)
      .expect(200);
    expect(res.body.map((empresa: { id: number }) => empresa.id)).toEqual([
      centro,
    ]);
    await api
      .get('/empresas/' + outra)
      .set('Cookie', recepcaoCookie)
      .expect(403);
    const rotas = [
      '/clientes',
      '/profissionais',
      '/servicos',
      '/agendamentos',
      '/agendamentos/disponibilidade',
    ];
    await Promise.all(
      rotas.map((rota) =>
        api.get(rota).set(escopo(recepcaoCookie, outra)).expect(403),
      ),
    );
    await api.get('/clientes').set('Cookie', recepcaoCookie).expect(400);
    await api
      .get('/clientes/' + clienteOutra)
      .set(escopo(recepcaoCookie, centro))
      .expect(404);
    await api
      .get('/clientes/' + clienteOutra)
      .set(escopo(adminCookie, outra))
      .expect(200);
  });

  it('concede operações de recepção e reserva a configuração ao administrador', async () => {
    const headers = escopo(recepcaoCookie, centro);
    await api.get('/servicos').set(headers).expect(200);
    await api
      .patch('/empresas/' + centro)
      .set(headers)
      .send({ nome: 'Teste' })
      .expect(403);
    await api
      .patch('/servicos/' + servicoId)
      .set(headers)
      .send({ preco: 55 })
      .expect(403);
    await api
      .post('/profissionais')
      .set(headers)
      .send({ nome: 'Equipe teste' })
      .expect(403);
    await api
      .post('/empresas')
      .set(headers)
      .send({ nome: 'Teste', cnpj: cnpjFixture() })
      .expect(403);
    await api
      .post('/clientes')
      .set(headers)
      .send({ nome: 'Cliente da recepção', telefone: '(11) 99000-1002' })
      .expect(201);
    await api
      .patch('/servicos/' + servicoId)
      .set(escopo(adminCookie, centro))
      .send({ preco: 55 })
      .expect(200);
    await api
      .post('/clientes')
      .set({ Cookie: recepcaoCookie, 'x-empresa-id': String(centro) })
      .send({ nome: 'Teste', telefone: '11990001003' })
      .expect(403);
  });

  it('restringe detalhes de associações inconsistentes em registros legados', async () => {
    const legado = await prisma.agendamento.create({
      data: {
        empresaId: centro,
        clienteId: clienteOutra,
        profissionalId: profissionalOutra,
        status: 'CONCLUIDO',
        inicio: new Date('2026-01-02T13:00:00Z'),
        fim: new Date('2026-01-02T13:30:00Z'),
        servicos: { create: { servicoId: servicoOutra, precoCobrado: 50 } },
      },
    });
    const res = await api
      .get('/agendamentos/' + legado.id)
      .set(escopo(recepcaoCookie, centro))
      .expect(200);
    expect(res.body).toMatchObject({
      clienteId: null,
      cliente: null,
      profissionalId: null,
      profissional: null,
      servicos: [],
    });
  });

  it('revoga a sessão no logout', async () => {
    const cookie = await loginAdmin();
    await api.get('/auth/sessao').set('Cookie', cookie).expect(200);
    const sair = await api
      .post('/auth/logout')
      .set({ ...csrf, Cookie: cookie })
      .expect(204);
    expect(Array.isArray(sair.headers['set-cookie'])).toBe(true);
    await api.get('/auth/sessao').set('Cookie', cookie).expect(401);
  });

  it('valida o CNPJ e cria o vínculo do administrador de forma atômica', async () => {
    const headers = { ...csrf, Cookie: adminCookie };
    const cnpj = cnpjFixture();
    await api
      .post('/empresas')
      .set(headers)
      .send({ nome: 'CNPJ inválido', cnpj: '123456789012' })
      .expect(400);
    const res = await api
      .post('/empresas')
      .set(headers)
      .send({ nome: 'Empresa criada no teste', cnpj: cnpj.toLowerCase() })
      .expect(201);
    expect(res.body.cnpj).toBe(cnpj);
    expect(res.body.papel).toBe('ADMIN');
    expect(res.body.fusoHorario).toBe('America/Sao_Paulo');
    await api
      .get('/empresas/' + res.body.id)
      .set(headers)
      .expect(200);
    await api
      .post('/empresas')
      .set(headers)
      .send({ nome: 'Duplicata', cnpj })
      .expect(409);
    const numerico = cnpjFixture(true);
    const empresaNumerica = await api
      .post('/empresas')
      .set(headers)
      .send({ nome: 'Empresa com CNPJ numérico', cnpj: numerico })
      .expect(201);
    expect(empresaNumerica.body.cnpj).toBe(numerico);
  });

  it('permite remover cadastros fictícios sem uso e cancela uma reserva aberta', async () => {
    const headers = escopo(adminCookie, centro);
    const destinos = [
      [
        '/clientes',
        { nome: 'Cliente temporário do teste', telefone: '11990001005' },
      ],
      ['/profissionais', { nome: 'Profissional temporário do teste' }],
      [
        '/servicos',
        { nome: 'Serviço temporário do teste', preco: 30, duracaoMin: 30 },
      ],
    ] as const;
    for (const [rota, dados] of destinos) {
      const { body } = await api
        .post(rota)
        .set(headers)
        .send(dados)
        .expect(201);
      await api
        .delete(rota + '/' + body.id)
        .set(headers)
        .expect(200);
      await api
        .get(rota + '/' + body.id)
        .set(headers)
        .expect(404);
    }
    const { body } = await marcar('13:00').expect(201);
    const cancelada = await api
      .delete('/agendamentos/' + body.id)
      .set(headers)
      .expect(200);
    expect(cancelada.body.status).toBe('CANCELADO');
    await marcar('13:00').expect(201);
  });

  it('valida datas e aplica o expediente do fuso configurado', async () => {
    const headers = escopo(recepcaoCookie, centro);
    const query = {
      data: dia.toString(),
      profissionalId,
      servicoIds: String(servicoId),
    };
    const resposta = await api
      .get('/agendamentos/disponibilidade')
      .set(headers)
      .query(query)
      .expect(200);
    expect(resposta.body.horarios[0]).toBe(inicio('09:00'));
    expect(resposta.body.horarios.at(-1)).toBe(inicio('17:30'));
    await api
      .get('/agendamentos')
      .set(headers)
      .query({ data: '2026-02-30' })
      .expect(400);
    await api
      .get('/agendamentos/disponibilidade')
      .set(headers)
      .query({ ...query, data: '2026-02-30' })
      .expect(400);
    await marcar('08:45').expect(400);
    await marcar('17:45').expect(400);
    await api
      .post('/agendamentos')
      .set(headers)
      .send({
        clienteId,
        profissionalId,
        servicoIds: [servicoId],
        inicio: dia.toString() + 'T10:00:00',
      })
      .expect(400);

    const outraDisponibilidade = await api
      .get('/agendamentos/disponibilidade')
      .set(escopo(adminCookie, outra))
      .query({
        data: dia.toString(),
        profissionalId: profissionalOutra,
        servicoIds: String(servicoOutra),
      })
      .expect(200);
    expect(outraDisponibilidade.body.horarios[0]).toBe(
      dia.toString() + 'T00:00:00.000Z',
    );
    const res = await marcar('10:00').expect(201);
    expect(res.body.inicio).toBe(dia.toString() + 'T13:00:00.000Z');
    const filtrados = await api
      .get('/agendamentos')
      .set(headers)
      .query({ data: dia.toString() })
      .expect(200);
    expect(
      filtrados.body.some((item: { id: number }) => item.id === res.body.id),
    ).toBe(true);
    await api
      .delete('/clientes/' + clienteId)
      .set(escopo(adminCookie, centro))
      .expect(409);
    await api
      .delete('/profissionais/' + profissionalId)
      .set(escopo(adminCookie, centro))
      .expect(409);
    await api
      .delete('/servicos/' + servicoId)
      .set(escopo(adminCookie, centro))
      .expect(409);
  });

  it.each([
    ['horários idênticos', ['12:00', '12:00']],
    ['horários sobrepostos', ['14:00', '14:15']],
    ['outro horário idêntico', ['16:00', '16:00']],
  ])(
    'reserva uma única vez com oito requisições em %s',
    async (_nome, horarios) => {
      const respostas = await Promise.all(
        Array.from({ length: 8 }, (_, i) => marcar(horarios[i % 2])),
      );
      expect(respostas.map((res) => res.status).sort()).toEqual([
        201, 409, 409, 409, 409, 409, 409, 409,
      ]);
      const total = await prisma.agendamento.count({
        where: {
          empresaId: centro,
          profissionalId,
          inicio: { in: horarios.map((hora) => new Date(inicio(hora))) },
        },
      });
      expect(total).toBe(1);
      if (horarios[0] === '12:00') await marcar('12:30').expect(201);
    },
  );

  it('registra apenas um desfecho concorrente e preserva o histórico', async () => {
    const { body } = await marcar('11:00').expect(201);
    const headers = escopo(recepcaoCookie, centro);
    const url = '/agendamentos/' + body.id;
    const respostas = await Promise.all(
      ['FALTOU', 'CONCLUIDO'].map((status) =>
        api
          .patch(url + '/status')
          .set(headers)
          .send({ status }),
      ),
    );
    expect(respostas.map((res) => res.status).sort()).toEqual([200, 409]);
    const final = respostas.find((res) => res.status === 200)?.body.status;
    const { body: persistido } = await api.get(url).set(headers).expect(200);
    expect(persistido.status).toBe(final);
    await api.delete(url).set(headers).expect(409);
  });
});
