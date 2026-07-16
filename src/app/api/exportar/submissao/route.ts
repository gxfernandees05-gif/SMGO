import { NextResponse, type NextRequest } from 'next/server';
import { exigirAdmin } from '@/lib/auth';
import { comUsuario } from '@/lib/db';
import { gerarPdfSubmissao } from '@/lib/exportacao/pdf-submissao';
import { formatarDataHora } from '@/lib/formatadores';
import type { SchemaFormulario, ValoresFormulario } from '@/lib/formularios/tipos';

const ROTULO_FASE: Record<string, string> = {
  planejamento: 'Planejamento',
  licitacao: 'Licitação',
  execucao: 'Execução',
  concluido: 'Concluído',
  paralisado: 'Paralisado',
};

const ROTULO_STATUS: Record<string, string> = {
  enviado: 'Enviado',
  em_analise: 'Em análise',
  aprovado: 'Aprovado',
  devolvido: 'Devolvido',
  rascunho: 'Rascunho',
};

/** Shape idêntico ao dos antigos embeds do PostgREST — o gerador de PDF consome estas chaves. */
type LinhaSubmissaoPdf = {
  protocolo: string;
  status: string;
  dados: ValoresFormulario | null;
  submitted_at: string | null;
  preenchido_por_nome: string | null;
  form_versions: { versao: number; schema_snapshot: SchemaFormulario | null } | null;
  forms: { nome: string; fase_alvo: string | null } | null;
  projetos: { codigo: string; nome: string } | null;
  secretarias: { nome: string; sigla: string } | null;
  profiles: { nome_completo: string | null } | null;
};

type Dados = {
  sub: LinhaSubmissaoPdf | null;
  bairros: { id: string; nome: string }[];
  empresas: { id: string; razao_social: string }[];
  secretarias: { id: string; nome: string; sigla: string }[];
};

/** PDF de uma submissão específica: /api/exportar/submissao?id=<uuid> */
export async function GET(req: NextRequest) {
  const perfil = await exigirAdmin();

  const id = req.nextUrl.searchParams.get('id');
  if (!id) return NextResponse.json({ erro: 'Informe o id da submissão.' }, { status: 400 });

  let dados: Dados;
  try {
    dados = await comUsuario(perfil.id, async (db): Promise<Dados> => {
      // Os antigos embeds do PostgREST viram LEFT JOIN + json_build_object com
      // as MESMAS chaves; embed ausente (join sem linha) precisa ser null
      // porque o código abaixo usa `?.`.
      const sub = await db.uma<LinhaSubmissaoPdf>(
        `select
           sub.protocolo,
           sub.status,
           sub.dados,
           sub.submitted_at,
           sub.preenchido_por_nome,
           case when fv.id is null then null
                else json_build_object('versao', fv.versao, 'schema_snapshot', fv.schema_snapshot) end
             as form_versions,
           case when f.id is null then null
                else json_build_object('nome', f.nome, 'fase_alvo', f.fase_alvo) end as forms,
           case when p.id is null then null
                else json_build_object('codigo', p.codigo, 'nome', p.nome) end as projetos,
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
      if (!sub) return { sub: null, bairros: [], empresas: [], secretarias: [] };

      // Mapas para resolver campos de fonte (bairro/empresa/secretaria) a nomes.
      // Sequencial de propósito: a transação usa uma única conexão.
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
  } catch {
    // id malformado (uuid inválido) etc.: para o chamador é o mesmo que não existir.
    dados = { sub: null, bairros: [], empresas: [], secretarias: [] };
  }

  const { sub } = dados;
  if (!sub) return NextResponse.json({ erro: 'Submissão não encontrada.' }, { status: 404 });

  const schema = sub.form_versions?.schema_snapshot ?? undefined;
  if (!schema) return NextResponse.json({ erro: 'Formulário sem estrutura.' }, { status: 422 });

  const mapas = {
    bairros: new Map(dados.bairros.map((b) => [b.id, b.nome])),
    empresas: new Map(dados.empresas.map((e) => [e.id, e.razao_social])),
    secretarias: new Map(dados.secretarias.map((s) => [s.id, `${s.sigla} — ${s.nome}`])),
  };

  const pdf = gerarPdfSubmissao(schema, sub.dados ?? {}, mapas, {
    formNome: sub.forms?.nome ?? 'Formulário',
    versao: sub.form_versions?.versao ?? 1,
    protocolo: sub.protocolo,
    status: ROTULO_STATUS[sub.status] ?? sub.status,
    projeto: sub.projetos ? { codigo: sub.projetos.codigo, nome: sub.projetos.nome } : null,
    secretariaNome: sub.secretarias ? `${sub.secretarias.sigla} — ${sub.secretarias.nome}` : null,
    faseRotulo: sub.forms?.fase_alvo ? (ROTULO_FASE[sub.forms.fase_alvo] ?? sub.forms.fase_alvo) : null,
    preenchidoPor: sub.profiles?.nome_completo ?? sub.preenchido_por_nome ?? null,
    dataEnvio: sub.submitted_at ? formatarDataHora(sub.submitted_at) : null,
  });

  await comUsuario(perfil.id, (db) =>
    db.exec("select public.registrar_auditoria('exportacao', 'submissions', $1, $2)", [
      id,
      `PDF da submissão ${sub.protocolo} gerado.`,
    ]),
  );

  return new NextResponse(pdf as unknown as BodyInit, {
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="${sub.protocolo}.pdf"`,
    },
  });
}
