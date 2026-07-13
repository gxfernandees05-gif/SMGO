'use client';

import Link from 'next/link';
import Image from 'next/image';
import { usePathname } from 'next/navigation';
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
      {/* Marca d'água: marcos de Maricá em vermelho mais escuro, tom-sobre-tom.
          O wrapper recorta o excedente da imagem ampliada. */}
      <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
        <Image
          src="/skyline-marica-v.png"
          alt=""
          fill
          sizes="240px"
          className="scale-[1.35] select-none object-contain object-center opacity-50"
        />
      </div>
      <Link
        href={perfil.role === 'admin' ? '/admin' : '/formularios'}
        className="relative block px-1 pt-1 transition-opacity hover:opacity-90"
        aria-label="SMGO — Secretaria de Grandes Obras · Prefeitura de Maricá"
      >
        <Image
          src="/logo-smgo-branca.png"
          alt="SMGO — Secretaria de Grandes Obras, Prefeitura de Maricá"
          width={450}
          height={228}
          priority
          className="mx-auto h-auto w-4/5 max-w-44"
        />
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
