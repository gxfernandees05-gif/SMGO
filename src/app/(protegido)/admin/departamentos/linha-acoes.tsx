'use client';

import { useState, useTransition } from 'react';
import { MoreHorizontal, Loader2 } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { alternarAtivoDepartamento } from '@/app/actions/cadastros';
import { DialogoDepartamento } from './dialogo-departamento';
import type { Tables } from '@/types/database.types';

type OpcaoSecretaria = Pick<Tables<'secretarias'>, 'id' | 'nome' | 'sigla'>;

export function LinhaAcoesDepartamento({
  departamento,
  secretarias,
}: {
  departamento: Tables<'departamentos'>;
  secretarias: OpcaoSecretaria[];
}) {
  const [editar, setEditar] = useState(false);
  const [confirmar, setConfirmar] = useState(false);
  const [pendente, iniciar] = useTransition();

  const ativo = departamento.ativo;

  function alternar() {
    iniciar(async () => {
      const r = await alternarAtivoDepartamento(departamento.id, !ativo);
      if (r.ok) toast.success(ativo ? 'Departamento desativado.' : 'Departamento reativado.');
      else toast.error(r.erro);
      setConfirmar(false);
    });
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" />}>
          <MoreHorizontal />
          <span className="sr-only">Ações</span>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onClick={() => setEditar(true)}>Editar</DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem variant={ativo ? 'destructive' : 'default'} onClick={() => setConfirmar(true)}>
            {ativo ? 'Desativar' : 'Reativar'}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <DialogoDepartamento
        secretarias={secretarias}
        departamento={departamento}
        open={editar}
        onOpenChange={setEditar}
      />

      <AlertDialog open={confirmar} onOpenChange={setConfirmar}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{ativo ? 'Desativar departamento?' : 'Reativar departamento?'}</AlertDialogTitle>
            <AlertDialogDescription>
              {ativo
                ? `"${departamento.nome}" deixará de aparecer em novos vínculos.`
                : `"${departamento.nome}" voltará a ficar disponível.`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction variant={ativo ? 'destructive' : 'default'} onClick={alternar} disabled={pendente}>
              {pendente && <Loader2 className="size-4 animate-spin" />}
              {ativo ? 'Desativar' : 'Reativar'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
