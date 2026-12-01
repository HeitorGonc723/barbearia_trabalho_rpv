import {
  SetMetadata,
  createParamDecorator,
  type ExecutionContext,
} from '@nestjs/common';
import type { Request } from 'express';
import type { PapelEmpresa } from '../generated/prisma/client.js';

export type UsuarioAutenticado = {
  id: number;
  email: string;
  podeCriarEmpresa: boolean;
};

export type RequisicaoAutenticada = Request & {
  usuario: UsuarioAutenticado;
  sessaoHash: string;
  empresaId?: number;
};

export const ROTA_PUBLICA = Symbol('rota publica');
export const ACESSO_EMPRESA = Symbol('acesso empresa');

export type AcessoEmpresa = {
  origem: 'header' | 'param';
  papeis: PapelEmpresa[];
};

export const RotaPublica = () => SetMetadata(ROTA_PUBLICA, true);
export const PermissaoEmpresa = (...papeis: PapelEmpresa[]) =>
  SetMetadata(ACESSO_EMPRESA, {
    origem: 'header',
    papeis,
  } satisfies AcessoEmpresa);
export const PermissaoEmpresaPorId = (...papeis: PapelEmpresa[]) =>
  SetMetadata(ACESSO_EMPRESA, {
    origem: 'param',
    papeis,
  } satisfies AcessoEmpresa);

export const UsuarioAtual = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext) =>
    ctx.switchToHttp().getRequest<RequisicaoAutenticada>().usuario,
);
