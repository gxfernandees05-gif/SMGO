import { format, formatDistanceToNow, parseISO } from 'date-fns';
import { ptBR } from 'date-fns/locale';

const moedaBRL = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
});

const numeroBR = new Intl.NumberFormat('pt-BR', {
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});

// Para o campo de entrada de moeda: separador de milhar e SEMPRE 2 casas,
// sem o "R$" (o input já mostra o prefixo). Ex.: 50000 -> "50.000,00".
const moedaEntradaBR = new Intl.NumberFormat('pt-BR', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const compacto = new Intl.NumberFormat('pt-BR', {
  notation: 'compact',
  maximumFractionDigits: 1,
});

export function formatarMoeda(valor: number | string | null | undefined): string {
  if (valor === null || valor === undefined || valor === '') return '—';
  const n = typeof valor === 'string' ? Number(valor) : valor;
  return Number.isFinite(n) ? moedaBRL.format(n) : '—';
}

/** Para eixos de gráfico e cards: R$ 1,2 mi em vez de R$ 1.200.000,00. */
export function formatarMoedaCompacta(valor: number | string | null | undefined): string {
  if (valor === null || valor === undefined || valor === '') return '—';
  const n = typeof valor === 'string' ? Number(valor) : valor;
  return Number.isFinite(n) ? `R$ ${compacto.format(n)}` : '—';
}

export function formatarNumero(valor: number | string | null | undefined): string {
  if (valor === null || valor === undefined || valor === '') return '—';
  const n = typeof valor === 'string' ? Number(valor) : valor;
  return Number.isFinite(n) ? numeroBR.format(n) : '—';
}

/** Valor de moeda para exibição dentro do input, sem "R$". Ex.: 50000 -> "50.000,00". */
export function formatarMoedaEntrada(valor: number | null | undefined): string {
  if (valor === null || valor === undefined || !Number.isFinite(valor)) return '';
  return moedaEntradaBR.format(valor);
}

export function formatarPercentual(valor: number | string | null | undefined, casas = 1): string {
  if (valor === null || valor === undefined || valor === '') return '—';
  const n = typeof valor === 'string' ? Number(valor) : valor;
  return Number.isFinite(n) ? `${n.toFixed(casas).replace('.', ',')}%` : '—';
}

function paraData(valor: string | Date | null | undefined): Date | null {
  if (!valor) return null;
  const d = valor instanceof Date ? valor : parseISO(valor);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function formatarData(valor: string | Date | null | undefined): string {
  const d = paraData(valor);
  return d ? format(d, 'dd/MM/yyyy', { locale: ptBR }) : '—';
}

export function formatarDataHora(valor: string | Date | null | undefined): string {
  const d = paraData(valor);
  return d ? format(d, "dd/MM/yyyy 'às' HH:mm", { locale: ptBR }) : '—';
}

export function formatarRelativo(valor: string | Date | null | undefined): string {
  const d = paraData(valor);
  return d ? formatDistanceToNow(d, { addSuffix: true, locale: ptBR }) : '—';
}

/** Mês de competência 'YYYY-MM' -> 'mar/26'. */
export function formatarCompetencia(competencia: string): string {
  const [ano, mes] = competencia.split('-');
  const d = new Date(Number(ano), Number(mes) - 1, 1);
  return format(d, 'MMM/yy', { locale: ptBR });
}

export function formatarBytes(bytes: number): string {
  if (bytes === 0) return '0 B';
  const unidades = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(1024));
  return `${(bytes / Math.pow(1024, i)).toFixed(i === 0 ? 0 : 1)} ${unidades[i]}`;
}

/** Converte "1.234,56" (pt-BR) em 1234.56. */
export function parseMoedaBR(entrada: string): number | null {
  const limpo = entrada.replace(/[^\d,-]/g, '').replace(/\./g, '').replace(',', '.');
  if (limpo === '' || limpo === '-') return null;
  const n = Number(limpo);
  return Number.isFinite(n) ? n : null;
}

const ROTULOS: Record<string, string> = {
  // projeto_fase
  planejamento: 'Planejamento',
  licitacao: 'Licitação',
  execucao: 'Execução',
  concluido: 'Concluído',
  paralisado: 'Paralisado',
  cancelado: 'Cancelado',
  // prioridade
  muito_alta: 'Muito Alta',
  alta: 'Alta',
  media: 'Média',
  baixa: 'Baixa',
  // nivel_risco
  nenhum: 'Sem risco',
  baixo: 'Baixo',
  medio: 'Médio',
  alto: 'Alto',
  // situacao_cronograma
  adiantado: 'Adiantado',
  no_prazo: 'Dentro do prazo',
  pequeno_atraso: 'Pequeno atraso',
  atraso_significativo: 'Atraso significativo',
  // submission_status
  rascunho: 'Rascunho',
  enviado: 'Enviado',
  em_analise: 'Em análise',
  aprovado: 'Aprovado',
  devolvido: 'Devolvido',
  // user
  admin: 'Administrador',
  usuario: 'Usuário',
  ativo: 'Ativo',
  bloqueado: 'Bloqueado',
  pendente: 'Pendente',
  // form_version_status
  publicada: 'Publicada',
  arquivada: 'Arquivada',
};

/** Enum do banco -> rótulo em português. Cai no próprio valor se desconhecido. */
export function rotular(valor: string | null | undefined): string {
  if (!valor) return '—';
  return ROTULOS[valor] ?? valor;
}

/**
 * Rótulo padrão de secretaria: "SIGLA — Nome completo".
 * Evita exibir a sigla sozinha (ex.: "SME") em qualquer lugar do sistema.
 */
export function rotuloSecretaria(
  sigla: string | null | undefined,
  nome: string | null | undefined,
): string {
  const s = (sigla ?? '').trim();
  const n = (nome ?? '').trim();
  if (s && n) return `${s} — ${n}`;
  return s || n || '—';
}
