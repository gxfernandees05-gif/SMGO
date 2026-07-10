import 'server-only';

import { apenasDigitos } from '@/lib/validadores';
import { todosOsCampos, type SchemaFormulario, type ValoresFormulario } from './tipos';

/**
 * Vínculos relacionais derivados das respostas.
 *
 * Campos com `config.fonte` guardam o uuid da entidade escolhida. Promovê-los
 * para colunas de `submissions` permite filtrar por secretaria/empresa/bairro
 * sem varrer o jsonb.
 */
export type Vinculos = {
  secretaria_id: string | null;
  empresa_id: string | null;
  bairro_id: string | null;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function extrairVinculos(schema: SchemaFormulario, dados: ValoresFormulario): Vinculos {
  const vinculos: Vinculos = { secretaria_id: null, empresa_id: null, bairro_id: null };

  for (const campo of todosOsCampos(schema)) {
    const fonte = campo.config.fonte;
    if (!fonte) continue;

    const valor = dados[campo.chave];
    if (typeof valor !== 'string' || !UUID.test(valor)) continue;

    if (fonte === 'secretarias') vinculos.secretaria_id = valor;
    else if (fonte === 'empresas') vinculos.empresa_id = valor;
    else if (fonte === 'bairros') vinculos.bairro_id = valor;
  }

  return vinculos;
}

/**
 * Normaliza os valores antes de gravar:
 *  - CNPJ vira apenas dígitos (a UI guarda formatado)
 *  - strings são trimadas; vazias viram undefined (chave some do jsonb)
 *  - chaves que não pertencem à versão do formulário são descartadas
 *
 * O último ponto é o que impede um cliente malicioso de injetar chaves
 * arbitrárias em `submissions.dados`.
 */
export function normalizarDados(schema: SchemaFormulario, dados: ValoresFormulario): ValoresFormulario {
  const campos = todosOsCampos(schema);
  const permitidas = new Set<string>();

  for (const c of campos) {
    permitidas.add(c.chave);
    if (c.opcoes.some((o) => o.permite_texto_livre)) permitidas.add(`${c.chave}__outro`);
  }

  const porChave = new Map(campos.map((c) => [c.chave, c]));
  const saida: ValoresFormulario = {};

  for (const [chave, valor] of Object.entries(dados)) {
    if (!permitidas.has(chave)) continue;
    if (valor === null || valor === undefined) continue;

    const campo = porChave.get(chave);

    if (typeof valor === 'string') {
      const limpo = campo?.tipo === 'cnpj' ? apenasDigitos(valor) : valor.trim();
      if (limpo === '') continue;
      saida[chave] = limpo;
      continue;
    }

    if (Array.isArray(valor) && valor.length === 0) continue;

    saida[chave] = valor;
  }

  return saida;
}
