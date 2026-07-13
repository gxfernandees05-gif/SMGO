'use client';

import { useState } from 'react';
import { Menu, LogOut } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from '@/components/ui/sheet';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';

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
  const [menuUsuario, setMenuUsuario] = useState(false);

  return (
    <div className="flex min-h-screen">
      <aside className="hidden w-60 shrink-0 lg:block">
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

          <div className="relative">
            <Button
              variant="ghost"
              className="h-9 gap-2 px-2"
              aria-haspopup="menu"
              aria-expanded={menuUsuario}
              onClick={() => setMenuUsuario((o) => !o)}
            >
              <Avatar className="size-7">
                <AvatarFallback className="text-[11px]">
                  {iniciais(perfil.nome_completo, perfil.email)}
                </AvatarFallback>
              </Avatar>
              <span className="hidden max-w-32 truncate text-sm sm:inline">
                {perfil.nome_completo || perfil.email}
              </span>
            </Button>

            {menuUsuario && (
              <>
                {/* Fecha ao clicar fora */}
                <div className="fixed inset-0 z-30" onClick={() => setMenuUsuario(false)} aria-hidden />
                <div
                  role="menu"
                  className="bg-popover text-popover-foreground absolute right-0 z-40 mt-1 w-56 rounded-lg border p-1 shadow-md"
                >
                  <div className="px-2 py-1.5">
                    <p className="truncate text-sm font-medium">{perfil.nome_completo || '—'}</p>
                    <p className="text-muted-foreground truncate text-xs">{perfil.email}</p>
                  </div>
                  <div className="bg-border my-1 h-px" />
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenuUsuario(false);
                      void sair();
                    }}
                    className="text-destructive hover:bg-accent flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-sm"
                  >
                    <LogOut className="size-4" />
                    Sair
                  </button>
                </div>
              </>
            )}
          </div>
        </header>

        <main className="min-w-0 flex-1 p-4 lg:p-6">{children}</main>
      </div>
    </div>
  );
}
