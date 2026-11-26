import { Transform } from 'class-transformer'
import { IsNotEmpty, IsOptional, IsString, Matches } from 'class-validator'

const normalizarCnpj = ({ value }: { value: unknown }) => {
    return typeof value === 'string' ? value.replace(/[./-]/g, '') : value
}

export class CreateEmpresaDto {
    @IsString()
    @IsNotEmpty()
    nome: string;

    @Transform(normalizarCnpj)
    @IsString()
    @Matches(/^\d{12}$/, {
        message: "CNPJ deve conter exatamente 12 números"
    })
    cnpj: string;

    @IsOptional()
    @IsString()
    telefone?: string;
}
