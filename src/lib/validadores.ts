/** Espelha public.is_valid_cnpj() no banco. Mantenha os dois em sincronia. */
export function cnpjValido(entrada: string): boolean {
  const d = entrada.replace(/\D/g, '');

  if (d.length !== 14) return false;
  if (/^(\d)\1{13}$/.test(d)) return false;

  const digitos = d.split('').map(Number);

  const calcular = (pesos: number[]): number => {
    const soma = pesos.reduce((acc, peso, i) => acc + digitos[i] * peso, 0);
    const dv = 11 - (soma % 11);
    return dv >= 10 ? 0 : dv;
  };

  const dv1 = calcular([5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
  if (dv1 !== digitos[12]) return false;

  const dv2 = calcular([6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
  return dv2 === digitos[13];
}

export function apenasDigitos(v: string): string {
  return v.replace(/\D/g, '');
}

export function formatarCnpj(v: string): string {
  const d = apenasDigitos(v).slice(0, 14);
  return d
    .replace(/^(\d{2})(\d)/, '$1.$2')
    .replace(/^(\d{2})\.(\d{3})(\d)/, '$1.$2.$3')
    .replace(/\.(\d{3})(\d)/, '.$1/$2')
    .replace(/(\d{4})(\d)/, '$1-$2');
}

export function formatarTelefone(v: string): string {
  const d = apenasDigitos(v).slice(0, 11);
  if (d.length <= 10) {
    return d.replace(/^(\d{2})(\d)/, '($1) $2').replace(/(\d{4})(\d)/, '$1-$2');
  }
  return d.replace(/^(\d{2})(\d)/, '($1) $2').replace(/(\d{5})(\d)/, '$1-$2');
}
