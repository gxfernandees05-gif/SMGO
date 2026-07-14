import { todosOsCampos, type SchemaFormulario, type ValoresFormulario } from './tipos';
import { valorLegivel, type MapasFonte } from './valores';

export type Alteracao = { campo: string; antes: string; depois: string };

/**
 * Compara dois conjuntos de respostas do MESMO formulário (schema) e devolve
 * apenas os campos cujo valor legível mudou. Usado no histórico de envios da
 * fase (opção "Atualizar a fase atual").
 */
export function computarAlteracoes(
  schema: SchemaFormulario,
  antes: ValoresFormulario,
  depois: ValoresFormulario,
  mapas: MapasFonte,
): Alteracao[] {
  const alteracoes: Alteracao[] = [];

  for (const campo of todosOsCampos(schema)) {
    const a = valorLegivel(campo, antes, mapas);
    const d = valorLegivel(campo, depois, mapas);
    if (a !== d) alteracoes.push({ campo: campo.label, antes: a, depois: d });
  }

  return alteracoes;
}
