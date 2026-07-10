import { notFound } from 'next/navigation';

import { FormularioDinamico } from '@/components/formularios/formulario-dinamico';
import { criarClienteServidor } from '@/lib/supabase/server';
import { exigirUsuario } from '@/lib/auth';
import type { SchemaFormulario, ValoresFormulario } from '@/lib/formularios/tipos';

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props) {
  const { slug } = await params;
  const supabase = await criarClienteServidor();
  const { data } = await supabase.from('forms').select('nome').eq('slug', slug).single();

  return { title: data?.nome ?? 'Formulário' };
}

export default async function PaginaPreencherFormulario({ params }: Props) {
  const { slug } = await params;
  const perfil = await exigirUsuario();
  const supabase = await criarClienteServidor();

  const { data: form } = await supabase
    .from('forms')
    .select('id, nome, slug, ativo')
    .eq('slug', slug)
    .eq('ativo', true)
    .single();

  if (!form) notFound();

  const { data: versao } = await supabase
    .from('form_versions')
    .select('id, versao, schema_snapshot')
    .eq('form_id', form.id)
    .eq('status', 'publicada')
    .single();

  if (!versao?.schema_snapshot) notFound();

  // Retoma o rascunho aberto, se houver. O índice parcial
  // submissions_um_rascunho_por_usuario_versao garante que exista no máximo um.
  const { data: rascunho } = await supabase
    .from('submissions')
    .select('id, protocolo, dados')
    .eq('created_by', perfil.id)
    .eq('form_version_id', versao.id)
    .eq('status', 'rascunho')
    .maybeSingle();

  return (
    <div className="mx-auto max-w-4xl">
      <FormularioDinamico
        formId={form.id}
        formVersionId={versao.id}
        formNome={form.nome}
        versao={versao.versao}
        schema={versao.schema_snapshot as unknown as SchemaFormulario}
        submissionId={rascunho?.id}
        protocolo={rascunho?.protocolo}
        dadosIniciais={(rascunho?.dados ?? {}) as ValoresFormulario}
      />
    </div>
  );
}
