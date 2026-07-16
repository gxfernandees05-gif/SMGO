import { notFound } from 'next/navigation';
import Link from 'next/link';
import {
  ArrowLeft,
  Building2,
  CalendarClock,
  FileText,
  History,
  Landmark,
  MapPin,
  MessageSquare,
  Milestone,
  User,
} from 'lucide-react';

import { CabecalhoPagina } from '@/components/comum/cabecalho-pagina';
import {
  EtiquetaCronograma,
  EtiquetaFase,
  EtiquetaPrioridade,
  EtiquetaRisco,
} from '@/components/comum/etiquetas';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Badge } from '@/components/ui/badge';
import { comUsuario } from '@/lib/db';
import { exigirAdmin } from '@/lib/auth';
import type { Tables } from '@/types/database.types';
import {
  formatarBytes,
  formatarData,
  formatarDataHora,
  formatarMoeda,
  formatarPercentual,
  formatarRelativo,
  rotular,
  rotuloSecretaria,
} from '@/lib/formatadores';
import { Comentarios } from '@/components/projetos/comentarios';
import { RespostasFormulario } from '@/components/projetos/respostas-formulario';
import { ListaEnvios } from '@/components/projetos/lista-envios';
import { montarHistoricoEnvios, type LinhaEnvio } from '@/lib/formularios/historico-envios';
import type { SchemaFormulario, ValoresFormulario } from '@/lib/formularios/tipos';
import { FormulariosProjeto } from './formularios-projeto';
import { AcoesSituacaoProjeto } from '@/components/projetos/acoes-situacao';

type Props = { params: Promise<{ id: string }> };

// Um id fora do formato uuid faria a query falhar; para a URL inventada a
// resposta correta é 404 (o comportamento que o PostgREST tinha).
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Linha do projeto com os "embeds" que a página consome (mesmas chaves de antes).
type LinhaProjeto = Tables<'projetos'> & {
  secretarias: { nome: string; sigla: string } | null;
  empresas: { razao_social: string; cnpj: string | null } | null;
  bairros: { nome: string } | null;
  profiles: { nome_completo: string | null } | null;
};

type LinhaEvento = Tables<'projeto_eventos'> & {
  profiles: { nome_completo: string | null } | null;
};

type LinhaHistorico = Tables<'historico'> & {
  profiles: { nome_completo: string | null } | null;
};

type UltimaSubmissao = {
  dados: unknown;
  submitted_at: string | null;
  forms: { nome: string } | null;
  form_versions: { versao: number; schema_snapshot: unknown } | null;
};

export async function generateMetadata({ params }: Props) {
  const { id } = await params;
  if (!UUID_RE.test(id)) return { title: 'Projeto' };

  const perfil = await exigirAdmin();
  const data = await comUsuario(perfil.id, (db) =>
    db.uma<{ nome: string; codigo: string }>(
      'select nome, codigo from public.projetos where id = $1',
      [id],
    ),
  );

  return { title: data ? `${data.codigo} — ${data.nome}` : 'Projeto' };
}

function Dado({ rotulo, children }: { rotulo: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-muted-foreground text-xs">{rotulo}</dt>
      <dd className="mt-0.5 text-sm font-medium">{children}</dd>
    </div>
  );
}

