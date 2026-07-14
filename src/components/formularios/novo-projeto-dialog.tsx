'use client';

import Link from 'next/link';
import {
  ArrowRight,
  CalendarClock,
  ClipboardList,
  Gavel,
  HardHat,
  Plus,
  type LucideIcon,
} from 'lucide-react';

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { formatarData } from '@/lib/formatadores';

const ICONE_FASE: Record<string, LucideIcon> = {
  planejamento: ClipboardList,
  licitacao: Gavel,
  execucao: HardHat,
};

export type FaseNovoProjeto = {
  fase: string;
  rotulo: string;
  slug: string | null;
  aberto: boolean;
  fechaEm: string | null;
  dias: number;
};

function chip(dias: number, fechaEm: string | null) {
  const cor =
    dias <= 1
      ? 'border-red-500/30 bg-red-500/10 text-red-600'
      : dias <= 3
        ? 'border-amber-500/30 bg-amber-500/10 text-amber-600'
        : 'border-border bg-muted text-muted-foreground';
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-medium ${cor}`}
    >
      <CalendarClock className="size-3" />
      {fechaEm && `até ${formatarData(fechaEm)} · `}
      {dias} {dias === 1 ? 'dia' : 'dias'}
    </span>
  );
}

/**
 * Cartão "Cadastrar novo projeto" que abre um seletor com um card por fase.
 * O usuário escolhe em qual fase o projeto se encontra.
 */
export function NovoProjetoDialog({ fases }: { fases: FaseNovoProjeto[] }) {
  return (
    <Dialog>
      <DialogTrigger
        render={
          <button
            type="button"
            className="group hover:border-primary/30 hover:bg-accent/40 flex w-full cursor-pointer flex-col gap-3 rounded-xl border p-4 text-left transition-colors sm:flex-row sm:items-center"
          >
            <div className="flex min-w-0 flex-1 items-center gap-3">
              <div className="bg-muted text-muted-foreground flex size-10 shrink-0 items-center justify-center rounded-lg">
                <Plus className="size-5" />
              </div>
              <div className="min-w-0">
                <p className="truncate text-sm font-medium">Cadastrar novo projeto</p>
                <p className="text-muted-foreground truncate text-xs">
                  Selecione a fase em que o projeto se encontra.
                </p>
              </div>
            </div>
            <span className="text-primary inline-flex shrink-0 items-center gap-1 pl-[52px] text-sm font-medium sm:justify-end sm:pl-0">
              Selecionar fase
              <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" />
            </span>
          </button>
        }
      />

      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Cadastrar novo projeto</DialogTitle>
          <DialogDescription>
            Em qual fase o projeto se encontra atualmente? Ele será iniciado diretamente nela.
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-3 sm:grid-cols-3">
          {fases.map((f) => {
            const Icone = ICONE_FASE[f.fase] ?? ClipboardList;

            if (f.aberto && f.slug) {
              return (
                <Link
                  key={f.fase}
                  href={`/formularios/${f.slug}`}
                  className="group hover:border-primary/40 hover:bg-accent/40 flex flex-col gap-3 rounded-xl border p-4 transition-colors"
                >
                  <div className="bg-primary/10 text-primary flex size-10 items-center justify-center rounded-lg">
                    <Icone className="size-5" />
                  </div>
                  <div>
                    <p className="text-sm font-semibold">{f.rotulo}</p>
                    <div className="mt-1.5">{chip(f.dias, f.fechaEm)}</div>
                  </div>
                  <span className="text-primary mt-auto inline-flex items-center gap-1 text-xs font-medium">
                    Selecionar
                    <ArrowRight className="size-3.5 transition-transform group-hover:translate-x-0.5" />
                  </span>
                </Link>
              );
            }

            return (
              <div
                key={f.fase}
                aria-disabled
                className="flex cursor-not-allowed flex-col gap-3 rounded-xl border border-dashed p-4 opacity-60"
              >
                <div className="bg-muted text-muted-foreground flex size-10 items-center justify-center rounded-lg">
                  <Icone className="size-5" />
                </div>
                <div>
                  <p className="text-sm font-semibold">{f.rotulo}</p>
                  <p className="text-muted-foreground mt-1.5 text-[11px]">Coleta fechada</p>
                </div>
                <span className="text-muted-foreground mt-auto text-xs">Indisponível</span>
              </div>
            );
          })}
        </div>
      </DialogContent>
    </Dialog>
  );
}
