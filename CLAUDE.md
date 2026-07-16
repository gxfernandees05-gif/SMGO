# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## O projeto

SMGO — sistema de gestão de formulários institucionais, projetos e obras de uma secretaria municipal. Todo o código, documentação, commits e identificadores são em **português (pt-BR)**; mantenha o padrão.

Stack: Next.js 15 (App Router, Server Components), TypeScript strict, Tailwind v4 + shadcn/ui sobre **Base UI** (não Radix), PostgreSQL 18 acessado com SQL parametrizado via `pg` (RLS como camada real de autorização), auth própria (scrypt + cookie HMAC + tabela de sessões), anexos em disco, React Hook Form + Zod, TanStack Query, deploy via Docker Compose.

## Comandos

```bash
npm run dev          # servidor de desenvolvimento (turbopack)
npm run build        # build de produção (output standalone)
npm run typecheck    # tsc --noEmit
npm run lint         # eslint

npm run db:test           # 66 testes de comportamento do banco (triggers, RLS, versionamento)
npm run db:test:publico   # 49 testes do fluxo de link público
npm run db:test:projeto   # 24 testes de links por projeto
npm run db:validate       # aplica todas as migrations num Postgres embarcado
npm run db:bundle         # regenera supabase/bundle.sql (migrations + seed, na ordem)
npm run db:types          # regenera src/types/database.types.ts a partir do schema
npm run env:check         # valida .env.local e testa conexão real com o Postgres

docker compose up -d --build   # Postgres + app; 1º boot aplica roles + shim + bundle
```

Os scripts de banco usam `embedded-postgres` (baixa binários reais do Postgres; sem Docker, sem sudo). Um teste isolado roda direto: `node scripts/dev/test-coletas.mjs` ou `tsx scripts/dev/test-respostas.mts`.

**Após qualquer alteração em `supabase/migrations/`**: rode `npm run db:bundle` (o compose e vários testes leem `bundle.sql`, não as migrations), depois `npm run db:test` e `npm run db:types`. Não edite `src/types/database.types.ts` nem `supabase/bundle.sql` à mão — ambos são gerados. Os testes esperam o seed atual (bairros de Maricá, 50 bairros).

## Arquitetura

`docs/ARQUITETURA.md` é a referência principal (decisões e armadilhas conhecidas); há também `docs/BANCO-DE-DADOS.md`, `docs/LINKS-PUBLICOS.md` e `docs/IMPLANTACAO.md`.

### Acesso ao banco (o coração da migração pós-Supabase)

- `src/lib/db.ts`: `comUsuario(userId, fn)` / `comAnon(fn)` / `comServico(fn)`. Cada chamada abre UMA transação, faz `SET LOCAL ROLE` (`authenticated`/`anon`/`service_role`) e injeta `request.jwt.claim.sub` — o GUC que `auth.uid()` lê. **O RLS continua valendo em tudo que roda via `comUsuario`/`comAnon`.** `comServico` ignora RLS (equivale à antiga service_role): só use após verificar a permissão do chamador.
- **Nunca use `Promise.all` dentro do callback** — é uma conexão só; awaits sequenciais.
- SQL sempre parametrizado (`$n`); embeds do antigo PostgREST viram `LEFT JOIN` + `json_build_object(...) as <chave>` preservando o shape para o JSX.
- UPDATE/DELETE barrado por RLS **não lança erro** — afeta 0 linhas. Sempre cheque o retorno de `db.exec` (`afetadas === 0`).
- O connection role `smgo` (criado em `docker/initdb/01-roles.sh`) é membro dos três papéis; `scripts/dev/supabase-shim.sql` cria o schema `auth`, `auth.uid()` e os default privileges — ele roda tanto nos testes quanto no bootstrap do Docker.

### Auth própria

- Senha: scrypt (`src/lib/auth/senha.ts`), formato `scrypt:N:r:p:salt:hash` em `auth.users.encrypted_password`.
- Sessão: cookie HMAC (`src/lib/auth/token.ts`, Web Crypto — funciona no Edge) + linha em `auth.sessions` (`src/lib/auth/sessao.ts`). O middleware confere só a assinatura (sem banco); revogação (logout, bloqueio, troca de senha) é a linha no banco, checada por `sessaoAtual()` → `obterPerfil()`. Ao bloquear/excluir usuário, chame `invalidarSessoesDoUsuario`.
- Redefinição: token aleatório por e-mail (Resend), só o hash SHA-256 no banco (`auth.reset_tokens`), uso único, 1h (`src/lib/auth/redefinicao.ts`).
- Todo usuário nasce `usuario` (`handle_new_user`); promoção via `comServico` (com `auth.uid()` nulo o trigger `profiles_protege_campos_sensiveis` permite — saída deliberada).

