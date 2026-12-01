import {
  ArrayNotEmpty,
  ArrayUnique,
  IsArray,
  IsDateString,
  IsInt,
  Min,
} from 'class-validator';

export class CreateAgendamentoDto {
  @IsInt()
  @Min(1)
  clienteId: number;

  @IsInt()
  @Min(1)
  profissionalId: number;

  @IsDateString({ strict: true, strictSeparator: true })
  inicio: string;

  @IsArray()
  @ArrayNotEmpty()
  @ArrayUnique()
  @IsInt({ each: true })
  @Min(1, { each: true })
  servicoIds: number[];
}
