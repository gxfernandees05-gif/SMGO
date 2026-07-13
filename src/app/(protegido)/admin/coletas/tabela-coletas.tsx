'use client';

import { useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Ban, Loader2, RotateCcw } from 'lucide-react';
import { toast } from 'sonner';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { alternarColeta } from '@/app/actions/coletas';
import { formatarData } from '@/lib/formatadores';

export type ColetaLinha = {
  id: string;
  nome: string;
  form_nome: string;
  abre_em: string;
  fecha_em: string;
  ativo: boolean;
};

/** Situação a partir das datas e do ativo (calculada no cliente com a data local). */
function situacao(c: ColetaLinha): { rotulo: string; cor: string } {
  if (!c.ativo) return { rotulo: 'Desativada', cor: 'bg-slate-500/10 text-slate-400 border-slate-500/20' };
  const hoje = new Date().toISOString().slice(0, 10);
  if (hoje < c.abre_em) return { rotulo: 'Agendada', cor: 'bg-blue-500/10 text-blue-400 border-blue-500/20' };
  if (hoje > c.fecha_em) return { rotulo: 'Encerrada', cor: 'bg-slate-500/10 text-slate-400 border-slate-500/20' };
  return { rotulo: 'Aberta', cor: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20' };
}

export function TabelaColetas({ coletas }: { coletas: ColetaLinha[] }) {
  const router = useRouter();
  const [pendente, iniciar] = useTransition();

  const alternar = (id: string, ativo: boolean) =>
    iniciar(async () => {
      const r = await alternarColeta(id, ativo);
      if (!r.ok) {
        toast.error(r.erro);
        return;
      }
      toast.success(ativo ? 'Coleta reativada.' : 'Coleta desativada.');
      router.refresh();
    });

  return (
    <div className="rounded-lg border">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Coleta</TableHead>
            <TableHead>Formulário</TableHead>
            <TableHead>Período</TableHead>
            <TableHead>Situação</TableHead>
            <TableHead className="w-16" />
          </TableRow>
        </TableHeader>
        <TableBody>
          {coletas.map((c) => {
            const s = situacao(c);
            return (
              <TableRow key={c.id}>
                <TableCell className="text-sm font-medium">{c.nome}</TableCell>
                <TableCell className="text-muted-foreground text-sm">{c.form_nome}</TableCell>
                <TableCell className="text-muted-foreground text-xs tabular-nums">
                  {formatarData(c.abre_em)} — {formatarData(c.fecha_em)}
                </TableCell>
                <TableCell>
                  <Badge variant="outline" className={s.cor}>
                    {s.rotulo}
                  </Badge>
                </TableCell>
                <TableCell className="text-right">
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => alternar(c.id, !c.ativo)}
                    disabled={pendente}
                    aria-label={c.ativo ? 'Desativar' : 'Reativar'}
                  >
                    {pendente ? (
                      <Loader2 className="size-4 animate-spin" />
                    ) : c.ativo ? (
                      <Ban className="text-destructive size-4" />
                    ) : (
                      <RotateCcw className="size-4" />
                    )}
                  </Button>
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}
