/**
 * Gera src/types/database.types.ts a partir do schema REAL.
 *
 * Sobe um Postgres embarcado, aplica todas as migrations e introspecta o
 * pg_catalog. Não usamos `supabase gen types` porque, mesmo com --db-url,
 * o CLI sobe um container (docker/podman) para rodar o pg-meta.
 *
 *   node scripts/dev/gen-types.mjs
 */
import EmbeddedPostgres from 'embedded-postgres';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

const ROOT = process.cwd();
const DATA_DIR = path.join(os.tmpdir(), 'smgo-pggen');
const SAIDA = path.join(ROOT, 'src/types/database.types.ts');

const pg = new EmbeddedPostgres({
  databaseDir: DATA_DIR,
  user: 'postgres',
  password: 'postgres',
  port: 55434,
  persistent: false,
});

/** Postgres -> TypeScript */
function tsType(pgType, enums) {
  if (pgType.startsWith('_')) {
    const base = pgType.slice(1);
    return `${tsType(base, enums)}[]`;
  }
  if (enums[pgType]) return enums[pgType].map((v) => JSON.stringify(v)).join(' | ');

  switch (pgType) {
    case 'uuid': case 'text': case 'varchar': case 'bpchar':
    case 'timestamptz': case 'timestamp': case 'date': case 'time':
    case 'inet': case 'citext':
      return 'string';
    case 'int2': case 'int4': case 'float4': case 'float8': case 'numeric':
      return 'number';
    case 'int8':
      return 'number';
    case 'bool':
      return 'boolean';
    case 'json': case 'jsonb':
      return 'Json';
    default:
      return 'unknown';
  }
}

const camposIgnorados = new Set(); // nenhum, por enquanto

