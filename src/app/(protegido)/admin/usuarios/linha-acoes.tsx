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
import {
  alternarBloqueioUsuario,
  enviarRedefinicaoSenha,
  excluirUsuario,
} from '@/app/actions/usuarios';
import { DialogoUsuario } from './dialogo-usuario';
import type { Tables } from '@/types/database.types';

type OpcaoSecretaria = Pick<Tables<'secretarias'>, 'id' | 'nome' | 'sigla'>;

type Props = {
  usuario: Tables<'profiles'>;
  secretarias: OpcaoSecretaria[];
};

export function LinhaAcoesUsuario({ usuario, secretarias }: Props) {
  const [editar, setEditar] = useState(false);
  const [confirmarBloqueio, setConfirmarBloqueio] = useState(false);
  const [confirmarExcluir, setConfirmarExcluir] = useState(false);
  const [pendente, iniciar] = useTransition();

  const bloqueado = usuario.status === 'bloqueado';

  function alternarBloqueio() {
    iniciar(async () => {
      const r = await alternarBloqueioUsuario(usuario.id, !bloqueado);
      if (r.ok) toast.success(bloqueado ? 'Usuário desbloqueado.' : 'Usuário bloqueado.');
      else toast.error(r.erro);
      setConfirmarBloqueio(false);
    });
  }

  function excluir() {
    iniciar(async () => {
      const r = await excluirUsuario(usuario.id);
      if (r.ok) toast.success('Usuário excluído.');
      else toast.error(r.erro);
      setConfirmarExcluir(false);
    });
  }

  function redefinirSenha() {
    iniciar(async () => {
      const r = await enviarRedefinicaoSenha(usuario.email);
      if (r.ok) toast.success('E-mail de redefinição enviado.');
      else toast.error(r.erro);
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
          <DropdownMenuItem onClick={redefinirSenha}>Enviar redefinição de senha</DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            variant={bloqueado ? 'default' : 'destructive'}
            onClick={() => setConfirmarBloqueio(true)}
          >
            {bloqueado ? 'Desbloquear' : 'Bloquear'}
          </DropdownMenuItem>
          <DropdownMenuItem variant="destructive" onClick={() => setConfirmarExcluir(true)}>
            Excluir
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <DialogoUsuario
        usuario={usuario}
        secretarias={secretarias}
        open={editar}
        onOpenChange={setEditar}
      />

      <AlertDialog open={confirmarBloqueio} onOpenChange={setConfirmarBloqueio}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{bloqueado ? 'Desbloquear usuário?' : 'Bloquear usuário?'}</AlertDialogTitle>
            <AlertDialogDescription>
              {bloqueado
                ? `${usuario.nome_completo} voltará a acessar o sistema.`
                : `${usuario.nome_completo} deixará de acessar o sistema até ser desbloqueado.`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              variant={bloqueado ? 'default' : 'destructive'}
              onClick={alternarBloqueio}
              disabled={pendente}
            >
              {pendente && <Loader2 className="size-4 animate-spin" />}
              {bloqueado ? 'Desbloquear' : 'Bloquear'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={confirmarExcluir} onOpenChange={setConfirmarExcluir}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir usuário?</AlertDialogTitle>
            <AlertDialogDescription>
              {usuario.nome_completo || usuario.email} será removido definitivamente do sistema. Esta
              ação não pode ser desfeita.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction variant="destructive" onClick={excluir} disabled={pendente}>
              {pendente && <Loader2 className="size-4 animate-spin" />}
              Excluir
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
