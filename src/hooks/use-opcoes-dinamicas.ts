'use client';

import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { criarClienteNavegador } from '@/lib/supabase/client';
import { formatarCnpj } from '@/lib/validadores';
import type { FonteOpcoes } from '@/lib/formularios/tipos';

export type OpcaoDinamica = { valor: string; rotulo: string };

/**
 * Opções vindas de tabela (config.fonte), em vez de form_field_options.
 * O valor é o uuid — é ele que a aplicação usa para preencher
 * submissions.secretaria_id / empresa_id / bairro_id.
 */
export function useOpcoesDinamicas(fonte: FonteOpcoes | undefined) {
  const supabase = useMemo(() => criarClienteNavegador(), []);

  return useQuery({
    queryKey: ['opcoes-dinamicas', fonte],
    enabled: Boolean(fonte),
    // Cadastros de apoio mudam raramente.
    staleTime: 10 * 60_000,
    queryFn: async (): Promise<OpcaoDinamica[]> => {
      if (!fonte) return [];

      switch (fonte) {
        case 'secretarias': {
          const { data, error } = await supabase
            .from('secretarias')
            .select('id, nome, sigla')
            .eq('ativo', true)
            .order('nome');
          if (error) throw error;
          return data.map((s) => ({ valor: s.id, rotulo: `${s.sigla} — ${s.nome}` }));
        }

        case 'empresas': {
          const { data, error } = await supabase
            .from('empresas')
            .select('id, razao_social, cnpj')
            .eq('ativo', true)
            .order('razao_social');
          if (error) throw error;
          return data.map((e) => ({ valor: e.id, rotulo: `${e.razao_social} (${formatarCnpj(e.cnpj)})` }));
        }

        case 'bairros': {
          const { data, error } = await supabase
            .from('bairros')
            .select('id, nome')
            .eq('ativo', true)
            .order('nome');
          if (error) throw error;
          return data.map((b) => ({ valor: b.id, rotulo: b.nome }));
        }

        case 'projetos': {
          // RLS limita à secretaria do usuário.
          const { data, error } = await supabase
            .from('projetos')
            .select('id, codigo, nome')
            .eq('ativo', true)
            .order('created_at', { ascending: false });
          if (error) throw error;
          return data.map((p) => ({ valor: p.id, rotulo: `${p.codigo} — ${p.nome}` }));
        }

        default:
          return [];
      }
    },
  });
}
