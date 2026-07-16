import Link from 'next/link';
import {
  AlertTriangle,
  Building2,
  CalendarClock,
  CheckCircle2,
  ClipboardList,
  Clock,
  FolderKanban,
  Gavel,
  HardHat,
  Landmark,
  Percent,
  TrendingUp,
} from 'lucide-react';

import { CabecalhoPagina } from '@/components/comum/cabecalho-pagina';
import { CartaoMetrica } from '@/components/comum/cartao-metrica';
import { CartaoProjetos, type ProjetoDrill } from '@/components/dashboard/cartao-projetos';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import {
  GraficoEvolucao,
  GraficoPorBairro,
  GraficoPorFase,
  GraficoPorRisco,
  GraficoPorSecretaria,
  GraficoRankingSecretarias,
} from '@/components/graficos/graficos-dashboard';
import { MapaProjetosLazy } from '@/components/mapa/mapa-projetos-lazy';
import type { ProjetoMapa } from '@/components/mapa/mapa-projetos';
import { comUsuario } from '@/lib/db';
import { exigirUsuario } from '@/lib/auth';
import {
  formatarMoedaCompacta,
  formatarNumero,
  formatarPercentual,
  rotuloSecretaria,
} from '@/lib/formatadores';

const ROTULO_FASE: Record<string, string> = {
  planejamento: 'Planejamento',
  licitacao: 'Licitação',
  execucao: 'Execução',
  concluido: 'Concluído',
  paralisado: 'Paralisado',
  cancelado: 'Cancelado',
};

function SecaoTitulo({ children }: { children: React.ReactNode }) {
  return (
    <h2 className="text-muted-foreground mt-6 mb-2 text-xs font-semibold tracking-wide uppercase">
      {children}
    </h2>
  );
}

export type ModoDashboard = 'admin' | 'secretaria';

// Linhas das views (só os campos que o painel consome).
type Resumo = {
  total_submissoes: number;
  total_rascunhos: number;
  total_secretarias_ativas: number;
  total_empresas_ativas: number;
  valor_total_estimado: number;
  valor_total_contratado: number;
  valor_total_executado: number;
  media_execucao_fisica: number;
  media_execucao_financeira: number;
  media_preenchimento: number;
};

type PorFase = { fase: string | null; total: number };
type PorSecretaria = {
  secretaria: string | null;
  sigla: string | null;
  total: number;
  planejamento: number;
  licitacao: number;
  execucao: number;
  concluido: number;
};
type PorRisco = { risco: string | null; total: number };
type PorBairro = { bairro: string | null; total: number };
type EvolucaoMensal = { competencia: string | null; projetos_criados: number; submissoes_enviadas: number };
type RankingSecretaria = { sigla: string | null; nome: string | null; valor_total: number; media_execucao: number };
type RankingEmpresa = {
  id: string;
  razao_social: string;
  total_obras: number;
  valor_total: number;
  media_execucao: number;
  obras_atrasadas: number;
};
type LinhaListagem = {
  id: string;
  codigo: string;
  nome: string;
  fase: string | null;
  secretaria_sigla: string | null;
  secretaria_nome: string | null;
  dias_atraso: number | null;
  risco: string | null;
  ultima_atualizacao: string | null;
};

/**
 * Painel compartilhado. As views são `security_invoker`: o RLS já restringe os
 * dados à secretaria do usuário. No modo 'secretaria' escondemos os recortes
 * globais/comparativos (contagem de secretarias/empresas e gráficos por
 * secretaria) e apontamos os links para a área de projetos do usuário.
 */
