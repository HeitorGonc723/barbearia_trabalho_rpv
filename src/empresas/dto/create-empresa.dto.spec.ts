import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { CreateEmpresaDto } from './create-empresa.dto.js';

describe('CreateEmpresaDto', () => {
  it.each([
    ['12.345.678/0001-95', '12345678000195'],
    ['12.abc.345/01de-35', '12ABC34501DE35'],
    ['00.000.000/E08G-12', '00000000E08G12'],
  ])('normaliza e valida o CNPJ %s', async (cnpj, esperado) => {
    const dto = plainToInstance(CreateEmpresaDto, {
      nome: 'Barbearia',
      cnpj,
    });

    expect(dto.cnpj).toBe(esperado);
    await expect(validate(dto)).resolves.toHaveLength(0);
  });

  it.each([
    '123456789012',
    '12345678000185',
    '12345678000196',
    '12ABC34501DE3F',
    '00000000000000',
    '12!ABC.345/01DE-35',
  ])(
    'rejeita um CNPJ com formato ou verificação inválidos: %s',
    async (cnpj) => {
      const dto = plainToInstance(CreateEmpresaDto, {
        nome: 'Barbearia',
        cnpj,
      });
      expect(await validate(dto)).toEqual(
        expect.arrayContaining([expect.objectContaining({ property: 'cnpj' })]),
      );
    },
  );
});
