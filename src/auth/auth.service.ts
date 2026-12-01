import {
  HttpException,
  HttpStatus,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { createHash, randomBytes } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service.js';
import { verificarSenha } from './senhas.js';

export const NOME_COOKIE = 'navalha_session';
export const TEMPO_SESSAO_MS = 8 * 60 * 60 * 1000;

const JANELA_LOGIN_MS = 15 * 60 * 1000;
const TENTATIVAS_POR_IP = 20;
const LIMITE_IPS = 10_000;

const usuarioPublico = {
  id: true,
  email: true,
  podeCriarEmpresa: true,
} as const;
const hashToken = (token: string) =>
  createHash('sha256').update(token).digest('hex');

@Injectable()
export class AuthService {
  private readonly tentativas = new Map<string, number>();
  private reiniciarJanelaEm = 0;

  constructor(private readonly prisma: PrismaService) {}

  private registrarTentativa(ip: string) {
    const agora = Date.now();
    if (agora >= this.reiniciarJanelaEm) {
      this.tentativas.clear();
      this.reiniciarJanelaEm = agora + JANELA_LOGIN_MS;
    }

    const tentativas = this.tentativas.get(ip) ?? 0;
    if (
      tentativas >= TENTATIVAS_POR_IP ||
      (tentativas === 0 && this.tentativas.size >= LIMITE_IPS)
    ) {
      throw new HttpException(
        'Muitas tentativas. Tente novamente em alguns minutos.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    this.tentativas.set(ip, tentativas + 1);
  }

  async entrar(email: string, senha: string, ip: string) {
    this.registrarTentativa(ip);
    const conta = await this.prisma.usuario.findUnique({
      where: { email },
      select: { ...usuarioPublico, senhaHash: true, ativo: true },
    });
    const senhaValida = await verificarSenha(senha, conta?.senhaHash);
    if (!conta?.ativo || !senhaValida) {
      throw new UnauthorizedException('E-mail ou senha inválidos');
    }

    const agora = new Date();
    const token = randomBytes(32).toString('base64url');
    await this.prisma.$transaction([
      this.prisma.sessao.deleteMany({
        where: { usuarioId: conta.id, expiraEm: { lte: agora } },
      }),
      this.prisma.sessao.create({
        data: {
          tokenHash: hashToken(token),
          usuarioId: conta.id,
          expiraEm: new Date(agora.getTime() + TEMPO_SESSAO_MS),
        },
      }),
    ]);
    return {
      token,
      usuario: {
        id: conta.id,
        email: conta.email,
        podeCriarEmpresa: conta.podeCriarEmpresa,
      },
    };
  }

  async autenticar(cookie?: string) {
    const token = cookie
      ?.split(';')
      .map((parte) => parte.trim())
      .find((parte) => parte.startsWith(`${NOME_COOKIE}=`))
      ?.slice(NOME_COOKIE.length + 1);
    if (!token || !/^[A-Za-z0-9_-]{43}$/.test(token)) {
      throw new UnauthorizedException('Faça login para continuar');
    }

    const sessao = await this.prisma.sessao.findUnique({
      where: {
        tokenHash: hashToken(token),
        expiraEm: { gt: new Date() },
        usuario: { ativo: true },
      },
      select: { tokenHash: true, usuario: { select: usuarioPublico } },
    });
    if (!sessao) throw new UnauthorizedException('Sessão expirada ou inválida');
    return sessao;
  }

  async sair(tokenHash: string) {
    await this.prisma.sessao.deleteMany({ where: { tokenHash } });
  }

  async papelNaEmpresa(usuarioId: number, empresaId: number) {
    const vinculo = await this.prisma.membroEmpresa.findUnique({
      where: { usuarioId_empresaId: { usuarioId, empresaId } },
      select: { papel: true },
    });
    return vinculo?.papel;
  }
}
