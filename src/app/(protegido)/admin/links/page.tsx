import { Link2 } from 'lucide-react';

import { CabecalhoPagina } from '@/components/comum/cabecalho-pagina';
import { EstadoVazio } from '@/components/comum/estado-vazio';
import { comUsuario } from '@/lib/db';
import { exigirAdmin } from '@/lib/auth';
import { siteUrl } from '@/lib/env';
import { rotuloSecretaria } from '@/lib/formatadores';
import type { Tables } from '@/types/database.types';
import { DialogoNovoLink } from './dialogo-novo-link';
import { TabelaLinks } from './tabela-links';

export const metadata = { title: 'Links públicos' };

type LinhaLink = Tables<'links_publicos'> & {
  forms: { nome: string; slug: string } | null;
  secretarias: { nome: string; sigla: string } | null;
};

export default async function PaginaLinks() {
  const perfil = await exigirAdmin();

  const { links, forms, secretarias, contagens } = await comUsuario(perfil.id, async (db) => ({
    links: await db.todas<LinhaLink>(
      `select l.*,
              case when f.id is null then null
                   else json_build_object('nome', f.nome, 'slug', f.slug) end as forms,
              case when s.id is null then null
                   else json_build_object('nome', s.nome, 'sigla', s.sigla) end as secretarias
         from public.links_publicos l
         left join public.forms f on f.id = l.form_id
         left join public.secretarias s on s.id = l.secretaria_id
        order by l.created_at desc`,
    ),
    forms: await db.todas<Pick<Tables<'forms'>, 'id' | 'nome'>>(
      'select id, nome from public.forms where ativo order by ordem',
    ),
    secretarias: await db.todas<Pick<Tables<'secretarias'>, 'id' | 'nome' | 'sigla'>>(
      'select id, nome, sigla from public.secretarias where ativo order by sigla',
    ),
    // Contagem no banco — carregar todas as linhas só para contar não escala.
    contagens: await db.todas<{ link_publico_id: string; total: number }>(
      `select link_publico_id, count(*)::int as total
         from public.submissions
        where link_publico_id is not null
        group by link_publico_id`,
    ),
  }));

  const enviosPorLink = new Map<string, number>();
  for (const c of contagens) {
    enviosPorLink.set(c.link_publico_id, c.total);
  }

  const novoLink = <DialogoNovoLink forms={forms} secretarias={secretarias} baseUrl={siteUrl} />;

  return (
    <>
      <CabecalhoPagina
        titulo="Links públicos"
        descricao="Cada link permite que uma secretaria preencha um formulário sem login. Os envios entram em análise antes de alimentar o painel."
        acoes={novoLink}
      />

      {links.length === 0 ? (
        <EstadoVazio
          icone={Link2}
          titulo="Nenhum link criado"
          descricao="Crie um link por formulário e secretaria, e envie o endereço ao responsável."
          acao={novoLink}
        />
      ) : (
        <TabelaLinks
          links={links.map((l) => ({
            id: l.id,
            token: l.token,
            ativo: l.ativo,
            descricao: l.descricao,
            expira_em: l.expira_em,
            max_usos: l.max_usos,
            usos: l.usos,
            created_at: l.created_at,
            form_nome: l.forms?.nome ?? '—',
            secretaria_sigla: l.secretarias
              ? rotuloSecretaria(l.secretarias.sigla, l.secretarias.nome)
              : '—',
            envios: enviosPorLink.get(l.id) ?? 0,
          }))}
          baseUrl={siteUrl}
        />
      )}

      <div className="text-muted-foreground mt-6 space-y-1 text-xs">
        <p>
          O token na URL é a credencial. Quem tiver o endereço pode enviar em nome da secretaria
          vinculada — trate-o como uma senha e envie por canal direto, não em grupo público.
        </p>
        <p>
          Nada enviado por link público entra no painel automaticamente: tudo passa pela fila de
          análise em <strong className="text-foreground">Submissões</strong>.
        </p>
      </div>
    </>
  );
}
