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

/** Valores que ficam mais legíveis em fonte monoespaçada. */
const MONO: ReadonlySet<string> = new Set(['cnpj', 'coordenadas']);

/**
 * Ficha completa: todas as respostas de uma submissão, agrupadas por seção.
 * Mostra apenas os campos preenchidos (as "informações informadas"). Campos de
 * texto longo ganham a largura toda com um bloco destacado; os demais entram
 * num grid de duas colunas.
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
    <div className="divide-border divide-y">
      {secoes.map((secao) => {
        const campos = [...secao.campos]
          .sort((a, b) => a.ordem - b.ordem)
          .filter((c) => !vazio(dados[c.chave]));

        if (campos.length === 0) return null;

        return (
          <section key={secao.id} className="py-5 first:pt-0 last:pb-0">
            <h3 className="text-muted-foreground mb-4 flex items-center gap-2 text-xs font-semibold tracking-wide uppercase">
              <span className="bg-primary inline-block h-3.5 w-[3px] rounded-full" />
              {secao.titulo}
            </h3>

            <dl className="grid grid-cols-1 gap-x-8 gap-y-4 sm:grid-cols-2">
              {campos.map((campo) => {
                const valor = valorLegivel(campo, dados, mapas);
                const largo = campo.tipo === 'texto_longo';
                const mono = MONO.has(campo.tipo);

                if (largo) {
                  return (
                    <div key={campo.id} className="sm:col-span-2">
                      <dt className="text-muted-foreground/80 mb-1.5 text-[11px] font-medium tracking-wide uppercase">
                        {campo.label}
                      </dt>
                      <dd className="bg-muted/40 border-border/60 rounded-lg border p-3 text-sm leading-relaxed whitespace-pre-wrap">
                        {valor}
                      </dd>
                    </div>
                  );
                }

                return (
                  <div
                    key={campo.id}
                    className="border-border/40 flex flex-col gap-0.5 border-b pb-3 last:border-b-0 sm:[&:nth-last-child(-n+2)]:border-b-0"
                  >
                    <dt className="text-muted-foreground/80 text-[11px] font-medium tracking-wide uppercase">
                      {campo.label}
                    </dt>
                    <dd className={`text-sm font-medium ${mono ? 'font-mono text-[13px]' : ''}`}>
                      {valor}
                    </dd>
                  </div>
                );
              })}
            </dl>
          </section>
        );
      })}
    </div>
  );
}
