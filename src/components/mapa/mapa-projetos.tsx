'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { Download } from 'lucide-react';
import { MapContainer, Marker, Popup, TileLayer } from 'react-leaflet';

import { Button } from '@/components/ui/button';
import { iconePorFase, CORES_FASE } from '@/lib/mapa/icones';
import { projetosParaKml } from '@/lib/mapa/kml';
import { kmlParaKmz } from '@/lib/mapa/kmz';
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
const ORDEM_FASE = Object.keys(CORES_FASE);

export function MapaProjetos({
  projetos,
  altura = 520,
  baseProjeto = '/admin/projetos',
}: {
  projetos: ProjetoMapa[];
  altura?: number;
  baseProjeto?: string;
}) {
  const comCoordenadas = useMemo(
    () =>
      projetos.filter(
        (p): p is ProjetoPlotavel => p.id !== null && p.latitude !== null && p.longitude !== null,
      ),
    [projetos],
  );

  // Valores presentes nos dados, para montar os filtros.
  const fasesPresentes = useMemo(
    () =>
      ORDEM_FASE.filter((f) => comCoordenadas.some((p) => p.fase === f)),
    [comCoordenadas],
  );
  const riscosPresentes = useMemo(
    () => [...new Set(comCoordenadas.map((p) => p.risco).filter((r): r is string => Boolean(r)))],
    [comCoordenadas],
  );
  const secretariasPresentes = useMemo(() => {
    const mapa = new Map<string, string>();
    for (const p of comCoordenadas) {
      if (p.secretaria_sigla) {
        mapa.set(p.secretaria_sigla, rotuloSecretaria(p.secretaria_sigla, p.secretaria_nome));
      }
    }
    return [...mapa.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, [comCoordenadas]);

  const [fasesAtivas, setFasesAtivas] = useState<Set<string>>(() => new Set(ORDEM_FASE));
  const [secretaria, setSecretaria] = useState('todas');
  const [risco, setRisco] = useState('todos');
  const [base, setBase] = useState<'ruas' | 'satelite'>('ruas');

  const filtrados = useMemo(
    () =>
      comCoordenadas.filter(
        (p) =>
          (p.fase ? fasesAtivas.has(p.fase) : true) &&
          (secretaria === 'todas' || p.secretaria_sigla === secretaria) &&
          (risco === 'todos' || p.risco === risco),
      ),
    [comCoordenadas, fasesAtivas, secretaria, risco],
  );

  const centro: [number, number] = comCoordenadas.length
    ? [
        comCoordenadas.reduce((s, p) => s + p.latitude, 0) / comCoordenadas.length,
        comCoordenadas.reduce((s, p) => s + p.longitude, 0) / comCoordenadas.length,
      ]
    : CENTRO_PADRAO;

  function alternarFase(fase: string) {
    setFasesAtivas((prev) => {
      const nova = new Set(prev);
      if (nova.has(fase)) nova.delete(fase);
      else nova.add(fase);
      return nova;
    });
  }

  function exportarKmz() {
    const blob = kmlParaKmz(projetosParaKml(filtrados));
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'projetos-smgo.kmz';
    a.click();
    URL.revokeObjectURL(url);
  }

  const selectClass =
    'border-input bg-background text-foreground rounded-md border px-2 py-1 text-xs';

  return (
    <div className="overflow-hidden rounded-lg border">
      {/* Filtros + exportação */}
      <div className="bg-card flex flex-wrap items-center gap-2 border-b px-3 py-2">
        {fasesPresentes.map((fase) => {
          const ativa = fasesAtivas.has(fase);
          return (
            <button
              key={fase}
              type="button"
              onClick={() => alternarFase(fase)}
              aria-pressed={ativa}
              className={`flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${
                ativa ? 'bg-muted text-foreground' : 'text-muted-foreground opacity-50'
              }`}
            >
              <span className="size-2 rounded-full" style={{ background: CORES_FASE[fase] }} aria-hidden />
              {rotular(fase)}
            </button>
          );
        })}

        <div className="flex-1" />

        {secretariasPresentes.length > 1 && (
          <select
            aria-label="Filtrar por secretaria"
            className={selectClass}
            value={secretaria}
            onChange={(e) => setSecretaria(e.target.value)}
          >
            <option value="todas">Todas as secretarias</option>
            {secretariasPresentes.map(([sigla, rotulo]) => (
              <option key={sigla} value={sigla}>
                {rotulo}
              </option>
            ))}
          </select>
        )}

        {riscosPresentes.length > 1 && (
          <select
            aria-label="Filtrar por risco"
            className={selectClass}
            value={risco}
            onChange={(e) => setRisco(e.target.value)}
          >
            <option value="todos">Todos os riscos</option>
            {riscosPresentes.map((r) => (
              <option key={r} value={r}>
                Risco {rotular(r).toLowerCase()}
              </option>
            ))}
          </select>
        )}

        {/* Mapa / Satélite */}
        <div className="border-input flex overflow-hidden rounded-md border text-xs">
          <button
            type="button"
            onClick={() => setBase('ruas')}
            aria-pressed={base === 'ruas'}
            className={`px-2.5 py-1 font-medium transition ${
              base === 'ruas' ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-muted'
            }`}
          >
            Mapa
          </button>
          <button
            type="button"
            onClick={() => setBase('satelite')}
            aria-pressed={base === 'satelite'}
            className={`px-2.5 py-1 font-medium transition ${
              base === 'satelite'
                ? 'bg-primary text-primary-foreground'
                : 'text-muted-foreground hover:bg-muted'
            }`}
          >
            Satélite
          </button>
        </div>

        <Button
          variant="outline"
          size="sm"
          onClick={exportarKmz}
          disabled={filtrados.length === 0}
          title="Exportar os projetos filtrados para KMZ (Google Earth)"
        >
          <Download className="size-3.5" />
          KMZ
        </Button>
      </div>

      <MapContainer
        center={centro}
        zoom={comCoordenadas.length ? 12 : 10}
        style={{ height: altura }}
        className={base === 'ruas' ? 'mapa-vivo' : undefined}
      >
        {base === 'satelite' ? (
          <>
            <TileLayer
              key="satelite"
              attribution="Tiles &copy; Esri — Source: Esri, Maxar, Earthstar Geographics, and the GIS User Community"
              url="https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}"
              maxZoom={19}
            />
            <TileLayer
              key="satelite-rotulos"
              url="https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}"
              maxZoom={19}
            />
          </>
        ) : (
          <TileLayer
            key="ruas"
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> &copy; <a href="https://carto.com/attributions">CARTO</a>'
            url="https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png"
            subdomains="abcd"
            maxZoom={20}
          />
        )}

        {filtrados.map((p) => (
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
                  href={`${baseProjeto}/${p.id}`}
                  className="mt-1 block text-xs font-medium text-sky-600 hover:underline"
                >
                  Ver projeto →
                </Link>
              </div>
            </Popup>
          </Marker>
        ))}
      </MapContainer>

      <div className="bg-card text-muted-foreground border-t px-3 py-2 text-[11px]">
        Mostrando {filtrados.length} de {comCoordenadas.length} projeto(s) georreferenciado(s).
      </div>
    </div>
  );
}
