'use client';

import dynamic from 'next/dynamic';
import { Skeleton } from '@/components/ui/skeleton';
import type { ProjetoMapa } from './mapa-projetos';

/**
 * Leaflet acessa `window` no momento do import, então o componente precisa
 * ficar fora do bundle de servidor. Como `ssr: false` só é permitido em
 * Client Components, este wrapper existe para ser importado por páginas
 * de servidor.
 */
const Mapa = dynamic(() => import('./mapa-projetos').then((m) => m.MapaProjetos), {
  ssr: false,
  loading: () => <Skeleton className="h-[520px] w-full rounded-lg" />,
});

export function MapaProjetosLazy({
  projetos,
  altura,
  baseProjeto,
}: {
  projetos: ProjetoMapa[];
  altura?: number;
  baseProjeto?: string;
}) {
  return <Mapa projetos={projetos} altura={altura} baseProjeto={baseProjeto} />;
}
