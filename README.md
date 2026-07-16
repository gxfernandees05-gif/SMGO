# SMGO — Secretaria Municipal de Grandes Obras

Sistema de gestão de formulários institucionais, projetos e obras.

Os três formulários oficiais (Planejamento, Licitação, Execução) foram convertidos em
**formulários dinâmicos versionados**: o administrador altera campos pela interface, o sistema
publica uma nova versão e **as respostas antigas nunca são alteradas**.

---

## Stack

| Camada | Tecnologia |
| --- | --- |
| Framework | Next.js 15 (App Router, Server Components) |
| Linguagem | TypeScript (strict) |
| Estilo | Tailwind CSS v4 + shadcn/ui (Base UI) |
| Banco | PostgreSQL 18 (SQL parametrizado via `pg`) + Row Level Security |
| Auth | Própria: senha scrypt, cookie de sessão HMAC + tabela de sessões |
| Anexos | Disco local (volume Docker), rotas com checagem de permissão |
| Formulários | React Hook Form + Zod (schema construído em runtime) |
| Estado servidor | TanStack Query (via Server Actions) |
| Gráficos | Recharts |
| Mapa | Leaflet + OpenStreetMap (sem chave de API) |
| Exportação | ExcelJS, jsPDF, PapaParse |
| Deploy | Docker Compose (Postgres + app standalone) |

O RLS continua sendo a camada real de autorização: a aplicação assume o papel adequado
(`anon`/`authenticated`/`service_role`) com `SET LOCAL ROLE` a cada transação e injeta a
identidade no GUC que `auth.uid()` lê. Ver [`docs/ARQUITETURA.md`](docs/ARQUITETURA.md).

---

## Começando (Docker)

### 1. Pré-requisitos

- Docker + Docker Compose
- Node.js 20+ (apenas para gerar o bundle do banco e rodar os testes)

### 2. Configurar e subir

```bash
npm install
cp .env.example .env        # preencha senhas e SESSION_SECRET (openssl rand -base64 48)
npm run db:bundle           # gera supabase/bundle.sql (migrations + seed)
docker compose up -d --build
```

No primeiro boot o banco é inicializado na ordem: roles (`docker/initdb/01-roles.sh`) →
shim (`scripts/dev/supabase-shim.sql`) → bundle (21 migrations + seed). Para recriar do zero:
`docker compose down -v`.

### 3. Criar o primeiro administrador

Todo usuário nasce com papel `usuario`, **de propósito** (ninguém se auto-promove no cadastro).
Crie a conta e promova via SQL, depois defina a senha pelo fluxo "Esqueci minha senha":

```bash
docker compose exec db psql -U postgres -d smgo
```

```sql
insert into auth.users (id, email) values (gen_random_uuid(), 'seu.email@prefeitura.gov.br');
update public.profiles
   set role = 'admin',
       secretaria_id = (select id from public.secretarias where sigla = 'SMGO')
 where email = 'seu.email@prefeitura.gov.br';
```

Com `RESEND_API_KEY` configurada, use **Esqueci minha senha** na tela de login para definir a
senha. Sem e-mail configurado, ver alternativa em [`docs/IMPLANTACAO.md`](docs/IMPLANTACAO.md).

### 4. Desenvolvimento local (sem Docker para o app)

```bash
cp .env.example .env.local   # DATABASE_URL apontando para o Postgres do compose
npm run env:check            # valida variáveis e testa a conexão
npm run dev
```

---

## Scripts

