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
    <nav
      className="bg-primary text-primary-foreground relative flex h-full flex-col gap-6 overflow-y-auto p-4"
      aria-label="Navegação principal"
    >
      {/* Textura radial sutil (raios), como no sistema institucional. */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 opacity-[0.06]"
        style={{
          background:
            'repeating-conic-gradient(from 0deg at 22% 8%, #fff 0deg 3deg, transparent 3deg 8deg)',
          maskImage: 'radial-gradient(120% 60% at 22% 8%, #000 0%, transparent 70%)',
          WebkitMaskImage: 'radial-gradient(120% 60% at 22% 8%, #000 0%, transparent 70%)',
        }}
      />

      <Link
        href={perfil.role === 'admin' ? '/admin' : '/formularios'}
        className="relative flex items-center gap-2.5 px-1"
      >
        <div className="flex size-9 items-center justify-center rounded-lg bg-white/15 ring-1 ring-white/25">
          <HardHat className="size-5" />
        </div>
        <div className="leading-tight">
          <p className="text-[15px] font-bold tracking-wide">SMGO</p>
          <p className="text-[10px] font-medium tracking-wide text-white/70 uppercase">
            Grandes Obras
          </p>
        </div>
      </Link>

      <div className="relative flex flex-col gap-5">
        {grupos.map((grupo) => (
          <div key={grupo.rotulo}>
            <p className="mb-1.5 px-2 text-[11px] font-semibold tracking-wide text-white/55 uppercase">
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
                          ? 'bg-white/15 font-medium text-white ring-1 ring-white/20'
                          : 'text-white/80 hover:bg-white/10 hover:text-white',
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
