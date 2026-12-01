import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
  Query,
  ParseIntPipe,
} from '@nestjs/common';
import { AgendamentosService } from './agendamentos.service.js';
import { CreateAgendamentoDto } from './dto/create-agendamento.dto.js';
import { EmpresaId } from '../common/empresa-id.decorator.js';
import { UpdateStatusDto } from './dto/update-status.dto.js';
import { AgendaQueryDto } from './dto/agenda-query.dto.js';
import { PermissaoEmpresa } from '../auth/auth.decorator.js';

@PermissaoEmpresa()
@Controller('agendamentos')
export class AgendamentosController {
  constructor(private readonly agendamentosService: AgendamentosService) {}

  @Get('disponibilidade')
  disponibilidade(
    @EmpresaId() empresaId: number,
    @Query() query: AgendaQueryDto,
  ) {
    return this.agendamentosService.disponibilidade(empresaId, query);
  }

  @Post()
  create(@EmpresaId() empresaId: number, @Body() dto: CreateAgendamentoDto) {
    return this.agendamentosService.create(empresaId, dto);
  }

  @Get()
  findAll(
    @EmpresaId() empresaId: number,
    @Query('data') data?: string,
    @Query('status') status?: string,
  ) {
    return this.agendamentosService.findAll(empresaId, data, status);
  }

  @Get(':id')
  findOne(
    @EmpresaId() empresaId: number,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.agendamentosService.findOne(empresaId, id);
  }

  @Patch(':id/status')
  atualizarStatus(
    @EmpresaId() empresaId: number,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateStatusDto,
  ) {
    return this.agendamentosService.atualizarStatus(empresaId, id, dto);
  }

  @Delete(':id')
  remove(
    @EmpresaId() empresaId: number,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.agendamentosService.remove(empresaId, id);
  }
}
