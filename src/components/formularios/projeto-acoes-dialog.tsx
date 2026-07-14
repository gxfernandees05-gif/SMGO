'use client';

import Link from 'next/link';
import { ArrowRight, CalendarClock, FolderKanban, RefreshCw } from 'lucide-react';

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { formatarData } from '@/lib/formatadores';

export type AcaoProjeto = {
  tipo: 'atualizar' | 'proxima';
  titulo: string;
  href: string;
  aberto: boolean;
  fechaEm: string | null;
  dias: number;
};

export type ProjetoTarefa = {
  id: string;
  nome: string;
  codigo: string;
  faseRotulo: string;
  acoes: AcaoProjeto[];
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
 * Cartão do projeto que abre um seletor com as ações disponíveis
 * (Atualizar a fase atual / Avançar para a próxima fase).
 */
export function ProjetoAcoesDialog({ projeto }: { projeto: ProjetoTarefa }) {
  return (
    <Dialog>
      <DialogTrigger
        render={
          <button
            type="button"
            className="group hover:border-primary/30 hover:bg-accent/40 flex w-full cursor-pointer items-center gap-3 rounded-xl border p-4 text-left transition-colors"
          >
            <div className="bg-muted text-muted-foreground flex size-10 shrink-0 items-center justify-center rounded-lg">
              <FolderKanban className="size-5" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold">{projeto.nome}</p>
              <p className="text-muted-foreground truncate text-xs">
                <span className="font-mono">{projeto.codigo}</span> · Fase atual: {projeto.faseRotulo}
              </p>
            </div>
            <span className="text-primary inline-flex shrink-0 items-center gap-1 text-sm font-medium">
              Selecionar ação
              <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" />
            </span>
          </button>
        }
      />

      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{projeto.nome}</DialogTitle>
          <DialogDescription>
            {projeto.codigo} · Fase atual: {projeto.faseRotulo}. O que você quer fazer?
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-3 sm:grid-cols-2">
          {projeto.acoes.map((a) => {
            const Icone = a.tipo === 'atualizar' ? RefreshCw : FolderKanban;

            if (a.aberto) {
              return (
                <Link
                  key={a.tipo}
                  href={a.href}
                  className="group hover:border-primary/40 hover:bg-accent/40 flex flex-col gap-3 rounded-xl border p-4 transition-colors"
                >
                  <div
                    className={`flex size-10 items-center justify-center rounded-lg ${
                      a.tipo === 'atualizar' ? 'bg-amber-500/10 text-amber-600' : 'bg-primary/10 text-primary'
                    }`}
                  >
                    <Icone className="size-5" />
                  </div>
                  <div>
                    <p className="text-sm font-semibold">{a.titulo}</p>
                    <div className="mt-1.5">{chip(a.dias, a.fechaEm)}</div>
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
                key={a.tipo}
                aria-disabled
                className="flex cursor-not-allowed flex-col gap-3 rounded-xl border border-dashed p-4 opacity-60"
              >
                <div className="bg-muted text-muted-foreground flex size-10 items-center justify-center rounded-lg">
                  <Icone className="size-5" />
                </div>
                <div>
                  <p className="text-sm font-semibold">{a.titulo}</p>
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
