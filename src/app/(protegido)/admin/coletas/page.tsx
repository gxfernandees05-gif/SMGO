import { CalendarClock } from 'lucide-react';

import { CabecalhoPagina } from '@/components/comum/cabecalho-pagina';
import { EstadoVazio } from '@/components/comum/estado-vazio';
import { comUsuario } from '@/lib/db';
import { exigirAdmin } from '@/lib/auth';
import { DialogoColeta } from './dialogo-coleta';
import { TabelaColetas } from './tabela-coletas';

export const metadata = { title: 'Coletas' };

type LinhaColeta = {
  id: string;
  nome: string;
  abre_em: string;
  fecha_em: string;
  ativo: boolean;
  form_nome: string | null;
};

export default async function PaginaColetas() {
  const perfil = await exigirAdmin();

  const { coletas, forms } = await comUsuario(perfil.id, async (db) => ({
    coletas: await db.todas<LinhaColeta>(
      `select c.id, c.nome, c.abre_em, c.fecha_em, c.ativo, f.nome as form_nome
         from public.coletas c
         left join public.forms f on f.id = c.form_id
        order by c.abre_em desc`,
    ),
    forms: await db.todas<{ id: string; nome: string }>(
      'select id, nome from public.forms where ativo order by ordem',
    ),
  }));

  const novaColeta = <DialogoColeta forms={forms} />;

  return (
    <>
      <CabecalhoPagina
        titulo="Coletas"
        descricao="Abra um formulário para preenchimento durante um período. Enquanto a coleta está aberta, as secretarias veem o formulário disponível."
        acoes={novaColeta}
      />

      {coletas.length === 0 ? (
        <EstadoVazio
          icone={CalendarClock}
          titulo="Nenhuma coleta"
          descricao="Crie uma coleta para liberar um formulário às secretarias por um período."
          acao={novaColeta}
        />
      ) : (
        <TabelaColetas
          coletas={coletas.map((c) => ({
            id: c.id,
            nome: c.nome,
            abre_em: c.abre_em,
            fecha_em: c.fecha_em,
            ativo: c.ativo,
            form_nome: c.form_nome ?? '—',
          }))}
        />
      )}
    </>
  );
}
