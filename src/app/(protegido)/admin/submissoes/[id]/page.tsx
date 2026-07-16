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
import { comUsuario } from '@/lib/db';
import { exigirAdmin } from '@/lib/auth';
import type { Enums } from '@/types/database.types';
import { formatarDataHora, rotuloSecretaria } from '@/lib/formatadores';
import type { SchemaFormulario, ValoresFormulario } from '@/lib/formularios/tipos';

type Props = { params: Promise<{ id: string }> };

export const metadata = { title: 'Submissão' };

// Um id fora do formato uuid faria a query falhar; para a URL inventada a
// resposta correta é 404 (o comportamento que o PostgREST tinha).
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Linha da submissão com os "embeds" que a página consome (mesmas chaves de antes).
type LinhaSubmissao = {
  id: string;
  protocolo: string;
  status: Enums<'submission_status'>;
  dados: unknown;
  submitted_at: string | null;
  preenchido_por_nome: string | null;
  link_publico_id: string | null;
  form_versions: { versao: number; schema_snapshot: unknown } | null;
  forms: { nome: string } | null;
  projetos: { id: string; codigo: string; nome: string } | null;
  secretarias: { nome: string; sigla: string } | null;
  profiles: { nome_completo: string | null } | null;
};

export default async function PaginaAdminSubmissao({ params }: Props) {
  const { id } = await params;
  const perfil = await exigirAdmin();

  if (!UUID_RE.test(id)) notFound();

  const dados = await comUsuario(perfil.id, async (db) => {
    const sub = await db.uma<LinhaSubmissao>(
      `select sub.id, sub.protocolo, sub.status, sub.dados, sub.submitted_at,
              sub.preenchido_por_nome, sub.link_publico_id,
              case when fv.id is null then null
                   else json_build_object('versao', fv.versao, 'schema_snapshot', fv.schema_snapshot) end
                as form_versions,
              case when f.id is null then null
                   else json_build_object('nome', f.nome) end as forms,
              case when p.id is null then null
                   else json_build_object('id', p.id, 'codigo', p.codigo, 'nome', p.nome) end as projetos,
              case when s.id is null then null
                   else json_build_object('nome', s.nome, 'sigla', s.sigla) end as secretarias,
              case when pr.id is null then null
                   else json_build_object('nome_completo', pr.nome_completo) end as profiles
         from public.submissions sub
         left join public.form_versions fv on fv.id = sub.form_version_id
         left join public.forms         f  on f.id  = sub.form_id
         left join public.projetos      p  on p.id  = sub.projeto_id
         left join public.secretarias   s  on s.id  = sub.secretaria_id
         left join public.profiles      pr on pr.id = sub.created_by
        where sub.id = $1`,
      [id],
    );
    if (!sub) return null;

    const bairros = await db.todas<{ id: string; nome: string }>(
      'select id, nome from public.bairros',
    );
    const empresas = await db.todas<{ id: string; razao_social: string }>(
      'select id, razao_social from public.empresas',
    );
    const secretarias = await db.todas<{ id: string; nome: string; sigla: string }>(
      'select id, nome, sigla from public.secretarias',
    );

    return { sub, bairros, empresas, secretarias };
  });

  if (!dados) notFound();

  const { sub, bairros, empresas, secretarias } = dados;

  const schema = sub.form_versions?.schema_snapshot as SchemaFormulario | undefined;
  if (!schema) notFound();

  const mapas = {
    bairros: new Map(bairros.map((b) => [b.id, b.nome])),
    empresas: new Map(empresas.map((e) => [e.id, e.razao_social])),
    secretarias: new Map(secretarias.map((s) => [s.id, `${s.sigla} — ${s.nome}`])),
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
