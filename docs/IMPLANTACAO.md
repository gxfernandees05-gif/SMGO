# Manual de implantação

Tudo roda no seu servidor, via Docker Compose: um container para o PostgreSQL 18 (`db`) e um
para a aplicação Next.js (`app`, imagem multi-stage com output standalone). Não há nenhum
serviço gerenciado — nem Supabase, nem Vercel.

```
docker-compose.yml
 ├── db   postgres:18       volume dados-pg (dados do banco)
 └── app  Dockerfile        volume uploads  (anexos em disco), porta 3000
```

---

## 1. Pré-requisitos

- **Docker Engine** com o plugin **Compose** (`docker compose version` deve responder).
- **Node.js 22 + npm** na máquina que prepara o deploy — só para gerar o `bundle.sql` e rodar
  as verificações (`npm run db:test` etc.). A aplicação em si é compilada **dentro** da imagem.
- **git**, para clonar e atualizar.

---

## 2. Variáveis de ambiente

```bash
cp .env.example .env
```

| Variável | O que é |
| --- | --- |
| `POSTGRES_PASSWORD` | Senha do superusuário `postgres` (administração do banco) |
| `SMGO_DB_PASSWORD` | Senha do usuário `smgo`, com o qual a aplicação conecta |
| `SESSION_SECRET` | Assina o cookie de sessão (HMAC-SHA256). Gere com `openssl rand -base64 48` |
| `NEXT_PUBLIC_SITE_URL` | URL pública do site — entra nos links de redefinição de senha |
| `RESEND_API_KEY`, `RESEND_FROM` | Envio de e-mail via [Resend](https://resend.com). Opcional |

> **`SESSION_SECRET` é o segredo mais sensível do sistema**: quem o tiver forja sessões de
> qualquer usuário, admin incluído. Não o versione, não o reutilize entre ambientes, e troque-o
> se houver suspeita de vazamento (trocar invalida todos os cookies emitidos — as sessões em
> `auth.sessions` continuam lá, mas nenhum cookie antigo volta a passar na assinatura).

`DATABASE_URL` e `UPLOADS_DIR` não precisam constar no `.env` de produção: o
`docker-compose.yml` já os define para o container (`postgres://smgo:…@db:5432/smgo` e
`/dados/uploads`, respectivamente).

Sem o Resend o sistema funciona, mas ficam de fora o **"Esqueci minha senha"** e o fluxo de
criação de usuário **sem senha explícita** (que depende do e-mail de definição de senha). Para
um sistema com usuários reais, configure-o.

---

## 3. Subir

```bash
npm run db:bundle             # concatena migrations + seed em supabase/bundle.sql
docker compose up -d --build
```

No **primeiro boot** (volume de dados vazio), o Postgres executa, em ordem:

1. `docker/initdb/01-roles.sh` — cria os roles `anon`/`authenticated`/`service_role` e o
   usuário de login `smgo` (membro dos três; a aplicação assume o papel certo por transação
   com `SET LOCAL ROLE` — ver `src/lib/db.ts`);
2. `scripts/dev/supabase-shim.sql` — cria os schemas `auth`/`storage`, `auth.users` e
   `auth.uid()`;
3. `supabase/bundle.sql` — todas as migrations e o seed.

Esses scripts **só rodam com o volume vazio**. Para recriar o banco do zero:
`docker compose down -v` (**apaga tudo**, banco e anexos) e suba de novo.

> Revise `supabase/seed.sql` antes do primeiro boot: as secretarias, bairros e empresas ali são
> **exemplos** (baseados no Rio de Janeiro). Substitua pelos dados reais do município. O seed é
> idempotente (`on conflict do nothing`); reaplicá-lo não duplica nada.

Confira: `docker compose ps` (os dois serviços `running`, `db` com healthcheck `healthy`) e
`docker compose logs -f app`. A aplicação atende em `http://localhost:3000`; em produção,
coloque um proxy reverso com TLS (nginx/Caddy/Traefik) na frente — o cookie de sessão é
`secure` e o middleware envia `Strict-Transport-Security`.

A porta 5432 é publicada **apenas em `127.0.0.1`**, para administração local. Se não precisar,
remova o bloco `ports` do serviço `db`.

---

## 4. Primeiro administrador

Usuários são criados em **Admin → Usuários** — o que exige um admin logado. O primeiro,
portanto, nasce por SQL (é o único momento em que isso é necessário):

```bash
docker compose exec db psql -U postgres -d smgo
```

```sql
-- 1. A conta. O trigger handle_new_user cria o profile automaticamente,
--    sempre com papel 'usuario' (é deliberado: ver docs/ARQUITETURA.md).
insert into auth.users (id, email) values (gen_random_uuid(), 'admin@prefeitura.gov.br');

-- 2. A promoção.
update public.profiles
   set role = 'admin',
       nome_completo = 'Nome do Administrador',
       secretaria_id = (select id from public.secretarias where sigla = 'SMGO')
 where email = 'admin@prefeitura.gov.br';
```

Falta a senha. O hash (scrypt) é calculado pela aplicação em Node — não dá para gerá-lo em SQL
puro. Dois caminhos:

**a) Com Resend configurado (recomendado).** Abra a tela de login → **Esqueci minha senha** →
informe o e-mail recém-criado. O link recebido define a senha e já autentica.

