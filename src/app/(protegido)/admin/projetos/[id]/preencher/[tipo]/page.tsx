import { notFound } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';

import { FormularioDinamico } from '@/components/formularios/formulario-dinamico';
import { Button } from '@/components/ui/button';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { comUsuario } from '@/lib/db';
import { exigirAdmin } from '@/lib/auth';
import { todosOsCampos, type SchemaFormulario, type ValoresFormulario } from '@/lib/formularios/tipos';

export const metadata = { title: 'Preencher formulário' };

const ORDEM_FASES = ['planejamento', 'licitacao', 'execucao'] as const;
const ROTULO_FASE: Record<string, string> = {
  planejamento: 'Planejamento',
  licitacao: 'Licitação',
  execucao: 'Execução',
};

// Um id fora do formato uuid faria a query falhar; para a URL inventada a
// resposta correta é 404 (o comportamento que o PostgREST tinha).
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Props = { params: Promise<{ id: string; tipo: string }> };

type Projeto = { id: string; codigo: string; nome: string; fase: string; secretaria_id: string | null };
type VersaoEmbutida = { id: string; versao: number; schema_snapshot: unknown; status: string };
type LinhaForm = { id: string; nome: string; form_versions: VersaoEmbutida[] };

export default async function PaginaPreencherFase({ params }: Props) {
  const { id, tipo } = await params;
  const perfil = await exigirAdmin();

  if (tipo !== 'atualizar' && tipo !== 'proxima') notFound();
  if (!UUID_RE.test(id)) notFound();

  const dados = await comUsuario(perfil.id, async (db) => {
    const projeto = await db.uma<Projeto>(
      'select id, codigo, nome, fase, secretaria_id from public.projetos where id = $1',
      [id],
    );
    if (!projeto) return null;

    const indiceAtual = ORDEM_FASES.indexOf(projeto.fase as (typeof ORDEM_FASES)[number]);
    const faseAlvo =
      tipo === 'atualizar' ? ORDEM_FASES[indiceAtual] : ORDEM_FASES[indiceAtual + 1];

    let form: LinhaForm | null = null;
    let prefill: ValoresFormulario | null = null;

    if (indiceAtual >= 0 && faseAlvo) {
      // Formulário publicado da fase-alvo (as versões vêm embutidas como lista).
      form = await db.uma<LinhaForm>(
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

      // Pré-preenchimento: Informações Gerais da última submissão do projeto.
      const publicada = form?.form_versions.find((v) => v.status === 'publicada');
      if (publicada?.schema_snapshot) {
        prefill = await db.valor<ValoresFormulario>(
          'select public.prefill_informacoes_gerais($1)',
          [id],
        );
      }
    }

    return { projeto, indiceAtual, faseAlvo, form, prefill };
  });

  if (!dados) notFound();

  const { projeto, indiceAtual, faseAlvo, form, prefill } = dados;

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

  const versao = form?.form_versions.find((v) => v.status === 'publicada');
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

  const iniciais = { ...prefill } as ValoresFormulario;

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
