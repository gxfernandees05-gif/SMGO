import { notFound } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft, CalendarClock } from 'lucide-react';

import { FormularioGuiado } from '@/components/formularios/formulario-guiado';
import { Button } from '@/components/ui/button';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { criarClienteServidor } from '@/lib/supabase/server';
import { exigirUsuario } from '@/lib/auth';
import { todosOsCampos, type SchemaFormulario, type ValoresFormulario } from '@/lib/formularios/tipos';

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props) {
  const { slug } = await params;
  const supabase = await criarClienteServidor();
  const { data } = await supabase.from('forms').select('nome').eq('slug', slug).single();
  return { title: data?.nome ?? 'Formulário' };
}

const voltar = (
  <Button variant="ghost" size="sm" className="-ml-2 mb-4" render={<Link href="/formularios" />}>
    <ArrowLeft className="mr-1.5 size-4" />
    Preenchimento
  </Button>
);

export default async function PaginaPreencherFormulario({ params }: Props) {
  const { slug } = await params;
  const perfil = await exigirUsuario();
  const supabase = await criarClienteServidor();

  const { data: form } = await supabase
    .from('forms')
    .select('id, nome, slug')
    .eq('slug', slug)
    .eq('ativo', true)
    .single();

  if (!form) notFound();

  // A coleta precisa estar aberta para preencher.
  const { data: aberta } = await supabase.rpc('coleta_aberta', { p_form_id: form.id });
  if (!aberta) {
    return (
      <div className="mx-auto max-w-2xl">
        {voltar}
        <Alert>
          <CalendarClock className="size-4" />
          <AlertDescription>
            Não há coleta aberta para este formulário no momento. Você poderá preenchê-lo quando uma
            coleta for aberta.
          </AlertDescription>
        </Alert>
      </div>
    );
  }

  const { data: versao } = await supabase
    .from('form_versions')
    .select('id, versao, schema_snapshot')
    .eq('form_id', form.id)
    .eq('status', 'publicada')
    .single();

  if (!versao?.schema_snapshot) notFound();

  const { data: rascunho } = await supabase
    .from('submissions')
    .select('id, dados')
    .eq('created_by', perfil.id)
    .eq('form_version_id', versao.id)
    .eq('status', 'rascunho')
    .maybeSingle();

  const schema = versao.schema_snapshot as unknown as SchemaFormulario;

  // Pré-seleciona a secretaria do usuário no campo de identificação.
  const iniciais = { ...((rascunho?.dados ?? {}) as ValoresFormulario) };
  const campoSec = todosOsCampos(schema).find((c) => c.config.fonte === 'secretarias');

  // Usuário de secretaria: o campo fica travado na própria secretaria.
  let secretariaTravada: { id: string; rotulo: string } | null = null;
  if (perfil.role !== 'admin' && perfil.secretaria_id) {
    const { data: sec } = await supabase
      .from('secretarias')
      .select('sigla, nome')
      .eq('id', perfil.secretaria_id)
      .maybeSingle();
    if (sec) secretariaTravada = { id: perfil.secretaria_id, rotulo: `${sec.sigla} — ${sec.nome}` };
    if (campoSec) iniciais[campoSec.chave] = perfil.secretaria_id;
  } else if (!rascunho && perfil.secretaria_id && campoSec) {
    iniciais[campoSec.chave] = perfil.secretaria_id;
  }

  return (
    <div>
      {voltar}
      <FormularioGuiado
        formId={form.id}
        formVersionId={versao.id}
        formNome={form.nome}
        schema={schema}
        submissionId={rascunho?.id}
        dadosIniciais={iniciais}
        secretariaTravada={secretariaTravada}
        redirecionarPara="/formularios"
      />
    </div>
  );
}