async function main() {
  if (fs.existsSync(DATA_DIR)) fs.rmSync(DATA_DIR, { recursive: true, force: true });

  await pg.initialise();
  await pg.start();
  await pg.createDatabase('smgo');

  const c = pg.getPgClient('smgo');
  await c.connect();

  await c.query(fs.readFileSync(path.join(ROOT, 'scripts/dev/supabase-shim.sql'), 'utf8'));
  const migDir = path.join(ROOT, 'supabase/migrations');
  for (const f of fs.readdirSync(migDir).filter((f) => f.endsWith('.sql')).sort()) {
    await c.query(fs.readFileSync(path.join(migDir, f), 'utf8'));
  }

  // ---- enums -------------------------------------------------------------
  // `enumlabel` é do tipo `name`; sem o cast para text o driver pg devolve a
  // agregação como string crua ("{admin,usuario}") em vez de array.
  const enumRows = (await c.query(`
    select t.typname, array_agg(e.enumlabel::text order by e.enumsortorder) as valores
      from pg_type t
      join pg_enum e on e.enumtypid = t.oid
      join pg_namespace n on n.oid = t.typnamespace
     where n.nspname = 'public'
     group by t.typname order by t.typname`)).rows;

  // Sem protótipo: evita que chaves como "constructor" resolvam para funções.
  const enums = Object.create(null);
  for (const r of enumRows) enums[r.typname] = r.valores;

  // ---- tabelas e views ---------------------------------------------------
  const relRows = (await c.query(`
    select c.relname, c.relkind
      from pg_class c
      join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and c.relkind in ('r','v')
     order by c.relkind, c.relname`)).rows;

  const colunas = async (rel) => (await c.query(`
    select a.attname,
           format_type(a.atttypid, null) as tipo_legivel,
           t.typname,
           a.attnotnull as notnull,
           (pg_get_expr(d.adbin, d.adrelid) is not null) as tem_default,
           a.attidentity <> '' as identidade,
           a.attgenerated <> '' as gerada
      from pg_attribute a
      join pg_class c on c.oid = a.attrelid
      join pg_namespace n on n.oid = c.relnamespace
      join pg_type t on t.oid = a.atttypid
      left join pg_attrdef d on d.adrelid = a.attrelid and d.adnum = a.attnum
     where n.nspname = 'public' and c.relname = $1
       and a.attnum > 0 and not a.attisdropped
     order by a.attnum`, [rel])).rows;

  // ---- relacionamentos ----------------------------------------------------
  // GenericTable/GenericView exigem `Relationships`. Emitir os FKs reais faz o
  // supabase-js tipar corretamente os selects com embed, ex.:
  //   .select('*, secretarias(nome)')
  const fkRows = (await c.query(`
    select con.conname::text as nome,
           child.relname::text as tabela,
           parent.relname::text as ref_tabela,
           array(
             select att.attname::text
               from unnest(con.conkey) with ordinality as k(attnum, ord)
               join pg_attribute att on att.attrelid = con.conrelid and att.attnum = k.attnum
              order by k.ord
           ) as colunas,
           array(
             select att.attname::text
               from unnest(con.confkey) with ordinality as k(attnum, ord)
               join pg_attribute att on att.attrelid = con.confrelid and att.attnum = k.attnum
              order by k.ord
           ) as ref_colunas,
           exists (
             select 1 from pg_index i
              where i.indrelid = con.conrelid
                and i.indisunique
                -- Um índice único PARCIAL (indpred não nulo) não torna a
                -- relação 1-para-1: ele só restringe as linhas do predicado.
                -- Ex.: form_versions_uma_publicada é único apenas entre as
                -- versões publicadas; um formulário tem N versões.
                and i.indpred is null
                and i.indnatts = array_length(con.conkey, 1)
                and i.indkey::int2[] @> con.conkey
                and con.conkey @> i.indkey::int2[]
           ) as um_para_um
      from pg_constraint con
      join pg_class child  on child.oid  = con.conrelid
      join pg_class parent on parent.oid = con.confrelid
      join pg_namespace n  on n.oid = child.relnamespace
     where con.contype = 'f' and n.nspname = 'public'
     order by child.relname, con.conname`)).rows;

  const relPorTabela = new Map();
  for (const fk of fkRows) {
    if (!relPorTabela.has(fk.tabela)) relPorTabela.set(fk.tabela, []);
    relPorTabela.get(fk.tabela).push(fk);
  }

  const emitirRelacionamentos = (tabela) => {
    const rels = relPorTabela.get(tabela) ?? [];
    if (rels.length === 0) return '        Relationships: [];';

    const itens = rels
      .map(
        (r) => `          {
            foreignKeyName: ${JSON.stringify(r.nome)};
            columns: ${JSON.stringify(r.colunas)};
            isOneToOne: ${r.um_para_um};
            referencedRelation: ${JSON.stringify(r.ref_tabela)};
            referencedColumns: ${JSON.stringify(r.ref_colunas)};
          },`,
      )
      .join('\n');

    return `        Relationships: [\n${itens}\n        ];`;
  };

  let out = `/**
 * GERADO AUTOMATICAMENTE — não edite à mão.
 * Fonte: supabase/migrations/*.sql
 * Regerar: npm run db:types
 */

export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  public: {
    Tables: {
`;

  const tabelas = relRows.filter((r) => r.relkind === 'r');
  const views = relRows.filter((r) => r.relkind === 'v');

  for (const t of tabelas) {
    const cols = (await colunas(t.relname)).filter((c) => !camposIgnorados.has(c.attname));

    const row = cols.map((c) => {
      const tipo = tsType(c.typname, enums);
      return `          ${c.attname}: ${tipo}${c.notnull ? '' : ' | null'};`;
    }).join('\n');

    // Insert: colunas com default/identity/geradas são opcionais.
    const ins = cols.filter((c) => !c.gerada).map((c) => {
      const tipo = tsType(c.typname, enums);
      const opcional = !c.notnull || c.tem_default || c.identidade;
      return `          ${c.attname}${opcional ? '?' : ''}: ${tipo}${c.notnull ? '' : ' | null'};`;
    }).join('\n');

    const upd = cols.filter((c) => !c.gerada).map((c) => {
      const tipo = tsType(c.typname, enums);
      return `          ${c.attname}?: ${tipo}${c.notnull ? '' : ' | null'};`;
    }).join('\n');

    out += `      ${t.relname}: {\n        Row: {\n${row}\n        };\n        Insert: {\n${ins}\n        };\n        Update: {\n${upd}\n        };\n${emitirRelacionamentos(t.relname)}\n      };\n`;
  }

  out += `    };\n    Views: {\n`;

  for (const v of views) {
    const cols = await colunas(v.relname);
    // Colunas de view são sempre nullable do ponto de vista do planner.
    const row = cols.map((c) => `          ${c.attname}: ${tsType(c.typname, enums)} | null;`).join('\n');
    out += `      ${v.relname}: {\n        Row: {\n${row}\n        };\n        Relationships: [];\n      };\n`;
  }

  // ---- funções (RPC) ------------------------------------------------------
  // supabase-js resolve `Database['public']` contra GenericSchema, que EXIGE
  // as chaves Tables, Views e Functions. Sem Functions, toda query cai para
  // `never` — inclusive as de tabela.
  const funcRows = (await c.query(`
    select p.proname,
           coalesce(p.proargnames, '{}') as argnames,
           array(
             select tt.typname::text
               from unnest(coalesce(p.proallargtypes, p.proargtypes::oid[])) with ordinality as x(oid, ord)
               join pg_type tt on tt.oid = x.oid
              order by x.ord
           ) as argtypes,
           p.pronargdefaults as n_defaults,
           rt.typname::text as rettype
      from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
      join pg_type rt on rt.oid = p.prorettype
     where n.nspname = 'public'
       and p.prokind = 'f'
       and rt.typname <> 'trigger'
     order by p.proname`)).rows;

  out += `    };\n    Functions: {\n`;

  const vistas = new Set();
  for (const f of funcRows) {
    if (vistas.has(f.proname)) continue; // ignora sobrecargas
    vistas.add(f.proname);

    const nomes = f.argnames ?? [];
    const tipos = f.argtypes ?? [];
    const totalArgs = tipos.length;
    const primeiroOpcional = totalArgs - (f.n_defaults ?? 0);

    const args = tipos
      .map((t, i) => {
        const nome = nomes[i] ?? `arg${i}`;
        const opcional = i >= primeiroOpcional ? '?' : '';
        return `          ${nome}${opcional}: ${tsType(t, enums)};`;
      })
      .join('\n');

    const retorno = f.rettype === 'void' ? 'undefined' : tsType(f.rettype, enums);

    out += `      ${f.proname}: {\n        Args: ${totalArgs ? `{\n${args}\n        }` : 'Record<string, never>'};\n        Returns: ${retorno};\n      };\n`;
  }

  out += `    };\n    Enums: {\n`;
  for (const [nome, valores] of Object.entries(enums)) {
    out += `      ${nome}: ${valores.map((v) => JSON.stringify(v)).join(' | ')};\n`;
  }
  out += `    };\n    CompositeTypes: Record<string, never>;\n  };\n};\n\n`;

  // Aliases ergonômicos
  out += `type PublicSchema = Database['public'];

export type Tables<T extends keyof PublicSchema['Tables']> = PublicSchema['Tables'][T]['Row'];
export type TablesInsert<T extends keyof PublicSchema['Tables']> = PublicSchema['Tables'][T]['Insert'];
export type TablesUpdate<T extends keyof PublicSchema['Tables']> = PublicSchema['Tables'][T]['Update'];
export type ViewRow<T extends keyof PublicSchema['Views']> = PublicSchema['Views'][T]['Row'];
export type Enums<T extends keyof PublicSchema['Enums']> = PublicSchema['Enums'][T];
`;

  fs.mkdirSync(path.dirname(SAIDA), { recursive: true });
  fs.writeFileSync(SAIDA, out);

  console.log(`>> ${tabelas.length} tabelas, ${views.length} views, ${Object.keys(enums).length} enums`);
  console.log(`>> escrito em src/types/database.types.ts`);

  await c.end();
  await pg.stop();
}

main().catch(async (e) => {
  try { await pg.stop(); } catch {}
  console.error('ERRO:', e.message);
  process.exit(1);
});
