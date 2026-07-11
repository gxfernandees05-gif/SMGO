/**
 * Sobe as variáveis de ambiente do .env.local para o projeto Vercel já linkado.
 *
 *   node scripts/deploy/set-vercel-env.mjs
 *
 * Pré-requisitos: `vercel login` e `vercel link` já executados.
 * As três variáveis são gravadas em production, preview e development.
 *
 * NÃO sobe NEXT_PUBLIC_SITE_URL: em produção ela deve apontar para o domínio
 * final. Enquanto não for definida, o código usa VERCEL_URL automaticamente
 * (ver src/lib/env.ts). Defina-a no painel depois do primeiro deploy.
 */
import fs from 'node:fs';
import { spawn } from 'node:child_process';

// Obrigatórias: sem elas o build falha.
const OBRIGATORIAS = [
  'NEXT_PUBLIC_SUPABASE_URL',
  'NEXT_PUBLIC_SUPABASE_ANON_KEY',
  'SUPABASE_SERVICE_ROLE_KEY',
];
// Opcionais: só são enviadas se existirem no .env.local (ex.: e-mail via Resend).
const OPCIONAIS = ['RESEND_API_KEY', 'RESEND_FROM', 'NEXT_PUBLIC_SITE_URL'];
const AMBIENTES = ['production', 'preview', 'development'];

function lerEnv() {
  const env = {};
  for (const linha of fs.readFileSync('.env.local', 'utf8').split('\n')) {
    const t = linha.trim();
    if (!t || t.startsWith('#') || !t.includes('=')) continue;
    const i = t.indexOf('=');
    env[t.slice(0, i).trim()] = t.slice(i + 1).trim().replace(/^["']|["']$/g, '');
  }
  return env;
}

/** vercel é vercel.cmd no Windows. */
const VERCEL = process.platform === 'win32' ? 'vercel.cmd' : 'vercel';

function run(args, { input } = {}) {
  return new Promise((resolve) => {
    const p = spawn(VERCEL, args, { stdio: ['pipe', 'pipe', 'pipe'], shell: process.platform === 'win32' });
    let out = '';
    p.stdout.on('data', (d) => (out += d));
    p.stderr.on('data', (d) => (out += d));
    if (input !== undefined) {
      p.stdin.write(input);
      p.stdin.end();
    }
    p.on('close', (code) => resolve({ code, out }));
  });
}

async function main() {
  const env = lerEnv();

  // Confere que o projeto está linkado.
  if (!fs.existsSync('.vercel/project.json')) {
    console.error('\nProjeto não linkado. Rode antes:\n  vercel login\n  vercel link\n');
    process.exit(1);
  }

  // Obrigatórias faltando = aborta. Opcionais ausentes = apenas pula.
  const alvos = [
    ...OBRIGATORIAS.map((n) => ({ nome: n, obrigatoria: true })),
    ...OPCIONAIS.map((n) => ({ nome: n, obrigatoria: false })),
  ];

  for (const { nome, obrigatoria } of alvos) {
    const valor = env[nome];

    if (!valor || /placeholder/i.test(valor)) {
      if (obrigatoria) {
        console.error(`\n${nome} ausente ou placeholder no .env.local. Abortando.`);
        process.exit(1);
      }
      console.log(`  --    ${nome} (não definida no .env.local; pulando)`);
      continue;
    }

    for (const amb of AMBIENTES) {
      // Remove antes (idempotência): re-adicionar uma var existente falha.
      await run(['env', 'rm', nome, amb, '-y']);
      const r = await run(['env', 'add', nome, amb], { input: valor });
      const ok = r.code === 0 || /added|created/i.test(r.out);
      const rotulo = nome.includes('SECRET') || nome.includes('SERVICE') ? '(secreta)' : `${valor.slice(0, 24)}…`;
      console.log(`  ${ok ? 'OK  ' : 'FALHA'}  ${nome} [${amb}]  ${ok ? rotulo : r.out.trim().slice(0, 100)}`);
    }
  }

  console.log('\nVariáveis enviadas. Agora rode:  vercel --prod\n');
}

main();
