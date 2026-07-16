'use client';

import { useQuery } from '@tanstack/react-query';
import { listarOpcoesDinamicas, type OpcaoDinamica } from '@/app/actions/consultas';
import type { FonteOpcoes } from '@/lib/formularios/tipos';

export type { OpcaoDinamica };

/**
 * Opções vindas de tabela (config.fonte), em vez de form_field_options.
 * O valor é o uuid — é ele que a aplicação usa para preencher
 * submissions.secretaria_id / empresa_id / bairro_id.
 * A action roda como o usuário logado; RLS decide o que aparece.
 */
export function useOpcoesDinamicas(fonte: FonteOpcoes | undefined) {
  return useQuery({
    queryKey: ['opcoes-dinamicas', fonte],
    enabled: Boolean(fonte),
    // Cadastros de apoio mudam raramente.
    staleTime: 10 * 60_000,
    queryFn: () => (fonte ? listarOpcoesDinamicas(fonte) : Promise.resolve([])),
  });
}