export default async function PaginaDetalheProjeto({ params }: Props) {
  const { id } = await params;
  const perfil = await exigirAdmin();

  if (!UUID_RE.test(id)) notFound();

  const dados = await comUsuario(perfil.id, async (db) => {
    const projeto = await db.uma<LinhaProjeto>(
      `select p.*,
              case when s.id is null then null
                   else json_build_object('nome', s.nome, 'sigla', s.sigla) end as secretarias,
              case when e.id is null then null
                   else json_build_object('razao_social', e.razao_social, 'cnpj', e.cnpj) end as empresas,
              case when b.id is null then null
                   else json_build_object('nome', b.nome) end as bairros,
              case when r.id is null then null
                   else json_build_object('nome_completo', r.nome_completo) end as profiles
         from public.projetos p
         left join public.secretarias s on s.id = p.secretaria_id
         left join public.empresas    e on e.id = p.empresa_id
         left join public.bairros     b on b.id = p.bairro_id
         left join public.profiles    r on r.id = p.responsavel_id
        where p.id = $1`,
      [id],
    );
    if (!projeto) return null;

    const eventos = await db.todas<LinhaEvento>(
      `select ev.*,
              case when pr.id is null then null
                   else json_build_object('nome_completo', pr.nome_completo) end as profiles
         from public.projeto_eventos ev
         left join public.profiles pr on pr.id = ev.usuario_id
        where ev.projeto_id = $1
        order by ev.ocorrido_em desc`,
      [id],
    );

    const enviosRaw = await db.todas<LinhaEnvio>(
      `select s.id, s.protocolo, s.status, s.dados, s.submitted_at, s.created_at, s.form_id,
              case when f.id is null then null
                   else json_build_object('nome', f.nome, 'fase_alvo', f.fase_alvo) end as forms,
              case when v.id is null then null
                   else json_build_object('versao', v.versao, 'schema_snapshot', v.schema_snapshot) end
                as form_versions
         from public.submissions s
         left join public.forms f         on f.id = s.form_id
         left join public.form_versions v on v.id = s.form_version_id
        where s.projeto_id = $1 and s.status <> 'rascunho'
        order by s.created_at desc`,
      [id],
    );

    const arquivos = await db.todas<Tables<'arquivos'>>(
      `select * from public.arquivos
        where projeto_id = $1 and deleted_at is null
        order by created_at desc`,
      [id],
    );

    const historico = await db.todas<LinhaHistorico>(
      `select h.*,
              case when pr.id is null then null
                   else json_build_object('nome_completo', pr.nome_completo) end as profiles
         from public.historico h
         left join public.profiles pr on pr.id = h.usuario_id
        where h.tabela = 'projetos' and h.registro_id = $1
        order by h.created_at desc
        limit 100`,
      [id],
    );

    // Submissão mais recente já processada = a "fase atual" preenchida.
    const ultimaSub = await db.uma<UltimaSubmissao>(
      `select s.dados, s.submitted_at,
              case when f.id is null then null
                   else json_build_object('nome', f.nome) end as forms,
              case when v.id is null then null
                   else json_build_object('versao', v.versao, 'schema_snapshot', v.schema_snapshot) end
                as form_versions
         from public.submissions s
         left join public.forms f         on f.id = s.form_id
         left join public.form_versions v on v.id = s.form_version_id
        where s.projeto_id = $1 and s.status <> 'rascunho'
        order by s.created_at desc
        limit 1`,
      [id],
    );

    const bairrosRef = await db.todas<{ id: string; nome: string }>(
      'select id, nome from public.bairros',
    );
    const empresasRef = await db.todas<{ id: string; razao_social: string }>(
      'select id, razao_social from public.empresas',
    );
    const secretariasRef = await db.todas<{ id: string; nome: string; sigla: string }>(
      'select id, nome, sigla from public.secretarias',
    );

    return { projeto, eventos, enviosRaw, arquivos, historico, ultimaSub, bairrosRef, empresasRef, secretariasRef };
  });

  if (!dados) notFound();

  const { projeto, eventos, enviosRaw, arquivos, historico, ultimaSub, bairrosRef, empresasRef, secretariasRef } =
    dados;

  // Mapas id -> rótulo para resolver os campos de seleção por fonte.
  const mapasFonte = {
    bairros: new Map(bairrosRef.map((b) => [b.id, b.nome])),
    empresas: new Map(empresasRef.map((e) => [e.id, e.razao_social])),
    secretarias: new Map(secretariasRef.map((s) => [s.id, `${s.sigla} — ${s.nome}`])),
  };

  const envios = montarHistoricoEnvios(enviosRaw, mapasFonte);

  const schemaAtual = ultimaSub?.form_versions?.schema_snapshot as SchemaFormulario | undefined;

  const percentual =
    projeto.fase === 'execucao' ? projeto.percentual_fisico : projeto.percentual_desenvolvimento;

  return (
    <>
      <Button variant="ghost" size="sm" className="-ml-2 mb-3" render={<Link href="/admin/projetos" />}>
        <ArrowLeft className="mr-1.5 size-4" />
        Projetos
      </Button>

      <CabecalhoPagina
        titulo={projeto.nome}
        descricao={projeto.objetivo ?? undefined}
        acoes={
          <div className="flex flex-wrap items-center gap-2">
            <FormulariosProjeto projetoId={projeto.id} fase={projeto.fase} />
            <AcoesSituacaoProjeto projetoId={projeto.id} projetoNome={projeto.nome} />
            <Badge variant="outline" className="font-mono">
              {projeto.codigo}
            </Badge>
          </div>
        }
      />

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <EtiquetaFase valor={projeto.fase} />
        <EtiquetaRisco valor={projeto.risco} />
        {projeto.prioridade && <EtiquetaPrioridade valor={projeto.prioridade} />}
        {projeto.situacao_cronograma && <EtiquetaCronograma valor={projeto.situacao_cronograma} />}
        {projeto.estruturante && <Badge variant="secondary">Estruturante</Badge>}
        {projeto.dias_atraso > 0 && (
          <Badge variant="destructive">{projeto.dias_atraso} dias de atraso</Badge>
        )}
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        {/* Ficha */}
        <Card className="lg:col-span-2">
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-medium">Ficha do empreendimento</CardTitle>
          </CardHeader>
          <CardContent>
            <dl className="grid grid-cols-2 gap-4 sm:grid-cols-3">
              <Dado rotulo="Secretaria">
                <span className="flex items-center gap-1.5">
                  <Landmark className="text-muted-foreground size-3.5" />
                  {rotuloSecretaria(projeto.secretarias?.sigla, projeto.secretarias?.nome)}
                </span>
              </Dado>

              <Dado rotulo="Empresa">
                <span className="flex items-center gap-1.5">
                  <Building2 className="text-muted-foreground size-3.5" />
                  <span className="truncate">{projeto.empresas?.razao_social ?? '—'}</span>
                </span>
              </Dado>

              <Dado rotulo="Bairro">
                <span className="flex items-center gap-1.5">
                  <MapPin className="text-muted-foreground size-3.5" />
                  {projeto.bairros?.nome ?? '—'}
                </span>
              </Dado>

              <Dado rotulo="Responsável">
                <span className="flex items-center gap-1.5">
                  <User className="text-muted-foreground size-3.5" />
                  {projeto.profiles?.nome_completo ?? '—'}
                </span>
              </Dado>

              <Dado rotulo="Área temática">{rotular(projeto.area_tematica)}</Dado>
              <Dado rotulo="Endereço">{projeto.endereco ?? '—'}</Dado>

              <Dado rotulo="Início">{formatarData(projeto.data_inicio)}</Dado>
              <Dado rotulo="Conclusão prevista">{formatarData(projeto.data_prevista_conclusao)}</Dado>
              <Dado rotulo="Última atualização">{formatarRelativo(projeto.ultima_atualizacao)}</Dado>
            </dl>

            <div className="mt-6 grid gap-4 sm:grid-cols-2">
              <div>
                <div className="mb-1.5 flex items-baseline justify-between">
                  <span className="text-muted-foreground text-xs">
                    {projeto.fase === 'execucao' ? 'Execução física' : 'Desenvolvimento'}
                  </span>
                  <span className="text-sm font-semibold tabular-nums">
                    {formatarPercentual(percentual)}
                  </span>
                </div>
                <Progress value={Number(percentual ?? 0)} className="h-2" />
              </div>

              <div>
                <div className="mb-1.5 flex items-baseline justify-between">
                  <span className="text-muted-foreground text-xs">Execução financeira</span>
                  <span className="text-sm font-semibold tabular-nums">
                    {formatarPercentual(projeto.percentual_financeiro)}
                  </span>
                </div>
                <Progress value={Number(projeto.percentual_financeiro ?? 0)} className="h-2" />
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Valores */}
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-medium">Valores</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {[
              ['Estimado', projeto.valor_estimado],
              ['Orçado', projeto.valor_orcado],
              ['Contratado', projeto.valor_contratado],
              ['Executado', projeto.valor_executado],
              ['Aditivos', projeto.valor_aditivos],
            ].map(([rotulo, valor]) => (
              <div key={String(rotulo)} className="flex items-baseline justify-between gap-2">
                <span className="text-muted-foreground text-xs">{rotulo}</span>
                <span className="text-sm font-medium tabular-nums">
                  {formatarMoeda(valor as number | null)}
                </span>
              </div>
            ))}

            {projeto.latitude && projeto.longitude && (
              <p className="text-muted-foreground border-t pt-2.5 font-mono text-[11px]">
                {Number(projeto.latitude).toFixed(5)}, {Number(projeto.longitude).toFixed(5)}
              </p>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Formulário completo da fase atual (última submissão preenchida). */}
      {schemaAtual && ultimaSub && (
        <Card className="mt-4">
          <CardHeader className="border-b pb-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="bg-primary/10 text-primary flex size-9 shrink-0 items-center justify-center rounded-lg">
                  <FileText className="size-[18px]" />
                </div>
                <div className="min-w-0">
                  <CardTitle className="truncate text-sm font-semibold">
                    {ultimaSub.forms?.nome ?? 'Formulário preenchido'}
                  </CardTitle>
                  <p className="text-muted-foreground mt-0.5 text-xs">
                    Fase atual · versão {ultimaSub.form_versions?.versao} · preenchido em{' '}
                    {formatarData(ultimaSub.submitted_at)}
                  </p>
                </div>
              </div>
              <EtiquetaFase valor={projeto.fase} />
            </div>
          </CardHeader>
          <CardContent className="pt-5">
            <RespostasFormulario
              schema={schemaAtual}
              dados={(ultimaSub.dados ?? {}) as ValoresFormulario}
              mapas={mapasFonte}
            />
          </CardContent>
        </Card>
      )}

      <Tabs defaultValue="timeline" className="mt-4">
        <TabsList>
          <TabsTrigger value="timeline">
            <Milestone className="mr-1.5 size-3.5" />
            Timeline
          </TabsTrigger>
          <TabsTrigger value="submissoes">Envios ({envios.length})</TabsTrigger>
          <TabsTrigger value="arquivos">Arquivos ({arquivos.length})</TabsTrigger>
          <TabsTrigger value="historico">
            <History className="mr-1.5 size-3.5" />
            Histórico
          </TabsTrigger>
          <TabsTrigger value="comentarios">
            <MessageSquare className="mr-1.5 size-3.5" />
            Comentários
          </TabsTrigger>
        </TabsList>

        {/* Timeline */}
        <TabsContent value="timeline" className="mt-4">
          <Card>
            <CardContent className="p-5">
              {eventos.length === 0 ? (
                <p className="text-muted-foreground py-6 text-center text-sm">Nenhum evento registrado.</p>
              ) : (
                <ol className="relative space-y-5 border-l pl-5">
                  {eventos.map((e) => (
                    <li key={e.id} className="relative">
                      <span className="bg-primary absolute top-1.5 -left-[23px] size-2 rounded-full ring-4 ring-[var(--card)]" />
                      <p className="text-sm font-medium">{e.titulo}</p>
                      {e.descricao && <p className="text-muted-foreground text-xs">{e.descricao}</p>}
                      <p className="text-muted-foreground mt-0.5 text-[11px]">
                        {formatarDataHora(e.ocorrido_em)}
                        {e.profiles?.nome_completo && ` · ${e.profiles.nome_completo}`}
                      </p>
                    </li>
                  ))}
                </ol>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* Envios (histórico com PDF e alterações) */}
        <TabsContent value="submissoes" className="mt-4">
          <Card>
            <CardContent className="p-5">
              <ListaEnvios itens={envios} verBase="/admin/submissoes" />
            </CardContent>
          </Card>
        </TabsContent>

        {/* Arquivos */}
        <TabsContent value="arquivos" className="mt-4">
          <Card>
            <CardContent className="p-5">
              {arquivos.length === 0 ? (
                <p className="text-muted-foreground py-6 text-center text-sm">Nenhum arquivo anexado.</p>
              ) : (
                <ul className="divide-border divide-y">
                  {arquivos.map((a) => (
                    <li key={a.id} className="flex items-center gap-3 py-2.5">
                      <FileText className="text-muted-foreground size-4 shrink-0" />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm">{a.nome}</p>
                        <p className="text-muted-foreground text-xs">
                          v{a.versao} · {formatarBytes(a.tamanho_bytes)} · {formatarData(a.created_at)}
                        </p>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* Histórico */}
        <TabsContent value="historico" className="mt-4">
          <Card>
            <CardContent className="p-5">
              {historico.length === 0 ? (
                <p className="text-muted-foreground py-6 text-center text-sm">Sem alterações registradas.</p>
              ) : (
                <ul className="divide-border divide-y text-sm">
                  {historico.map((h) => (
                    <li key={h.id} className="py-2.5">
                      <div className="flex flex-wrap items-baseline gap-x-2">
                        <span className="font-medium">
                          {h.acao === 'insert' ? 'Criado' : h.acao === 'delete' ? 'Excluído' : h.campo}
                        </span>
                        {h.acao === 'update' && (
                          <span className="text-muted-foreground text-xs">
                            <span className="line-through">{h.valor_antigo ?? '—'}</span>
                            {' → '}
                            <span className="text-foreground">{h.valor_novo ?? '—'}</span>
                          </span>
                        )}
                      </div>
                      <p className="text-muted-foreground mt-0.5 text-[11px]">
                        {formatarDataHora(h.created_at)}
                        {h.profiles?.nome_completo && ` · ${h.profiles.nome_completo}`}
                        {h.ip && ` · ${h.ip}`}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* Comentários */}
        <TabsContent value="comentarios" className="mt-4">
          <Comentarios projetoId={id} />
        </TabsContent>
      </Tabs>

      <p className="text-muted-foreground mt-6 flex items-center gap-1.5 text-xs">
        <CalendarClock className="size-3.5" />
        Criado em {formatarDataHora(projeto.created_at)}. Todo o histórico é imutável.
      </p>
    </>
  );
}
