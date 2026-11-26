import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { CreateEmpresaDto } from './create-empresa.dto.js';

describe('CreateEmpresaDto', () => {
  it('accepts a 14-digit numeric CNPJ', async () => {
    const dto = plainToInstance(CreateEmpresaDto, {
      nome: 'Barbearia',
      cnpj: '12345678000195',
    });

    await expect(validate(dto)).resolves.toHaveLength(0);
  });

  it('rejects a CNPJ with an invalid length', async () => {
    const dto = plainToInstance(CreateEmpresaDto, {
      nome: 'Barbearia',
      cnpj: '1234567800019',
    });

    expect(await validate(dto)).toEqual(
      expect.arrayContaining([expect.objectContaining({ property: 'cnpj' })]),
    );
  });
});
