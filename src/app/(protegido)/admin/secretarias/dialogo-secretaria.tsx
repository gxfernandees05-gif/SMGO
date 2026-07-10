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
import { criarSecretaria, atualizarSecretaria } from '@/app/actions/cadastros';
import { formatarTelefone } from '@/lib/validadores';
import type { Tables } from '@/types/database.types';

type Props = {
  secretaria?: Tables<'secretarias'>;
  trigger?: ReactElement;
  open?: boolean;
  onOpenChange?: (aberto: boolean) => void;
};

export function DialogoSecretaria({ secretaria, trigger, open, onOpenChange }: Props) {
  const editando = Boolean(secretaria);
  const [interno, setInterno] = useState(false);
  const aberto = open ?? interno;
  const setAberto = onOpenChange ?? setInterno;

  const [pendente, iniciar] = useTransition();
  const [erros, setErros] = useState<Record<string, string>>({});

  const [nome, setNome] = useState(secretaria?.nome ?? '');
  const [sigla, setSigla] = useState(secretaria?.sigla ?? '');
  const [responsavel, setResponsavel] = useState(secretaria?.responsavel ?? '');
  const [email, setEmail] = useState(secretaria?.email ?? '');
  const [telefone, setTelefone] = useState(secretaria?.telefone ? formatarTelefone(secretaria.telefone) : '');
  const [descricao, setDescricao] = useState(secretaria?.descricao ?? '');

  function reiniciar() {
    setErros({});
    if (!editando) {
      setNome('');
      setSigla('');
      setResponsavel('');
      setEmail('');
      setTelefone('');
      setDescricao('');
    }
  }

  function enviar() {
    setErros({});
    const dados = {
      nome,
      sigla,
      responsavel,
      email,
      telefone,
      descricao,
      ativo: secretaria?.ativo ?? true,
    };

    iniciar(async () => {
      const r = editando
        ? await atualizarSecretaria(secretaria!.id, dados)
        : await criarSecretaria(dados);

      if (r.ok) {
        toast.success(editando ? 'Secretaria atualizada.' : 'Secretaria criada.');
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
          <DialogTitle>{editando ? 'Editar secretaria' : 'Nova secretaria'}</DialogTitle>
          <DialogDescription>Dados de identificação e contato da secretaria.</DialogDescription>
        </DialogHeader>

        <div className="grid gap-4">
          <div className="grid grid-cols-[1fr_120px] gap-3">
            <div className="grid gap-2">
              <Label htmlFor="s-nome">Nome</Label>
              <Input id="s-nome" value={nome} onChange={(e) => setNome(e.target.value)} aria-invalid={Boolean(erros.nome)} />
              {erros.nome && <p className="text-destructive text-xs">{erros.nome}</p>}
            </div>
            <div className="grid gap-2">
              <Label htmlFor="s-sigla">Sigla</Label>
              <Input id="s-sigla" value={sigla} onChange={(e) => setSigla(e.target.value)} aria-invalid={Boolean(erros.sigla)} />
              {erros.sigla && <p className="text-destructive text-xs">{erros.sigla}</p>}
            </div>
          </div>

          <div className="grid gap-2">
            <Label htmlFor="s-responsavel">Responsável</Label>
            <Input id="s-responsavel" value={responsavel} onChange={(e) => setResponsavel(e.target.value)} />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="grid gap-2">
              <Label htmlFor="s-email">E-mail</Label>
              <Input id="s-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} aria-invalid={Boolean(erros.email)} />
              {erros.email && <p className="text-destructive text-xs">{erros.email}</p>}
            </div>
            <div className="grid gap-2">
              <Label htmlFor="s-telefone">Telefone</Label>
              <Input
                id="s-telefone"
                inputMode="tel"
                placeholder="(00) 00000-0000"
                value={telefone}
                onChange={(e) => setTelefone(formatarTelefone(e.target.value))}
              />
            </div>
          </div>

          <div className="grid gap-2">
            <Label htmlFor="s-descricao">Descrição</Label>
            <Textarea id="s-descricao" rows={3} value={descricao} onChange={(e) => setDescricao(e.target.value)} />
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
