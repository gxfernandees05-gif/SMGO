import Papa from 'papaparse';
import type { Coluna } from './colunas';

/**
 * Gera CSV a partir das colunas compartilhadas.
 *
 * Prefixa BOM (﻿): sem ele o Excel em pt-BR abre acentos como mojibake.
 * O ponto e vírgula é o separador que o Excel brasileiro espera por padrão.
 */
export function gerarCsv<T>(colunas: Coluna<T>[], linhas: T[]): string {
  const conteudo = Papa.unparse<string[]>(
    {
      fields: colunas.map((c) => c.rotulo),
      data: linhas.map((linha) => colunas.map((c) => c.acessor(linha))),
    },
    { delimiter: ';' },
  );

  return `﻿${conteudo}`;
}