**b) Sem e-mail.** Gere o hash localmente com a mesma rotina de `src/lib/auth/senha.ts`
(formato `scrypt:N:r:p:salt_b64:hash_b64`, com N=16384, r=8, p=1):

```bash
node -e "const c=require('node:crypto');const s=c.randomBytes(16);const h=c.scryptSync(process.argv[1],s,64,{N:16384,r:8,p:1});console.log('scrypt:16384:8:1:'+s.toString('base64')+':'+h.toString('base64'))" 'UmaSenhaForte'
```

```sql
update auth.users set encrypted_password = 'scrypt:16384:8:1:…cole a saída…' where email = 'admin@prefeitura.gov.br';
```

A partir daí, os demais usuários são criados pela própria interface (**Admin → Usuários**).

---

## 5. Checklist de homologação

O que a verificação automatizada **já cobre**: lint, typecheck, build e os testes de
comportamento do banco (`npm run db:test`, `npm run db:test:publico`), incluindo RLS,
versionamento e imutabilidade.

O que **precisa** ser conferido manualmente contra o ambiente real, porque envolve rede,
e-mail e disco:

- [ ] Login com o administrador criado no passo 4.
- [ ] `/admin` abre o dashboard; um usuário comum digitando `/admin` é redirecionado.
- [ ] **Admin → Usuários → Novo**: criar um usuário comum, vinculá-lo a uma secretaria.
- [ ] O usuário recebe o e-mail de definição de senha e consegue entrar.
- [ ] **Formulários → Projetos em Planejamento**: preencher parcialmente, sair, voltar.
      O rascunho deve ser retomado com o mesmo conteúdo.
- [ ] Anexar um PDF. Confirmar que o arquivo aparece no volume de uploads
      (`docker compose exec app ls /dados/uploads/anexos`) sob `{submission_id}/…`.
- [ ] Tentar anexar um arquivo de outro tipo (ex.: `.exe`) — deve ser recusado.
- [ ] Enviar o formulário. Um protocolo `SMGO-AAAA-NNNNNN` deve ser exibido.
- [ ] O administrador recebe a notificação; o projeto aparece em **Admin → Projetos** com
      código `SMGO-NNNNN`.
- [ ] Se as coordenadas foram informadas, o projeto aparece em **Admin → Mapa**.
- [ ] O usuário **não** consegue mais editar o formulário enviado.
- [ ] **Admin → Formulários → Nova versão → Publicar**. Depois, reabrir a submissão antiga:
      ela deve continuar renderizando a **versão original**, intacta.
- [ ] **Admin → Projetos → Exportar** nos três formatos (CSV, Excel, PDF).
- [ ] **Admin → Logs**: o login, o envio e a exportação devem estar registrados.
- [ ] Bloquear um usuário e confirmar que ele cai em `/bloqueado` — inclusive numa aba em que
      já estava logado (a sessão é revogada em `auth.sessions`, não só o cookie).
- [ ] Gerar um backup em **Admin → Configurações** e conferir que o ZIP contém `dados.json`
      e os anexos.

---

## 6. Backup e restauração

### Pela aplicação

**Admin → Configurações** (rota `/api/backup`, somente admin) gera um ZIP com:

- `dados.json` — todas as tabelas de negócio **e** `auth.users`, incluindo as senhas
  (hasheadas com scrypt). Sem elas, um restore recriaria os perfis mas ninguém conseguiria
  logar;
- `anexos/…` — os arquivos do disco referenciados por `public.arquivos`.

