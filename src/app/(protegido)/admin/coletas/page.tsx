import { CalendarClock } from 'lucide-react';

import { CabecalhoPagina } from '@/components/comum/cabecalho-pagina';
import { EstadoVazio } from '@/components/comum/estado-vazio';
import { criarClienteServidor } from '@/lib/supabase/server';
import { DialogoColeta } from './dialogo-coleta';
import { TabelaColetas } from './tabela-coletas';

export const metadata = { title: 'Coletas' };

export default async function PaginaColetas() {
  const supabase = await criarClienteServidor();

  const [coletas, forms] = await Promise.all([
    supabase
      .from('coletas')
      .select('id, nome, abre_em, fecha_em, ativo, forms(nome)')
      .order('abre_em', { ascending: false }),
    supabase.from('forms').select('id, nome').eq('ativo', true).order('ordem'),
  ]);

  const novaColeta = <DialogoColeta forms={forms.data ?? []} />;

  return (
    <>
      <CabecalhoPagina
        titulo="Coletas"
        descricao="Abra um formulário para preenchimento durante um período. Enquanto a coleta está aberta, as secretarias veem o formulário disponível."
        acoes={novaColeta}
      />

      {(coletas.data?.length ?? 0) === 0 ? (
        <EstadoVazio
          icone={CalendarClock}
          titulo="Nenhuma coleta"
          descricao="Crie uma coleta para liberar um formulário às secretarias por um período."
          acao={novaColeta}
        />
      ) : (
        <TabelaColetas
          coletas={(coletas.data ?? []).map((c) => ({
            id: c.id,
            nome: c.nome,
            abre_em: c.abre_em,
            fecha_em: c.fecha_em,
            ativo: c.ativo,
            form_nome: c.forms?.nome ?? '—',
          }))}
        />
      )}
    </>
  );
}
