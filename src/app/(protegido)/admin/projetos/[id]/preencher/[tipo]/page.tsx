import { notFound } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';

import { FormularioDinamico } from '@/components/formularios/formulario-dinamico';
import { Button } from '@/components/ui/button';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { criarClienteServidor } from '@/lib/supabase/server';
import { exigirAdmin } from '@/lib/auth';
import { todosOsCampos, type SchemaFormulario, type ValoresFormulario } from '@/lib/formularios/tipos';

export const metadata = { title: 'Preencher formulário' };

const ORDEM_FASES = ['planejamento', 'licitacao', 'execucao'] as const;
const ROTULO_FASE: Record<string, string> = {
  planejamento: 'Planejamento',
  licitacao: 'Licitação',
  execucao: 'Execução',
};

type Props = { params: Promise<{ id: string; tipo: string }> };

export default async function PaginaPreencherFase({ params }: Props) {
  const { id, tipo } = await params;
  await exigirAdmin();

  if (tipo !== 'atualizar' && tipo !== 'proxima') notFound();

  const supabase = await criarClienteServidor();

  const { data: projeto } = await supabase
    .from('projetos')
    .select('id, codigo, nome, fase, secretaria_id')
    .eq('id', id)
    .single();

  if (!projeto) notFound();

  const indiceAtual = ORDEM_FASES.indexOf(projeto.fase as (typeof ORDEM_FASES)[number]);
  const faseAlvo =
    tipo === 'atualizar' ? ORDEM_FASES[indiceAtual] : ORDEM_FASES[indiceAtual + 1];

  const voltar = (
    <Button variant="ghost" size="sm" className="-ml-2 mb-3" render={<Link href={`/admin/projetos/${id}`} />}>
      <ArrowLeft className="mr-1.5 size-4" />
      {projeto.codigo}
    </Button>
  );

  if (indiceAtual < 0 || !faseAlvo) {
    return (
      <>
        {voltar}
        <Alert>
          <AlertDescription>
            Este projeto está em uma fase que não possui formulário a preencher (ou já está na última
            etapa).
          </AlertDescription>
        </Alert>
      </>
    );
  }

  // Formulário publicado da fase-alvo.
  const { data: form } = await supabase
    .from('forms')
    .select('id, nome, form_versions(id, versao, schema_snapshot, status)')
    .eq('fase_alvo', faseAlvo)
    .eq('ativo', true)
    .maybeSingle();

  const versao = form?.form_versions?.find((v) => v.status === 'publicada');
  const schema = versao?.schema_snapshot as SchemaFormulario | undefined;

  if (!form || !versao || !schema) {
    return (
      <>
        {voltar}
        <Alert>
          <AlertDescription>Não há formulário publicado para a fase de {ROTULO_FASE[faseAlvo]}.</AlertDescription>
        </Alert>
      </>
    );
  }

  // Pré-preenchimento: Informações Gerais da última submissão do projeto.
  const { data: prefill } = await supabase.rpc('prefill_informacoes_gerais', { p_projeto_id: id });
  const iniciais = { ...(prefill as ValoresFormulario | null) } as ValoresFormulario;

  // Também pré-seleciona a secretaria do projeto no campo de identificação.
  const campoSecretaria = todosOsCampos(schema).find((c) => c.config.fonte === 'secretarias');
  if (campoSecretaria && projeto.secretaria_id) {
    iniciais[campoSecretaria.chave] = projeto.secretaria_id;
  }

  return (
    <>
      {voltar}

      <Alert className="mb-4">
        <AlertDescription>
          {tipo === 'atualizar' ? 'Atualizando' : 'Avançando'} o projeto{' '}
          <strong>{projeto.nome}</strong> ({projeto.codigo}) — fase de{' '}
          <strong>{ROTULO_FASE[faseAlvo]}</strong>. As Informações Gerais já vêm preenchidas.
        </AlertDescription>
      </Alert>

      <FormularioDinamico
        formId={form.id}
        formVersionId={versao.id}
        formNome={form.nome}
        versao={versao.versao}
        schema={schema}
        dadosIniciais={iniciais}
        projetoId={projeto.id}
        redirecionarPara={`/admin/projetos/${projeto.id}`}
      />
    </>
  );
}
