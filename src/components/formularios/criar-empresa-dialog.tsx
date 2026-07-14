'use client';

import { useState, useTransition } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Loader2, Plus } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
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
import { registrarEmpresa } from '@/app/actions/cadastros';
import { formatarCnpj } from '@/lib/validadores';

/**
 * Cadastra uma nova empresa direto do formulário. Ao concluir, recarrega as
 * opções do select e seleciona a empresa recém-cadastrada (unificada por CNPJ).
 */
export function CriarEmpresaDialog({
  onCriada,
  cnpjInicial = '',
  rotulo = 'Cadastrar nova empresa',
}: {
  onCriada: (id: string) => void;
  cnpjInicial?: string;
  rotulo?: string;
}) {
  const queryClient = useQueryClient();
  const [aberto, setAberto] = useState(false);
  const [pendente, iniciar] = useTransition();
  const [erros, setErros] = useState<Record<string, string>>({});

  const [razaoSocial, setRazaoSocial] = useState('');
  const [nomeFantasia, setNomeFantasia] = useState('');
  const [cnpj, setCnpj] = useState(cnpjInicial);

  function limpar() {
    setRazaoSocial('');
    setNomeFantasia('');
    setCnpj(cnpjInicial);
    setErros({});
  }

  function enviar() {
    setErros({});
    iniciar(async () => {
      const r = await registrarEmpresa({ razao_social: razaoSocial, nome_fantasia: nomeFantasia, cnpj });
      if (!r.ok) {
        if (r.camposComErro) setErros(r.camposComErro);
        toast.error(r.erro);
        return;
      }
      // Recarrega as opções do select para a nova empresa aparecer.
      await queryClient.invalidateQueries({ queryKey: ['opcoes-dinamicas', 'empresas'] });
      onCriada(r.dados.id);
      toast.success('Empresa cadastrada e selecionada.');
      setAberto(false);
      limpar();
    });
  }

  return (
    <Dialog
      open={aberto}
      onOpenChange={(v) => {
        setAberto(v);
        if (!v) limpar();
      }}
    >
      <DialogTrigger
        render={
          <button
            type="button"
            className="text-primary inline-flex items-center gap-1 text-xs font-medium hover:underline"
          >
            <Plus className="size-3.5" />
            {rotulo}
          </button>
        }
      />
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Cadastrar nova empresa</DialogTitle>
          <DialogDescription>
            Informe os dados da empresa. Se o CNPJ já estiver cadastrado, ela será apenas selecionada.
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-4">
          <div className="grid gap-2">
            <Label htmlFor="ne-razao">Razão social</Label>
            <Input
              id="ne-razao"
              value={razaoSocial}
              onChange={(e) => setRazaoSocial(e.target.value)}
              aria-invalid={Boolean(erros.razao_social)}
            />
            {erros.razao_social && <p className="text-destructive text-xs">{erros.razao_social}</p>}
          </div>

          <div className="grid gap-2">
            <Label htmlFor="ne-fantasia">Nome fantasia (opcional)</Label>
            <Input id="ne-fantasia" value={nomeFantasia} onChange={(e) => setNomeFantasia(e.target.value)} />
          </div>

          <div className="grid gap-2">
            <Label htmlFor="ne-cnpj">CNPJ</Label>
            <Input
              id="ne-cnpj"
              inputMode="numeric"
              placeholder="00.000.000/0000-00"
              value={cnpj}
              onChange={(e) => setCnpj(formatarCnpj(e.target.value))}
              aria-invalid={Boolean(erros.cnpj)}
            />
            {erros.cnpj && <p className="text-destructive text-xs">{erros.cnpj}</p>}
          </div>
        </div>

        <DialogFooter>
          <DialogClose render={<Button variant="outline" />}>Cancelar</DialogClose>
          <Button onClick={enviar} disabled={pendente}>
            {pendente && <Loader2 className="size-4 animate-spin" />}
            Cadastrar e selecionar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
