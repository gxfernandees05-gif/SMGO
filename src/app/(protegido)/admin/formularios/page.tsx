import Link from 'next/link';
import { FileStack, History } from 'lucide-react';

import { CabecalhoPagina } from '@/components/comum/cabecalho-pagina';
import { EstadoVazio } from '@/components/comum/estado-vazio';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { comUsuario } from '@/lib/db';
import { exigirAdmin } from '@/lib/auth';
import { formatarDataHora, rotular } from '@/lib/formatadores';
import type { Tables } from '@/types/database.types';
import { AcoesFormulario } from './acoes-formulario';

export const metadata = { title: 'Formulários' };

type LinhaVersao = Pick<
  Tables<'form_versions'>,
  'id' | 'form_id' | 'versao' | 'status' | 'publicada_em' | 'changelog' | 'created_at'
>;

export default async function PaginaAdminFormularios() {
  const perfil = await exigirAdmin();

  const { formularios, versoes, contagens } = await comUsuario(perfil.id, async (db) => ({
    formularios: await db.todas<
      Pick<Tables<'forms'>, 'id' | 'slug' | 'nome' | 'descricao' | 'ativo' | 'fase_alvo' | 'ordem'>
    >('select id, slug, nome, descricao, ativo, fase_alvo, ordem from public.forms order by ordem'),
    versoes: await db.todas<LinhaVersao>(
      `select id, form_id, versao, status, publicada_em, changelog, created_at
         from public.form_versions
        order by versao desc`,
    ),
    // Contagem no banco — carregar todas as linhas só para contar não escala.
    contagens: await db.todas<{ form_id: string; total: number }>(
      'select form_id, count(*)::int as total from public.submissions group by form_id',
    ),
  }));

  const versoesPorForm = new Map<string, LinhaVersao[]>();
  for (const v of versoes) {
    const lista = versoesPorForm.get(v.form_id) ?? [];
    lista.push(v);
    versoesPorForm.set(v.form_id, lista);
  }

  const submissoesPorForm = new Map<string, number>();
  for (const c of contagens) {
    submissoesPorForm.set(c.form_id, c.total);
  }

  if (formularios.length === 0) {
    return (
      <>
        <CabecalhoPagina titulo="Formulários" />
        <EstadoVazio icone={FileStack} titulo="Nenhum formulário cadastrado" />
      </>
    );
  }

  return (
    <>
      <CabecalhoPagina
        titulo="Formulários"
        descricao="Versões publicadas são imutáveis. Editar um formulário cria uma nova versão e preserva todas as respostas anteriores."
      />

      <div className="space-y-4">
        {formularios.map((form) => {
          const lista = versoesPorForm.get(form.id) ?? [];
          const publicada = lista.find((v) => v.status === 'publicada');
          const rascunho = lista.find((v) => v.status === 'rascunho');
          const arquivadas = lista.filter((v) => v.status === 'arquivada');

          return (
            <Card key={form.id}>
              <CardHeader>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <CardTitle className="flex items-center gap-2 text-base">
                      {form.nome}
                      {!form.ativo && <Badge variant="secondary">Inativo</Badge>}
                    </CardTitle>
                    {form.descricao && <CardDescription>{form.descricao}</CardDescription>}
                    <p className="text-muted-foreground mt-1 font-mono text-xs">/{form.slug}</p>
                  </div>

                  <AcoesFormulario
                    formId={form.id}
                    ativo={form.ativo}
                    rascunhoId={rascunho?.id}
                    temPublicada={Boolean(publicada)}
                  />
                </div>
              </CardHeader>

              <CardContent>
                <div className="grid gap-3 sm:grid-cols-3">
                  <div className="rounded-md border p-3">
                    <p className="text-muted-foreground text-xs">Versão vigente</p>
                    {publicada ? (
                      <>
                        <p className="mt-0.5 text-lg font-semibold">v{publicada.versao}</p>
                        <p className="text-muted-foreground text-[11px]">
                          Publicada em {formatarDataHora(publicada.publicada_em)}
                        </p>
                      </>
                    ) : (
                      <p className="text-muted-foreground mt-0.5 text-sm">Nenhuma</p>
                    )}
                  </div>

                  <div className="rounded-md border p-3">
                    <p className="text-muted-foreground text-xs">Rascunho aberto</p>
                    {rascunho ? (
                      <>
                        <p className="mt-0.5 text-lg font-semibold">v{rascunho.versao}</p>
                        <p className="text-muted-foreground text-[11px]">
                          Criado em {formatarDataHora(rascunho.created_at)}
                        </p>
                      </>
                    ) : (
                      <p className="text-muted-foreground mt-0.5 text-sm">Nenhum</p>
                    )}
                  </div>

                  <div className="rounded-md border p-3">
                    <p className="text-muted-foreground text-xs">Submissões recebidas</p>
                    <p className="mt-0.5 text-lg font-semibold tabular-nums">
                      {submissoesPorForm.get(form.id) ?? 0}
                    </p>
                    <p className="text-muted-foreground text-[11px]">
                      {arquivadas.length} versão(ões) arquivada(s)
                    </p>
                  </div>
                </div>

                {lista.length > 0 && (
                  <details className="mt-3">
                    <summary className="text-muted-foreground hover:text-foreground flex cursor-pointer items-center gap-1.5 text-xs">
                      <History className="size-3.5" />
                      Histórico de versões ({lista.length})
                    </summary>

                    <ul className="divide-border mt-2 divide-y rounded-md border">
                      {lista.map((v) => (
                        <li key={v.id} className="flex items-center gap-3 px-3 py-2 text-sm">
                          <span className="w-10 font-mono text-xs">v{v.versao}</span>
                          <Badge
                            variant={v.status === 'publicada' ? 'default' : 'secondary'}
                            className="text-[10px]"
                          >
                            {rotular(v.status)}
                          </Badge>
                          <span className="text-muted-foreground min-w-0 flex-1 truncate text-xs">
                            {v.changelog ?? '—'}
                          </span>
                          <span className="text-muted-foreground text-[11px]">
                            {formatarDataHora(v.publicada_em ?? v.created_at)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </details>
                )}
              </CardContent>
            </Card>
          );
        })}
      </div>

      <p className="text-muted-foreground mt-6 text-xs">
        As respostas continuam vinculadas à versão em que foram feitas. Publicar a v2 não altera nada
        do que foi respondido na v1.{' '}
        <Link href="/formularios" className="underline">
          Ver como o usuário enxerga
        </Link>
        .
      </p>
    </>
  );
}
