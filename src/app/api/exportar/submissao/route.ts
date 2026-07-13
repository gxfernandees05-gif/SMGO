import { NextResponse, type NextRequest } from 'next/server';
import { exigirAdmin } from '@/lib/auth';
import { criarClienteServidor } from '@/lib/supabase/server';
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

/** PDF de uma submissão específica: /api/exportar/submissao?id=<uuid> */
export async function GET(req: NextRequest) {
  await exigirAdmin();

  const id = req.nextUrl.searchParams.get('id');
  if (!id) return NextResponse.json({ erro: 'Informe o id da submissão.' }, { status: 400 });

  const supabase = await criarClienteServidor();

  const { data: sub } = await supabase
    .from('submissions')
    .select(
      'protocolo, status, dados, submitted_at, preenchido_por_nome, form_versions(versao, schema_snapshot), forms(nome, fase_alvo), projetos(codigo, nome), secretarias(nome, sigla), profiles(nome_completo)',
    )
    .eq('id', id)
    .single();

  if (!sub) return NextResponse.json({ erro: 'Submissão não encontrada.' }, { status: 404 });

  const schema = sub.form_versions?.schema_snapshot as SchemaFormulario | undefined;
  if (!schema) return NextResponse.json({ erro: 'Formulário sem estrutura.' }, { status: 422 });

  // Mapas para resolver campos de fonte (bairro/empresa/secretaria) a nomes.
  const [bairros, empresas, secretarias] = await Promise.all([
    supabase.from('bairros').select('id, nome'),
    supabase.from('empresas').select('id, razao_social'),
    supabase.from('secretarias').select('id, nome, sigla'),
  ]);

  const mapas = {
    bairros: new Map((bairros.data ?? []).map((b) => [b.id, b.nome])),
    empresas: new Map((empresas.data ?? []).map((e) => [e.id, e.razao_social])),
    secretarias: new Map((secretarias.data ?? []).map((s) => [s.id, `${s.sigla} — ${s.nome}`])),
  };

  const pdf = gerarPdfSubmissao(schema, (sub.dados ?? {}) as ValoresFormulario, mapas, {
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

  await supabase.rpc('registrar_auditoria', {
    p_acao: 'exportacao',
    p_entidade: 'submissions',
    p_entidade_id: id,
    p_descricao: `PDF da submissão ${sub.protocolo} gerado.`,
  });

  return new NextResponse(pdf as unknown as BodyInit, {
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="${sub.protocolo}.pdf"`,
    },
  });
}
