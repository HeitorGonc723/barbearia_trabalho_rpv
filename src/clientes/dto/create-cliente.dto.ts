import { Transform } from 'class-transformer';
import { IsNotEmpty, IsString, Matches } from 'class-validator';

export class CreateClienteDto {
    @IsString()
    @IsNotEmpty()
    nome: string;

    @Transform(({ value }: { value: unknown }) =>
        typeof value === 'string' ? value.replace(/[().\s-]/g, '') : value
    )
    @IsString()
    @IsNotEmpty()
    @Matches(/^\d{10,11}$/, {
        message: 'Telefone deve ter DDD + Número, só dígitos (10 ou 11)'
    })
    telefone: string;
}
