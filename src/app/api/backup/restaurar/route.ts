import { NextResponse, type NextRequest } from 'next/server';
import { exigirAdmin } from '@/lib/auth';
import { comServico, comUsuario } from '@/lib/db';
import { salvarAnexo } from '@/lib/arquivos';
import { ehZip, lerZip } from '@/lib/backup/zip';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/**
 * Restauração (merge) de um backup. Aceita o ZIP completo (dados.json + anexos)
 * ou um JSON puro. Faz UPSERT por chave primária nas tabelas, na ordem de
 * dependência, e regrava os anexos em disco. Somente admin. Não apaga dados
 * atuais.
 *
 * Não restaura: submission_answers (derivada por trigger), notificacoes e os
 * logs append-only historico/auditoria.
 */
const RESTORE_TABELAS = [
  'secretarias',
  'departamentos',
  'bairros',
  'empresas',
  // auth.users antes de profiles: o profile referencia a conta (FK) e é lá
  // que moram as senhas.
  'auth.users',
  'profiles',
  'permissoes',
  'role_permissoes',
  'usuario_permissoes',
  'forms',
  'form_versions',
  'form_sections',
  'form_fields',
  'form_field_options',
  'coletas',
  'projetos',
  'projeto_eventos',
  'submissions',
  'arquivos',
  'comentarios',
  'links_publicos',
  'configuracoes',
];

/** Alvo do ON CONFLICT quando a PK não é `id` (mesma chave que o upsert usava). */
const CHAVE_CONFLITO: Record<string, string[]> = {
  role_permissoes: ['role', 'permissao_id'],
  usuario_permissoes: ['usuario_id', 'permissao_id'],
  configuracoes: ['chave'],
};

const LOTE = 500;

const IDENTIFICADOR = /^[a-z_][a-z0-9_]*$/;

function nomeQualificado(tabela: string): string {
  // Nomes vêm do array literal RESTORE_TABELAS, nunca do backup.
  return tabela === 'auth.users' ? 'auth.users' : `public."${tabela}"`;
}

/**
 * Monta o upsert de UMA linha: colunas derivadas das chaves do objeto
 * (validadas e citadas), valores sempre como parâmetros. Objetos/arrays viram
 * jsonb via JSON.stringify — nenhuma tabela restaurada tem coluna array nativa.
 */
function montarUpsert(
  tabela: string,
  linha: Record<string, unknown>,
): { sql: string; params: unknown[] } {
  const colunas = Object.keys(linha);
  if (colunas.length === 0) {
    throw new Error(`${tabela}: registro sem colunas.`);
  }
  for (const c of colunas) {
    if (!IDENTIFICADOR.test(c)) {
      throw new Error(`${tabela}: nome de coluna inválido ("${c}").`);
    }
  }

  const params: unknown[] = [];
  const valores = colunas.map((c) => {
    const v = linha[c];
    if (v !== null && typeof v === 'object') {
      params.push(JSON.stringify(v));
      return `$${params.length}::jsonb`;
    }
    params.push(v);
    return `$${params.length}`;
  });

  const conflito = CHAVE_CONFLITO[tabela] ?? ['id'];
  const atualizaveis = colunas.filter((c) => !conflito.includes(c));
  const acao = atualizaveis.length
    ? `do update set ${atualizaveis.map((c) => `"${c}" = excluded."${c}"`).join(', ')}`
    : 'do nothing';

  return {
    sql:
      `insert into ${nomeQualificado(tabela)} (${colunas.map((c) => `"${c}"`).join(', ')}) ` +
      `values (${valores.join(', ')}) ` +
      `on conflict (${conflito.map((c) => `"${c}"`).join(', ')}) ${acao}`,
    params,
  };
}

export async function POST(req: NextRequest) {
  const perfil = await exigirAdmin();

  const buf = new Uint8Array(await req.arrayBuffer());
  if (buf.length === 0) {
    return NextResponse.json({ erro: 'Arquivo vazio.' }, { status: 400 });
  }

  // ZIP (backup completo) ou JSON puro.
  let backup: { tabelas?: Record<string, unknown[]> };
  const anexos = new Map<string, Uint8Array>();
  try {
    if (ehZip(buf)) {
      const entradas = lerZip(buf);
      const dadosJson = entradas.get('dados.json');
      if (!dadosJson) throw new Error('ZIP sem dados.json.');
      backup = JSON.parse(new TextDecoder().decode(dadosJson));
      for (const [nome, bytes] of entradas) {
        if (nome.startsWith('anexos/')) anexos.set(nome.slice('anexos/'.length), bytes);
      }
    } else {
      backup = JSON.parse(new TextDecoder().decode(buf));
    }
  } catch (e) {
    const msg = e instanceof Error ? e.message : 'Arquivo inválido.';
    return NextResponse.json({ erro: `Backup inválido: ${msg}` }, { status: 400 });
  }

  const tabelas = backup?.tabelas;
  if (!tabelas || typeof tabelas !== 'object') {
    return NextResponse.json(
      { erro: 'Backup inválido: estrutura "tabelas" não encontrada.' },
      { status: 400 },
    );
  }

  const resultados: Array<{ tabela: string; registros: number; ok: boolean; erro?: string }> = [];

  for (const t of RESTORE_TABELAS) {
    const linhas = tabelas[t];
    if (!Array.isArray(linhas) || linhas.length === 0) {
      resultados.push({ tabela: t, registros: 0, ok: true });
      continue;
    }

    let erro: string | undefined;
    let gravados = 0;
    // Cada lote é uma transação: um erro desfaz só o lote corrente e
    // interrompe a tabela, preservando o que já foi gravado (como antes).
    for (let i = 0; i < linhas.length && !erro; i += LOTE) {
      const lote = linhas.slice(i, i + LOTE);
      try {
        await comServico(async (db) => {
          for (const linha of lote) {
            const { sql, params } = montarUpsert(t, linha as Record<string, unknown>);
            await db.exec(sql, params);
          }
        });
        gravados += lote.length;
      } catch (e) {
        erro = e instanceof Error ? e.message : 'Falha ao gravar os registros.';
      }
    }
    resultados.push({ tabela: t, registros: gravados, ok: !erro, erro });
  }

  // Regrava os anexos em disco (caminho inválido ou falha de escrita: pula).
  let anexosRestaurados = 0;
  for (const [path, bytes] of anexos) {
    try {
      await salvarAnexo(path, bytes);
      anexosRestaurados++;
    } catch {
      // salvarAnexo rejeita path traversal e erros de I/O; segue o baile.
    }
  }

  const totalGravados = resultados.reduce((s, r) => s + r.registros, 0);
  const falhas = resultados.filter((r) => !r.ok);

  await comUsuario(perfil.id, (db) =>
    db.exec("select public.registrar_auditoria('alteracao', 'sistema', null, $1)", [
      `Restauração de backup: ${totalGravados} registro(s), ${anexosRestaurados} anexo(s)${
        falhas.length ? `, ${falhas.length} tabela(s) com falha` : ''
      }.`,
    ]),
  );

  return NextResponse.json(
    { ok: falhas.length === 0, totalGravados, anexosRestaurados, resultados },
    { status: 200 },
  );
}