| Comando | O que faz |
| --- | --- |
| `npm run dev` | Servidor de desenvolvimento |
| `npm run build` | Build de produção |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run lint` | ESLint |
| `npm run db:validate` | Sobe um Postgres embarcado e aplica todas as migrations |
| `npm run db:test` | 66 testes de comportamento do banco (triggers, RLS, versionamento) |
| `npm run db:test:publico` | 49 testes do fluxo de link público (token, moderação, isolamento do `anon`) |
| `npm run db:test:projeto` | 24 testes de links por projeto |
| `npm run db:bundle` | Gera `supabase/bundle.sql` (migrations + seed, na ordem) |
| `npm run env:check` | Valida `.env.local` e testa a conexão real com o Postgres |
| `npm run db:types` | Regenera `src/types/database.types.ts` a partir do schema |

Os scripts de banco usam `embedded-postgres`: baixam binários reais do PostgreSQL e rodam
**sem Docker e sem privilégio de administrador**. Rode `npm run db:test` (e `db:bundle`) depois
de qualquer alteração em `supabase/migrations/`.

---

## Perfis de acesso

**Anônimo (link público)** — abre `/f/{token}`, preenche e envia. Não vê nada além do formulário.
O envio entra em fila de moderação e só vira projeto após aprovação. Ver
[`docs/LINKS-PUBLICOS.md`](docs/LINKS-PUBLICOS.md).

**Usuário** — só enxerga formulários. Preenche, salva rascunho, envia, anexa arquivos, consulta
os próprios protocolos. Não acessa nenhuma área administrativa.

**Administrador** — dashboard, projetos, submissões, versionamento de formulários, cadastros
(usuários, secretarias, departamentos, empresas), logs, auditoria, exportações e configurações.

A separação é imposta em **três camadas independentes**: middleware (assinatura do cookie de
sessão), layout de servidor (`exigirAdmin()`) e Row Level Security no banco. Furar uma não é
suficiente.

---

## Documentação

- [`docs/ARQUITETURA.md`](docs/ARQUITETURA.md) — decisões de projeto, motor de formulários dinâmicos, segurança
- [`docs/LINKS-PUBLICOS.md`](docs/LINKS-PUBLICOS.md) — preenchimento sem login, por token, com fila de moderação
- [`docs/BANCO-DE-DADOS.md`](docs/BANCO-DE-DADOS.md) — modelagem relacional, tabelas, triggers, RLS
- [`docs/IMPLANTACAO.md`](docs/IMPLANTACAO.md) — manual de implantação (Docker Compose)

---

## Estrutura

```
src/
├── app/
│   ├── (protegido)/        # exige sessão; AppShell
│   │   ├── admin/          # exige papel admin (exigirAdmin no layout)
│   │   ├── formularios/    # área do usuário: preencher
│   │   ├── minhas-submissoes/
│   │   └── perfil/
│   ├── actions/            # Server Actions (toda mutação passa por aqui)
│   ├── api/anexos/         # upload/download de anexos (substitui o Storage)
│   ├── api/exportar/       # Route Handlers de exportação
│   └── login/ …            # rotas públicas
├── components/
│   ├── formularios/        # motor de renderização dinâmica
│   ├── graficos/           # Recharts
│   ├── mapa/               # Leaflet
│   ├── layout/             # shell, navegação, notificações
│   ├── comum/              # cabeçalho, cards, etiquetas, estado vazio
│   └── ui/                 # shadcn/ui
├── lib/
│   ├── db.ts               # pg + RLS (comUsuario / comAnon / comServico)
│   ├── auth.ts             # obterPerfil, exigirUsuario, exigirAdmin
│   ├── auth/               # senha (scrypt), token HMAC, sessão, redefinição
│   ├── arquivos.ts         # anexos em disco (UPLOADS_DIR)
│   ├── formularios/        # tipos, Zod runtime, condicionais, normalização
│   ├── exportacao/         # CSV, Excel, PDF
│   ├── enums.ts            # validação de enums vindos da query string
│   └── busca.ts            # sanitização de termo de busca
└── types/database.types.ts # GERADO — não editar

supabase/
├── migrations/             # 21 arquivos, ordem numérica (o nome do diretório é histórico)
├── bundle.sql              # GERADO — migrations + seed na ordem
└── seed.sql

docker/initdb/              # bootstrap do banco no primeiro boot do compose
scripts/dev/                # harness de validação do banco (Postgres embarcado)
```

---

## Estado da verificação

| Verificação | Resultado |
| --- | --- |
| `npm run lint` | limpo |
| `npm run typecheck` | limpo |
| `npm run build` | 26 rotas compiladas |
| `npm run db:validate` | 21 migrations + seed |
| `npm run db:test` | 66/66 |
| `npm run db:test:publico` | 49/49 |
| `npm run db:test:projeto` | 24/24 |

O que **não** foi verificado end-to-end: os fluxos de UI contra o compose rodando
(login, upload de anexo, e-mail de redefinição via Resend). Ver
[`docs/IMPLANTACAO.md`](docs/IMPLANTACAO.md).
