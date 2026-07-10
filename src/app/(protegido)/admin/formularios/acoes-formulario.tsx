'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { GitBranch, Loader2, Rocket } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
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
import { alternarAtivoFormulario, criarRascunhoVersao, publicarVersao } from '@/app/actions/formularios';

type Props = {
  formId: string;
  ativo: boolean;
  rascunhoId?: string;
  temPublicada: boolean;
};

export function AcoesFormulario({ formId, ativo, rascunhoId, temPublicada }: Props) {
  const router = useRouter();
  const [pendente, iniciar] = useTransition();
  const [dialogoAberto, setDialogoAberto] = useState(false);
  const [changelog, setChangelog] = useState('');

  const criarRascunho = () =>
    iniciar(async () => {
      const r = await criarRascunhoVersao(formId);
      if (!r.ok) {
        toast.error(r.erro);
        return;
      }
      toast.success('Rascunho criado a partir da versão publicada.');
      router.refresh();
    });

  const publicar = () => {
    if (!rascunhoId) return;

    iniciar(async () => {
      const r = await publicarVersao(rascunhoId, changelog);
      if (!r.ok) {
        toast.error(r.erro);
        return;
      }
      toast.success('Nova versão publicada. As respostas anteriores foram preservadas.');
      setDialogoAberto(false);
      setChangelog('');
      router.refresh();
    });
  };

  const alternar = (novo: boolean) =>
    iniciar(async () => {
      const r = await alternarAtivoFormulario(formId, novo);
      if (!r.ok) {
        toast.error(r.erro);
        return;
      }
      router.refresh();
    });

  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="flex items-center gap-2">
        <Switch id={`ativo-${formId}`} checked={ativo} onCheckedChange={alternar} disabled={pendente} />
        <Label htmlFor={`ativo-${formId}`} className="text-muted-foreground text-xs font-normal">
          Disponível
        </Label>
      </div>

      {!rascunhoId && temPublicada && (
        <Button variant="outline" size="sm" onClick={criarRascunho} disabled={pendente}>
          {pendente ? (
            <Loader2 className="mr-1.5 size-3.5 animate-spin" />
          ) : (
            <GitBranch className="mr-1.5 size-3.5" />
          )}
          Nova versão
        </Button>
      )}

      {rascunhoId && (
        <Button size="sm" onClick={() => setDialogoAberto(true)} disabled={pendente}>
          <Rocket className="mr-1.5 size-3.5" />
          Publicar rascunho
        </Button>
      )}

      <Dialog open={dialogoAberto} onOpenChange={setDialogoAberto}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Publicar nova versão</DialogTitle>
            <DialogDescription>
              A versão atual será arquivada e a nova passará a vigorar. As respostas já enviadas
              continuam vinculadas à versão em que foram feitas e não sofrem qualquer alteração.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-2">
            <Label htmlFor="changelog">O que mudou nesta versão?</Label>
            <Textarea
              id="changelog"
              value={changelog}
              onChange={(e) => setChangelog(e.target.value)}
              placeholder="Ex.: incluído o campo 'Número do contrato' na seção Valores."
              rows={3}
            />
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setDialogoAberto(false)} disabled={pendente}>
              Cancelar
            </Button>
            <Button onClick={publicar} disabled={pendente}>
              {pendente && <Loader2 className="mr-1.5 size-4 animate-spin" />}
              Publicar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
