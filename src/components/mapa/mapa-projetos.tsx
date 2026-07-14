'use client';

import Link from 'next/link';
import { MapContainer, Marker, Popup, TileLayer } from 'react-leaflet';
import { iconePorFase, CORES_FASE } from '@/lib/mapa/icones';
import { formatarPercentual, formatarRelativo, rotular, rotuloSecretaria } from '@/lib/formatadores';
import 'leaflet/dist/leaflet.css';

/** Espelha `vw_projetos_mapa`. Colunas de view são sempre nullable no planner. */
export type ProjetoMapa = {
  id: string | null;
  codigo: string | null;
  nome: string | null;
  latitude: number | null;
  longitude: number | null;
  fase: string | null;
  risco: string | null;
  percentual: number | null;
  ultima_atualizacao: string | null;
  secretaria_sigla: string | null;
  secretaria_nome: string | null;
};

type ProjetoPlotavel = ProjetoMapa & { id: string; latitude: number; longitude: number };

const CENTRO_PADRAO: [number, number] = [-22.9068, -43.1729];

export function MapaProjetos({
  projetos,
  altura = 520,
}: {
  projetos: ProjetoMapa[];
  altura?: number;
}) {
  const comCoordenadas = projetos.filter(
    (p): p is ProjetoPlotavel =>
      p.id !== null && p.latitude !== null && p.longitude !== null,
  );

  // Centraliza na média das coordenadas para não abrir o mapa longe dos pontos.
  const centro: [number, number] = comCoordenadas.length
    ? [
        comCoordenadas.reduce((s, p) => s + p.latitude, 0) / comCoordenadas.length,
        comCoordenadas.reduce((s, p) => s + p.longitude, 0) / comCoordenadas.length,
      ]
    : CENTRO_PADRAO;

  return (
    <div className="overflow-hidden rounded-lg border">
      <MapContainer center={centro} zoom={comCoordenadas.length ? 12 : 10} style={{ height: altura }}>
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />

        {comCoordenadas.map((p) => (
          <Marker key={p.id} position={[p.latitude, p.longitude]} icon={iconePorFase(p.fase)}>
            <Popup>
              <div className="min-w-52 space-y-1.5">
                <p className="text-sm leading-snug font-semibold">{p.nome}</p>
                <p className="font-mono text-[11px] text-neutral-500">{p.codigo}</p>

                <dl className="space-y-0.5 text-xs">
                  <div className="flex justify-between gap-3">
                    <dt className="text-neutral-500">Secretaria</dt>
                    <dd className="text-right font-medium">
                      {rotuloSecretaria(p.secretaria_sigla, p.secretaria_nome)}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-3">
                    <dt className="text-neutral-500">Fase</dt>
                    <dd className="text-right font-medium">{rotular(p.fase)}</dd>
                  </div>
                  <div className="flex justify-between gap-3">
                    <dt className="text-neutral-500">Risco</dt>
                    <dd className="text-right font-medium">{rotular(p.risco)}</dd>
                  </div>
                  <div className="flex justify-between gap-3">
                    <dt className="text-neutral-500">Percentual</dt>
                    <dd className="text-right font-medium">{formatarPercentual(p.percentual)}</dd>
                  </div>
                  <div className="flex justify-between gap-3">
                    <dt className="text-neutral-500">Atualizado</dt>
                    <dd className="text-right font-medium">{formatarRelativo(p.ultima_atualizacao)}</dd>
                  </div>
                </dl>

                <Link
                  href={`/admin/projetos/${p.id}`}
                  className="mt-1 block text-xs font-medium text-sky-600 hover:underline"
                >
                  Ver projeto →
                </Link>
              </div>
            </Popup>
          </Marker>
        ))}
      </MapContainer>

      <div className="bg-card flex flex-wrap items-center gap-3 border-t px-3 py-2">
        {Object.entries(CORES_FASE).map(([fase, cor]) => (
          <span key={fase} className="text-muted-foreground flex items-center gap-1.5 text-[11px]">
            <span className="size-2 rounded-full" style={{ background: cor }} aria-hidden />
            {rotular(fase)}
          </span>
        ))}
      </div>
    </div>
  );
}
