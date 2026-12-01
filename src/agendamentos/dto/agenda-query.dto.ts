import { Transform, Type } from 'class-transformer';
import {
  ArrayNotEmpty,
  ArrayUnique,
  IsArray,
  IsInt,
  Matches,
  Min,
} from 'class-validator';

export class AgendaQueryDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  profissionalId: number;

  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'data deve estar no formato AAAA-MM-DD',
  })
  data: string;

  @Transform(({ value }) => {
    if (typeof value !== 'string') return value;
    return value.split(',').map((id) => Number(id));
  })
  @IsArray()
  @ArrayNotEmpty()
  @ArrayUnique()
  @IsInt({ each: true })
  @Min(1, { each: true })
  servicoIds: number[];
}
