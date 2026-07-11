/**
 * Templates de e-mail em HTML.
 *
 * E-mail não roda CSS moderno de forma confiável: usamos tabelas e estilos
 * inline, tema claro (a maioria dos clientes ignora dark mode), e sempre
 * fornecemos uma versão em texto puro para acessibilidade e antispam.
 */

function escapar(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export type ConviteLink = {
  url: string;
  formNome: string;
  secretariaNome: string;
  destinatarioNome?: string;
  descricao?: string | null;
  expiraEm?: string | null;
};

export function emailConviteLink(dados: ConviteLink): { assunto: string; html: string; texto: string } {
  const saudacao = dados.destinatarioNome ? `Olá, ${escapar(dados.destinatarioNome)}` : 'Olá';
  const prazo = dados.expiraEm
    ? `<p style="margin:0 0 8px;color:#6b7280;font-size:13px">Este link é válido até ${escapar(dados.expiraEm)}.</p>`
    : '';
  const desc = dados.descricao
    ? `<p style="margin:0 0 16px;color:#374151;font-size:14px">${escapar(dados.descricao)}</p>`
    : '';

  const assunto = `Preenchimento do formulário: ${dados.formNome}`;

  const html = `<!-- preheader oculto -->
<div style="display:none;max-height:0;overflow:hidden">Formulário ${escapar(dados.formNome)} — Secretaria Municipal de Grandes Obras</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f3f4f6;padding:24px 0">
  <tr><td align="center">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border:1px solid #e5e7eb;border-radius:12px;overflow:hidden">
      <tr><td style="background:#0f172a;padding:20px 28px">
        <span style="color:#ffffff;font-family:Arial,sans-serif;font-size:16px;font-weight:bold">SMGO</span>
        <span style="color:#94a3b8;font-family:Arial,sans-serif;font-size:12px"> · Secretaria Municipal de Grandes Obras</span>
      </td></tr>
      <tr><td style="padding:28px">
        <p style="margin:0 0 16px;color:#111827;font-family:Arial,sans-serif;font-size:15px">${saudacao},</p>
        <p style="margin:0 0 16px;color:#374151;font-family:Arial,sans-serif;font-size:15px;line-height:1.5">
          A <strong>Secretaria Municipal de Grandes Obras</strong> solicita o preenchimento do
          formulário abaixo, referente à <strong>${escapar(dados.secretariaNome)}</strong>:
        </p>
        <p style="margin:0 0 4px;color:#111827;font-family:Arial,sans-serif;font-size:17px;font-weight:bold">${escapar(dados.formNome)}</p>
        ${desc}
        <table role="presentation" cellpadding="0" cellspacing="0" style="margin:20px 0">
          <tr><td style="border-radius:8px;background:#0f172a">
            <a href="${escapar(dados.url)}" style="display:inline-block;padding:12px 28px;color:#ffffff;font-family:Arial,sans-serif;font-size:15px;font-weight:bold;text-decoration:none">Preencher formulário</a>
          </td></tr>
        </table>
        ${prazo}
        <p style="margin:0 0 8px;color:#6b7280;font-family:Arial,sans-serif;font-size:12px;line-height:1.5">
          Ou copie e cole no navegador:<br>
          <span style="color:#2563eb;word-break:break-all">${escapar(dados.url)}</span>
        </p>
      </td></tr>
      <tr><td style="border-top:1px solid #e5e7eb;padding:16px 28px">
        <p style="margin:0;color:#9ca3af;font-family:Arial,sans-serif;font-size:11px;line-height:1.5">
          Seu progresso é salvo automaticamente e, ao enviar, você recebe um número de protocolo.
          Não responda a este e-mail.
        </p>
      </td></tr>
    </table>
  </td></tr>
</table>`;

  const texto = [
    `${dados.destinatarioNome ? `Olá, ${dados.destinatarioNome}` : 'Olá'},`,
    ``,
    `A Secretaria Municipal de Grandes Obras solicita o preenchimento do formulário:`,
    `"${dados.formNome}" (${dados.secretariaNome})`,
    dados.descricao ? `\n${dados.descricao}` : '',
    ``,
    `Acesse: ${dados.url}`,
    dados.expiraEm ? `Válido até ${dados.expiraEm}.` : '',
    ``,
    `Seu progresso é salvo automaticamente. Ao enviar, você recebe um protocolo.`,
    `Secretaria Municipal de Grandes Obras — não responda a este e-mail.`,
  ]
    .filter(Boolean)
    .join('\n');

  return { assunto, html, texto };
}
