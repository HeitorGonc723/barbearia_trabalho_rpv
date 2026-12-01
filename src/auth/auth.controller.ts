import {
  Body,
  Controller,
  Get,
  HttpCode,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import { Transform } from 'class-transformer';
import { IsEmail, IsNotEmpty, IsString, MaxLength } from 'class-validator';
import type { CookieOptions, Response } from 'express';
import {
  RotaPublica,
  UsuarioAtual,
  type RequisicaoAutenticada,
  type UsuarioAutenticado,
} from './auth.decorator.js';
import { AuthService, NOME_COOKIE, TEMPO_SESSAO_MS } from './auth.service.js';
import { TAMANHO_MAXIMO_SENHA } from './senhas.js';

class LoginDto {
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @IsEmail()
  @MaxLength(191)
  email: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(TAMANHO_MAXIMO_SENHA)
  senha: string;
}

function opcoesCookie(): CookieOptions {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'strict',
    path: '/',
  };
}

@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @RotaPublica()
  @Post('login')
  @HttpCode(200)
  async login(
    @Body() dto: LoginDto,
    @Req() req: RequisicaoAutenticada,
    @Res({ passthrough: true }) res: Response,
  ) {
    const { token, usuario } = await this.auth.entrar(
      dto.email,
      dto.senha,
      req.ip ?? req.socket.remoteAddress ?? 'desconhecido',
    );
    res.cookie(NOME_COOKIE, token, {
      ...opcoesCookie(),
      maxAge: TEMPO_SESSAO_MS,
    });
    return usuario;
  }

  @Get('sessao')
  sessao(@UsuarioAtual() usuario: UsuarioAutenticado) {
    return usuario;
  }

  @Post('logout')
  @HttpCode(204)
  async logout(
    @Req() req: RequisicaoAutenticada,
    @Res({ passthrough: true }) res: Response,
  ) {
    await this.auth.sair(req.sessaoHash);
    res.clearCookie(NOME_COOKIE, opcoesCookie());
  }
}
