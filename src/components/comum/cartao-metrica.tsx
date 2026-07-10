import type { LucideIcon } from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';

export type TomMetrica = 'neutro' | 'positivo' | 'atencao' | 'critico' | 'info';

const TONS: Record<TomMetrica, string> = {
  neutro: 'text-foreground bg-muted',
  positivo: 'text-emerald-400 bg-emerald-500/10',
  atencao: 'text-amber-400 bg-amber-500/10',
  critico: 'text-red-400 bg-red-500/10',
  info: 'text-sky-400 bg-sky-500/10',
};

export function CartaoMetrica({
  rotulo,
  valor,
  icone: Icone,
  tom = 'neutro',
  detalhe,
}: {
  rotulo: string;
  valor: string | number;
  icone: LucideIcon;
  tom?: TomMetrica;
  detalhe?: string;
}) {
  return (
    <Card>
      <CardContent className="flex items-start justify-between gap-3 p-4">
        <div className="min-w-0">
          <p className="text-muted-foreground truncate text-xs font-medium">{rotulo}</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums">{valor}</p>
          {detalhe && <p className="text-muted-foreground mt-0.5 truncate text-xs">{detalhe}</p>}
        </div>
        <div className={cn('flex size-9 shrink-0 items-center justify-center rounded-lg', TONS[tom])}>
          <Icone className="size-4" />
        </div>
      </CardContent>
    </Card>
  );
}

export function CartaoMetricaSkeleton() {
  return (
    <Card>
      <CardContent className="flex items-start justify-between gap-3 p-4">
        <div className="flex-1 space-y-2">
          <Skeleton className="h-3 w-24" />
          <Skeleton className="h-7 w-16" />
        </div>
        <Skeleton className="size-9 rounded-lg" />
      </CardContent>
    </Card>
  );
}
