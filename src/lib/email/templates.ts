/**
 * Templates de e-mail (HTML).
 *
 * Regras de e-mail, diferentes de uma página web:
 *  · layout em <table>, estilos inline (clientes removem <style> e classes);
 *  · tema claro fixo (a maioria dos clientes ignora dark mode com segurança);
 *  · botão "bulletproof" (tabela + bgcolor) para renderizar no Outlook;
 *  · sempre uma versão em texto puro (acessibilidade e antispam);
 *  · preheader oculto (o trecho de prévia na caixa de entrada).
 */

// Paleta -----------------------------------------------------------------------
const COR = {
  fundo: '#eef1f6',
  cartao: '#ffffff',
  borda: '#e2e8f0',
  cabecalho: '#0f172a',
  acento: '#f59e0b', // âmbar — remete a "obras"
  botao: '#1d4ed8',
  texto: '#0f172a',
  suave: '#475569',
  tenue: '#94a3b8',
};

function escapar(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** Botão em tabela — renderiza até no Outlook. */
function botao(url: string, texto: string): string {
  return `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:24px 0">
    <tr><td align="center" bgcolor="${COR.botao}" style="border-radius:8px">
      <a href="${escapar(url)}" target="_blank"
         style="display:inline-block;padding:13px 32px;font-family:Arial,Helvetica,sans-serif;font-size:15px;font-weight:bold;color:#ffffff;text-decoration:none;border-radius:8px">
        ${escapar(texto)}
      </a>
    </td></tr>
  </table>`;
}

/** Cartão de detalhes: pares rótulo/valor. */
function cartaoDetalhes(linhas: Array<[string, string]>): string {
  const linhasHtml = linhas
    .filter(([, v]) => v && v.trim() !== '')
    .map(
      ([rotulo, valor], i) => `<tr>
        <td style="padding:${i === 0 ? '0' : '9px'} 0 0;font-family:Arial,Helvetica,sans-serif;font-size:12px;color:${COR.tenue};width:96px;vertical-align:top">${escapar(rotulo)}</td>
        <td style="padding:${i === 0 ? '0' : '9px'} 0 0;font-family:Arial,Helvetica,sans-serif;font-size:13px;color:${COR.texto};font-weight:600;vertical-align:top">${escapar(valor)}</td>
      </tr>`,
    )
    .join('');

  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0"
    style="background:#f8fafc;border:1px solid ${COR.borda};border-radius:10px;padding:16px 18px;margin:4px 0 8px">
    <tr><td><table role="presentation" width="100%" cellpadding="0" cellspacing="0">${linhasHtml}</table></td></tr>
  </table>`;
}

/** Envelope: cabeçalho + cartão branco + rodapé. */
function envelope(opts: { preheader: string; corpo: string }): string {
  return `<div style="display:none;max-height:0;overflow:hidden;opacity:0">${escapar(opts.preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${COR.fundo};margin:0;padding:28px 12px">
  <tr><td align="center">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;width:100%">

      <!-- Cabeçalho -->
      <tr><td style="background:${COR.cabecalho};border-radius:14px 14px 0 0;padding:22px 30px">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
          <td style="font-family:Arial,Helvetica,sans-serif">
            <span style="color:#ffffff;font-size:19px;font-weight:bold;letter-spacing:1px">SMGO</span>
            <div style="color:#94a3b8;font-size:11px;margin-top:2px">Secretaria Municipal de Grandes Obras</div>
          </td>
          <td align="right" style="font-family:Arial,Helvetica,sans-serif;color:#64748b;font-size:11px">
            Prefeitura Municipal
          </td>
        </tr></table>
      </td></tr>
      <tr><td style="height:3px;background:${COR.acento};font-size:0;line-height:0">&nbsp;</td></tr>

      <!-- Corpo -->
      <tr><td style="background:${COR.cartao};border:1px solid ${COR.borda};border-top:0;border-radius:0 0 14px 14px;padding:30px">
        ${opts.corpo}
      </td></tr>

      <!-- Rodapé -->
      <tr><td style="padding:18px 30px;text-align:center">
        <p style="margin:0;font-family:Arial,Helvetica,sans-serif;font-size:11px;color:${COR.tenue};line-height:1.6">
          Secretaria Municipal de Grandes Obras · Este é um e-mail automático, por favor não responda.
        </p>
      </td></tr>

    </table>
  </td></tr>
</table>`;
}

function etiqueta(texto: string): string {
  return `<span style="display:inline-block;font-family:Arial,Helvetica,sans-serif;font-size:11px;font-weight:bold;letter-spacing:.5px;text-transform:uppercase;color:${COR.botao};background:#eff6ff;border:1px solid #dbeafe;border-radius:999px;padding:4px 11px">${escapar(texto)}</span>`;
}

// -----------------------------------------------------------------------------
// Convite de link (contextual)
// -----------------------------------------------------------------------------
export type TipoConvite = 'novo' | 'atualizar' | 'avancar';

export type ConviteLink = {
  url: string;
  tipo: TipoConvite;
  formNome: string;
  faseRotulo?: string | null;
  secretariaNome: string;
  projeto?: { codigo: string; nome: string } | null;
  destinatarioNome?: string;
  descricao?: string | null;
  expiraEm?: string | null;
};

const CONTEXTO: Record<
  TipoConvite,
  { etiqueta: string; intro: (d: ConviteLink) => string; botao: string; assunto: (d: ConviteLink) => string }
> = {
  novo: {
    etiqueta: 'Novo cadastro',
    intro: () =>
      'A <strong>Secretaria Municipal de Grandes Obras</strong> solicita o preenchimento do formulário abaixo. É rápido e o progresso é salvo automaticamente.',
    botao: 'Preencher formulário',
    assunto: (d) => `Preenchimento solicitado: ${d.formNome}`,
  },
  atualizar: {
    etiqueta: 'Atualização',
    intro: (d) =>
      `Solicitamos a <strong>atualização das informações</strong> do projeto ${
        d.projeto ? `<strong>${escapar(d.projeto.nome)}</strong>` : ''
      }${d.faseRotulo ? `, na fase de <strong>${escapar(d.faseRotulo)}</strong>` : ''}.`,
    botao: 'Atualizar informações',
    assunto: (d) =>
      `Atualização solicitada${d.projeto ? `: ${d.projeto.nome}` : ''}`,
  },
  avancar: {
    etiqueta: 'Nova fase',
    intro: (d) =>
      `O projeto ${d.projeto ? `<strong>${escapar(d.projeto.nome)}</strong>` : ''} avançou${
        d.faseRotulo ? ` para a fase de <strong>${escapar(d.faseRotulo)}</strong>` : ''
      }. Preencha o formulário desta etapa — as <strong>Informações Gerais já vêm preenchidas</strong>, você só completa o que é novo.`,
    botao: 'Preencher esta fase',
    assunto: (d) =>
      `Nova fase${d.faseRotulo ? ` (${d.faseRotulo})` : ''}${d.projeto ? `: ${d.projeto.nome}` : ''}`,
  },
};

export function emailConviteLink(dados: ConviteLink): { assunto: string; html: string; texto: string } {
  const ctx = CONTEXTO[dados.tipo];
  const saudacao = dados.destinatarioNome ? `Olá, ${escapar(dados.destinatarioNome)}` : 'Olá';

  const detalhes = cartaoDetalhes([
    ['Formulário', dados.formNome],
    ['Secretaria', dados.secretariaNome],
    ...(dados.projeto ? ([['Projeto', `${dados.projeto.codigo} — ${dados.projeto.nome}`]] as [string, string][]) : []),
    ...(dados.faseRotulo ? ([['Fase', dados.faseRotulo]] as [string, string][]) : []),
    ...(dados.expiraEm ? ([['Prazo', `até ${dados.expiraEm}`]] as [string, string][]) : []),
  ]);

  const descricaoHtml = dados.descricao
    ? `<p style="margin:0 0 4px;font-family:Arial,Helvetica,sans-serif;font-size:14px;color:${COR.suave};line-height:1.55">${escapar(dados.descricao)}</p>`
    : '';

  const corpo = `
    ${etiqueta(ctx.etiqueta)}
    <h1 style="margin:16px 0 6px;font-family:Arial,Helvetica,sans-serif;font-size:21px;font-weight:bold;color:${COR.texto};line-height:1.3">${escapar(dados.formNome)}</h1>
    <p style="margin:0 0 18px;font-family:Arial,Helvetica,sans-serif;font-size:15px;color:${COR.suave};line-height:1.6">${saudacao},</p>
    <p style="margin:0 0 18px;font-family:Arial,Helvetica,sans-serif;font-size:15px;color:${COR.suave};line-height:1.6">${ctx.intro(dados)}</p>
    ${descricaoHtml}
    ${detalhes}
    ${botao(dados.url, ctx.botao)}
    <p style="margin:16px 0 0;font-family:Arial,Helvetica,sans-serif;font-size:12px;color:${COR.tenue};line-height:1.6">
      Ao enviar, você recebe um número de <strong>protocolo</strong> e a Secretaria de Grandes Obras
      faz a conferência antes de publicar no painel.
    </p>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:18px;border-top:1px solid ${COR.borda}">
      <tr><td style="padding-top:14px">
        <p style="margin:0;font-family:Arial,Helvetica,sans-serif;font-size:11px;color:${COR.tenue};line-height:1.6">
          Se o botão não funcionar, copie e cole no navegador:<br>
          <a href="${escapar(dados.url)}" style="color:${COR.botao};word-break:break-all">${escapar(dados.url)}</a>
        </p>
      </td></tr>
    </table>`;

  const texto = [
    `${dados.destinatarioNome ? `Olá, ${dados.destinatarioNome}` : 'Olá'},`,
    '',
    ctx.intro(dados).replace(/<[^>]+>/g, ''),
    '',
    `Formulário: ${dados.formNome}`,
    `Secretaria: ${dados.secretariaNome}`,
    dados.projeto ? `Projeto: ${dados.projeto.codigo} — ${dados.projeto.nome}` : '',
    dados.faseRotulo ? `Fase: ${dados.faseRotulo}` : '',
    dados.expiraEm ? `Prazo: até ${dados.expiraEm}` : '',
    dados.descricao ? `\n${dados.descricao}` : '',
    '',
    `Acesse: ${dados.url}`,
    '',
    'Ao enviar, você recebe um protocolo. A Secretaria de Grandes Obras confere antes de publicar.',
    'Secretaria Municipal de Grandes Obras — e-mail automático, não responda.',
  ]
    .filter((l) => l !== '')
    .join('\n');

  return { assunto: ctx.assunto(dados), html: envelope({ preheader: ctx.intro(dados).replace(/<[^>]+>/g, ''), corpo }), texto };
}

// -----------------------------------------------------------------------------
// Redefinição de senha
// -----------------------------------------------------------------------------
export function emailRedefinicaoSenha(dados: { url: string; nome?: string | null }): {
  assunto: string;
  html: string;
  texto: string;
} {
  const saudacao = dados.nome ? `Olá, ${escapar(dados.nome)}` : 'Olá';
  const intro =
    'Recebemos um pedido para redefinir a senha da sua conta no sistema da Secretaria Municipal de Grandes Obras. O link abaixo vale por <strong>1 hora</strong> e só pode ser usado uma vez.';

  const corpo = `
    ${etiqueta('Redefinição de senha')}
    <h1 style="margin:16px 0 6px;font-family:Arial,Helvetica,sans-serif;font-size:21px;font-weight:bold;color:${COR.texto};line-height:1.3">Redefinir senha</h1>
    <p style="margin:0 0 18px;font-family:Arial,Helvetica,sans-serif;font-size:15px;color:${COR.suave};line-height:1.6">${saudacao},</p>
    <p style="margin:0 0 18px;font-family:Arial,Helvetica,sans-serif;font-size:15px;color:${COR.suave};line-height:1.6">${intro}</p>
    ${botao(dados.url, 'Escolher nova senha')}
    <p style="margin:16px 0 0;font-family:Arial,Helvetica,sans-serif;font-size:12px;color:${COR.tenue};line-height:1.6">
      Se você não pediu a redefinição, ignore este e-mail — sua senha continua a mesma.
    </p>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:18px;border-top:1px solid ${COR.borda}">
      <tr><td style="padding-top:14px">
        <p style="margin:0;font-family:Arial,Helvetica,sans-serif;font-size:11px;color:${COR.tenue};line-height:1.6">
          Se o botão não funcionar, copie e cole no navegador:<br>
          <a href="${escapar(dados.url)}" style="color:${COR.botao};word-break:break-all">${escapar(dados.url)}</a>
        </p>
      </td></tr>
    </table>`;

  const texto = [
    `${dados.nome ? `Olá, ${dados.nome}` : 'Olá'},`,
    '',
    'Recebemos um pedido para redefinir a senha da sua conta no sistema da Secretaria Municipal de Grandes Obras.',
    'O link abaixo vale por 1 hora e só pode ser usado uma vez.',
    '',
    `Acesse: ${dados.url}`,
    '',
    'Se você não pediu a redefinição, ignore este e-mail — sua senha continua a mesma.',
    'Secretaria Municipal de Grandes Obras — e-mail automático, não responda.',
  ].join('\n');

  return {
    assunto: 'Redefinição de senha — SMGO',
    html: envelope({ preheader: 'Link para redefinir sua senha (vale por 1 hora).', corpo }),
    texto,
  };
}
