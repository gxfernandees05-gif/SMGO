'use client';

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { EIXO } from './paleta';

export function CartaoGrafico({
  titulo,
  descricao,
  acoes,
  children,
  altura = 280,
}: {
  titulo: string;
  descricao?: string;
  acoes?: React.ReactNode;
  children: React.ReactNode;
  altura?: number;
}) {
  return (
    <Card>
      <CardHeader className="flex flex-row items-start justify-between gap-2 space-y-0">
        <div>
          <CardTitle className="text-sm font-medium">{titulo}</CardTitle>
          {descricao && <CardDescription className="text-xs">{descricao}</CardDescription>}
        </div>
        {acoes}
      </CardHeader>
      <CardContent>
        <div style={{ height: altura }}>{children}</div>
      </CardContent>
    </Card>
  );
}

/** Tooltip escuro, coerente com o tema. O default do Recharts é branco. */
export function TooltipCustomizado({
  active,
  payload,
  label,
  formatador,
}: {
  active?: boolean;
  payload?: Array<{ name?: string; value?: number | string; color?: string; dataKey?: string }>;
  label?: string | number;
  formatador?: (valor: number | string, nome: string) => string;
}) {
  if (!active || !payload?.length) return null;

  return (
    <div className="bg-popover text-popover-foreground rounded-md border px-2.5 py-1.5 text-xs shadow-md">
      {label !== undefined && <p className="mb-1 font-medium">{label}</p>}
      {payload.map((item, i) => (
        <div key={i} className="flex items-center gap-1.5">
          <span className="size-2 rounded-[2px]" style={{ background: item.color }} aria-hidden />
          <span className="text-muted-foreground">{item.name}:</span>
          <span className="font-medium tabular-nums">
            {formatador && item.value !== undefined
              ? formatador(item.value, item.name ?? '')
              : item.value}
          </span>
        </div>
      ))}
    </div>
  );
}

export const propsEixo = {
  stroke: EIXO,
  fontSize: 11,
  tickLine: false,
  axisLine: false,
} as const;

export function SemDados({ mensagem = 'Sem dados para exibir.' }: { mensagem?: string }) {
  return (
    <div className="text-muted-foreground flex h-full items-center justify-center text-sm">
      {mensagem}
    </div>
  );
}
