import { notFound } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft, CalendarClock } from 'lucide-react';

import { AberturaPreenchimento } from '@/components/formularios/abertura-preenchimento';
import { Button } from '@/components/ui/button';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { comUsuario } from '@/lib/db';
import { exigirUsuario } from '@/lib/auth';
import { todosOsCampos, type SchemaFormulario, type ValoresFormulario } from '@/lib/formularios/tipos';

export const metadata = { title: 'Preencher' };

const ORDEM_FASES = ['planejamento', 'licitacao', 'execucao'] as const;
const ROTULO_FASE: Record<string, string> = {
  planejamento: 'Planejamento',
  licitacao: 'Licitação',
  execucao: 'Execução',
};

// Um id fora do formato uuid faria a query falhar; para a URL inventada a
// resposta correta é 404 (o comportamento que o PostgREST tinha).
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Props = { params: Promise<{ projetoId: string; tipo: string }> };

type Projeto = { id: string; codigo: string; nome: string; fase: string; secretaria_id: string | null };
type VersaoEmbutida = { id: string; versao: number; schema_snapshot: unknown; status: string };
type FaseAlvo = (typeof ORDEM_FASES)[number];

type Resultado =
  | { situacao: 'nao-encontrado' }
  | { situacao: 'sem-fase' }
  | { situacao: 'fechada'; faseAlvo: FaseAlvo }
  | {
      situacao: 'ok';
      projeto: Projeto;
      faseAlvo: FaseAlvo;
      form: { id: string; nome: string };
      versao: VersaoEmbutida;
      schema: SchemaFormulario;
      rascunho: { id: string; dados: unknown } | null;
      iniciaisFresh: ValoresFormulario;
      secretariaTravada: { id: string; rotulo: string } | null;
    };

