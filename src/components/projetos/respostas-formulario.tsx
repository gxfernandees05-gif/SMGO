import type { SchemaFormulario, ValoresFormulario } from '@/lib/formularios/tipos';
import { valorLegivel, valorVazio, CAMPOS_MONO, type MapasFonte } from '@/lib/formularios/valores';

export type { MapasFonte } from '@/lib/formularios/valores';

/**
 * Ficha completa: todas as respostas de uma submissão, agrupadas por seção.
 * Mostra apenas os campos preenchidos (as "informações informadas"). Campos de
 * texto longo ganham a largura toda com um bloco destacado; os demais entram
 * num grid de duas colunas. Escala: seção 16px (caixa alta), rótulo 14px,
 * valor 12px.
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
    <div className="divide-border/50 divide-y">
      {secoes.map((secao) => {
        const campos = [...secao.campos]
          .sort((a, b) => a.ordem - b.ordem)
          .filter((c) => !valorVazio(dados[c.chave]));

        if (campos.length === 0) return null;

        return (
          <section key={secao.id} className="py-6 first:pt-0 last:pb-0">
            <h3 className="mb-4 flex items-center gap-2 text-base font-semibold tracking-wide uppercase">
              <span className="bg-primary inline-block h-4 w-[3px] rounded-full" />
              {secao.titulo}
            </h3>

            <dl className="grid grid-cols-1 gap-x-8 gap-y-4 sm:grid-cols-2">
              {campos.map((campo) => {
                const valor = valorLegivel(campo, dados, mapas);
                const largo = campo.tipo === 'texto_longo';
                const mono = CAMPOS_MONO.has(campo.tipo);

                if (largo) {
                  return (
                    <div key={campo.id} className="sm:col-span-2">
                      <dt className="text-muted-foreground mb-1.5 text-sm">{campo.label}</dt>
                      <dd className="bg-muted/40 border-border/50 rounded-lg border p-3 text-xs leading-relaxed whitespace-pre-wrap">
                        {valor}
                      </dd>
                    </div>
                  );
                }

                return (
                  <div key={campo.id} className="flex flex-col gap-0.5">
                    <dt className="text-muted-foreground text-sm">{campo.label}</dt>
                    <dd className={`text-xs font-medium ${mono ? 'font-mono' : ''}`}>{valor}</dd>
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
