import L from 'leaflet';

/**
 * O ícone padrão do Leaflet aponta para PNGs por caminho relativo e some sob
 * bundlers (o famoso "marcador invisível"). SVG inline em data URI resolve
 * sem depender de assets no /public.
 */
function pin(cor: string, corBorda = '#0b0b0c'): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="26" height="38" viewBox="0 0 26 38">
    <path d="M13 0C5.82 0 0 5.82 0 13c0 9.75 13 25 13 25s13-15.25 13-25c0-7.18-5.82-13-13-13z" fill="${cor}" stroke="${corBorda}" stroke-width="1.5"/>
    <circle cx="13" cy="13" r="5" fill="${corBorda}" fill-opacity="0.85"/>
  </svg>`;

  return `data:image/svg+xml;base64,${typeof window === 'undefined' ? Buffer.from(svg).toString('base64') : window.btoa(svg)}`;
}

function criar(cor: string): L.Icon {
  return L.icon({
    iconUrl: pin(cor),
    iconSize: [26, 38],
    iconAnchor: [13, 38],
    popupAnchor: [0, -34],
  });
}

export const CORES_FASE: Record<string, string> = {
  planejamento: '#60a5fa',
  licitacao: '#c084fc',
  execucao: '#fbbf24',
  concluido: '#4ade80',
  paralisado: '#f87171',
  cancelado: '#94a3b8',
};

export function iconePadrao(): L.Icon {
  return criar('#38bdf8');
}

export function iconePorFase(fase: string | null): L.Icon {
  return criar(CORES_FASE[fase ?? ''] ?? '#38bdf8');
}
