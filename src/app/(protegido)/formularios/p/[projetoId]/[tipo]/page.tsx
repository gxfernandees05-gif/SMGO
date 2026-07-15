import { notFound } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft, CalendarClock } from 'lucide-react';

import { AberturaPreenchimento } from '@/components/formularios/abertura-preenchimento';
import { Button } from '@/components/ui/button';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { criarClienteServidor } from '@/lib/supabase/server';
import { exigirUsuario } from '@/lib/auth';
import { todosOsCampos, type SchemaFormulario, type ValoresFormulario } from '@/lib/formularios/tipos';

export const metadata = { title: 'Preencher' };

const ORDEM_FASES = ['planejamento', 'licitacao', 'execucao'] as const;
const ROTULO_FASE: Record<string, string> = {
  planejamento: 'Planejamento',
  licitacao: 'Licitação',
  execucao: 'Execução',
};

type Props = { params: Promise<{ projetoId: string; tipo: string }> };

export default async function PaginaPreencherProjeto({ params }: Props) {
  const { projetoId, tipo } = await params;
  const perfil = await exigirUsuario();

  if (tipo !== 'atualizar' && tipo !== 'proxima') notFound();

  const supabase = await criarClienteServidor();

  // RLS: o usuário só lê projetos da própria secretaria.
  const { data: projeto } = await supabase
    .from('projetos')
    .select('id, codigo, nome, fase, secretaria_id')
    .eq('id', projetoId)
    .single();

  if (!projeto) notFound();

  const idx = ORDEM_FASES.indexOf(projeto.fase as (typeof ORDEM_FASES)[number]);
  const faseAlvo = tipo === 'atualizar' ? ORDEM_FASES[idx] : ORDEM_FASES[idx + 1];

  const voltar = (
    <Button variant="ghost" size="sm" className="-ml-2 mb-4" render={<Link href="/formularios" />}>
      <ArrowLeft className="mr-1.5 size-4" />
      Preenchimento
    </Button>
  );

  if (idx < 0 || !faseAlvo) {
    return (
      <div className="mx-auto max-w-2xl">
        {voltar}
        <Alert>
          <AlertDescription>Este projeto não tem uma fase para preencher agora.</AlertDescription>
        </Alert>
      </div>
    );
  }

  const { data: form } = await supabase
    .from('forms')
    .select('id, nome, form_versions(id, versao, schema_snapshot, status)')
    .eq('fase_alvo', faseAlvo)
    .eq('ativo', true)
    .maybeSingle();

  const versao = form?.form_versions?.find((v) => v.status === 'publicada');
  const schema = versao?.schema_snapshot as SchemaFormulario | undefined;

  if (!form || !versao || !schema) notFound();

  // A coleta da fase-alvo precisa estar aberta.
  const { data: aberta } = await supabase.rpc('coleta_aberta', { p_form_id: form.id });
  if (!aberta) {
    return (
      <div className="mx-auto max-w-2xl">
        {voltar}
        <Alert>
          <CalendarClock className="size-4" />
          <AlertDescription>
            A coleta para a fase de {ROTULO_FASE[faseAlvo]} não está aberta no momento.
          </AlertDescription>
        </Alert>
      </div>
    );
  }

  // Rascunho em andamento do usuário (a escolha continuar/excluir é do cliente).
  const { data: rascunho } = await supabase
    .from('submissions')
    .select('id, dados')
    .eq('created_by', perfil.id)
    .eq('form_version_id', versao.id)
    .eq('status', 'rascunho')
    .maybeSingle();

  // Valores para um preenchimento novo (sem rascunho).
  let iniciaisFresh: ValoresFormulario;
  if (tipo === 'atualizar') {
    // Atualizar: pré-preenche com o ÚLTIMO envio desta fase (todos os campos).
    const { data: ultima } = await supabase
      .from('submissions')
      .select('dados')
      .eq('projeto_id', projetoId)
      .eq('form_id', form.id)
      .neq('status', 'rascunho')
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (ultima?.dados) {
      iniciaisFresh = { ...(ultima.dados as ValoresFormulario) };
    } else {
      const { data: prefill } = await supabase.rpc('prefill_informacoes_gerais', { p_projeto_id: projetoId });
      iniciaisFresh = { ...(prefill as ValoresFormulario | null) } as ValoresFormulario;
    }
  } else {
    // Avançar de fase: só as Informações Gerais migram para o formulário novo.
    const { data: prefill } = await supabase.rpc('prefill_informacoes_gerais', { p_projeto_id: projetoId });
    iniciaisFresh = { ...(prefill as ValoresFormulario | null) } as ValoresFormulario;
  }

  const campoSec = todosOsCampos(schema).find((c) => c.config.fonte === 'secretarias');
  if (campoSec && projeto.secretaria_id) iniciaisFresh[campoSec.chave] = projeto.secretaria_id;

  // Usuário de secretaria: campo de secretaria travado na secretaria do projeto.
  let secretariaTravada: { id: string; rotulo: string } | null = null;
  if (perfil.role !== 'admin' && projeto.secretaria_id) {
    const { data: sec } = await supabase
      .from('secretarias')
      .select('sigla, nome')
      .eq('id', projeto.secretaria_id)
      .maybeSingle();
    if (sec) secretariaTravada = { id: projeto.secretaria_id, rotulo: `${sec.sigla} — ${sec.nome}` };
  }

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