### Formulários dinâmicos versionados (o núcleo do sistema)

- `forms` → `form_versions` → `form_sections` → `form_fields` → `form_field_options`. As tabelas normalizadas são a superfície de **edição**; ao publicar, `publicar_versao_formulario()` congela um `schema_snapshot` (jsonb autocontido) que vira a superfície de **leitura**, arquiva a versão anterior e clona um novo rascunho (v+1). Versão publicada é **imutável**; `submissions.form_version_id` aponta para a versão — respostas antigas nunca mudam.
- `submissions.dados` (jsonb) é a fonte da verdade; `submission_answers` é projeção relacional derivada por trigger. Campos com `mapeia_projeto` são promovidos para colunas de `public.projetos` por trigger, contra whitelist fechada.
- Validação: Zod construído em runtime (`src/lib/formularios/zod.ts`); `limparCamposOcultos` antes de gravar; no servidor `enviarSubmissao` revalida contra o `schema_snapshot` e `normalizarDados` descarta chaves fora do schema.

### Fluxos de acesso

- **Anônimo**: `/f/{token}` — via `comAnon` + funções SECURITY DEFINER (`obter_formulario_publico`, `enviar_submissao_publica`); moderação antes de virar projeto.
- **Usuário/Admin**: Server Actions em `src/app/actions/` (mutações) e Server Components (leitura). O cliente do navegador **não fala com o banco**: notificações/comentários/hooks usam as actions de `src/app/actions/consultas.ts` via TanStack Query.
- Anexos: upload `POST /api/anexos` (dono do rascunho, admin ou token público válido — espelha as antigas policies de Storage), download `GET /api/anexos/[...caminho]`; arquivos em `UPLOADS_DIR` (`src/lib/arquivos.ts`), caminho `{submission_id}/...` ou `publico/{token}/...`.

### Segurança — três camadas independentes

middleware (assinatura do cookie) → layout de servidor (`exigirAdmin`) → **RLS no banco** (a única camada em que se confia de verdade). Regras que não podem ser quebradas:

- Decisão de acesso passa por `sessaoAtual()` (assinatura + expiração + linha viva em `auth.sessions`), nunca só pelo cookie.
- Termos de busca em `ilike` passam por `sanitizarTermoBusca` (`src/lib/busca.ts`); enums de query string por `src/lib/enums.ts`. Nunca interpole entrada de usuário em SQL — sempre `$n`. Colunas de ordenação só de whitelist fechada.
- Views sempre com `with (security_invoker = true)`. `historico` e `auditoria` são append-only (sem policy de UPDATE/DELETE, com REVOKE explícito).
- `SESSION_SECRET` e `DATABASE_URL` nunca chegam ao cliente (`envServidor()` lança no browser).

## Convenções e armadilhas

- **Base UI, não Radix**: não existe `asChild`; composição via prop `render` (`<Button render={<Link href="/x" />}>`). Não existe `components/ui/form.tsx` — usa-se React Hook Form com `Controller` diretamente.
- `src/lib/db.ts` configura o `pg` para devolver `numeric`/`int8` como `number` e `timestamptz` como string ISO — os formatadores dependem disso.
- Leaflet: importar com `ssr: false`; ícones são SVG inline em data URI (`src/lib/mapa/icones.ts`).
- Autosave (`src/hooks/use-autosave.ts`): o `submissionId` só existe após o primeiro salvamento e é o que habilita upload de anexos (o caminho no disco começa por ele).
- Índices não aceitam `extract(year from timestamptz)` (STABLE); filtros de ano usam range sobre `created_at`.
- Rate limit (`src/lib/rate-limit.ts`) é janela fixa em memória — limitação documentada, não "corrigir" sem trocar o backend por Redis.
- Migrations são ordenadas por timestamp no nome; nunca edite uma migration já aplicada em produção — crie uma nova.
