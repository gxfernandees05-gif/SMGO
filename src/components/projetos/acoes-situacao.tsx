'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { CheckCircle2, Flag, Loader2, PauseCircle, XCircle, type LucideIcon } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { cn } from '@/lib/utils';
import { mudarSituacaoProjeto, type SituacaoProjeto } from '@/app/actions/projetos';

const OPCOES: { valor: SituacaoProjeto; rotulo: string; icone: LucideIcon; ativo: string }[] = [
  { valor: 'concluido', rotulo: 'Concluído', icone: CheckCircle2, ativo: 'border-emerald-500/40 bg-emerald-500/10 text-emerald-600' },
  { valor: 'paralisado', rotulo: 'Paralisado', icone: PauseCircle, ativo: 'border-amber-500/40 bg-amber-500/10 text-amber-600' },
  { valor: 'cancelado', rotulo: 'Cancelado', icone: XCircle, ativo: 'border-red-500/40 bg-red-500/10 text-red-600' },
];

function hojeLocal() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function AcoesSituacaoProjeto({
  projetoId,
  projetoNome,
}: {
  projetoId: string;
  projetoNome: string;
}) {
  const router = useRouter();
  const [aberta, setAberta] = useState(false);
  const [situacao, setSituacao] = useState<SituacaoProjeto | null>(null);
  const [data, setData] = useState(hojeLocal);
  const [motivo, setMotivo] = useState('');
  const [pendente, iniciar] = useTransition();

  function reset() {
    setSituacao(null);
    setMotivo('');
    setData(hojeLocal());
  }

  function salvar() {
    if (!situacao) return;
    iniciar(async () => {
      const r = await mudarSituacaoProjeto({ projetoId, situacao, dataAcao: data, motivo });
      if (r.ok) {
        toast.success('Situação do projeto atualizada.');
        setAberta(false);
        reset();
        router.refresh();
      } else {
        toast.error(r.erro);
      }
    });
  }

  return (
    <Dialog
      open={aberta}
      onOpenChange={(v) => {
        setAberta(v);
        if (!v) reset();
      }}
    >
      <DialogTrigger
        render={
          <Button variant="outline" size="sm">
            <Flag className="size-4" />
            Alterar situação
          </Button>
        }
      />
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Alterar situação do projeto</DialogTitle>
          <DialogDescription>
            Registre a conclusão, paralisação ou cancelamento — com a data e o motivo.
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-4">
          <div className="grid gap-2">
            <Label>Situação</Label>
            <div className="grid grid-cols-3 gap-2">
              {OPCOES.map((o) => (
                <button
                  key={o.valor}
                  type="button"
                  onClick={() => setSituacao(o.valor)}
                  className={cn(
                    'flex flex-col items-center gap-1.5 rounded-lg border p-3 text-xs font-medium transition-colors',
                    situacao === o.valor ? o.ativo : 'text-muted-foreground hover:bg-accent/40',
                  )}
                >
                  <o.icone className="size-5" />
                  {o.rotulo}
                </button>
              ))}
            </div>
          </div>

          <div className="grid gap-2">
            <Label>Nome do projeto</Label>
            <Input value={projetoNome} disabled />
          </div>

          <div className="grid gap-2">
            <Label htmlFor="sit-data">Data da ação</Label>
            <Input id="sit-data" type="date" value={data} onChange={(e) => setData(e.target.value)} />
          </div>

          <div className="grid gap-2">
            <Label htmlFor="sit-motivo">Motivo (detalhe)</Label>
            <Textarea
              id="sit-motivo"
              rows={4}
              value={motivo}
              onChange={(e) => setMotivo(e.target.value)}
              placeholder="Descreva o motivo da conclusão, paralisação ou cancelamento…"
            />
          </div>
        </div>

        <DialogFooter>
          <DialogClose render={<Button variant="outline" />}>Cancelar</DialogClose>
          <Button onClick={salvar} disabled={pendente || !situacao || !motivo.trim()}>
            {pendente && <Loader2 className="size-4 animate-spin" />}
            Confirmar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