Trate o ZIP como material sensível e guarde-o **fora do servidor**.

A restauração (**Admin → Configurações → Restaurar**, rota `/api/backup/restaurar`) faz
**merge**: UPSERT por chave primária, na ordem de dependência, e regrava os anexos em disco.
Não apaga dados atuais e **não** restaura `submission_answers` (derivada por trigger),
`notificacoes` nem os logs append-only `historico`/`auditoria`.

### Pela infraestrutura

Para rotina automática (cron), o clássico funciona:

```bash
docker compose exec -T db pg_dump -U postgres -d smgo > backup-$(date +%F).sql
docker run --rm -v smgo_uploads:/dados -v "$PWD":/backup alpine \
  tar czf /backup/uploads-$(date +%F).tar.gz -C /dados .
```

Os dados vivem em dois volumes nomeados — `dados-pg` (banco) e `uploads` (anexos). O Compose
os prefixa com o nome do projeto (`docker volume ls`); localize-os com
`docker volume inspect <nome>`. **Backupear só o banco não basta**: os anexos não estão nele.

---

## 7. Atualização

```bash
git pull
npm run db:bundle      # regenera supabase/bundle.sql com eventuais migrations novas
```

Os scripts de `initdb` **não** rodam de novo num volume já inicializado. Para aplicar
migrations novas num banco existente, reaplique o bundle — ele é idempotente por construção
(ver `docs/BANCO-DE-DADOS.md`):

```bash
docker compose exec -T db psql -U postgres -d smgo -v ON_ERROR_STOP=1 < supabase/bundle.sql
```

> Ressalva de sempre: `create table if not exists` **pula** uma tabela existente, mesmo
> incompleta. Se uma execução anterior morreu no meio de um `CREATE TABLE`, rode
> `supabase/reset.sql` antes — e ele **apaga os objetos**; em produção, só com backup em mãos.

Depois, o rebuild da aplicação:

```bash
docker compose up -d --build
```

O banco não é derrubado; só o container `app` é recriado.

---

## 8. Operação

### Alterar um formulário

1. **Admin → Formulários → Nova versão** (clona a versão publicada num rascunho).
2. Editar o rascunho.
3. **Publicar rascunho**, descrevendo o que mudou.

A versão anterior é arquivada. **As respostas já enviadas continuam vinculadas à versão em que
foram feitas** e não sofrem alteração alguma. Um novo rascunho (v+1) é aberto automaticamente.

Uma versão publicada é imutável: tentar alterar seus campos resulta em erro no banco, não numa
gravação silenciosa.

### Desativar em vez de excluir

Secretarias, empresas e departamentos têm `ativo boolean`, e as FKs são `on delete restrict`.
Usuários são bloqueados (`status = 'bloqueado'`), nunca removidos. Isso preserva a integridade
do histórico.

### Histórico e auditoria

São **append-only**. Não há caminho — nem para o administrador, nem pela interface — de alterar
ou apagar essas linhas. Só com acesso direto ao banco (`psql` como superusuário), fora da
aplicação.

---

## 9. Manutenção

Depois de qualquer alteração em `supabase/migrations/`:

```bash
npm run db:test     # comportamento do banco (Postgres embarcado, sem Docker)
npm run db:types    # regenera src/types/database.types.ts
npm run typecheck
npm run db:bundle   # o bundle aplicado no deploy precisa refletir as migrations
```

O harness de testes sobe um PostgreSQL real embarcado e reproduz o bootstrap de produção
(schemas `auth`/`storage`, roles, `auth.uid()`) com o **mesmo**
`scripts/dev/supabase-shim.sql` que o `docker-compose.yml` monta no `initdb`.

### Rate limit

`src/lib/rate-limit.ts` mantém o estado em memória. Com um único container `app` isso funciona
como anunciado; reiniciar o container zera os contadores, e múltiplas réplicas voltariam a
diluir o limite (`limite × réplicas`). Para uma defesa distribuída, troque o `Map` por um
Redis — a assinatura de `verificarLimite` foi mantida compatível de propósito.

### Anexos órfãos

Quando o usuário remove um anexo de um rascunho, o vínculo em `submissions.dados` é desfeito,
mas o arquivo permanece no disco (a remoção física é restrita). Uma rotina periódica pode
comparar `public.arquivos` (coluna `storage_path`) com o conteúdo de
`/dados/uploads/anexos` no volume `uploads` e limpar o excedente.
