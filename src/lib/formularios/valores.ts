import {
  chaveTextoLivre,
  type ArquivoAnexado,
  type CampoFormulario,
  type Coordenadas,
  type ValoresFormulario,
} from './tipos';
import { formatarMoeda, formatarData, formatarNumero } from '@/lib/formatadores';
import { formatarCnpj, formatarTelefone } from '@/lib/validadores';

/** Mapas id -> rótulo para os campos com `config.fonte` (bairros, empresas, secretarias). */
export type MapasFonte = {
  bairros?: Map<string, string>;
  empresas?: Map<string, string>;
  secretarias?: Map<string, string>;
};

/** Tipos cujo valor fica mais legível em fonte monoespaçada. */
export const CAMPOS_MONO: ReadonlySet<string> = new Set(['cnpj', 'coordenadas']);

export function valorVazio(v: unknown): boolean {
  return (
    v === null ||
    v === undefined ||
    v === '' ||
    (Array.isArray(v) && v.length === 0) ||
    (typeof v === 'object' && !Array.isArray(v) && Object.keys(v as object).length === 0)
  );
}

function rotuloOpcao(campo: CampoFormulario, valor: string, mapas: MapasFonte): string {
  const fonte = campo.config.fonte;
  if (fonte === 'bairros' || fonte === 'empresas' || fonte === 'secretarias') {
    const mapa = mapas[fonte];
    if (mapa) return mapa.get(valor) ?? valor;
  }
  return campo.opcoes.find((o) => o.valor === valor)?.rotulo ?? valor;
}

function complementoLivre(campo: CampoFormulario, dados: ValoresFormulario): string {
  const extra = dados[chaveTextoLivre(campo.chave)];
  return typeof extra === 'string' && extra.trim() !== '' ? ` (${extra.trim()})` : '';
}

/** Valor legível de um campo. '—' quando vazio. */
export function valorLegivel(campo: CampoFormulario, dados: ValoresFormulario, mapas: MapasFonte): string {
  const v = dados[campo.chave];
  if (valorVazio(v)) return '—';

  switch (campo.tipo) {
    case 'moeda':
      return formatarMoeda(v as number);
    case 'percentual':
      return `${formatarNumero(v as number)}%`;
    case 'inteiro':
    case 'decimal':
      return formatarNumero(v as number);
    case 'data':
      return formatarData(v as string);
    case 'booleano':
      return v ? 'Sim' : 'Não';
    case 'cnpj':
      return formatarCnpj(String(v));
    case 'telefone':
      return formatarTelefone(String(v));
    case 'coordenadas': {
      const c = v as Coordenadas;
      return c?.lat != null && c?.lng != null ? `${c.lat}, ${c.lng}` : '—';
    }
    case 'arquivo': {
      const arr = v as ArquivoAnexado[];
      return Array.isArray(arr) ? arr.map((a) => a.nome).join(', ') : '—';
    }
    case 'select':
    case 'radio':
      return rotuloOpcao(campo, String(v), mapas) + complementoLivre(campo, dados);
    case 'checkbox': {
      const arr = (v as string[]).map((x) => rotuloOpcao(campo, x, mapas));
      return arr.join(', ') + complementoLivre(campo, dados);
    }
    default:
      return String(v);
  }
}
