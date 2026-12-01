import {
  InternalServerErrorException,
  type ExecutionContext,
  createParamDecorator,
} from '@nestjs/common';
import type { RequisicaoAutenticada } from '../auth/auth.decorator.js';

export const EmpresaId = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): number => {
    const { empresaId } = ctx
      .switchToHttp()
      .getRequest<RequisicaoAutenticada>();
    if (empresaId === undefined) {
      throw new InternalServerErrorException(
        'A rota exige um contexto de empresa autorizado',
      );
    }
    return empresaId;
  },
);
