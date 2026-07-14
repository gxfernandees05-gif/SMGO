import L from 'leaflet';

/**
 * O ícone padrão do Leaflet aponta para PNGs por caminho relativo e some sob
 * bundlers (o famoso "marcador invisível"). SVG inline em data URI resolve
 * sem depender de assets no /public.
 *
 * O pin é desenhado com gradiente, borda branca, sombra suave e um miolo
 * branco — visual limpo e legível sobre o mapa claro.
 */

/** Clareia um hex misturando com branco (f entre 0 e 1). */
function clarear(hex: string, f: number): string {
  const h = hex.replace('#', '');
  const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
  const n = parseInt(full, 16);
  const mix = (canal: number) => Math.round(canal + (255 - canal) * f);
  const r = mix((n >> 16) & 255);
  const g = mix((n >> 8) & 255);
  const b = mix(n & 255);
  return `#${((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1)}`;
}

function pin(cor: string): string {
  const claro = clarear(cor, 0.38);

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="44" viewBox="0 0 32 44">
    <defs>
      <linearGradient id="g" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="${claro}"/>
        <stop offset="1" stop-color="${cor}"/>
      </linearGradient>
      <filter id="s" x="-60%" y="-20%" width="220%" height="170%">
        <feDropShadow dx="0" dy="1.6" stdDeviation="1.8" flood-color="#1e293b" flood-opacity="0.35"/>
      </filter>
    </defs>
    <path filter="url(#s)" d="M16 2.5C9.65 2.5 4.5 7.65 4.5 14c0 8.2 11.5 25.5 11.5 25.5S27.5 22.2 27.5 14C27.5 7.65 22.35 2.5 16 2.5z" fill="url(#g)" stroke="#ffffff" stroke-width="2.4"/>
    <circle cx="16" cy="14" r="5.4" fill="#ffffff"/>
    <circle cx="16" cy="14" r="2.5" fill="${cor}"/>
  </svg>`;

  return `data:image/svg+xml;base64,${typeof window === 'undefined' ? Buffer.from(svg).toString('base64') : window.btoa(svg)}`;
}

function criar(cor: string): L.Icon {
  return L.icon({
    iconUrl: pin(cor),
    iconSize: [32, 44],
    iconAnchor: [16, 41],
    popupAnchor: [0, -38],
  });
}

export const CORES_FASE: Record<string, string> = {
  planejamento: '#3b82f6',
  licitacao: '#8b5cf6',
  execucao: '#f59e0b',
  concluido: '#22c55e',
  paralisado: '#ef4444',
  cancelado: '#94a3b8',
};

export function iconePadrao(): L.Icon {
  return criar('#0ea5e9');
}

export function iconePorFase(fase: string | null): L.Icon {
  return criar(CORES_FASE[fase ?? ''] ?? '#0ea5e9');
}
