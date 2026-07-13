import EmbeddedPostgres from 'embedded-postgres';
import fs from 'node:fs'; import path from 'node:path'; import os from 'node:os';
const ROOT=process.cwd(); const DATA=path.join(os.tmpdir(),'smgo-coletas');
const pg=new EmbeddedPostgres({databaseDir:DATA,user:'postgres',password:'postgres',port:55444,persistent:false});
let f=0; const ok=(r,c,x='')=>{if(!c)f++;console.log(`  ${c?'OK  ':'FALHA'} ${r}${x?' :: '+x:''}`);};
async function main(){
  if(fs.existsSync(DATA)) fs.rmSync(DATA,{recursive:true,force:true});
  await pg.initialise(); await pg.start();
  const a=pg.getPgClient(); await a.connect();
  await a.query("create database smgo encoding 'UTF8' lc_collate 'C' lc_ctype 'C' template template0"); await a.end();
  const c=pg.getPgClient('smgo'); await c.connect();
  await c.query(fs.readFileSync('scripts/dev/supabase-shim.sql','utf8'));
  await c.query(fs.readFileSync('supabase/bundle.sql','utf8'));
  ok('tabela coletas existe', (await c.query("select to_regclass('public.coletas') r")).rows[0].r!==null);
  ok("permissao coletas.gerenciar no seed", (await c.query("select count(*)::int n from public.permissoes where chave='coletas.gerenciar'")).rows[0].n===1);
  const form=(await c.query("select id from public.forms where slug='obras-em-execucao'")).rows[0].id;
  // coleta aberta hoje
  await c.query("insert into public.coletas (form_id,nome,abre_em,fecha_em) values ($1,'Julho', current_date - 2, current_date + 10)",[form]);
  ok('coleta_aberta = true (dentro do periodo)', (await c.query("select public.coleta_aberta($1) r",[form])).rows[0].r===true);
  ok('vw_coletas_abertas lista 1', (await c.query("select count(*)::int n from public.vw_coletas_abertas")).rows[0].n===1);
  ok('dias_restantes calculado', (await c.query("select dias_restantes from public.vw_coletas_abertas")).rows[0].dias_restantes===10);
  // coleta fechada (fora do periodo)
  await c.query("update public.coletas set abre_em=current_date-30, fecha_em=current_date-20");
  ok('coleta_aberta = false (fora do periodo)', (await c.query("select public.coleta_aberta($1) r",[form])).rows[0].r===false);
  ok('vw_coletas_abertas vazia', (await c.query("select count(*)::int n from public.vw_coletas_abertas")).rows[0].n===0);
  // constraint periodo
  try{ await c.query("insert into public.coletas (form_id,nome,abre_em,fecha_em) values ($1,'x', current_date, current_date-1)",[form]); ok('periodo invertido barrado',false,'nao lancou'); }
  catch(e){ ok('periodo invertido barrado', e.code==='23514'); }
  await c.end(); await pg.stop();
  console.log(`\n  ${f===0?'TUDO OK':f+' falha(s)'}\n`); process.exit(f===0?0:1);
}
main().catch(async e=>{try{await pg.stop()}catch{};console.error('ERRO',e.message);process.exit(1);});