export async function PainelDashboard({ modo }: { modo: ModoDashboard }) {
  const ehAdmin = modo === 'admin';
  const hrefProjetos = ehAdmin ? '/admin/projetos' : '/projetos';

  const perfil = await exigirUsuario();

  const { resumo, porFase, porSecretaria, porRisco, porBairro, evolucao, rankingSecretarias, rankingEmpresas, mapa, listagem } =
    await comUsuario(perfil.id, async (db) => ({
      resumo: await db.uma<Resumo>('select * from public.vw_dashboard_resumo'),
      porFase: await db.todas<PorFase>('select * from public.vw_projetos_por_fase'),
      porSecretaria: await db.todas<PorSecretaria>('select * from public.vw_projetos_por_secretaria'),
      porRisco: await db.todas<PorRisco>('select * from public.vw_projetos_por_risco'),
      porBairro: await db.todas<PorBairro>('select * from public.vw_projetos_por_bairro'),
      evolucao: await db.todas<EvolucaoMensal>('select * from public.vw_evolucao_mensal order by mes'),
      rankingSecretarias: await db.todas<RankingSecretaria>(
        'select * from public.vw_ranking_secretarias order by total_projetos desc, valor_total desc limit 8',
      ),
      rankingEmpresas: await db.todas<RankingEmpresa>(
        'select * from public.vw_ranking_empresas order by total_obras desc, valor_total desc limit 5',
      ),
      mapa: await db.todas<ProjetoMapa>('select * from public.vw_projetos_mapa'),
      listagem: await db.todas<LinhaListagem>(
        `select id, codigo, nome, fase, secretaria_sigla, secretaria_nome,
                dias_atraso, risco, ultima_atualizacao
           from public.vw_projetos_listagem
          order by dias_atraso desc`,
      ),
    }));

  const r = resumo;

  // Listas para o drill-down dos cards (clicar no ícone abre o detalhe).
  const projetos = listagem.filter((p) => p.id);
  const agora = Date.now();
  const diasDesde = (d: string | null) =>
    d ? Math.floor((agora - new Date(d).getTime()) / 86_400_000) : 0;
  const cartao = (p: (typeof projetos)[number], extra?: string): ProjetoDrill => ({
    id: p.id as string,
    codigo: p.codigo,
    nome: p.nome,
    secretaria: rotuloSecretaria(p.secretaria_sigla, p.secretaria_nome),
    extra,
  });

  const porFaseLista = (fase: string) =>
    projetos.filter((p) => p.fase === fase).map((p) => cartao(p, ROTULO_FASE[fase] ?? fase));

  const drillAtivos = projetos.map((p) => cartao(p, ROTULO_FASE[p.fase ?? ''] ?? p.fase ?? undefined));
  const drillPlanejamento = porFaseLista('planejamento');
  const drillLicitacao = porFaseLista('licitacao');
  const drillExecucao = porFaseLista('execucao');
  const drillConcluidos = porFaseLista('concluido');
  const drillAtrasados = projetos
    .filter((p) => (p.dias_atraso ?? 0) > 0)
    .map((p) => cartao(p, `${p.dias_atraso} dia(s) de atraso`));
  const drillRiscoAlto = projetos.filter((p) => p.risco === 'alto').map((p) => cartao(p, 'Risco alto'));
  const drillSemAtualizacao = projetos
    .filter((p) => diasDesde(p.ultima_atualizacao) >= 30)
    .map((p) => cartao(p, `Sem atualização há ${diasDesde(p.ultima_atualizacao)} dias`));

  const dadosFase = porFase.map((d) => ({
    fase: d.fase ?? 'cancelado',
    total: Number(d.total ?? 0),
  }));

  const dadosSecretaria = porSecretaria.map((d) => ({
    secretaria: d.secretaria ?? '—',
    sigla: d.sigla ?? '—',
    total: Number(d.total ?? 0),
    planejamento: Number(d.planejamento ?? 0),
    licitacao: Number(d.licitacao ?? 0),
    execucao: Number(d.execucao ?? 0),
    concluido: Number(d.concluido ?? 0),
  }));

  const dadosRisco = porRisco.map((d) => ({
    risco: d.risco ?? 'nenhum',
    total: Number(d.total ?? 0),
  }));

  const dadosBairro = porBairro.map((d) => ({
    bairro: d.bairro ?? '—',
    total: Number(d.total ?? 0),
  }));

  const dadosEvolucao = evolucao.map((d) => ({
    competencia: d.competencia ?? '',
    projetos_criados: Number(d.projetos_criados ?? 0),
    submissoes_enviadas: Number(d.submissoes_enviadas ?? 0),
  }));

  const dadosRanking = rankingSecretarias.map((d) => ({
    sigla: d.sigla ?? '—',
    nome: d.nome ?? '—',
    valor_total: Number(d.valor_total ?? 0),
    media_execucao: Number(d.media_execucao ?? 0),
  }));

  return (
    <>
      <CabecalhoPagina
        titulo="Dashboard"
        descricao={
          ehAdmin
            ? 'Visão consolidada dos projetos e obras da Secretaria Municipal de Grandes Obras.'
            : 'Visão consolidada dos projetos e obras da sua secretaria.'
        }
        acoes={
          <Button variant="outline" render={<Link href={hrefProjetos} />}>
            Ver projetos
          </Button>
        }
      />

      {/* Visão geral */}
      <SecaoTitulo>Visão geral</SecaoTitulo>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <CartaoMetrica
          rotulo="Formulários enviados"
          valor={formatarNumero(r?.total_submissoes ?? 0)}
          icone={ClipboardList}
          tom="info"
          detalhe={`${formatarNumero(r?.total_rascunhos ?? 0)} em rascunho`}
        />
        <CartaoProjetos
          rotulo="Projetos ativos"
          valor={formatarNumero(projetos.length)}
          icone={<FolderKanban className="size-4" />}
          projetos={drillAtivos}
          vazio="Nenhum projeto ativo cadastrado."
          baseHref={hrefProjetos}
        />
        {ehAdmin && (
          <>
            <CartaoMetrica
              rotulo="Secretarias envolvidas"
              valor={formatarNumero(r?.total_secretarias_ativas ?? 0)}
              icone={Landmark}
            />
            <CartaoMetrica
              rotulo="Empresas contratadas"
              valor={formatarNumero(r?.total_empresas_ativas ?? 0)}
              icone={Building2}
            />
          </>
        )}
      </div>

      {/* Projetos por fase */}
      <SecaoTitulo>Projetos por fase</SecaoTitulo>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <CartaoProjetos
          rotulo="Em planejamento"
          valor={formatarNumero(drillPlanejamento.length)}
          icone={<ClipboardList className="size-4" />}
          tom="info"
          projetos={drillPlanejamento}
          vazio="Nenhum projeto em planejamento."
          baseHref={hrefProjetos}
        />
        <CartaoProjetos
          rotulo="Em licitação"
          valor={formatarNumero(drillLicitacao.length)}
          icone={<Gavel className="size-4" />}
          tom="neutro"
          projetos={drillLicitacao}
          vazio="Nenhum projeto em licitação."
          baseHref={hrefProjetos}
        />
        <CartaoProjetos
          rotulo="Em execução"
          valor={formatarNumero(drillExecucao.length)}
          icone={<HardHat className="size-4" />}
          tom="atencao"
          projetos={drillExecucao}
          vazio="Nenhuma obra em execução."
          baseHref={hrefProjetos}
        />
        <CartaoProjetos
          rotulo="Concluídos"
          valor={formatarNumero(drillConcluidos.length)}
          icone={<CheckCircle2 className="size-4" />}
          tom="positivo"
          projetos={drillConcluidos}
          vazio="Nenhum projeto concluído."
          baseHref={hrefProjetos}
        />
      </div>

      {/* Alertas e qualidade */}
      <SecaoTitulo>Alertas e qualidade</SecaoTitulo>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <CartaoProjetos
          rotulo="Projetos atrasados"
          valor={formatarNumero(drillAtrasados.length)}
          icone={<CalendarClock className="size-4" />}
          tom="critico"
          projetos={drillAtrasados}
          vazio="Não há projetos atrasados."
          baseHref={hrefProjetos}
        />
        <CartaoProjetos
          rotulo="Risco alto"
          valor={formatarNumero(drillRiscoAlto.length)}
          icone={<AlertTriangle className="size-4" />}
          tom="critico"
          projetos={drillRiscoAlto}
          vazio="Nenhum projeto com risco alto."
          baseHref={hrefProjetos}
        />
        <CartaoProjetos
          rotulo="Sem atualização"
          valor={formatarNumero(drillSemAtualizacao.length)}
          icone={<Clock className="size-4" />}
          tom="atencao"
          detalhe="Há mais de 30 dias"
          projetos={drillSemAtualizacao}
          vazio="Todos os projetos foram atualizados recentemente."
          baseHref={hrefProjetos}
        />
        <CartaoMetrica
          rotulo="Preenchimento médio"
          valor={formatarPercentual(r?.media_preenchimento ?? 0)}
          icone={Percent}
          tom="neutro"
        />
      </div>

      {/* Financeiro + execução */}
      <SecaoTitulo>Financeiro e execução</SecaoTitulo>
      <div className="grid gap-3 lg:grid-cols-3">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium">Valores do portfólio</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {[
              { rotulo: 'Estimado', valor: r?.valor_total_estimado },
              { rotulo: 'Contratado', valor: r?.valor_total_contratado },
              { rotulo: 'Executado', valor: r?.valor_total_executado },
            ].map((linha) => (
              <div key={linha.rotulo} className="flex items-baseline justify-between">
                <span className="text-muted-foreground text-xs">{linha.rotulo}</span>
                <span className="font-semibold tabular-nums">{formatarMoedaCompacta(linha.valor ?? 0)}</span>
              </div>
            ))}
          </CardContent>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-1.5 text-sm font-medium">
              <TrendingUp className="size-4" />
              Execução média das obras
            </CardTitle>
          </CardHeader>
          <CardContent className="grid gap-5 sm:grid-cols-2">
            <div>
              <div className="mb-1.5 flex items-baseline justify-between">
                <span className="text-muted-foreground text-xs">Física</span>
                <span className="text-sm font-semibold tabular-nums">
                  {formatarPercentual(r?.media_execucao_fisica ?? 0)}
                </span>
              </div>
              <Progress value={Number(r?.media_execucao_fisica ?? 0)} className="h-2" />
            </div>

            <div>
              <div className="mb-1.5 flex items-baseline justify-between">
                <span className="text-muted-foreground text-xs">Financeira</span>
                <span className="text-sm font-semibold tabular-nums">
                  {formatarPercentual(r?.media_execucao_financeira ?? 0)}
                </span>
              </div>
              <Progress value={Number(r?.media_execucao_financeira ?? 0)} className="h-2" />
            </div>

            <p className="text-muted-foreground text-xs sm:col-span-2">
              Média entre as obras na fase de execução. Uma execução financeira muito acima da física
              costuma indicar medição adiantada.
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Gráficos */}
      <SecaoTitulo>Análises</SecaoTitulo>
      <div className="grid gap-3 lg:grid-cols-2">
        <GraficoEvolucao dados={dadosEvolucao} />
        <GraficoPorFase dados={dadosFase} />
        {ehAdmin && <GraficoPorSecretaria dados={dadosSecretaria} />}
        {ehAdmin && <GraficoRankingSecretarias dados={dadosRanking} />}
        <GraficoPorBairro dados={dadosBairro} />
        <GraficoPorRisco dados={dadosRisco} />
      </div>

      {/* Ranking de empresas */}
      {rankingEmpresas.length > 0 && (
        <Card className="mt-3">
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-medium">Ranking de empresas</CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="divide-border divide-y">
              {rankingEmpresas.map((e, i) => (
                <li key={e.id} className="flex items-center gap-3 py-2.5">
                  <span className="text-muted-foreground w-5 text-xs tabular-nums">{i + 1}</span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{e.razao_social}</p>
                    <p className="text-muted-foreground text-xs">
                      {formatarNumero(e.total_obras)} obra(s) · {formatarPercentual(e.media_execucao)} executado
                    </p>
                  </div>
                  <span className="text-sm font-semibold tabular-nums">
                    {formatarMoedaCompacta(e.valor_total ?? 0)}
                  </span>
                  {(e.obras_atrasadas ?? 0) > 0 && (
                    <span className="text-xs text-red-500">{e.obras_atrasadas} atrasada(s)</span>
                  )}
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}

      {/* Mapa */}
      <div className="mt-3">
        <div className="mb-2 flex items-center justify-between">
          <h2 className="text-sm font-medium">Distribuição geográfica</h2>
          {ehAdmin && (
            <Button variant="ghost" size="sm" render={<Link href="/admin/mapa" />}>
              Abrir mapa completo
            </Button>
          )}
        </div>
        <MapaProjetosLazy projetos={mapa} altura={420} baseProjeto={hrefProjetos} />
      </div>
    </>
  );
}
