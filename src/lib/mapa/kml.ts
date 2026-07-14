import type { ProjetoMapa } from '@/components/mapa/mapa-projetos';
import { CORES_FASE } from './icones';

function escaparXml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** #rrggbb -> aabbggrr (formato de cor do KML: alpha, blue, green, red). */
function corKml(hex: string): string {
  const h = hex.replace('#', '');
  const r = h.slice(0, 2);
  const g = h.slice(2, 4);
  const b = h.slice(4, 6);
  return `ff${b}${g}${r}`;
}

type ProjetoPlotavel = ProjetoMapa & { latitude: number; longitude: number };

/** Gera um documento KML com um Placemark por projeto georreferenciado. */
export function projetosParaKml(projetos: ProjetoMapa[]): string {
  const comCoord = projetos.filter(
    (p): p is ProjetoPlotavel => p.latitude !== null && p.longitude !== null,
  );

  const estilos = Object.entries(CORES_FASE)
    .map(
      ([fase, cor]) => `    <Style id="fase-${fase}">
      <IconStyle>
        <color>${corKml(cor)}</color>
        <scale>1.1</scale>
        <Icon><href>http://maps.google.com/mapfiles/kml/paddle/wht-blank.png</href></Icon>
      </IconStyle>
    </Style>`,
    )
    .join('\n');

  const placemarks = comCoord
    .map((p) => {
      const nome = escaparXml(p.nome ?? p.codigo ?? 'Projeto');
      const fase = p.fase ?? '';
      const descricao = [
        p.codigo ? `Código: ${p.codigo}` : null,
        p.secretaria_sigla
          ? `Secretaria: ${p.secretaria_sigla}${p.secretaria_nome ? ` — ${p.secretaria_nome}` : ''}`
          : null,
        p.fase ? `Fase: ${p.fase}` : null,
        p.risco ? `Risco: ${p.risco}` : null,
        p.percentual != null ? `Execução: ${p.percentual}%` : null,
      ]
        .filter(Boolean)
        .join('\n');

      return `    <Placemark>
      <name>${nome}</name>
      <description>${escaparXml(descricao)}</description>
      <styleUrl>#fase-${fase}</styleUrl>
      <Point><coordinates>${p.longitude},${p.latitude},0</coordinates></Point>
    </Placemark>`;
    })
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2">
  <Document>
    <name>Projetos e obras — SMGO</name>
${estilos}
${placemarks}
  </Document>
</kml>`;
}
