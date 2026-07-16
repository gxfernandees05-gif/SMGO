'use client';

import { useQuery } from '@tanstack/react-query';
import { buscarEmpresaPorCnpj, type EmpresaResumo } from '@/app/actions/consultas';
import { cnpjValido } from '@/lib/validadores';

export type { EmpresaResumo };

/**
 * Busca uma empresa pelo CNPJ (apenas dígitos). Só consulta quando o CNPJ é
 * completo e válido, e o campo está ativo (evita consulta em todo dígito).
 */
export function useEmpresaPorCnpj(cnpjDigitos: string, ativo: boolean) {
  const valido = ativo && cnpjDigitos.length === 14 && cnpjValido(cnpjDigitos);

  return useQuery({
    queryKey: ['empresa-cnpj', cnpjDigitos],
    enabled: valido,
    staleTime: 5 * 60_000,
    queryFn: () => buscarEmpresaPorCnpj(cnpjDigitos),
  });
}
