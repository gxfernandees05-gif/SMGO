import { NextResponse } from 'next/server';
import { exigirAdmin } from '@/lib/auth';
import { comServico, comUsuario, type Db } from '@/lib/db';
import { lerAnexo } from '@/lib/arquivos';
import { criarZip, type EntradaZip } from '@/lib/backup/zip';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/**
 * Backup geral: exporta todas as tabelas de dados num único JSON, feito pela
 * própria aplicação (service_role, ignora RLS para copiar tudo). Somente admin.
 *
 * Ordem pensada para restauração (referências antes das dependentes).
 */
const TABELAS = [
  'secretarias',
  'departamentos',
  'bairros',
  'empresas',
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
  'submission_answers',
  'arquivos',
  'comentarios',
  'links_publicos',
  'notificacoes',
  'configuracoes',
  'historico',
  'auditoria',
];

const TAM_PAGINA = 1000;
const LIMITE_POR_TABELA = 200_000;

async function dumpTabela(db: Db, sqlSelect: string): Promise<unknown[]> {
  const linhas: unknown[] = [];
  for (let inicio = 0; ; inicio += TAM_PAGINA) {
    const pagina = await db.todas(`${sqlSelect} limit $1 offset $2`, [TAM_PAGINA, inicio]);
    if (pagina.length === 0) break;
    linhas.push(...pagina);
    if (pagina.length < TAM_PAGINA || linhas.length >= LIMITE_POR_TABELA) break;
  }
  return linhas;
}

export async function GET() {
  const perfil = await exigirAdmin();

  const tabelas: Record<string, unknown[]> = {};
  let totalRegistros = 0;
  try {
    // Uma transação só: o dump inteiro sai de um snapshot consistente.
    await comServico(async (db) => {
      for (const t of TABELAS) {
        // Nomes vêm do array literal acima, nunca de entrada externa.
        const linhas = await dumpTabela(db, `select * from public."${t}"`);
        tabelas[t] = linhas;
        totalRegistros += linhas.length;
      }

      // Contas do auth (as senhas agora vivem no nosso banco): sem elas um
      // restore recriaria os profiles mas ninguém conseguiria logar.
      const usuariosAuth = await dumpTabela(
        db,
        `select id, email, encrypted_password, email_confirmed_at,
                raw_user_meta_data, created_at, updated_at
           from auth.users`,
      );
      tabelas['auth.users'] = usuariosAuth;
      totalRegistros += usuariosAuth.length;
    });
  } catch (e) {
    const msg = e instanceof Error ? e.message : 'Falha ao gerar o backup.';
    return NextResponse.json({ erro: msg }, { status: 500 });
  }

  const totalTabelas = TABELAS.length + 1; // + auth.users
  const geradoEm = new Date().toISOString();

  // Anexos em disco — o que torna o backup completo.
  const arquivos = (tabelas.arquivos ?? []) as Array<{ storage_path?: string }>;
  const entradasArquivos: EntradaZip[] = [];
  let anexosIncluidos = 0;
  for (const a of arquivos) {
    const path = a.storage_path;
    if (!path) continue;
    const dados = await lerAnexo(path);
    if (!dados) continue;
    entradasArquivos.push({ nome: `anexos/${path}`, dados: new Uint8Array(dados) });
    anexosIncluidos++;
  }

  const backup = {
    meta: {
      sistema: 'SMGO — Secretaria Municipal de Grandes Obras',
      formato: 'backup-zip',
      versao: 2,
      gerado_em: geradoEm,
      tabelas: totalTabelas,
      registros: totalRegistros,
      anexos: anexosIncluidos,
    },
    tabelas,
  };

  const enc = new TextEncoder();
  const zip = criarZip([
    { nome: 'dados.json', dados: enc.encode(JSON.stringify(backup, null, 2)) },
    ...entradasArquivos,
  ]);

  // Auditoria pela sessão do admin (registrar_auditoria exige auth.uid()).
  await comUsuario(perfil.id, (db) =>
    db.exec("select public.registrar_auditoria('exportacao', 'sistema', null, $1)", [
      `Backup completo gerado (${totalTabelas} tabelas, ${totalRegistros} registros, ${anexosIncluidos} anexo(s)).`,
    ]),
  );

  const nomeArquivo = `backup-smgo-${geradoEm.slice(0, 10)}.zip`;

  return new NextResponse(Buffer.from(zip), {
    status: 200,
    headers: {
      'Content-Type': 'application/zip',
      'Content-Disposition': `attachment; filename="${nomeArquivo}"`,
      'Cache-Control': 'no-store',
    },
  });
}
