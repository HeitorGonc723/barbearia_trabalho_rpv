import { PartialType } from '@nestjs/mapped-types';
import { CreateEmpresaDto } from './create-empresa.dto.js';
import { IsBoolean, ValidateIf } from 'class-validator';

export class UpdateEmpresaDto extends PartialType(CreateEmpresaDto, {
  skipNullProperties: false,
}) {
  @ValidateIf((_dto, valor) => valor !== undefined)
  @IsBoolean()
  ativa?: boolean;
}