export default async function PaginaPreencherProjeto({ params }: Props) {
  const { projetoId, tipo } = await params;
  const perfil = await exigirUsuario();

  if (tipo !== 'atualizar' && tipo !== 'proxima') notFound();
  if (!UUID_RE.test(projetoId)) notFound();

  const resultado = await comUsuario(perfil.id, async (db): Promise<Resultado> => {
    // RLS: o usuário só lê projetos da própria secretaria.
    const projeto = await db.uma<Projeto>(
      'select id, codigo, nome, fase, secretaria_id from public.projetos where id = $1',
      [projetoId],
    );
    if (!projeto) return { situacao: 'nao-encontrado' };

    const idx = ORDEM_FASES.indexOf(projeto.fase as FaseAlvo);
    const faseAlvo = tipo === 'atualizar' ? ORDEM_FASES[idx] : ORDEM_FASES[idx + 1];
    if (idx < 0 || !faseAlvo) return { situacao: 'sem-fase' };

    const form = await db.uma<{ id: string; nome: string; form_versions: VersaoEmbutida[] }>(
      `select f.id, f.nome,
              coalesce(
                (select json_agg(json_build_object(
                          'id', v.id, 'versao', v.versao,
                          'schema_snapshot', v.schema_snapshot, 'status', v.status))
                   from public.form_versions v
                  where v.form_id = f.id),
                '[]'::json
              ) as form_versions
         from public.forms f
        where f.fase_alvo = $1 and f.ativo
        limit 1`,
      [faseAlvo],
    );

    const versao = form?.form_versions.find((v) => v.status === 'publicada');
    const schema = versao?.schema_snapshot as SchemaFormulario | undefined;

    if (!form || !versao || !schema) return { situacao: 'nao-encontrado' };

    // A coleta da fase-alvo precisa estar aberta.
    const aberta = await db.valor<boolean>('select public.coleta_aberta($1)', [form.id]);
    if (!aberta) return { situacao: 'fechada', faseAlvo };

    // Rascunho em andamento do usuário (a escolha continuar/excluir é do cliente).
    const rascunho = await db.uma<{ id: string; dados: unknown }>(
      "select id, dados from public.submissions where created_by = $1 and form_version_id = $2 and status = 'rascunho'",
      [perfil.id, versao.id],
    );

    // Valores para um preenchimento novo (sem rascunho).
    let iniciaisFresh: ValoresFormulario;
    if (tipo === 'atualizar') {
      // Atualizar: pré-preenche com o ÚLTIMO envio desta fase (todos os campos).
      const ultima = await db.uma<{ dados: unknown }>(
        `select dados from public.submissions
          where projeto_id = $1 and form_id = $2 and status <> 'rascunho'
          order by created_at desc
          limit 1`,
        [projetoId, form.id],
      );

      if (ultima?.dados) {
        iniciaisFresh = { ...(ultima.dados as ValoresFormulario) };
      } else {
        const prefill = await db.valor<ValoresFormulario>(
          'select public.prefill_informacoes_gerais($1)',
          [projetoId],
        );
        iniciaisFresh = { ...prefill };
      }
    } else {
      // Avançar de fase: só as Informações Gerais migram para o formulário novo.
      const prefill = await db.valor<ValoresFormulario>(
        'select public.prefill_informacoes_gerais($1)',
        [projetoId],
      );
      iniciaisFresh = { ...prefill };
    }

    const campoSec = todosOsCampos(schema).find((c) => c.config.fonte === 'secretarias');
    if (campoSec && projeto.secretaria_id) iniciaisFresh[campoSec.chave] = projeto.secretaria_id;

    // Usuário de secretaria: campo de secretaria travado na secretaria do projeto.
    let secretariaTravada: { id: string; rotulo: string } | null = null;
    if (perfil.role !== 'admin' && projeto.secretaria_id) {
      const sec = await db.uma<{ sigla: string; nome: string }>(
        'select sigla, nome from public.secretarias where id = $1',
        [projeto.secretaria_id],
      );
      if (sec) secretariaTravada = { id: projeto.secretaria_id, rotulo: `${sec.sigla} — ${sec.nome}` };
    }

    return {
      situacao: 'ok',
      projeto,
      faseAlvo,
      form: { id: form.id, nome: form.nome },
      versao,
      schema,
      rascunho,
      iniciaisFresh,
      secretariaTravada,
    };
  });

  if (resultado.situacao === 'nao-encontrado') notFound();

  const voltar = (
    <Button variant="ghost" size="sm" className="-ml-2 mb-4" render={<Link href="/formularios" />}>
      <ArrowLeft className="mr-1.5 size-4" />
      Preenchimento
    </Button>
  );

  if (resultado.situacao === 'sem-fase') {
    return (
      <div className="mx-auto max-w-2xl">
        {voltar}
        <Alert>
          <AlertDescription>Este projeto não tem uma fase para preencher agora.</AlertDescription>
        </Alert>
      </div>
    );
  }

  if (resultado.situacao === 'fechada') {
    return (
      <div className="mx-auto max-w-2xl">
        {voltar}
        <Alert>
          <CalendarClock className="size-4" />
          <AlertDescription>
            A coleta para a fase de {ROTULO_FASE[resultado.faseAlvo]} não está aberta no momento.
          </AlertDescription>
        </Alert>
      </div>
    );
  }

  const { projeto, faseAlvo, form, versao, schema, rascunho, iniciaisFresh, secretariaTravada } =
    resultado;

  return (
    <div>
      {voltar}
      <Alert className="mx-auto mb-5 max-w-3xl">
        <AlertDescription>
          {tipo === 'atualizar' ? 'Atualizando' : 'Avançando'} o projeto <strong>{projeto.nome}</strong>{' '}
          ({projeto.codigo}) — fase de <strong>{ROTULO_FASE[faseAlvo]}</strong>.{' '}
          {tipo === 'atualizar'
            ? 'As informações do último envio já vêm preenchidas — ajuste apenas o que mudou.'
            : 'As Informações Gerais já vêm preenchidas.'}
        </AlertDescription>
      </Alert>
      <AberturaPreenchimento
        rascunho={rascunho ? { id: rascunho.id, dados: (rascunho.dados ?? {}) as ValoresFormulario } : null}
        iniciaisFresh={iniciaisFresh}
        formId={form.id}
        formVersionId={versao.id}
        formNome={form.nome}
        schema={schema}
        projetoId={projeto.id}
        secretariaTravada={secretariaTravada}
        redirecionarPara="/formularios"
      />
    </div>
  );
}
