'use server';

import { headers } from 'next/headers';
import { criarClientePublico } from '@/lib/supabase/publico';
import { construirEsquema } from '@/lib/formularios/zod';
import { limparCamposOcultos } from '@/lib/formularios/condicional';
import { normalizarDados } from '@/lib/formularios/servidor';
import { todosOsCampos, type SchemaFormulario, type ValoresFormulario } from '@/lib/formularios/tipos';
import { ipDaRequisicao, verificarLimite } from '@/lib/rate-limit';
import type { ResultadoAcao } from './submissoes';

/** Envelope devolvido por `obter_formulario_publico`. */
export type FormularioPublico = {
  form_id: string;
  form_nome: string;
  form_slug: string;
  form_version_id: string;
  versao: number;
  schema: SchemaFormulario;
  secretaria: { id: string; nome: string; sigla: string };
  // Preenchido quando o link está amarrado a um projeto (progressão de fase).
  projeto: { id: string; codigo: string; nome: string; fase: string } | null;
  // Valores das Informações Gerais para pré-preencher (vazio se link sem projeto).
  prefill: ValoresFormulario;
  opcoes: {
    bairros: Array<{ valor: string; rotulo: string }>;
    empresas: Array<{ valor: string; rotulo: string }>;
    secretarias: Array<{ valor: string; rotulo: string }>;
  };
};

const TOKEN = /^[a-f0-9]{32}$/;

/** Limite de envios anônimos por IP. Uma secretaria não envia 5 formulários por hora. */
const LIMITE_ENVIOS = 5;
const JANELA_MS = 60 * 60 * 1000;

export async function carregarFormularioPublico(
  token: string,
): Promise<ResultadoAcao<FormularioPublico>> {
  if (!TOKEN.test(token)) return { ok: false, erro: 'Link inválido.' };

  const supabase = criarClientePublico();
  const { data, error } = await supabase.rpc('obter_formulario_publico', { p_token: token });

  // A função levanta exceção com a razão exata (revogado, expirado, esgotado).
  if (error) return { ok: false, erro: error.message.replace(/^.*?:\s*/, '') };
  if (!data) return { ok: false, erro: 'Link inválido.' };

  return { ok: true, dados: data as unknown as FormularioPublico };
}

/**
 * Envia um formulário sem login.
 *
 * A validação é REFEITA aqui contra o snapshot congelado da versão, e
 * `normalizarDados` descarta qualquer chave que não pertença ao formulário —
 * o cliente não decide o que entra em `submissions.dados`.
 *
 * A autorização final é do banco: `enviar_submissao_publica` revalida o token
 * e grava com status 'em_analise'. Nada aqui pode contornar isso.
 */
export async function enviarFormularioPublico(entrada: {
  token: string;
  dados: ValoresFormulario;
}): Promise<ResultadoAcao<{ protocolo: string }>> {
  if (!TOKEN.test(entrada.token)) return { ok: false, erro: 'Link inválido.' };

  const cabecalhos = await headers();
  const ip = ipDaRequisicao(cabecalhos);
  const { permitido } = verificarLimite(`publico:${ip}`, LIMITE_ENVIOS, JANELA_MS);
  if (!permitido) {
    return { ok: false, erro: 'Muitos envios deste endereço. Tente novamente mais tarde.' };
  }

  const carregado = await carregarFormularioPublico(entrada.token);
  if (!carregado.ok) return carregado;

  const { schema, opcoes } = carregado.dados;
  const campos = todosOsCampos(schema);

  const limpos = limparCamposOcultos(campos, entrada.dados);
  const dados = normalizarDados(schema, limpos);

  const validacao = construirEsquema(schema).safeParse(dados);
  if (!validacao.success) {
    const camposComErro: Record<string, string> = {};
    for (const issue of validacao.error.issues) {
      const chave = String(issue.path[0] ?? '');
      if (chave && !camposComErro[chave]) camposComErro[chave] = issue.message;
    }
    return { ok: false, erro: 'Existem campos obrigatórios não preenchidos.', camposComErro };
  }

  // Só aceitamos ids que estejam entre as opções que a própria RPC devolveu.
  // Sem isso, o cliente poderia apontar a submissão para qualquer bairro/empresa.
  const idValido = (valor: unknown, lista: Array<{ valor: string }>) =>
    typeof valor === 'string' && lista.some((o) => o.valor === valor) ? valor : null;

  const bairroId = idValido(
    campos.find((c) => c.config.fonte === 'bairros')?.chave
      ? dados[campos.find((c) => c.config.fonte === 'bairros')!.chave]
      : null,
    opcoes.bairros,
  );

  const empresaId = idValido(
    campos.find((c) => c.config.fonte === 'empresas')?.chave
      ? dados[campos.find((c) => c.config.fonte === 'empresas')!.chave]
      : null,
    opcoes.empresas,
  );

  const supabase = criarClientePublico();
  const { data, error } = await supabase.rpc('enviar_submissao_publica', {
    p_token: entrada.token,
    p_dados: dados as never,
    // Identificação de quem preenche não é mais coletada no formulário público;
    // a RPC aceita vazio e grava null.
    p_nome: '',
    p_email: '',
    p_bairro_id: bairroId ?? undefined,
    p_empresa_id: empresaId ?? undefined,
  });

  if (error) return { ok: false, erro: error.message.replace(/^.*?:\s*/, '') };

  const resultado = data as unknown as { protocolo: string };
  return { ok: true, dados: { protocolo: resultado.protocolo } };
}
