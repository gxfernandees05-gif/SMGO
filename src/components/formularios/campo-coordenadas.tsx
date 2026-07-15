'use client';

import dynamic from 'next/dynamic';
import { useState } from 'react';
import { MapPin, LocateFixed, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import type { Coordenadas } from '@/lib/formularios/tipos';

// Leaflet toca `window` no import. Sem ssr:false o build quebra.
const MapaSeletor = dynamic(() => import('./mapa-seletor').then((m) => m.MapaSeletor), {
  ssr: false,
  loading: () => <Skeleton className="h-64 w-full rounded-lg" />,
});

/** Reverse geocoding (OpenStreetMap/Nominatim) → nome da rua marcada. */
async function ruaDoPonto(lat: number, lng: number): Promise<string | null> {
  try {
    const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lng}&zoom=18&addressdetails=1&accept-language=pt-BR`;
    const resp = await fetch(url, { headers: { Accept: 'application/json' } });
    if (!resp.ok) return null;
    const dados = await resp.json();
    const a = dados.address ?? {};
    const rua = a.road ?? a.pedestrian ?? a.footway ?? a.residential ?? a.cycleway ?? null;
    if (rua) return a.house_number ? `${rua}, ${a.house_number}` : rua;
    return dados.display_name ?? null;
  } catch {
    return null;
  }
}

type Props = {
  valor: Coordenadas | null;
  onChange: (valor: Coordenadas | null) => void;
  desabilitado?: boolean;
  /** Chamado com o nome da rua ao marcar um ponto (preenche o endereço). */
  aoEndereco?: (endereco: string) => void;
};

export function CampoCoordenadas({ valor, onChange, desabilitado, aoEndereco }: Props) {
  const [mostrarMapa, setMostrarMapa] = useState(false);
  const [buscando, setBuscando] = useState(false);

  // Marca o ponto e, se possível, preenche o endereço com a rua.
  const marcar = async (coords: Coordenadas | null) => {
    onChange(coords);
    if (!coords || !aoEndereco) return;
    setBuscando(true);
    const rua = await ruaDoPonto(coords.lat, coords.lng);
    setBuscando(false);
    if (rua) aoEndereco(rua);
  };

  const atualizar = (chave: 'lat' | 'lng', texto: string) => {
    const n = Number(texto.replace(',', '.'));
    if (texto === '') {
      // Limpar um dos campos zera o par: o banco exige lat+lng juntos.
      onChange(null);
      return;
    }
    if (!Number.isFinite(n)) return;

    onChange({
      lat: chave === 'lat' ? n : (valor?.lat ?? 0),
      lng: chave === 'lng' ? n : (valor?.lng ?? 0),
    });
  };

  const usarLocalizacaoAtual = () => {
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition((pos) =>
      marcar({ lat: Number(pos.coords.latitude.toFixed(7)), lng: Number(pos.coords.longitude.toFixed(7)) }),
    );
  };

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-3">
        <Input
          inputMode="decimal"
          placeholder="Latitude"
          aria-label="Latitude"
          value={valor?.lat ?? ''}
          disabled={desabilitado}
          onChange={(e) => atualizar('lat', e.target.value)}
        />
        <Input
          inputMode="decimal"
          placeholder="Longitude"
          aria-label="Longitude"
          value={valor?.lng ?? ''}
          disabled={desabilitado}
          onChange={(e) => atualizar('lng', e.target.value)}
        />
      </div>

      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={desabilitado}
          onClick={() => setMostrarMapa((v) => !v)}
        >
          <MapPin className="mr-1.5 size-4" />
          {mostrarMapa ? 'Ocultar mapa' : 'Selecionar no mapa'}
        </Button>

        <Button type="button" variant="ghost" size="sm" disabled={desabilitado} onClick={usarLocalizacaoAtual}>
          <LocateFixed className="mr-1.5 size-4" />
          Usar minha localização
        </Button>

        {valor && (
          <Button type="button" variant="ghost" size="sm" disabled={desabilitado} onClick={() => onChange(null)}>
            Limpar
          </Button>
        )}
      </div>

      {buscando && (
        <p className="text-muted-foreground flex items-center gap-1.5 text-xs">
          <Loader2 className="size-3.5 animate-spin" /> Buscando o endereço da localização…
        </p>
      )}

      {mostrarMapa && (
        <div className="overflow-hidden rounded-lg border">
          <MapaSeletor valor={valor} onChange={marcar} />
        </div>
      )}
    </div>
  );
}
