'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Menu, LogOut, User as UserIcon } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from '@/components/ui/sheet';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';

import { BarraLateral } from './barra-lateral';
import { Notificacoes } from './notificacoes';
import { sair } from '@/app/actions/auth';
import type { Perfil } from '@/lib/auth';

function iniciais(nome: string, email: string): string {
  const base = nome.trim() || email;
  return base
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('');
}

export function AppShell({ perfil, children }: { perfil: Perfil; children: React.ReactNode }) {
  const [menuAberto, setMenuAberto] = useState(false);

  return (
    <div className="flex min-h-screen">
      <aside className="bg-card hidden w-60 shrink-0 border-r lg:block">
        <div className="sticky top-0 h-screen">
          <BarraLateral perfil={perfil} />
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="bg-background/80 supports-[backdrop-filter]:bg-background/60 sticky top-0 z-20 flex h-14 items-center gap-2 border-b px-4 backdrop-blur">
          <Sheet open={menuAberto} onOpenChange={setMenuAberto}>
            {/* Base UI compõe elementos via `render`, não via asChild. */}
            <SheetTrigger
              render={<Button variant="ghost" size="icon" className="lg:hidden" aria-label="Abrir menu" />}
            >
              <Menu className="size-4" />
            </SheetTrigger>
            <SheetContent side="left" className="w-64 p-0">
              <SheetTitle className="sr-only">Navegação</SheetTitle>
              <BarraLateral perfil={perfil} aoNavegar={() => setMenuAberto(false)} />
            </SheetContent>
          </Sheet>

          <div className="flex-1" />

          <Notificacoes />

          <DropdownMenu>
            <DropdownMenuTrigger render={<Button variant="ghost" className="h-9 gap-2 px-2" />}>
              <Avatar className="size-7">
                <AvatarFallback className="text-[11px]">
                  {iniciais(perfil.nome_completo, perfil.email)}
                </AvatarFallback>
              </Avatar>
              <span className="hidden max-w-32 truncate text-sm sm:inline">
                {perfil.nome_completo || perfil.email}
              </span>
            </DropdownMenuTrigger>

            <DropdownMenuContent align="end" className="w-56">
              <DropdownMenuLabel className="font-normal">
                <p className="truncate text-sm font-medium">{perfil.nome_completo || '—'}</p>
                <p className="text-muted-foreground truncate text-xs">{perfil.email}</p>
                <Badge variant="secondary" className="mt-1.5 text-[10px]">
                  {perfil.role === 'admin' ? 'Administrador' : 'Usuário'}
                </Badge>
              </DropdownMenuLabel>

              <DropdownMenuSeparator />

              <DropdownMenuItem nativeButton={false} render={<Link href="/perfil" />}>
                <UserIcon className="mr-2 size-4" />
                Meu perfil
              </DropdownMenuItem>

              <DropdownMenuSeparator />

              <DropdownMenuItem
                onSelect={(e) => {
                  e.preventDefault();
                  void sair();
                }}
                className="text-destructive focus:text-destructive"
              >
                <LogOut className="mr-2 size-4" />
                Sair
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </header>

        <main className="min-w-0 flex-1 p-4 lg:p-6">{children}</main>
      </div>
    </div>
  );
}
