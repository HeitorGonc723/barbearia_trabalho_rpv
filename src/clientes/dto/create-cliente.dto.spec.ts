import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { CreateClienteDto } from './create-cliente.dto.js';

describe('CreateClienteDto', () => {
  it('normalizes a formatted 11-digit phone number', async () => {
    const dto = plainToInstance(CreateClienteDto, {
      nome: 'Daniel',
      telefone: '(11) 99999-9999',
    });

    expect(dto.telefone).toBe('11999999999');
    await expect(validate(dto)).resolves.toHaveLength(0);
  });

  it('rejects phone numbers outside the 10- or 11-digit range', async () => {
    const dto = plainToInstance(CreateClienteDto, {
      nome: 'Daniel',
      telefone: '119999999',
    });

    expect(await validate(dto)).toEqual(
      expect.arrayContaining([expect.objectContaining({ property: 'telefone' })]),
    );
  });
});
