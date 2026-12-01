import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Response } from 'express';
import {
  ACESSO_EMPRESA,
  ROTA_PUBLICA,
  type AcessoEmpresa,
  type RequisicaoAutenticada,
} from './auth.decorator.js';
import { AuthService } from './auth.service.js';

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly auth: AuthService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const targets = [context.getHandler(), context.getClass()];
    const http = context.switchToHttp();
    const request = http.getRequest<RequisicaoAutenticada>();
    http.getResponse<Response>().setHeader('Cache-Control', 'no-store');

    if (
      !['GET', 'HEAD', 'OPTIONS'].includes(request.method) &&
      request.headers['x-navalha-request'] !== '1'
    ) {
      throw new ForbiddenException('Requisição sem proteção de origem');
    }
    if (this.reflector.getAllAndOverride<boolean>(ROTA_PUBLICA, targets))
      return true;

    const sessao = await this.auth.autenticar(request.headers.cookie);
    request.usuario = sessao.usuario;
    request.sessaoHash = sessao.tokenHash;

    const acesso = this.reflector.getAllAndOverride<AcessoEmpresa>(
      ACESSO_EMPRESA,
      targets,
    );
    if (!acesso) return true;

    const id =
      acesso.origem === 'param'
        ? request.params.id
        : request.headers['x-empresa-id'];
    const empresaId = Number(id);
    if (
      typeof id !== 'string' ||
      !/^[1-9]\d*$/.test(id) ||
      !Number.isSafeInteger(empresaId) ||
      empresaId > 2_147_483_647
    ) {
      throw new BadRequestException(
        'Informe um identificador de empresa válido',
      );
    }

    const papel = await this.auth.papelNaEmpresa(sessao.usuario.id, empresaId);
    if (!papel || (acesso.papeis.length && !acesso.papeis.includes(papel))) {
      throw new ForbiddenException('Você não tem permissão nesta empresa');
    }
    request.empresaId = empresaId;
    return true;
  }
}
