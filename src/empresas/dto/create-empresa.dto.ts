import { Transform } from 'class-transformer';
import {
  IsNotEmpty,
  IsOptional,
  IsString,
  IsTimeZone,
  MaxLength,
  ValidateBy,
} from 'class-validator';
import { cnpjValido, normalizarCnpj } from '../../../public/cnpj.js';

export class CreateEmpresaDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(191)
  nome: string;

  @Transform(({ value }: { value: unknown }) => normalizarCnpj(value) ?? '')
  @ValidateBy(
    { name: 'cnpjValido', validator: { validate: cnpjValido } },
    {
      message:
        'Informe um CNPJ válido de 14 posições com os dois dígitos verificadores',
    },
  )
  cnpj: string;

  @IsOptional()
  @IsString()
  @MaxLength(191)
  telefone?: string;

  @IsOptional()
  @MaxLength(100)
  @IsTimeZone({
    message: 'Informe um fuso horário IANA, como America/Sao_Paulo',
  })
  fusoHorario?: string;
}
