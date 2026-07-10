import { z } from 'zod';
import { campoVisivel, valorPreenchido } from './condicional';
import { chaveTextoLivre, todosOsCampos, type CampoFormulario, type SchemaFormulario, type ValoresFormulario } from './tipos';
import { cnpjValido } from '@/lib/validadores';

/**
 * Cada campo aceita `unknown` e é validado por tipo. A obrigatoriedade NÃO é
 * expressa aqui: ela depende da visibilidade condicional, que só é conhecida
 * com o objeto de valores completo. Por isso ela vive no superRefine ao final.
 */
function esquemaDoCampo(campo: CampoFormulario): z.ZodTypeAny {
  const { config } = campo;

  switch (campo.tipo) {
    case 'texto':
    case 'texto_longo': {
      let s = z.string();
      if (config.maxLength) s = s.max(config.maxLength, `Máximo de ${config.maxLength} caracteres.`);
      return s.optional();
    }

    case 'email':
      return z.string().email('E-mail inválido.').optional().or(z.literal(''));

    case 'url':
      return z.string().url('URL inválida. Inclua https://').optional().or(z.literal(''));

    case 'telefone':
      return z
        .string()
        .refine((v) => v === '' || v.replace(/\D/g, '').length >= 10, 'Telefone incompleto.')
        .optional();

    case 'cnpj':
      return z
        .string()
        .refine((v) => v === '' || cnpjValido(v), 'CNPJ inválido.')
        .optional();

    case 'inteiro': {
      let s = z.number().int('Informe um número inteiro.');
      if (config.min !== undefined) s = s.min(config.min, `Mínimo: ${config.min}.`);
      if (config.max !== undefined) s = s.max(config.max, `Máximo: ${config.max}.`);
      return s.nullable().optional();
    }

    case 'decimal':
    case 'moeda':
    case 'percentual': {
      let s = z.number({ message: 'Informe um número.' });
      const min = config.min ?? (campo.tipo === 'moeda' || campo.tipo === 'percentual' ? 0 : undefined);
      const max = config.max ?? (campo.tipo === 'percentual' ? 100 : undefined);
      if (min !== undefined) s = s.min(min, `Mínimo: ${min}.`);
      if (max !== undefined) s = s.max(max, `Máximo: ${max}.`);
      return s.nullable().optional();
    }

    case 'data':
      return z
        .string()
        .refine((v) => v === '' || !Number.isNaN(Date.parse(v)), 'Data inválida.')
        .optional();

    case 'booleano':
      return z.boolean().optional();

    case 'select':
    case 'radio':
      return z.string().optional();

    case 'checkbox':
      return z.array(z.string()).optional();

    case 'coordenadas':
      return z
        .object({
          lat: z.number().min(-90, 'Latitude fora do intervalo.').max(90, 'Latitude fora do intervalo.'),
          lng: z.number().min(-180, 'Longitude fora do intervalo.').max(180, 'Longitude fora do intervalo.'),
        })
        .nullable()
        .optional();

    case 'arquivo':
      return z
        .array(
          z.object({
            storage_path: z.string(),
            nome: z.string(),
            tamanho: z.number(),
            mime: z.string(),
          }),
        )
        .optional();

    default:
      return z.unknown().optional();
  }
}

/**
 * Monta o schema Zod de uma versão de formulário.
 *
 * @param apenasRascunho quando true, ignora obrigatoriedade — é o modo do
 *   autosave, que precisa aceitar um formulário pela metade.
 */
export function construirEsquema(schema: SchemaFormulario, apenasRascunho = false) {
  const campos = todosOsCampos(schema);
  const forma: Record<string, z.ZodTypeAny> = {};

  for (const campo of campos) {
    forma[campo.chave] = esquemaDoCampo(campo);

    // Caixa de texto das opções "Outro: ______".
    if (campo.opcoes.some((o) => o.permite_texto_livre)) {
      forma[chaveTextoLivre(campo.chave)] = z.string().max(200).optional();
    }
  }

  const base = z.object(forma).passthrough();

  if (apenasRascunho) return base;

  return base.superRefine((valores, ctx) => {
    const v = valores as ValoresFormulario;

    for (const campo of campos) {
      // Um campo oculto nunca é obrigatório.
      if (!campoVisivel(campo, v)) continue;

      if (campo.obrigatorio && !valorPreenchido(v[campo.chave])) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: [campo.chave],
          message: 'Campo obrigatório.',
        });
        continue;
      }

      // Escolheu "Outro"? Então o texto complementar passa a ser exigido.
      const opcaoLivre = campo.opcoes.find((o) => o.permite_texto_livre);
      if (!opcaoLivre) continue;

      const selecionado = v[campo.chave];
      const marcouLivre = Array.isArray(selecionado)
        ? selecionado.includes(opcaoLivre.valor)
        : selecionado === opcaoLivre.valor;

      if (marcouLivre && !valorPreenchido(v[chaveTextoLivre(campo.chave)])) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: [chaveTextoLivre(campo.chave)],
          message: `Descreva a opção "${opcaoLivre.rotulo}".`,
        });
      }
    }
  });
}

/** Valores iniciais coerentes com o tipo de cada campo. */
export function valoresIniciais(
  schema: SchemaFormulario,
  existentes: ValoresFormulario = {},
): ValoresFormulario {
  const valores: ValoresFormulario = {};

  for (const campo of todosOsCampos(schema)) {
    if (campo.chave in existentes) {
      valores[campo.chave] = existentes[campo.chave];
      continue;
    }

    switch (campo.tipo) {
      case 'checkbox':
      case 'arquivo':
        valores[campo.chave] = [];
        break;
      case 'coordenadas':
        valores[campo.chave] = null;
        break;
      case 'inteiro':
      case 'decimal':
      case 'moeda':
      case 'percentual':
        valores[campo.chave] = null;
        break;
      case 'booleano':
        valores[campo.chave] = false;
        break;
      default:
        valores[campo.chave] = '';
    }

    const chaveLivre = chaveTextoLivre(campo.chave);
    if (chaveLivre in existentes) valores[chaveLivre] = existentes[chaveLivre];
  }

  return valores;
}
