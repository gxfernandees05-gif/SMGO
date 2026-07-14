'use client';

import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { criarClienteNavegador } from '@/lib/supabase/client';
import { cnpjValido } from '@/lib/validadores';

export type EmpresaResumo = { id: string; razao_social: string; nome_fantasia: string | null };

/**
 * Busca uma empresa pelo CNPJ (apenas dígitos). Só consulta quando o CNPJ é
 * completo e válido, e o campo está ativo (evita consulta em todo dígito).
 */
export function useEmpresaPorCnpj(cnpjDigitos: string, ativo: boolean) {
  const supabase = useMemo(() => criarClienteNavegador(), []);
  const valido = ativo && cnpjDigitos.length === 14 && cnpjValido(cnpjDigitos);

  return useQuery({
    queryKey: ['empresa-cnpj', cnpjDigitos],
    enabled: valido,
    staleTime: 5 * 60_000,
    queryFn: async (): Promise<EmpresaResumo | null> => {
      const { data } = await supabase
        .from('empresas')
        .select('id, razao_social, nome_fantasia')
        .eq('cnpj', cnpjDigitos)
        .maybeSingle();
      return data ?? null;
    },
  });
}
