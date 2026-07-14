/**
 * Empacota um KML num KMZ (ZIP com um único arquivo `doc.kml`, sem compressão).
 * Implementação mínima do formato ZIP (método "store") — sem dependências.
 */

const TABELA_CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = TABELA_CRC[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** Converte um KML (string) em um Blob KMZ pronto para download. */
export function kmlParaKmz(kml: string): Blob {
  const enc = new TextEncoder();
  const dados = enc.encode(kml);
  const nome = enc.encode('doc.kml');
  const crc = crc32(dados);
  const tam = dados.length;

  const local = new Uint8Array(30 + nome.length);
  const lv = new DataView(local.buffer);
  lv.setUint32(0, 0x04034b50, true); // assinatura local
  lv.setUint16(4, 20, true); // versão necessária
  lv.setUint16(6, 0, true); // flags
  lv.setUint16(8, 0, true); // método: store
  lv.setUint16(10, 0, true); // hora
  lv.setUint16(12, 0, true); // data
  lv.setUint32(14, crc, true);
  lv.setUint32(18, tam, true); // tamanho comprimido
  lv.setUint32(22, tam, true); // tamanho original
  lv.setUint16(26, nome.length, true);
  lv.setUint16(28, 0, true); // extra
  local.set(nome, 30);

  const central = new Uint8Array(46 + nome.length);
  const cv = new DataView(central.buffer);
  cv.setUint32(0, 0x02014b50, true); // assinatura central
  cv.setUint16(4, 20, true); // versão criadora
  cv.setUint16(6, 20, true); // versão necessária
  cv.setUint16(8, 0, true);
  cv.setUint16(10, 0, true); // método
  cv.setUint16(12, 0, true);
  cv.setUint16(14, 0, true);
  cv.setUint32(16, crc, true);
  cv.setUint32(20, tam, true);
  cv.setUint32(24, tam, true);
  cv.setUint16(28, nome.length, true);
  cv.setUint16(30, 0, true); // extra
  cv.setUint16(32, 0, true); // comentário
  cv.setUint16(34, 0, true); // disco
  cv.setUint16(36, 0, true); // attrs internos
  cv.setUint32(38, 0, true); // attrs externos
  cv.setUint32(42, 0, true); // offset do header local
  central.set(nome, 46);

  const offsetCentral = local.length + dados.length;
  const fim = new Uint8Array(22);
  const fv = new DataView(fim.buffer);
  fv.setUint32(0, 0x06054b50, true); // assinatura EOCD
  fv.setUint16(4, 0, true);
  fv.setUint16(6, 0, true);
  fv.setUint16(8, 1, true); // entradas neste disco
  fv.setUint16(10, 1, true); // total de entradas
  fv.setUint32(12, central.length, true); // tamanho do diretório central
  fv.setUint32(16, offsetCentral, true); // offset do diretório central
  fv.setUint16(20, 0, true); // comentário

  return new Blob([local, dados, central, fim], {
    type: 'application/vnd.google-earth.kmz',
  });
}
