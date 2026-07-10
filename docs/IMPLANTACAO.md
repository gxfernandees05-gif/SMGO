# Manual de implantação

Supabase (banco, auth, storage) + Vercel (aplicação).

---

## 1. Supabase

### 1.1 Criar o projeto

1. [supabase.com/dashboard](https://supabase.com/dashboard) → **New project**
2. Região: **South America (São Paulo)** — menor latência para o município.
3. Guarde a senha do banco.

### 1.2 Aplicar as migrations

```bash
npm i -g supabase
supabase login
supabase link --project-ref SEU_PROJECT_REF
supabase db push
```

`db push` aplica os 15 arquivos de `supabase/migrations/` em ordem. O bucket `anexos` e suas
policies são criados pela migration `…001100_storage`.

### 1.3 Popular os cadastros de apoio

O `supabase/seed.sql` traz permissões, secretarias, departamentos, bairros e empresas de exemplo.
O caminho já está declarado em `supabase/config.toml` (`[db.seed] sql_paths`).

```bash
supabase db push --include-seed
```

O seed é idempotente (`on conflict do nothing`), então reaplicá-lo não duplica nada.

> **Nunca** use `supabase db reset` em produção: ele **apaga o banco** antes de recriar.

Revise `seed.sql` antes: as secretarias, bairros e empresas ali são de exemplo (baseados no
Rio de Janeiro). Substitua pelos dados reais do seu município.

### 1.4 Autenticação

**Authentication → Providers → Email**

- Habilite *Email*.
- **Desabilite "Enable email signups"**. Usuários são criados pelo administrador, não por
  auto-cadastro.
- Habilite *Confirm email* se for usar convite por e-mail.

**Authentication → URL Configuration**

- *Site URL*: `https://seu-dominio.gov.br`
- *Redirect URLs*: adicione `https://seu-dominio.gov.br/redefinir-senha`

Sem essa segunda entrada, o link de redefinição de senha não funciona.

**Authentication → Email Templates** — traduza os textos para português.

### 1.5 Primeiro administrador

O gatilho `handle_new_user` cria **todo** usuário com papel `usuario`. É deliberado: honrar um
`role` vindo de `raw_user_meta_data` permitiria auto-promoção no cadastro.

1. **Authentication → Users → Add user** (marque *Auto Confirm User*).
2. **SQL Editor**:

```sql
update public.profiles
   set role = 'admin',
       nome_completo = 'Nome do Administrador',
       secretaria_id = (select id from public.secretarias where sigla = 'SMGO')
 where email = 'admin@prefeitura.gov.br';
```

A partir daí, os demais usuários são criados pela própria interface (**Admin → Usuários**).

### 1.6 Backups

**Database → Backups**. Backups diários automáticos vêm nos planos pagos; *Point-in-Time
Recovery* é recomendado para um sistema de registro público.

A aplicação **não** executa backup por conta própria — delegar isso ao provedor evita cópias
inconsistentes feitas pela camada de aplicação.

---

## 2. Vercel

### 2.1 Importar

**New Project → Import Git Repository**. O Next.js é detectado automaticamente.

### 2.2 Variáveis de ambiente

**Settings → Environment Variables** (Production, Preview e Development):

| Variável | Onde obter | Exposta ao cliente? |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Settings → API → Project URL | sim |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Settings → API → anon public | sim |
| `SUPABASE_SERVICE_ROLE_KEY` | Settings → API → service_role | **NÃO** |
| `NEXT_PUBLIC_SITE_URL` | `https://seu-dominio.gov.br` | sim |

> A `service_role` **ignora o RLS**. Nunca a prefixe com `NEXT_PUBLIC_`, nunca a envie ao
> navegador, nunca a versione. Ela só é usada em rotas de servidor, na criação e elevação de
> usuários. `src/lib/env.ts` lança uma exceção se `envServidor()` for chamado no cliente.

### 2.3 Deploy

`git push` na branch principal. A Vercel roda `next build`.

---

## 3. Checklist de homologação

O que a verificação automatizada **já cobre**: lint, typecheck, build e 66 testes de
comportamento do banco (`npm run db:test`), incluindo RLS, versionamento e imutabilidade.

O que **precisa** ser conferido manualmente contra o Supabase real, porque envolve rede, e-mail
e Storage:

- [ ] Login com o administrador criado no passo 1.5.
- [ ] `/admin` abre o dashboard; um usuário comum digitando `/admin` é redirecionado.
- [ ] **Admin → Usuários → Novo**: criar um usuário comum, vinculá-lo a uma secretaria.
- [ ] O usuário recebe o e-mail de definição de senha e consegue entrar.
- [ ] **Formulários → Projetos em Planejamento**: preencher parcialmente, sair, voltar.
      O rascunho deve ser retomado com o mesmo conteúdo.
- [ ] Anexar um PDF. Confirmar que aparece em **Storage → anexos** sob `{submission_id}/…`.
- [ ] Tentar anexar um arquivo de outro tipo (ex.: `.exe`) — deve ser recusado.
- [ ] Enviar o formulário. Um protocolo `SMGO-AAAA-NNNNNN` deve ser exibido.
- [ ] O administrador recebe a notificação; o projeto aparece em **Admin → Projetos** com
      código `SMGO-NNNNN`.
- [ ] Se as coordenadas foram informadas, o projeto aparece em **Admin → Mapa**.
- [ ] O usuário **não** consegue mais editar o formulário enviado.
- [ ] **Admin → Formulários → Nova versão → Publicar**. Depois, reabrir a submissão antiga:
      ela deve continuar renderizando a **versão original**, intacta.
- [ ] **Admin → Projetos → Exportar** nos três formatos (CSV, Excel, PDF).
- [ ] **Admin → Logs**: o login, o envio e a exportação devem estar registrados, com IP.
- [ ] Bloquear um usuário e confirmar que ele cai em `/bloqueado`.

---

## 4. Operação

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
ou apagar essas linhas. Só a `service_role`, fora da aplicação, conseguiria.

---

## 5. Manutenção

Depois de qualquer alteração em `supabase/migrations/`:

```bash
npm run db:test     # 66 asserções de comportamento
npm run db:types    # regenera src/types/database.types.ts
npm run typecheck
```

O harness sobe um PostgreSQL real embarcado, **sem Docker**, e reproduz o ambiente Supabase
(schemas `auth`/`storage`, roles, `auth.uid()`) via `scripts/dev/supabase-shim.sql`.

### Rate limit em produção

`src/lib/rate-limit.ts` mantém o estado **em memória**. Em serverless, cada instância tem seu
contador; o limite efetivo é `limite × instâncias`. Para uma defesa real, troque o `Map` por
Upstash Redis ou Vercel KV — a assinatura de `verificarLimite` foi mantida compatível de
propósito.

### Arquivos órfãos no Storage

Quando o usuário remove um anexo de um rascunho, o vínculo em `submissions.dados` é desfeito,
mas o objeto permanece no bucket (só o administrador tem `DELETE` no Storage). Uma rotina
periódica pode comparar `storage.objects` com `public.arquivos` e limpar o excedente.
