import { notFound } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft, CheckCircle2, FileText } from 'lucide-react';

import { FormularioDinamico } from '@/components/formularios/formulario-dinamico';
import { EtiquetaSubmissao } from '@/components/comum/etiquetas';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Separator } from '@/components/ui/separator';
import { criarClienteServidor } from '@/lib/supabase/server';
import { exigirUsuario } from '@/lib/auth';
import { formatarBytes, formatarDataHora } from '@/lib/formatadores';
import type { SchemaFormulario, ValoresFormulario } from '@/lib/formularios/tipos';

type Props = { params: Promise<{ id: string }> };

export const metadata = { title: 'Submissão' };

export default async function PaginaDetalheSubmissao({ params }: Props) {
  const { id } = await params;
  await exigirUsuario();
  const supabase = await criarClienteServidor();

  // O RLS garante que só o autor (ou um admin) chega aqui.
  const { data: submissao } = await supabase
    .from('submissions')
    .select(
      'id, protocolo, status, dados, submitted_at, percentual_preenchimento, form_id, form_version_id, forms(nome), form_versions(versao, schema_snapshot)',
    )
    .eq('id', id)
    .single();

  if (!submissao) notFound();

  const versao = submissao.form_versions;
  if (!versao?.schema_snapshot) notFound();

  const { data: anexos } = await supabase
    .from('arquivos')
    .select('id, nome, tamanho_bytes, created_at')
    .eq('submission_id', id)
    .is('deleted_at', null);

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <Button variant="ghost" size="sm" className="-ml-2" render={<Link href="/minhas-submissoes" />}>
            <ArrowLeft className="mr-1.5 size-4" />
          Minhas submissões
          </Button>

      <Card>
        <CardContent className="p-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="text-muted-foreground text-xs">Protocolo</p>
              <p className="font-mono text-lg font-semibold">{submissao.protocolo}</p>
            </div>

            <Separator orientation="vertical" className="hidden h-10 sm:block" />

            <div>
              <p className="text-muted-foreground text-xs">Situação</p>
              <div className="mt-1">
                <EtiquetaSubmissao valor={submissao.status} />
              </div>
            </div>

            <Separator orientation="vertical" className="hidden h-10 sm:block" />

            <div>
              <p className="text-muted-foreground text-xs">Enviado em</p>
              <p className="text-sm">{formatarDataHora(submissao.submitted_at)}</p>
            </div>
          </div>

          {submissao.status !== 'rascunho' && (
            <p className="text-muted-foreground mt-4 flex items-center gap-1.5 text-xs">
              <CheckCircle2 className="size-3.5 text-emerald-500" />
              Registro imutável. As respostas permanecem vinculadas à versão {versao.versao} do
              formulário, mesmo que uma nova versão seja publicada.
            </p>
          )}
        </CardContent>
      </Card>

      {anexos && anexos.length > 0 && (
        <Card>
          <CardContent className="p-5">
            <p className="mb-3 text-sm font-medium">Arquivos anexados</p>
            <ul className="divide-border divide-y rounded-md border">
              {anexos.map((a) => (
                <li key={a.id} className="flex items-center gap-2 px-3 py-2 text-sm">
                  <FileText className="text-muted-foreground size-4 shrink-0" />
                  <span className="flex-1 truncate">{a.nome}</span>
                  <span className="text-muted-foreground text-xs">{formatarBytes(a.tamanho_bytes)}</span>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}

      {/* Mesmo renderizador do preenchimento, em modo leitura: o formulário é
          reconstruído a partir do snapshot congelado da versão respondida. */}
      <FormularioDinamico
        formId={submissao.form_id}
        formVersionId={submissao.form_version_id}
        formNome={submissao.forms?.nome ?? 'Formulário'}
        versao={versao.versao}
        schema={versao.schema_snapshot as unknown as SchemaFormulario}
        submissionId={submissao.id}
        protocolo={submissao.protocolo}
        dadosIniciais={(submissao.dados ?? {}) as ValoresFormulario}
        somenteLeitura
      />
    </div>
  );
}
