/**
 * Renderiza as 3 variantes do e-mail de convite e as envia para o e-mail de
 * teste (a própria conta Resend). Também salva o HTML no scratchpad.
 *
 *   npx tsx scripts/dev/preview-email.ts
 */
import fs from 'node:fs';
import path from 'node:path';
import { emailConviteLink, type ConviteLink } from '../../src/lib/email/templates';

function env() {
  const out: Record<string, string> = {};
  for (const l of fs.readFileSync(path.join(process.cwd(), '.env.local'), 'utf8').split('\n')) {
    const t = l.trim();
    if (!t || t.startsWith('#') || !t.includes('=')) continue;
    const i = t.indexOf('=');
    out[t.slice(0, i).trim()] = t.slice(i + 1).trim().replace(/^["']|["']$/g, '');
  }
  return out;
}

const URL_EX = 'https://smgo-ten.vercel.app/f/a3f9c1e07b4d5628fa10c93b7e5d84af';

const VARIANTES: ConviteLink[] = [
  {
    url: URL_EX,
    tipo: 'novo',
    formNome: 'Formulário 01 — Projetos em Planejamento',
    faseRotulo: 'Planejamento',
    secretariaNome: 'SMS — Secretaria Municipal de Saúde',
    destinatarioNome: 'Maria Souza',
    descricao: 'Levantamento 2026 — Unidades básicas de saúde.',
    expiraEm: '31/12/2026',
    projeto: null,
  },
  {
    url: URL_EX,
    tipo: 'atualizar',
    formNome: 'Formulário 03 — Obras em Execução',
    faseRotulo: 'Execução',
    secretariaNome: 'SMGO — Secretaria Municipal de Grandes Obras',
    destinatarioNome: 'João Lima',
    descricao: null,
    expiraEm: null,
    projeto: { codigo: 'SMGO-00042', nome: 'Reforma da Praça Central' },
  },
  {
    url: URL_EX,
    tipo: 'avancar',
    formNome: 'Formulário 02 — Projetos em Licitação',
    faseRotulo: 'Licitação',
    secretariaNome: 'SMI — Secretaria Municipal de Infraestrutura',
    destinatarioNome: undefined,
    descricao: null,
    expiraEm: '15/09/2026',
    projeto: { codigo: 'SMGO-00017', nome: 'Pavimentação da Avenida Beira-Rio' },
  },
];

async function main() {
  const e = env();
  const scratch = process.env.SCRATCH ?? path.join(process.cwd(), '.email-preview');
  fs.mkdirSync(scratch, { recursive: true });

  for (const v of VARIANTES) {
    const { assunto, html } = emailConviteLink(v);
    const arq = path.join(scratch, `email-${v.tipo}.html`);
    fs.writeFileSync(arq, html);
    console.log(`[${v.tipo}] assunto: "${assunto}"  -> ${arq}`);

    if (e.RESEND_API_KEY && process.argv.includes('--enviar')) {
      const r = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: `Bearer ${e.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          from: e.RESEND_FROM || 'SMGO <onboarding@resend.dev>',
          to: 'gxfernandees05@gmail.com',
          subject: `[${v.tipo.toUpperCase()}] ${assunto}`,
          html,
        }),
      });
      const b = await r.json();
      console.log(`   enviado: HTTP ${r.status} ${b.id ? `id=${b.id}` : JSON.stringify(b)}`);
    }
  }
}

main();
