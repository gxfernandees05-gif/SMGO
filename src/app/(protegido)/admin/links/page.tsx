import { Link2 } from 'lucide-react';

import { CabecalhoPagina } from '@/components/comum/cabecalho-pagina';
import { EstadoVazio } from '@/components/comum/estado-vazio';
import { criarClienteServidor } from '@/lib/supabase/server';
import { siteUrl } from '@/lib/env';
import { rotuloSecretaria } from '@/lib/formatadores';
import { DialogoNovoLink } from './dialogo-novo-link';
import { TabelaLinks } from './tabela-links';

export const metadata = { title: 'Links públicos' };

export default async function PaginaLinks() {
  const supabase = await criarClienteServidor();

  const [links, forms, secretarias] = await Promise.all([
    supabase
      .from('links_publicos')
      .select('*, forms(nome, slug), secretarias(nome, sigla)')
      .order('created_at', { ascending: false }),
    supabase.from('forms').select('id, nome').eq('ativo', true).order('ordem'),
    supabase.from('secretarias').select('id, nome, sigla').eq('ativo', true).order('sigla'),
  ]);

  const envios = await supabase
    .from('submissions')
    .select('link_publico_id')
    .not('link_publico_id', 'is', null);

  const enviosPorLink = new Map<string, number>();
  for (const s of envios.data ?? []) {
    if (s.link_publico_id) {
      enviosPorLink.set(s.link_publico_id, (enviosPorLink.get(s.link_publico_id) ?? 0) + 1);
    }
  }

  const novoLink = (
    <DialogoNovoLink
      forms={forms.data ?? []}
      secretarias={secretarias.data ?? []}
      baseUrl={siteUrl}
    />
  );

  return (
    <>
      <CabecalhoPagina
        titulo="Links públicos"
        descricao="Cada link permite que uma secretaria preencha um formulário sem login. Os envios entram em análise antes de alimentar o painel."
        acoes={novoLink}
      />

      {(links.data?.length ?? 0) === 0 ? (
        <EstadoVazio
          icone={Link2}
          titulo="Nenhum link criado"
          descricao="Crie um link por formulário e secretaria, e envie o endereço ao responsável."
          acao={novoLink}
        />
      ) : (
        <TabelaLinks
          links={(links.data ?? []).map((l) => ({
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
