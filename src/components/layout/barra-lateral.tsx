'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { HardHat } from 'lucide-react';
import { cn } from '@/lib/utils';
import { NAVEGACAO_ADMIN, NAVEGACAO_USUARIO, rotaAtiva } from './navegacao';
import type { Perfil } from '@/lib/auth';

export function BarraLateral({ perfil, aoNavegar }: { perfil: Perfil; aoNavegar?: () => void }) {
  const pathname = usePathname();
  const grupos = perfil.role === 'admin' ? NAVEGACAO_ADMIN : NAVEGACAO_USUARIO;

  return (
    <nav className="flex h-full flex-col gap-6 overflow-y-auto p-4" aria-label="Navegação principal">
      <Link href={perfil.role === 'admin' ? '/admin' : '/formularios'} className="flex items-center gap-2.5 px-2">
        <div className="bg-primary/10 text-primary flex size-8 items-center justify-center rounded-lg">
          <HardHat className="size-4" />
        </div>
        <div className="leading-tight">
          <p className="text-sm font-semibold">SMGO</p>
          <p className="text-muted-foreground text-[11px]">Grandes Obras</p>
        </div>
      </Link>

      <div className="flex flex-col gap-5">
        {grupos.map((grupo) => (
          <div key={grupo.rotulo}>
            <p className="text-muted-foreground mb-1.5 px-2 text-[11px] font-medium tracking-wide uppercase">
              {grupo.rotulo}
            </p>
            <ul className="space-y-0.5">
              {grupo.itens.map((item) => {
                const ativo = rotaAtiva(pathname, item);

                return (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      onClick={aoNavegar}
                      aria-current={ativo ? 'page' : undefined}
                      className={cn(
                        'flex items-center gap-2.5 rounded-md px-2 py-2 text-sm transition-colors',
                        ativo
                          ? 'bg-accent text-accent-foreground font-medium'
                          : 'text-muted-foreground hover:bg-accent/50 hover:text-foreground',
                      )}
                    >
                      <item.icone className="size-4 shrink-0" />
                      {item.titulo}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </div>
    </nav>
  );
}
