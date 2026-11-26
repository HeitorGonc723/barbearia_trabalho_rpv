import { ArrayNotEmpty, ArrayUnique, IsArray, IsDateString, IsInt, Max, Min } from "class-validator";
import { Type } from "class-transformer";

export class CreateAgendamentoDto {
    @IsInt()
    clienteId: number;

    @IsInt()
    profissionalId: number;

    @IsDateString()
    inicio: string;

    @IsArray()
    @ArrayNotEmpty()
    @ArrayUnique()
    @IsInt({ each: true })
    servicoIds: number[];

    @Type(() => Number)
    @IsInt()
    @Min(-720)
    @Max(840)
    timezoneOffset: number;
}
