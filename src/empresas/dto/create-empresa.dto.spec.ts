import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { CreateEmpresaDto } from './create-empresa.dto.js';

describe('CreateEmpresaDto', () => {
  it('accepts 12 digits with the mask and normalizes the value', async () => {
    const dto = plainToInstance(CreateEmpresaDto, {
      nome: 'Barbearia',
      cnpj: '12.345.678/9012',
    });

    expect(dto.cnpj).toBe('123456789012');
    await expect(validate(dto)).resolves.toHaveLength(0);
  });

  it.each(['12345678901', '1234567890123', '12345678A012'])(
    'rejects values that are not exactly 12 numeric digits: %s',
    async (cnpj) => {
      const dto = plainToInstance(CreateEmpresaDto, { nome: 'Barbearia', cnpj });
      expect(await validate(dto)).toEqual(
        expect.arrayContaining([expect.objectContaining({ property: 'cnpj' })]),
      );
    },
  );
});
