import { readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { NestFactory } from '@nestjs/core';
import { isEmail } from 'class-validator';
import { AppModule } from '../dist/app.module.js';
import { PrismaService } from '../dist/prisma/prisma.service.js';
import { criarHashSenha, TAMANHO_MAXIMO_SENHA, TAMANHO_MINIMO_SENHA } from '../dist/auth/senhas.js';

class ErroOperador extends Error {}

async function executar(prisma, valores) {
  if (valores.listar) {
    console.table(await prisma.empresa.findMany({
      select: { id: true, nome: true, ativa: true },
      orderBy: { id: 'asc' },
    }));
    return;
  }

  const email = valores.email?.trim().toLowerCase() ?? '';
  if (email.length > 191 || !isEmail(email)) throw new ErroOperador('Informe um e-mail válido com --email.');
  if (valores.revogar !== undefined) {
    const empresaId = Number(valores.revogar);
    if (!/^[1-9]\d*$/.test(valores.revogar) || empresaId > 2_147_483_647) {
      throw new ErroOperador('Informe o ID da empresa com --revogar.');
    }
    if (valores.empresa || valores.vincular || valores['criar-empresa']) {
      throw new ErroOperador('Use --revogar em um comando separado.');
    }
    const { count } = await prisma.membroEmpresa.deleteMany({ where: { empresaId, usuario: { email } } });
    console.log(count > 0 ? 'Vínculo revogado.' : 'Nenhum vínculo encontrado.');
    return;
  }
  const membros = (valores.empresa ?? []).map((item) => {
    const resultado = /^([1-9]\d*):(ADMIN|RECEPCAO)$/.exec(item);
    if (!resultado || Number(resultado[1]) > 2_147_483_647) {
      throw new ErroOperador('Use --empresa ID:ADMIN ou --empresa ID:RECEPCAO.');
    }
    return { empresaId: Number(resultado[1]), papel: resultado[2] };
  });
  if (new Set(membros.map(({ empresaId }) => empresaId)).size !== membros.length) {
    throw new ErroOperador('Informe cada empresa uma vez.');
  }
  if (membros.length === 0 && !valores['criar-empresa']) {
    throw new ErroOperador('Informe pelo menos um vínculo ou a permissão --criar-empresa.');
  }

  const conta = await prisma.usuario.findUnique({ where: { email }, select: { id: true } });
  if (valores.vincular) {
    if (!conta) throw new ErroOperador('A conta informada ainda não existe.');
    await prisma.$transaction(async (tx) => {
      for (const membro of membros) {
        await tx.membroEmpresa.upsert({
          where: { usuarioId_empresaId: { usuarioId: conta.id, empresaId: membro.empresaId } },
          create: { ...membro, usuarioId: conta.id },
          update: { papel: membro.papel },
        });
      }
      if (valores['criar-empresa']) {
        await tx.usuario.update({ where: { id: conta.id }, data: { podeCriarEmpresa: true } });
      }
    });
    console.log('Permissões atualizadas.');
    return;
  }

  if (conta) throw new ErroOperador('O e-mail já está cadastrado. Use --vincular para ajustar permissões.');
  if (process.stdin.isTTY) {
    throw new ErroOperador('Forneça a senha pela entrada padrão usando uma leitura protegida.');
  }
  const senha = readFileSync(0, 'utf8').replace(/\r?\n$/, '');
  if (senha.length < TAMANHO_MINIMO_SENHA || senha.length > TAMANHO_MAXIMO_SENHA) {
    throw new ErroOperador('A senha deve ter de 12 a 128 caracteres.');
  }
  await prisma.usuario.create({
    data: {
      email,
      senhaHash: await criarHashSenha(senha),
      podeCriarEmpresa: valores['criar-empresa'] ?? false,
      membros: { create: membros },
    },
  });
  console.log('Usuário criado com as permissões solicitadas.');
}

let app;
try {
  const { values } = parseArgs({
    options: {
      email: { type: 'string' },
      empresa: { type: 'string', multiple: true },
      'criar-empresa': { type: 'boolean' },
      listar: { type: 'boolean' },
      vincular: { type: 'boolean' },
      revogar: { type: 'string' },
    },
  });
  app = await NestFactory.createApplicationContext(AppModule, { logger: false, abortOnError: false });
  await executar(app.get(PrismaService), values);
} catch (erro) {
  const mensagem = erro instanceof ErroOperador || erro.code?.startsWith('ERR_PARSE_ARGS')
    ? erro.message
    : 'Falha na operação. Confira a conexão, as migrations e os IDs das empresas.';
  console.error(mensagem);
  process.exitCode = 1;
} finally {
  await app?.close();
}
