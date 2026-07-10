'use client';

import { useState, useTransition, type ReactElement } from 'react';
import { Loader2 } from 'lucide-react';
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
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { criarDepartamento, atualizarDepartamento } from '@/app/actions/cadastros';
import type { Tables } from '@/types/database.types';

type OpcaoSecretaria = Pick<Tables<'secretarias'>, 'id' | 'nome' | 'sigla'>;

type Props = {
  secretarias: OpcaoSecretaria[];
  departamento?: Tables<'departamentos'>;
  trigger?: ReactElement;
  open?: boolean;
  onOpenChange?: (aberto: boolean) => void;
};

export function DialogoDepartamento({ secretarias, departamento, trigger, open, onOpenChange }: Props) {
  const editando = Boolean(departamento);
  const [interno, setInterno] = useState(false);
  const aberto = open ?? interno;
  const setAberto = onOpenChange ?? setInterno;

  const [pendente, iniciar] = useTransition();
  const [erros, setErros] = useState<Record<string, string>>({});

  const [secretariaId, setSecretariaId] = useState(departamento?.secretaria_id ?? '');
  const [nome, setNome] = useState(departamento?.nome ?? '');
  const [sigla, setSigla] = useState(departamento?.sigla ?? '');
  const [descricao, setDescricao] = useState(departamento?.descricao ?? '');

  function reiniciar() {
    setErros({});
    if (!editando) {
      setSecretariaId('');
      setNome('');
      setSigla('');
      setDescricao('');
    }
  }

  function enviar() {
    setErros({});
    const dados = {
      secretaria_id: secretariaId,
      nome,
      sigla,
      descricao,
      ativo: departamento?.ativo ?? true,
    };

    iniciar(async () => {
      const r = editando
        ? await atualizarDepartamento(departamento!.id, dados)
        : await criarDepartamento(dados);

      if (r.ok) {
        toast.success(editando ? 'Departamento atualizado.' : 'Departamento criado.');
        setAberto(false);
        reiniciar();
      } else {
        if (r.camposComErro) setErros(r.camposComErro);
        toast.error(r.erro);
      }
    });
  }

  return (
    <Dialog
      open={aberto}
      onOpenChange={(v) => {
        setAberto(v);
        if (!v) reiniciar();
      }}
    >
      {trigger && <DialogTrigger render={trigger} />}
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{editando ? 'Editar departamento' : 'Novo departamento'}</DialogTitle>
          <DialogDescription>Vincule o departamento à secretaria responsável.</DialogDescription>
        </DialogHeader>

        <div className="grid gap-4">
          <div className="grid gap-2">
            <Label>Secretaria</Label>
            <Select value={secretariaId || undefined} onValueChange={(v) => setSecretariaId(v ?? '')}>
              <SelectTrigger className="w-full" aria-invalid={Boolean(erros.secretaria_id)}>
                <SelectValue
                  placeholder="Selecione…"
                  opcoes={secretarias.map((s) => ({ valor: s.id, rotulo: `${s.sigla} — ${s.nome}` }))}
                />
              </SelectTrigger>
              <SelectContent>
                {secretarias.map((s) => (
                  <SelectItem key={s.id} value={s.id}>
                    {s.sigla} — {s.nome}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {erros.secretaria_id && <p className="text-destructive text-xs">{erros.secretaria_id}</p>}
          </div>

          <div className="grid grid-cols-[1fr_120px] gap-3">
            <div className="grid gap-2">
              <Label htmlFor="d-nome">Nome</Label>
              <Input id="d-nome" value={nome} onChange={(e) => setNome(e.target.value)} aria-invalid={Boolean(erros.nome)} />
              {erros.nome && <p className="text-destructive text-xs">{erros.nome}</p>}
            </div>
            <div className="grid gap-2">
              <Label htmlFor="d-sigla">Sigla</Label>
              <Input id="d-sigla" value={sigla} onChange={(e) => setSigla(e.target.value)} />
            </div>
          </div>

          <div className="grid gap-2">
            <Label htmlFor="d-descricao">Descrição</Label>
            <Textarea id="d-descricao" rows={3} value={descricao} onChange={(e) => setDescricao(e.target.value)} />
          </div>
        </div>

        <DialogFooter>
          <DialogClose render={<Button variant="outline" />}>Cancelar</DialogClose>
          <Button onClick={enviar} disabled={pendente}>
            {pendente && <Loader2 className="size-4 animate-spin" />}
            {editando ? 'Salvar' : 'Criar'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
