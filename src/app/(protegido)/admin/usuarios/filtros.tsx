'use client';

import { useState, useTransition } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Search, Loader2 } from 'lucide-react';

import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

const TODOS = '__todos__';

// O Select do Base UI mostra o VALOR, não o rótulo do item selecionado. Sem
// este mapa, o gatilho exibiria "admin" e "__todos__" em vez do texto legível.
const PAPEIS = [
  { valor: TODOS, rotulo: 'Todos os papéis' },
  { valor: 'admin', rotulo: 'Administrador' },
  { valor: 'usuario', rotulo: 'Usuário' },
];

const STATUS = [
  { valor: TODOS, rotulo: 'Todos os status' },
  { valor: 'ativo', rotulo: 'Ativo' },
  { valor: 'bloqueado', rotulo: 'Bloqueado' },
  { valor: 'pendente', rotulo: 'Pendente' },
];

export function FiltrosUsuarios() {
  const router = useRouter();
  const params = useSearchParams();
  const [pendente, iniciar] = useTransition();
  const [busca, setBusca] = useState(params.get('q') ?? '');

  function aplicar(mudancas: Record<string, string>) {
    const proximos = new URLSearchParams(params.toString());
    for (const [chave, valor] of Object.entries(mudancas)) {
      if (valor === '' || valor === TODOS) proximos.delete(chave);
      else proximos.set(chave, valor);
    }
    iniciar(() => router.replace(`?${proximos.toString()}`, { scroll: false }));
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <form
        className="relative flex-1 sm:max-w-xs"
        onSubmit={(e) => {
          e.preventDefault();
          aplicar({ q: busca.trim() });
        }}
      >
        <Search className="text-muted-foreground pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2" />
        {pendente && <Loader2 className="text-muted-foreground absolute top-1/2 right-2.5 size-4 -translate-y-1/2 animate-spin" />}
        <Input
          className="pl-8"
          placeholder="Buscar por nome ou e-mail…"
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
        />
      </form>

      <Select value={params.get('papel') ?? TODOS} onValueChange={(v) => aplicar({ papel: v ?? '' })}>
        <SelectTrigger className="w-40">
          <SelectValue opcoes={PAPEIS} />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={TODOS}>Todos os papéis</SelectItem>
          <SelectItem value="admin">Administrador</SelectItem>
          <SelectItem value="usuario">Usuário</SelectItem>
        </SelectContent>
      </Select>

      <Select value={params.get('status') ?? TODOS} onValueChange={(v) => aplicar({ status: v ?? '' })}>
        <SelectTrigger className="w-40">
          <SelectValue opcoes={STATUS} />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={TODOS}>Todos os status</SelectItem>
          <SelectItem value="ativo">Ativo</SelectItem>
          <SelectItem value="bloqueado">Bloqueado</SelectItem>
          <SelectItem value="pendente">Pendente</SelectItem>
        </SelectContent>
      </Select>
    </div>
  );
}
