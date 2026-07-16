import { notFound } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft, CalendarClock } from 'lucide-react';

import { AberturaPreenchimento } from '@/components/formularios/abertura-preenchimento';
import { Button } from '@/components/ui/button';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { comUsuario } from '@/lib/db';
import { exigirUsuario } from '@/lib/auth';
import { todosOsCampos, type SchemaFormulario, type ValoresFormulario } from '@/lib/formularios/tipos';

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props) {
  const { slug } = await params;
  const perfil = await exigirUsuario();
  const nome = await comUsuario(perfil.id, (db) =>
    db.valor<string>('select nome from public.forms where slug = $1', [slug]),
  );
  return { title: nome ?? 'Formulário' };
}

const voltar = (
  <Button variant="ghost" size="sm" className="-ml-2 mb-4" render={<Link href="/formularios" />}>
    <ArrowLeft className="mr-1.5 size-4" />
    Preenchimento
  </Button>
);

type Resultado =
  | { situacao: 'nao-encontrado' }
  | { situacao: 'fechada' }
  | {
      situacao: 'ok';
      form: { id: string; nome: string; slug: string };
      versao: { id: string; versao: number; schema_snapshot: unknown };
      rascunho: { id: string; dados: unknown } | null;
      secretariaTravada: { id: string; rotulo: string } | null;
    };

export default async function PaginaPreencherFormulario({ params }: Props) {
  const { slug } = await params;
  const perfil = await exigirUsuario();

  const resultado = await comUsuario(perfil.id, async (db): Promise<Resultado> => {
    const form = await db.uma<{ id: string; nome: string; slug: string }>(
      'select id, nome, slug from public.forms where slug = $1 and ativo',
      [slug],
    );
    if (!form) return { situacao: 'nao-encontrado' };

    // A coleta precisa estar aberta para preencher.
    const aberta = await db.valor<boolean>('select public.coleta_aberta($1)', [form.id]);
    if (!aberta) return { situacao: 'fechada' };

    const versao = await db.uma<{ id: string; versao: number; schema_snapshot: unknown }>(
      "select id, versao, schema_snapshot from public.form_versions where form_id = $1 and status = 'publicada'",
      [form.id],
    );
    if (!versao?.schema_snapshot) return { situacao: 'nao-encontrado' };

    const rascunho = await db.uma<{ id: string; dados: unknown }>(
      "select id, dados from public.submissions where created_by = $1 and form_version_id = $2 and status = 'rascunho'",
      [perfil.id, versao.id],
    );

    // Usuário de secretaria: o campo fica travado na própria secretaria.
    let secretariaTravada: { id: string; rotulo: string } | null = null;
    if (perfil.role !== 'admin' && perfil.secretaria_id) {
      const sec = await db.uma<{ sigla: string; nome: string }>(
        'select sigla, nome from public.secretarias where id = $1',
        [perfil.secretaria_id],
      );
      if (sec) secretariaTravada = { id: perfil.secretaria_id, rotulo: `${sec.sigla} — ${sec.nome}` };
    }

    return { situacao: 'ok', form, versao, rascunho, secretariaTravada };
  });

  if (resultado.situacao === 'nao-encontrado') notFound();

  if (resultado.situacao === 'fechada') {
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

  const { form, versao, rascunho, secretariaTravada } = resultado;

  const schema = versao.schema_snapshot as SchemaFormulario;
  const campoSec = todosOsCampos(schema).find((c) => c.config.fonte === 'secretarias');

  // Valores para um preenchimento novo (sem rascunho): pré-seleciona a secretaria.
  const iniciaisFresh: ValoresFormulario = {};
  if (campoSec && perfil.secretaria_id) iniciaisFresh[campoSec.chave] = perfil.secretaria_id;

  return (
    <div>
      {voltar}
      <AberturaPreenchimento
        rascunho={rascunho ? { id: rascunho.id, dados: (rascunho.dados ?? {}) as ValoresFormulario } : null}
        iniciaisFresh={iniciaisFresh}
        formId={form.id}
        formVersionId={versao.id}
        formNome={form.nome}
        schema={schema}
        secretariaTravada={secretariaTravada}
        redirecionarPara="/formularios"
      />
    </div>
  );
}
