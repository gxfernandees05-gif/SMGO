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
import { alternarAtivoEmpresa } from '@/app/actions/cadastros';
import { DialogoEmpresa } from './dialogo-empresa';
import type { Tables } from '@/types/database.types';

export function LinhaAcoesEmpresa({ empresa }: { empresa: Tables<'empresas'> }) {
  const [editar, setEditar] = useState(false);
  const [confirmar, setConfirmar] = useState(false);
  const [pendente, iniciar] = useTransition();

  const ativo = empresa.ativo;

  function alternar() {
    iniciar(async () => {
      const r = await alternarAtivoEmpresa(empresa.id, !ativo);
      if (r.ok) toast.success(ativo ? 'Empresa desativada.' : 'Empresa reativada.');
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

      <DialogoEmpresa empresa={empresa} open={editar} onOpenChange={setEditar} />

      <AlertDialog open={confirmar} onOpenChange={setConfirmar}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{ativo ? 'Desativar empresa?' : 'Reativar empresa?'}</AlertDialogTitle>
            <AlertDialogDescription>
              {ativo
                ? `"${empresa.razao_social}" deixará de aparecer em novos vínculos. O histórico é preservado.`
                : `"${empresa.razao_social}" voltará a ficar disponível.`}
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
