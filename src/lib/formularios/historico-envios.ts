import { computarAlteracoes, type Alteracao } from './alteracoes';
import type { SchemaFormulario, ValoresFormulario } from './tipos';
import type { MapasFonte } from './valores';

const ROTULO_FASE: Record<string, string> = {
  planejamento: 'Planejamento',
  licitacao: 'Licitação',
  execucao: 'Execução',
};

/** Linha crua de submissão vinda do banco (com dados e snapshot da versão). */
export type LinhaEnvio = {
  id: string;
  protocolo: string | null;
  status: string;
  dados: unknown;
  submitted_at: string | null;
  created_at: string;
  form_id: string;
  forms: { nome: string | null; fase_alvo: string | null } | null;
  form_versions: { versao: number | null; schema_snapshot: unknown } | null;
};

export type EnvioHistorico = {
  id: string;
  protocolo: string | null;
  formNome: string;
  fase: string;
  versao: number | null;
  submittedAt: string | null;
  status: string;
  /** Alterações em relação ao envio anterior da MESMA fase. null = 1º envio. */
  alteracoes: Alteracao[] | null;
};

/**
 * Monta o histórico de envios de um projeto, calculando, para cada envio, o que
 * mudou em relação ao envio anterior da mesma fase (formulário). Retorna do mais
 * recente para o mais antigo.
 */
export function montarHistoricoEnvios(linhas: LinhaEnvio[], mapas: MapasFonte): EnvioHistorico[] {
  const ordenadas = [...linhas].sort(
    (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime(),
  );

  const anteriorPorForm = new Map<string, ValoresFormulario>();
  const historico: EnvioHistorico[] = [];

  for (const linha of ordenadas) {
    const schema = linha.form_versions?.schema_snapshot as SchemaFormulario | undefined;
    const dados = (linha.dados ?? {}) as ValoresFormulario;
    const anterior = anteriorPorForm.get(linha.form_id);

    const alteracoes =
      anterior && schema ? computarAlteracoes(schema, anterior, dados, mapas) : null;

    historico.push({
      id: linha.id,
      protocolo: linha.protocolo,
      formNome: linha.forms?.nome ?? 'Formulário',
      fase: ROTULO_FASE[linha.forms?.fase_alvo ?? ''] ?? linha.forms?.fase_alvo ?? '—',
      versao: linha.form_versions?.versao ?? null,
      submittedAt: linha.submitted_at,
      status: linha.status,
      alteracoes,
    });

    anteriorPorForm.set(linha.form_id, dados);
  }

  return historico.reverse();
}
