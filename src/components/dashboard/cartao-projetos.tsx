'use client';

import type { ReactNode } from 'react';
import Link from 'next/link';
import { ArrowUpRight } from 'lucide-react';

import { Card, CardContent } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { cn } from '@/lib/utils';
import type { TomMetrica } from '@/components/comum/cartao-metrica';

const TONS: Record<TomMetrica, string> = {
  neutro: 'text-foreground bg-muted',
  positivo: 'text-emerald-600 bg-emerald-500/10',
  atencao: 'text-amber-600 bg-amber-500/10',
  critico: 'text-red-600 bg-red-500/10',
  info: 'text-sky-600 bg-sky-500/10',
};

export type ProjetoDrill = {
  id: string;
  codigo: string | null;
  nome: string | null;
  secretaria: string;
  extra?: string;
};

/**
 * Card de métrica cujo ícone é clicável: abre um card (modal) listando os
 * projetos daquela métrica. Sem projetos, mostra a mensagem `vazio`.
 */
export function CartaoProjetos({
  rotulo,
  valor,
  icone,
  tom = 'neutro',
  detalhe,
  projetos,
  vazio,
  baseHref = '/admin/projetos',
}: {
  rotulo: string;
  valor: string | number;
  /** Ícone já renderizado (ReactNode) — não passar o componente (função). */
  icone: ReactNode;
  tom?: TomMetrica;
  detalhe?: string;
  projetos: ProjetoDrill[];
  vazio: string;
  /** Base do link de cada projeto no detalhe (ex.: /admin/projetos ou /projetos). */
  baseHref?: string;
}) {
  return (
    <Card>
      <CardContent className="flex items-start justify-between gap-3 p-4">
        <div className="min-w-0">
          <p className="text-muted-foreground truncate text-xs font-medium">{rotulo}</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums">{valor}</p>
          {detalhe && <p className="text-muted-foreground mt-0.5 truncate text-xs">{detalhe}</p>}
        </div>

        <Dialog>
          <DialogTrigger
            render={
              <button
                type="button"
                title={`Ver ${rotulo.toLowerCase()}`}
                aria-label={`Ver ${rotulo.toLowerCase()}`}
                className={cn(
                  'focus-visible:ring-ring flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-lg outline-none transition hover:scale-105 focus-visible:ring-2',
                  TONS[tom],
                )}
              >
                {icone}
              </button>
            }
          />

          <DialogContent className="sm:max-w-lg">
            <DialogHeader>
              <DialogTitle>{rotulo}</DialogTitle>
              <DialogDescription>
                {projetos.length === 0
                  ? 'Nenhum projeto nesta condição.'
                  : `${projetos.length} projeto(s).`}
              </DialogDescription>
            </DialogHeader>

            {projetos.length === 0 ? (
              <p className="text-muted-foreground py-8 text-center text-sm">{vazio}</p>
            ) : (
              <ul className="divide-border max-h-[60vh] divide-y overflow-y-auto">
                {projetos.map((p) => (
                  <li key={p.id}>
                    <Link
                      href={`${baseHref}/${p.id}`}
                      className="hover:bg-accent/40 -mx-2 flex items-center gap-3 rounded-md px-2 py-2.5"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium">{p.nome ?? '—'}</p>
                        <p className="text-muted-foreground truncate text-xs">
                          {p.codigo && <span className="font-mono">{p.codigo}</span>}
                          {p.codigo && ' · '}
                          {p.secretaria}
                          {p.extra && ` · ${p.extra}`}
                        </p>
                      </div>
                      <ArrowUpRight className="text-muted-foreground size-4 shrink-0" />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </DialogContent>
        </Dialog>
      </CardContent>
    </Card>
  );
}
