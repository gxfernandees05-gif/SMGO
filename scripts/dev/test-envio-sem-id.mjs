import EmbeddedPostgres from 'embedded-postgres';
import fs from 'node:fs'; import path from 'node:path'; import os from 'node:os';
const ROOT=process.cwd(); const DATA=path.join(os.tmpdir(),'smgo-semid');
const pg=new EmbeddedPostgres({databaseDir:DATA,user:'postgres',password:'postgres',port:55443,persistent:false});
let f=0; const ok=(r,c,x='')=>{if(!c)f++;console.log(`  ${c?'OK  ':'FALHA'} ${r}${x?' :: '+x:''}`);};
async function main(){
  if(fs.existsSync(DATA)) fs.rmSync(DATA,{recursive:true,force:true});
  await pg.initialise(); await pg.start();
  const a=pg.getPgClient(); await a.connect();
  await a.query("create database smgo encoding 'UTF8' lc_collate 'C' lc_ctype 'C' template template0"); await a.end();
  const c=pg.getPgClient('smgo'); await c.connect();
  await c.query(fs.readFileSync('scripts/dev/supabase-shim.sql','utf8'));
  await c.query(fs.readFileSync('supabase/bundle.sql','utf8'));
  const uAdmin='11111111-1111-1111-1111-111111111111';
  await c.query(`insert into auth.users (id,email) values ($1,'a@smgo.gov')`,[uAdmin]);
  await c.query(`update public.profiles set role='admin' where id=$1`,[uAdmin]);
  const sec=(await c.query(`select id from public.secretarias where sigla='SMGO'`)).rows[0].id;
  const form=(await c.query(`select id from public.forms where slug='projetos-em-planejamento'`)).rows[0].id;
  const token=(await c.query(`insert into public.links_publicos (form_id,secretaria_id,created_by) values ($1,$2,$3) returning token`,[form,sec,uAdmin])).rows[0].token;
  const dados=JSON.stringify({nome_projeto:'Teste',area_tematica:'saude',projeto_estruturante:'nao',prioridade:'alta',etapa_atual:'anteprojeto',existe_entrave:'nao',secretaria_responsavel:sec,responsavel_preenchimento:'x',data_preenchimento:'2026-07-11'});
  // 1) sem nome/email (vazio) -> aceita
  try{
    const r=(await c.query(`select public.enviar_submissao_publica($1,$2::jsonb,'','') as r`,[token,dados])).rows[0].r;
    ok('envio SEM nome/email aceito', !!r.protocolo, JSON.stringify(r));
    const s=(await c.query(`select preenchido_por_nome, preenchido_por_email from public.submissions where protocolo=$1`,[r.protocolo])).rows[0];
    ok('nome gravado como null', s.preenchido_por_nome===null);
    ok('email gravado como null', s.preenchido_por_email===null);
  }catch(e){ok('envio SEM nome/email aceito',false,e.message);}
  // 2) email invalido ainda barra
  try{ await c.query(`select public.enviar_submissao_publica($1,$2::jsonb,'','naoeh-email') as r`,[token,dados]); ok('email invalido barra',false,'nao lancou'); }
  catch(e){ ok('email invalido ainda barra', /E-mail inv/.test(e.message)); }
  await c.end(); await pg.stop();
  console.log(`\n  ${f===0?'TUDO OK':f+' falha(s)'}\n`); process.exit(f===0?0:1);
}
main().catch(async e=>{try{await pg.stop()}catch{};console.error('ERRO',e.message);process.exit(1);});
