'use client';

import { useState, useTransition, type ReactElement } from 'react';
import { Loader2 } from 'lucide-react';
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
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import {
  criarUsuario,
  atualizarUsuario,
  type EntradaCriarUsuario,
} from '@/app/actions/usuarios';
import type { Tables } from '@/types/database.types';

const SEM_VINCULO = '__nenhum__';

type OpcaoSecretaria = Pick<Tables<'secretarias'>, 'id' | 'nome' | 'sigla'>;

type Props = {
  secretarias: OpcaoSecretaria[];
  usuario?: Tables<'profiles'>;
  trigger?: ReactElement;
  open?: boolean;
  onOpenChange?: (aberto: boolean) => void;
};

export function DialogoUsuario({ secretarias, usuario, trigger, open, onOpenChange }: Props) {
  const editando = Boolean(usuario);
  const [interno, setInterno] = useState(false);
  const aberto = open ?? interno;
  const setAberto = onOpenChange ?? setInterno;

  const [pendente, iniciar] = useTransition();
  const [erros, setErros] = useState<Record<string, string>>({});

  const [nome, setNome] = useState(usuario?.nome_completo ?? '');
  const [email, setEmail] = useState(usuario?.email ?? '');
  const [role, setRole] = useState<'admin' | 'usuario'>(usuario?.role ?? 'usuario');
  const [secretariaId, setSecretariaId] = useState(usuario?.secretaria_id ?? SEM_VINCULO);
  const [senha, setSenha] = useState('');

  function reiniciar() {
    setErros({});
    if (!editando) {
      setNome('');
      setEmail('');
      setRole('usuario');
      setSecretariaId(SEM_VINCULO);
      setSenha('');
    }
  }

  function enviar() {
    setErros({});
    const base = {
      nome_completo: nome,
      role,
      secretaria_id: secretariaId === SEM_VINCULO ? '' : secretariaId,
    };

    iniciar(async () => {
      const resultado = editando
        ? await atualizarUsuario(usuario!.id, base)
        : await criarUsuario({ ...base, email, senha } as EntradaCriarUsuario);

      if (resultado.ok) {
        toast.success(editando ? 'Usuário atualizado.' : 'Usuário criado.');
        setAberto(false);
        reiniciar();
      } else {
        if (resultado.camposComErro) setErros(resultado.camposComErro);
        toast.error(resultado.erro);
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
          <DialogTitle>{editando ? 'Editar usuário' : 'Novo usuário'}</DialogTitle>
          <DialogDescription>
            {editando
              ? 'Atualize os dados e o papel do usuário.'
              : 'Cadastre um novo servidor. Deixe a senha em branco para que ele a defina pela redefinição.'}
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-4">
          <div className="grid gap-2">
            <Label htmlFor="u-nome">Nome completo</Label>
            <Input
              id="u-nome"
              value={nome}
              onChange={(e) => setNome(e.target.value)}
              aria-invalid={Boolean(erros.nome_completo)}
            />
            {erros.nome_completo && <p className="text-destructive text-xs">{erros.nome_completo}</p>}
          </div>

          <div className="grid gap-2">
            <Label htmlFor="u-email">E-mail</Label>
            <Input
              id="u-email"
              type="email"
              value={email}
              disabled={editando}
              onChange={(e) => setEmail(e.target.value)}
              aria-invalid={Boolean(erros.email)}
            />
            {editando && (
              <p className="text-muted-foreground text-xs">
                O e-mail é a identidade da conta e não pode ser alterado aqui.
              </p>
            )}
            {erros.email && <p className="text-destructive text-xs">{erros.email}</p>}
          </div>

          <div className="grid gap-2">
            <Label>Papel</Label>
            <Select value={role} onValueChange={(v) => setRole(v as 'admin' | 'usuario')}>
              <SelectTrigger className="w-full">
                <SelectValue
                  opcoes={[
                    { valor: 'usuario', rotulo: 'Usuário' },
                    { valor: 'admin', rotulo: 'Administrador' },
                  ]}
                />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="usuario">Usuário</SelectItem>
                <SelectItem value="admin">Administrador</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="grid gap-2">
            <Label>Secretaria</Label>
            <Select value={secretariaId} onValueChange={(v) => setSecretariaId(v ?? SEM_VINCULO)}>
              <SelectTrigger className="w-full">
                <SelectValue
                  opcoes={[
                    { valor: SEM_VINCULO, rotulo: 'Nenhuma' },
                    ...secretarias.map((s) => ({ valor: s.id, rotulo: `${s.sigla} — ${s.nome}` })),
                  ]}
                />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={SEM_VINCULO}>Nenhuma</SelectItem>
                {secretarias.map((s) => (
                  <SelectItem key={s.id} value={s.id}>
                    {s.sigla} — {s.nome}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {!editando && (
            <div className="grid gap-2">
              <Label htmlFor="u-senha">Senha inicial (opcional)</Label>
              <Input
                id="u-senha"
                type="password"
                autoComplete="new-password"
                placeholder="Mínimo 8 caracteres"
                value={senha}
                onChange={(e) => setSenha(e.target.value)}
                aria-invalid={Boolean(erros.senha)}
              />
              {erros.senha && <p className="text-destructive text-xs">{erros.senha}</p>}
            </div>
          )}
        </div>

        <DialogFooter>
          <DialogClose render={<Button variant="outline" />}>Cancelar</DialogClose>
          <Button onClick={enviar} disabled={pendente}>
            {pendente && <Loader2 className="size-4 animate-spin" />}
            {editando ? 'Salvar' : 'Criar usuário'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
