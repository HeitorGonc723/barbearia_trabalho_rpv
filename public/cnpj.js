const SEM_MASCARA = /^[A-Za-z0-9]{12}[0-9]{2}$/;
const COM_MASCARA = /^[A-Za-z0-9]{2}\.[A-Za-z0-9]{3}\.[A-Za-z0-9]{3}\/[A-Za-z0-9]{4}-[0-9]{2}$/;

export function normalizarCnpj(value) {
  if (typeof value !== 'string') return null;
  const cnpj = value.trim();
  if (!SEM_MASCARA.test(cnpj) && !COM_MASCARA.test(cnpj)) return null;
  return cnpj.replace(/[./-]/g, '').toUpperCase();
}

function digitoVerificador(base) {
  let soma = 0;
  for (let i = base.length - 1, peso = 2; i >= 0; i--, peso = peso === 9 ? 2 : peso + 1) {
    soma += (base.charCodeAt(i) - 48) * peso;
  }
  const resto = soma % 11;
  return resto < 2 ? '0' : String(11 - resto);
}

export function cnpjValido(value) {
  const cnpj = normalizarCnpj(value);
  if (!cnpj || /^(\d)\1{13}$/.test(cnpj)) return false;
  const base = cnpj.slice(0, 12);
  const primeiro = digitoVerificador(base);
  return cnpj === base + primeiro + digitoVerificador(base + primeiro);
}

export function formatarCnpjDigitado(value) {
  return value.replace(/[^A-Za-z0-9]/g, '').slice(0, 14).toUpperCase()
    .replace(/^(.{2})(?=.)/, '$1.')
    .replace(/^(.{6})(?=.)/, '$1.')
    .replace(/^(.{10})(?=.)/, '$1/')
    .replace(/^(.{15})(?=.)/, '$1-');
}
