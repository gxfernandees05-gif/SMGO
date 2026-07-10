import type { CampoFormulario, ValoresFormulario } from './tipos';

/** Espelha public.valor_preenchido() no banco: '' e [] não contam. */
export function valorPreenchido(valor: unknown): boolean {
  if (valor === null || valor === undefined) return false;
  if (typeof valor === 'string') return valor.trim() !== '';
  if (Array.isArray(valor)) return valor.length > 0;
  if (typeof valor === 'object') return Object.keys(valor).length > 0;
  if (typeof valor === 'number') return !Number.isNaN(valor);
  return true;
}

/**
 * Um campo sem `condicional` é sempre visível. Com `condicional`, depende do
 * valor atual do campo referenciado.
 */
export function campoVisivel(campo: CampoFormulario, valores: ValoresFormulario): boolean {
  const cond = campo.condicional;
  if (!cond) return true;

  const alvo = valores[cond.campo];

  switch (cond.operador) {
    case 'igual':
      return String(alvo ?? '') === String(cond.valor ?? '');
    case 'diferente':
      return String(alvo ?? '') !== String(cond.valor ?? '');
    case 'preenchido':
      return valorPreenchido(alvo);
    case 'vazio':
      return !valorPreenchido(alvo);
    default:
      return true;
  }
}

/**
 * Remove de `valores` tudo que pertence a campo oculto.
 *
 * Sem isso, responder "Sim" em "Existe entrave?", descrever a pendência e
 * depois voltar para "Não" deixaria a descrição órfã gravada no banco — e ela
 * reapareceria ao reabrir o rascunho.
 */
export function limparCamposOcultos(
  campos: CampoFormulario[],
  valores: ValoresFormulario,
): ValoresFormulario {
  const limpos: ValoresFormulario = { ...valores };

  for (const campo of campos) {
    if (!campoVisivel(campo, valores)) {
      delete limpos[campo.chave];
      delete limpos[`${campo.chave}__outro`];
    }
  }

  return limpos;
}
