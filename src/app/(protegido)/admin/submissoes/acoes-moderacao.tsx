'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Check, Loader2, Undo2 } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { aprovarSubmissao, devolverSubmissao } from '@/app/actions/links';

export function AcoesModeracao({ submissionId, protocolo }: { submissionId: string; protocolo: string }) {
  const router = useRouter();
  const [pendente, iniciar] = useTransition();
  const [dialogo, setDialogo] = useState(false);
  const [motivo, setMotivo] = useState('');

  const aprovar = () =>
    iniciar(async () => {
      const r = await aprovarSubmissao(submissionId);
      if (!r.ok) {
        toast.error(r.erro);
        return;
      }
      toast.success('Aprovada. O projeto entrou no painel.');
      router.refresh();
    });

  const devolver = () =>
    iniciar(async () => {
      const r = await devolverSubmissao(submissionId, motivo);
      if (!r.ok) {
        toast.error(r.erro);
        return;
      }
      toast.success('Submissão devolvida.');
      setDialogo(false);
      setMotivo('');
      router.refresh();
    });

  return (
    <>
      <div className="flex justify-end gap-1">
        <Button size="sm" onClick={aprovar} disabled={pendente}>
          {pendente ? <Loader2 className="mr-1 size-3.5 animate-spin" /> : <Check className="mr-1 size-3.5" />}
          Aprovar
        </Button>
        <Button size="sm" variant="outline" onClick={() => setDialogo(true)} disabled={pendente}>
          <Undo2 className="mr-1 size-3.5" />
          Devolver
        </Button>
      </div>

      <Dialog open={dialogo} onOpenChange={setDialogo}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Devolver a submissão {protocolo}</DialogTitle>
            <DialogDescription>
              A submissão não entrará no painel. O motivo fica registrado e serve de referência para
              o contato com quem preencheu.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-2">
            <Label htmlFor="motivo">Motivo</Label>
            <Textarea
              id="motivo"
              value={motivo}
              onChange={(e) => setMotivo(e.target.value)}
              rows={3}
              placeholder="Ex.: as coordenadas informadas ficam fora do município."
            />
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setDialogo(false)} disabled={pendente}>
              Cancelar
            </Button>
            <Button onClick={devolver} disabled={pendente || !motivo.trim()}>
              {pendente && <Loader2 className="mr-1.5 size-4 animate-spin" />}
              Devolver
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
