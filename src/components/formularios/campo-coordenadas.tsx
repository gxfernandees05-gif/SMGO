'use client';

import dynamic from 'next/dynamic';
import { useState } from 'react';
import { MapPin, LocateFixed } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import type { Coordenadas } from '@/lib/formularios/tipos';

// Leaflet toca `window` no import. Sem ssr:false o build quebra.
const MapaSeletor = dynamic(() => import('./mapa-seletor').then((m) => m.MapaSeletor), {
  ssr: false,
  loading: () => <Skeleton className="h-64 w-full rounded-lg" />,
});

type Props = {
  valor: Coordenadas | null;
  onChange: (valor: Coordenadas | null) => void;
  desabilitado?: boolean;
};

export function CampoCoordenadas({ valor, onChange, desabilitado }: Props) {
  const [mostrarMapa, setMostrarMapa] = useState(false);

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
      onChange({ lat: Number(pos.coords.latitude.toFixed(7)), lng: Number(pos.coords.longitude.toFixed(7)) }),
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

      {mostrarMapa && (
        <div className="overflow-hidden rounded-lg border">
          <MapaSeletor valor={valor} onChange={onChange} />
        </div>
      )}
    </div>
  );
}
