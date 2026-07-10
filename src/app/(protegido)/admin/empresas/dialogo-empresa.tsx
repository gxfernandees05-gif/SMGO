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
import { criarEmpresa, atualizarEmpresa } from '@/app/actions/cadastros';
import { formatarCnpj, formatarTelefone } from '@/lib/validadores';
import type { Tables } from '@/types/database.types';

type Props = {
  empresa?: Tables<'empresas'>;
  trigger?: ReactElement;
  open?: boolean;
  onOpenChange?: (aberto: boolean) => void;
};

export function DialogoEmpresa({ empresa, trigger, open, onOpenChange }: Props) {
  const editando = Boolean(empresa);
  const [interno, setInterno] = useState(false);
  const aberto = open ?? interno;
  const setAberto = onOpenChange ?? setInterno;

  const [pendente, iniciar] = useTransition();
  const [erros, setErros] = useState<Record<string, string>>({});

  const [razaoSocial, setRazaoSocial] = useState(empresa?.razao_social ?? '');
  const [nomeFantasia, setNomeFantasia] = useState(empresa?.nome_fantasia ?? '');
  const [cnpj, setCnpj] = useState(empresa?.cnpj ? formatarCnpj(empresa.cnpj) : '');
  const [email, setEmail] = useState(empresa?.email ?? '');
  const [telefone, setTelefone] = useState(empresa?.telefone ? formatarTelefone(empresa.telefone) : '');
  const [endereco, setEndereco] = useState(empresa?.endereco ?? '');

  function reiniciar() {
    setErros({});
    if (!editando) {
      setRazaoSocial('');
      setNomeFantasia('');
      setCnpj('');
      setEmail('');
      setTelefone('');
      setEndereco('');
    }
  }

  function enviar() {
    setErros({});
    // O servidor normaliza o CNPJ para dígitos; aqui mandamos como digitado.
    const dados = {
      razao_social: razaoSocial,
      nome_fantasia: nomeFantasia,
      cnpj,
      email,
      telefone,
      endereco,
      ativo: empresa?.ativo ?? true,
    };

    iniciar(async () => {
      const r = editando ? await atualizarEmpresa(empresa!.id, dados) : await criarEmpresa(dados);

      if (r.ok) {
        toast.success(editando ? 'Empresa atualizada.' : 'Empresa criada.');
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
          <DialogTitle>{editando ? 'Editar empresa' : 'Nova empresa'}</DialogTitle>
          <DialogDescription>Empresa contratada ou participante de licitações.</DialogDescription>
        </DialogHeader>

        <div className="grid gap-4">
          <div className="grid gap-2">
            <Label htmlFor="e-razao">Razão social</Label>
            <Input
              id="e-razao"
              value={razaoSocial}
              onChange={(e) => setRazaoSocial(e.target.value)}
              aria-invalid={Boolean(erros.razao_social)}
            />
            {erros.razao_social && <p className="text-destructive text-xs">{erros.razao_social}</p>}
          </div>

          <div className="grid gap-2">
            <Label htmlFor="e-fantasia">Nome fantasia</Label>
            <Input id="e-fantasia" value={nomeFantasia} onChange={(e) => setNomeFantasia(e.target.value)} />
          </div>

          <div className="grid gap-2">
            <Label htmlFor="e-cnpj">CNPJ</Label>
            <Input
              id="e-cnpj"
              inputMode="numeric"
              placeholder="00.000.000/0000-00"
              value={cnpj}
              onChange={(e) => setCnpj(formatarCnpj(e.target.value))}
              aria-invalid={Boolean(erros.cnpj)}
            />
            {erros.cnpj && <p className="text-destructive text-xs">{erros.cnpj}</p>}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="grid gap-2">
              <Label htmlFor="e-email">E-mail</Label>
              <Input
                id="e-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                aria-invalid={Boolean(erros.email)}
              />
              {erros.email && <p className="text-destructive text-xs">{erros.email}</p>}
            </div>
            <div className="grid gap-2">
              <Label htmlFor="e-telefone">Telefone</Label>
              <Input
                id="e-telefone"
                inputMode="tel"
                placeholder="(00) 00000-0000"
                value={telefone}
                onChange={(e) => setTelefone(formatarTelefone(e.target.value))}
              />
            </div>
          </div>

          <div className="grid gap-2">
            <Label htmlFor="e-endereco">Endereço</Label>
            <Textarea id="e-endereco" rows={2} value={endereco} onChange={(e) => setEndereco(e.target.value)} />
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
