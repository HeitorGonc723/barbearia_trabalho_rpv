import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';

export const TAMANHO_MINIMO_SENHA = 12;
export const TAMANHO_MAXIMO_SENHA = 128;

function derivarSenha(senha: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(
      senha,
      salt,
      64,
      { N: 2 ** 15, r: 8, p: 3, maxmem: 64 * 1024 ** 2 },
      (erro, hash) => {
        if (erro) reject(erro);
        else resolve(hash);
      },
    );
  });
}

export async function criarHashSenha(senha: string): Promise<string> {
  const salt = randomBytes(16);
  const hash = await derivarSenha(senha, salt);
  return `scrypt:${salt.toString('hex')}:${hash.toString('hex')}`;
}

export async function verificarSenha(
  senha: string,
  hashSalvo?: string,
): Promise<boolean> {
  const registro = /^scrypt:([0-9a-f]{32}):([0-9a-f]{128})$/.exec(
    hashSalvo ?? '',
  );
  const salt = registro ? Buffer.from(registro[1], 'hex') : Buffer.alloc(16);
  const esperado = registro
    ? Buffer.from(registro[2], 'hex')
    : Buffer.alloc(64);
  const recebido = await derivarSenha(senha, salt);
  return timingSafeEqual(esperado, recebido) && registro !== null;
}
