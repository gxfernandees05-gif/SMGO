import { Badge } from '@/components/ui/badge';
import { rotular } from '@/lib/formatadores';
import { cn } from '@/lib/utils';
import type { Enums } from '@/types/database.types';

/** Cores por valor de enum, para o mesmo conceito ler igual em toda a UI. */
const CORES_FASE: Record<string, string> = {
  planejamento: 'bg-sky-500/10 text-sky-400 border-sky-500/20',
  licitacao: 'bg-violet-500/10 text-violet-400 border-violet-500/20',
  execucao: 'bg-amber-500/10 text-amber-400 border-amber-500/20',
  concluido: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20',
  paralisado: 'bg-red-500/10 text-red-400 border-red-500/20',
  cancelado: 'bg-muted text-muted-foreground border-border',
};

const CORES_RISCO: Record<string, string> = {
  nenhum: 'bg-muted text-muted-foreground border-border',
  baixo: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20',
  medio: 'bg-amber-500/10 text-amber-400 border-amber-500/20',
  alto: 'bg-red-500/10 text-red-400 border-red-500/20',
};

const CORES_SUBMISSAO: Record<string, string> = {
  rascunho: 'bg-muted text-muted-foreground border-border',
  enviado: 'bg-sky-500/10 text-sky-400 border-sky-500/20',
  em_analise: 'bg-amber-500/10 text-amber-400 border-amber-500/20',
  aprovado: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20',
  devolvido: 'bg-red-500/10 text-red-400 border-red-500/20',
};

const CORES_PRIORIDADE: Record<string, string> = {
  muito_alta: 'bg-red-500/10 text-red-400 border-red-500/20',
  alta: 'bg-amber-500/10 text-amber-400 border-amber-500/20',
  media: 'bg-sky-500/10 text-sky-400 border-sky-500/20',
  baixa: 'bg-muted text-muted-foreground border-border',
};

const CORES_CRONOGRAMA: Record<string, string> = {
  adiantado: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20',
  no_prazo: 'bg-sky-500/10 text-sky-400 border-sky-500/20',
  pequeno_atraso: 'bg-amber-500/10 text-amber-400 border-amber-500/20',
  atraso_significativo: 'bg-red-500/10 text-red-400 border-red-500/20',
};

function Etiqueta({ valor, cores }: { valor: string | null; cores: Record<string, string> }) {
  if (!valor) return <span className="text-muted-foreground">—</span>;

  return (
    <Badge variant="outline" className={cn('font-normal', cores[valor])}>
      {rotular(valor)}
    </Badge>
  );
}

export const EtiquetaFase = ({ valor }: { valor: Enums<'projeto_fase'> | string | null }) => (
  <Etiqueta valor={valor} cores={CORES_FASE} />
);

export const EtiquetaRisco = ({ valor }: { valor: Enums<'nivel_risco'> | string | null }) => (
  <Etiqueta valor={valor} cores={CORES_RISCO} />
);

export const EtiquetaSubmissao = ({ valor }: { valor: Enums<'submission_status'> | string | null }) => (
  <Etiqueta valor={valor} cores={CORES_SUBMISSAO} />
);

export const EtiquetaPrioridade = ({ valor }: { valor: Enums<'prioridade'> | string | null }) => (
  <Etiqueta valor={valor} cores={CORES_PRIORIDADE} />
);

export const EtiquetaCronograma = ({ valor }: { valor: Enums<'situacao_cronograma'> | string | null }) => (
  <Etiqueta valor={valor} cores={CORES_CRONOGRAMA} />
);
