import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  Patch,
  Post,
} from '@nestjs/common';
import {
  PermissaoEmpresaPorId,
  UsuarioAtual,
  type UsuarioAutenticado,
} from '../auth/auth.decorator.js';
import { EmpresaId } from '../common/empresa-id.decorator.js';
import { EmpresasService } from './empresas.service.js';
import { CreateEmpresaDto } from './dto/create-empresa.dto.js';
import { UpdateEmpresaDto } from './dto/update-empresa.dto.js';

@Controller('empresas')
export class EmpresasController {
  constructor(private readonly empresasService: EmpresasService) {}

  @Post()
  create(
    @UsuarioAtual() usuario: UsuarioAutenticado,
    @Body() dto: CreateEmpresaDto,
  ) {
    if (!usuario.podeCriarEmpresa)
      throw new ForbiddenException('Sem permissão para cadastrar empresas');
    return this.empresasService.create(usuario.id, dto);
  }

  @Get()
  findAll(@UsuarioAtual() usuario: UsuarioAutenticado) {
    return this.empresasService.findAll(usuario.id);
  }

  @PermissaoEmpresaPorId()
  @Get(':id')
  findOne(@EmpresaId() empresaId: number) {
    return this.empresasService.findOne(empresaId);
  }

  @PermissaoEmpresaPorId('ADMIN')
  @Patch(':id')
  update(@EmpresaId() empresaId: number, @Body() dto: UpdateEmpresaDto) {
    return this.empresasService.update(empresaId, dto);
  }
}
