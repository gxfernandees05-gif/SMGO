import { notFound } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft, Download, FileText, FolderKanban } from 'lucide-react';

import { CabecalhoPagina } from '@/components/comum/cabecalho-pagina';
import { EtiquetaSubmissao } from '@/components/comum/etiquetas';
import { RespostasFormulario } from '@/components/projetos/respostas-formulario';
import { AcoesModeracao } from '../acoes-moderacao';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { criarClienteServidor } from '@/lib/supabase/server';
import { formatarDataHora, rotuloSecretaria } from '@/lib/formatadores';
import type { SchemaFormulario, ValoresFormulario } from '@/lib/formularios/tipos';

type Props = { params: Promise<{ id: string }> };

export const metadata = { title: 'Submissão' };

export default async function PaginaAdminSubmissao({ params }: Props) {
  const { id } = await params;
  const supabase = await criarClienteServidor();

  const { data: sub } = await supabase
    .from('submissions')
    .select(
      'id, protocolo, status, dados, submitted_at, preenchido_por_nome, link_publico_id, form_versions(versao, schema_snapshot), forms(nome), projetos(id, codigo, nome), secretarias(nome, sigla), profiles(nome_completo)',
    )
    .eq('id', id)
    .single();

  if (!sub) notFound();

  const schema = sub.form_versions?.schema_snapshot as SchemaFormulario | undefined;
  if (!schema) notFound();

  const [bairros, empresas, secretarias] = await Promise.all([
    supabase.from('bairros').select('id, nome'),
    supabase.from('empresas').select('id, razao_social'),
    supabase.from('secretarias').select('id, nome, sigla'),
  ]);

  const mapas = {
    bairros: new Map((bairros.data ?? []).map((b) => [b.id, b.nome])),
    empresas: new Map((empresas.data ?? []).map((e) => [e.id, e.razao_social])),
    secretarias: new Map((secretarias.data ?? []).map((s) => [s.id, `${s.sigla} — ${s.nome}`])),
  };

  const autor = sub.profiles?.nome_completo ?? sub.preenchido_por_nome ?? '—';

  return (
    <>
      <Button variant="ghost" size="sm" className="-ml-2 mb-3" render={<Link href="/admin/submissoes" />}>
        <ArrowLeft className="mr-1.5 size-4" />
        Submissões
      </Button>

      <CabecalhoPagina
        titulo={sub.forms?.nome ?? 'Submissão'}
        descricao={`Protocolo ${sub.protocolo}`}
        acoes={
          <Button variant="outline" render={<a href={`/api/exportar/submissao?id=${sub.id}`} />}>
            <Download className="mr-1.5 size-4" />
            Baixar PDF
          </Button>
        }
      />

      {/* Moderação: aprovar ou devolver após revisar. */}
      {(sub.status === 'em_analise' || sub.status === 'enviado') && (
        <div className="bg-muted/40 mb-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3">
          <p className="text-sm">
            Revise o formulário abaixo e decida:{' '}
            <span className="text-muted-foreground">aprovar incorpora ao painel; devolver registra o motivo.</span>
          </p>
          <AcoesModeracao submissionId={sub.id} protocolo={sub.protocolo} />
        </div>
      )}

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <EtiquetaSubmissao valor={sub.status} />
        <Badge variant="outline">versão {sub.form_versions?.versao}</Badge>
        {sub.link_publico_id && (
          <Badge variant="outline" className="border-amber-500/20 bg-amber-500/10 text-amber-400">
            Link público
          </Badge>
        )}
        {sub.projetos && (
          <Button variant="outline" size="sm" render={<Link href={`/admin/projetos/${sub.projetos.id}`} />}>
            <FolderKanban className="mr-1.5 size-3.5" />
            {sub.projetos.codigo}
          </Button>
        )}
      </div>

      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        {[
          ['Secretaria', rotuloSecretaria(sub.secretarias?.sigla, sub.secretarias?.nome)],
          ['Preenchido por', autor],
          ['Enviado em', formatarDataHora(sub.submitted_at)],
        ].map(([rot, val]) => (
          <div key={rot} className="rounded-lg border p-3">
            <p className="text-muted-foreground text-xs">{rot}</p>
            <p className="mt-0.5 truncate text-sm font-medium">{val}</p>
          </div>
        ))}
      </div>

      <Card>
        <CardHeader className="border-b pb-4">
          <CardTitle className="flex items-center gap-2 text-sm font-semibold">
            <FileText className="text-muted-foreground size-4" />
            Formulário preenchido
          </CardTitle>
        </CardHeader>
        <CardContent className="pt-5">
          <RespostasFormulario
            schema={schema}
            dados={(sub.dados ?? {}) as ValoresFormulario}
            mapas={mapas}
          />
        </CardContent>
      </Card>
    </>
  );
}
