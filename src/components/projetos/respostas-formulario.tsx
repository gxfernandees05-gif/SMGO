import {
  chaveTextoLivre,
  type ArquivoAnexado,
  type CampoFormulario,
  type Coordenadas,
  type SchemaFormulario,
  type ValoresFormulario,
} from '@/lib/formularios/tipos';
import { formatarMoeda, formatarData, formatarNumero } from '@/lib/formatadores';
import { formatarCnpj, formatarTelefone } from '@/lib/validadores';

/** Mapas id -> rótulo para os campos com `config.fonte` (bairros, empresas, secretarias). */
export type MapasFonte = {
  bairros?: Map<string, string>;
  empresas?: Map<string, string>;
  secretarias?: Map<string, string>;
};

function vazio(v: unknown): boolean {
  return (
    v === null ||
    v === undefined ||
    v === '' ||
    (Array.isArray(v) && v.length === 0) ||
    (typeof v === 'object' && !Array.isArray(v) && Object.keys(v as object).length === 0)
  );
}

/** Resolve um valor de opção para o rótulo legível. */
function rotuloOpcao(campo: CampoFormulario, valor: string, mapas: MapasFonte): string {
  const fonte = campo.config.fonte;
  if (fonte === 'bairros' || fonte === 'empresas' || fonte === 'secretarias') {
    const mapa = mapas[fonte];
    if (mapa) return mapa.get(valor) ?? valor;
  }
  return campo.opcoes.find((o) => o.valor === valor)?.rotulo ?? valor;
}

/** Texto complementar de uma opção "Outro: ____", se houver. */
function complementoLivre(campo: CampoFormulario, dados: ValoresFormulario): string {
  const extra = dados[chaveTextoLivre(campo.chave)];
  return typeof extra === 'string' && extra.trim() !== '' ? ` (${extra.trim()})` : '';
}

/** Valor legível de um campo (exportado para teste). '—' quando vazio. */
export function valorLegivel(campo: CampoFormulario, dados: ValoresFormulario, mapas: MapasFonte): string {
  const v = dados[campo.chave];
  if (vazio(v)) return '—';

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

/**
 * Ficha completa: todas as respostas de uma submissão, agrupadas por seção.
 * Mostra apenas os campos preenchidos (as "informações informadas"). Campos de
 * texto longo ganham a largura toda; os demais entram num grid.
 */
export function RespostasFormulario({
  schema,
  dados,
  mapas = {},
}: {
  schema: SchemaFormulario;
  dados: ValoresFormulario;
  mapas?: MapasFonte;
}) {
  const secoes = [...schema.secoes].sort((a, b) => a.ordem - b.ordem);

  return (
    <div className="space-y-6">
      {secoes.map((secao) => {
        const campos = [...secao.campos]
          .sort((a, b) => a.ordem - b.ordem)
          .filter((c) => !vazio(dados[c.chave]));

        if (campos.length === 0) return null;

        return (
          <div key={secao.id}>
            <h3 className="text-muted-foreground mb-3 text-xs font-semibold tracking-wide uppercase">
              {secao.titulo}
            </h3>
            <dl className="grid grid-cols-1 gap-x-6 gap-y-4 sm:grid-cols-2">
              {campos.map((campo) => {
                const largo = campo.tipo === 'texto_longo';
                return (
                  <div key={campo.id} className={largo ? 'sm:col-span-2' : ''}>
                    <dt className="text-muted-foreground text-xs">{campo.label}</dt>
                    <dd
                      className={
                        largo
                          ? 'mt-1 text-sm whitespace-pre-wrap'
                          : 'mt-0.5 text-sm font-medium'
                      }
                    >
                      {valorLegivel(campo, dados, mapas)}
                    </dd>
                  </div>
                );
              })}
            </dl>
          </div>
        );
      })}
    </div>
  );
}
