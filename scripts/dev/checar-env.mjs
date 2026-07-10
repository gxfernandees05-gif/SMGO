/**
 * Confere o .env.local e testa a conexão real com o Supabase.
 *
 *   npm run env:check
 *
 * Nunca imprime o valor de uma chave secreta.
 */
import fs from 'node:fs';

const vals = {};
for (const l of fs.readFileSync('.env.local', 'utf8').split('\n')) {
  const t = l.trim();
  if (!t || t.startsWith('#') || !t.includes('=')) continue;
  const i = t.indexOf('=');
  vals[t.slice(0, i).trim()] = t.slice(i + 1).trim().replace(/^["']|["']$/g, '');
}

const URL_ = vals.NEXT_PUBLIC_SUPABASE_URL ?? '';
const ANON = vals.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? '';
const SERVICE = vals.SUPABASE_SERVICE_ROLE_KEY ?? '';
const SITE = vals.NEXT_PUBLIC_SITE_URL ?? '';

let falhas = 0;
const ok = (r, cond, extra = '') => {
  if (cond) console.log(`  OK    ${r}`);
  else {
    falhas++;
    console.log(`  FALHA ${r}${extra ? ' :: ' + extra : ''}`);
  }
};

/** Classifica sem revelar o valor. */
function tipoChave(k) {
  if (!k) return 'ausente';
  if (/placeholder/i.test(k)) return 'PLACEHOLDER';
  if (k.startsWith('sb_publishable_')) return 'publishable (pública)';
  if (k.startsWith('sb_secret_')) return 'secret (SECRETA)';
  if (k.startsWith('eyJ')) {
    try {
      const p = JSON.parse(Buffer.from(k.split('.')[1], 'base64').toString());
      return `JWT legado role=${p.role}`;
    } catch {
      return 'JWT ilegível';
    }
  }
  return 'formato desconhecido';
}

const secreta = (k) => k.startsWith('sb_secret_') || /"?role"?\s*:\s*"service_role"/.test(
  k.startsWith('eyJ') ? Buffer.from(k.split('.')[1] ?? '', 'base64').toString() : '',
);

console.log('\n── Formato ──');
console.log(`  info  ANON    = ${tipoChave(ANON)}`);
console.log(`  info  SERVICE = ${tipoChave(SERVICE)}`);

ok('URL é uma URL (e não uma chave)', /^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/.test(URL_), URL_ || '(vazia)');
ok('URL não é o placeholder', !/SEU_REF|placeholder/i.test(URL_));
ok('ANON não é placeholder', !!ANON && !/placeholder/i.test(ANON));
ok('ANON não é a chave SECRETA', !secreta(ANON));
ok('SERVICE não é placeholder', !!SERVICE && !/placeholder/i.test(SERVICE));
ok('SERVICE não é a publishable', !SERVICE.startsWith('sb_publishable_'));
ok('ANON != SERVICE', ANON !== SERVICE);
ok('SITE_URL definida', /^https?:\/\//.test(SITE), SITE || '(vazia)');

if (falhas > 0) {
  console.log(`\n>> ${falhas} problema(s) de formato. Corrija antes de testar a conexão.\n`);
  process.exit(1);
}

const base = URL_.replace(/\/$/, '');

async function req(caminho, chave) {
  const r = await fetch(`${base}${caminho}`, {
    headers: { apikey: chave, Authorization: `Bearer ${chave}` },
  });
  let corpo = null;
  try {
    corpo = await r.json();
  } catch {}
  return { status: r.status, corpo };
}

console.log('\n── Conectividade ──');
try {
  const r = await req('/rest/v1/secretarias?select=id&limit=1', ANON);
  ok(`PostgREST responde (HTTP ${r.status})`, r.status < 500);
  // Sem sessão, o RLS não deve entregar nenhuma linha à chave pública.
  ok('RLS bloqueia a chave pública sem sessão', Array.isArray(r.corpo) && r.corpo.length === 0,
     JSON.stringify(r.corpo)?.slice(0, 140));
} catch (e) {
  ok('PostgREST alcançável', false, e.message);
}

console.log('\n── Estado do banco (service_role) ──');
for (const [rotulo, caminho, esperado] of [
  ['secretarias (seed)', '/rest/v1/secretarias?select=id', 10],
  ['permissões (seed)', '/rest/v1/permissoes?select=id', 24],
  ['formulários publicados', '/rest/v1/form_versions?select=id&status=eq.publicada', 3],
]) {
  try {
    const r = await req(caminho, SERVICE);
    const n = Array.isArray(r.corpo) ? r.corpo.length : -1;
    ok(`${rotulo} = ${esperado}`, n === esperado, `n=${n} ${JSON.stringify(r.corpo)?.slice(0, 100)}`);
  } catch (e) {
    ok(rotulo, false, e.message);
  }
}

// 89 campos = 28 (planejamento) + 27 (licitação) + 34 (execução).
//
// Duas armadilhas aqui:
//  · contar `form_fields` inteiro dá falso negativo: assim que o admin abre uma
//    nova versão, o rascunho clona todos os campos;
//  · não há FK direta form_fields -> form_versions (a integridade vem da FK
//    composta para form_sections), então o PostgREST não faz o embed. Daí os
//    dois passos.
try {
  const versoes = await req('/rest/v1/form_versions?select=id&status=eq.publicada', SERVICE);
  const ids = (versoes.corpo ?? []).map((v) => v.id);
  const campos = await req(
    `/rest/v1/form_fields?select=id&form_version_id=in.(${ids.join(',')})`,
    SERVICE,
  );
  const n = Array.isArray(campos.corpo) ? campos.corpo.length : -1;
  ok(`campos das versões publicadas = 89`, n === 89, `n=${n}`);
} catch (e) {
  ok('campos das versões publicadas', false, e.message);
}

console.log('\n── Usuários ──');
try {
  const r = await req('/rest/v1/profiles?select=email,role,status', SERVICE);
  if (!Array.isArray(r.corpo)) {
    ok('profiles legível', false, JSON.stringify(r.corpo)?.slice(0, 160));
  } else {
    ok(`${r.corpo.length} perfil(is)`, r.corpo.length > 0);
    for (const p of r.corpo) console.log(`        · ${p.email}  role=${p.role}  status=${p.status}`);
    ok('há um admin ativo', r.corpo.some((p) => p.role === 'admin' && p.status === 'ativo'));
  }
} catch (e) {
  ok('profiles legível', false, e.message);
}

console.log(`\n${falhas === 0 ? '>> TUDO OK' : `>> ${falhas} problema(s)`}\n`);
process.exit(falhas === 0 ? 0 : 1);
