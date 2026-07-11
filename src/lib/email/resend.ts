import 'server-only';

import { Resend } from 'resend';

export type ResultadoEmail =
  | { ok: true; id: string }
  | { ok: false; erro: string };

/**
 * Envia um e-mail via Resend.
 *
 * O envio é OPCIONAL no sistema: se RESEND_API_KEY não estiver configurada,
 * devolve um erro claro em vez de quebrar. Assim o app roda sem e-mail e as
 * telas mostram uma mensagem útil.
 *
 * No modo teste do Resend (sem domínio verificado) só é possível enviar para o
 * e-mail da própria conta Resend — a mensagem de erro do Resend é repassada.
 */
export async function enviarEmail(opcoes: {
  para: string;
  assunto: string;
  html: string;
  texto?: string;
}): Promise<ResultadoEmail> {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) {
    return {
      ok: false,
      erro: 'Envio de e-mail não configurado. Defina RESEND_API_KEY nas variáveis de ambiente.',
    };
  }

  const remetente = process.env.RESEND_FROM || 'SMGO <onboarding@resend.dev>';
  const resend = new Resend(apiKey);

  try {
    const { data, error } = await resend.emails.send({
      from: remetente,
      to: opcoes.para,
      subject: opcoes.assunto,
      html: opcoes.html,
      text: opcoes.texto,
    });

    if (error) {
      // Repassa a razão do Resend (ex.: "You can only send to your own email
      // in test mode" quando o domínio não está verificado).
      return { ok: false, erro: error.message };
    }

    return { ok: true, id: data?.id ?? '' };
  } catch (e) {
    return { ok: false, erro: e instanceof Error ? e.message : 'Falha ao enviar o e-mail.' };
  }
}
