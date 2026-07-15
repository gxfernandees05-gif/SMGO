'use client';

import { MapContainer, Marker, TileLayer, useMapEvents } from 'react-leaflet';
import { iconePadrao } from '@/lib/mapa/icones';
import type { Coordenadas } from '@/lib/formularios/tipos';
import 'leaflet/dist/leaflet.css';

const CENTRO_PADRAO: Coordenadas = { lat: -22.9068, lng: -43.1729 };

function CapturaCliques({ onChange }: { onChange: (c: Coordenadas) => void }) {
  useMapEvents({
    click(e) {
      onChange({
        lat: Number(e.latlng.lat.toFixed(7)),
        lng: Number(e.latlng.lng.toFixed(7)),
      });
    },
  });
  return null;
}

type Props = {
  valor: Coordenadas | null;
  onChange: (valor: Coordenadas) => void;
};

export function MapaSeletor({ valor, onChange }: Props) {
  const centro = valor ?? CENTRO_PADRAO;

  return (
    <MapContainer center={[centro.lat, centro.lng]} zoom={valor ? 15 : 11} className="h-64 w-full">
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> &copy; <a href="https://carto.com/attributions">CARTO</a>'
        url="https://{s}.basemaps.cartocdn.com/rastertiles/light_all/{z}/{x}/{y}{r}.png"
        subdomains="abcd"
        maxZoom={20}
      />
      <CapturaCliques onChange={onChange} />
      {valor && <Marker position={[valor.lat, valor.lng]} icon={iconePadrao()} />}
    </MapContainer>
  );
}
