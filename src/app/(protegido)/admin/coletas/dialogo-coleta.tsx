'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { CalendarPlus, Loader2, Plus } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { criarColeta } from '@/app/actions/coletas';

type Form = { id: string; nome: string };

export function DialogoColeta({ forms }: { forms: Form[] }) {
  const router = useRouter();
  const [aberto, setAberto] = useState(false);
  const [pendente, iniciar] = useTransition();

  const [formId, setFormId] = useState('');
  const [nome, setNome] = useState('');
  const [abreEm, setAbreEm] = useState('');
  const [fechaEm, setFechaEm] = useState('');

  const criar = () => {
    if (!formId || !nome.trim() || !abreEm || !fechaEm) {
      toast.error('Preencha todos os campos.');
      return;
    }
    iniciar(async () => {
      const r = await criarColeta({ form_id: formId, nome: nome.trim(), abre_em: abreEm, fecha_em: fechaEm });
      if (!r.ok) {
        toast.error(r.erro);
        return;
      }
      toast.success('Coleta criada.');
      setAberto(false);
      setFormId('');
      setNome('');
      setAbreEm('');
      setFechaEm('');
      router.refresh();
    });
  };

  return (
    <Dialog open={aberto} onOpenChange={setAberto}>
      <DialogTrigger render={<Button />}>
        <Plus className="mr-1.5 size-4" />
        Nova coleta
      </DialogTrigger>

      <DialogContent>
        <DialogHeader>
          <DialogTitle>Abrir uma coleta</DialogTitle>
          <DialogDescription>
            Define o período em que um formulário fica disponível para as secretarias preencherem.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-2">
            <Label>Formulário</Label>
            <Select value={formId || undefined} onValueChange={(v) => setFormId(v ?? '')}>
              <SelectTrigger className="w-full">
                <SelectValue
                  placeholder="Selecione…"
                  opcoes={forms.map((f) => ({ valor: f.id, rotulo: f.nome }))}
                />
              </SelectTrigger>
              <SelectContent>
                {forms.map((f) => (
                  <SelectItem key={f.id} value={f.id}>
                    {f.nome}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-2">
            <Label htmlFor="nome-coleta">Nome</Label>
            <Input
              id="nome-coleta"
              value={nome}
              onChange={(e) => setNome(e.target.value)}
              placeholder="Ex.: Atualização de Julho / 2026"
              maxLength={120}
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="abre">Abre em</Label>
              <Input id="abre" type="date" value={abreEm} onChange={(e) => setAbreEm(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="fecha">Fecha em</Label>
              <Input id="fecha" type="date" value={fechaEm} onChange={(e) => setFechaEm(e.target.value)} />
            </div>
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => setAberto(false)} disabled={pendente}>
            Cancelar
          </Button>
          <Button onClick={criar} disabled={pendente}>
            {pendente ? <Loader2 className="mr-1.5 size-4 animate-spin" /> : <CalendarPlus className="mr-1.5 size-4" />}
            Abrir coleta
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
