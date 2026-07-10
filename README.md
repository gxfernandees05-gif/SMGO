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
| Banco | PostgreSQL via Supabase |
| Auth | Supabase Auth (JWT) + Row Level Security |
| Formulários | React Hook Form + Zod (schema construído em runtime) |
| Estado servidor | TanStack Query |
| Gráficos | Recharts |
| Mapa | Leaflet + OpenStreetMap (sem chave de API) |
| Exportação | ExcelJS, jsPDF, PapaParse |
| Deploy | Vercel |

---

## Começando

### 1. Pré-requisitos

- Node.js 20+
- Uma conta no [Supabase](https://supabase.com)
- Supabase CLI (`npm i -g supabase`) — opcional, mas recomendado

### 2. Instalar

```bash
npm install
cp .env.example .env.local
```

Preencha `.env.local` com as chaves do seu projeto Supabase
(**Dashboard → Settings → API**).

### 3. Aplicar o banco

```bash
supabase link --project-ref SEU_PROJECT_REF
supabase db push --include-seed   # 15 migrations + seed.sql
```

O seed (`supabase/seed.sql`) traz secretarias, bairros, empresas e o catálogo de permissões,
e é idempotente. Os três formulários oficiais entram como **migration**, não como seed — são
dados institucionais que produção precisa ter.

### 4. Criar o primeiro administrador

O gatilho `handle_new_user` cria todo usuário com papel `usuario`, **de propósito**: se o papel
viesse de `raw_user_meta_data`, qualquer pessoa poderia se auto-promover no cadastro.

Crie o usuário pelo Dashboard (**Authentication → Users → Add user**) e então promova-o:

```sql
update public.profiles
   set role = 'admin',
       secretaria_id = (select id from public.secretarias where sigla = 'SMGO')
 where email = 'seu.email@prefeitura.gov.br';
```

### 5. Rodar

```bash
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
| `npm run db:bundle` | Gera `supabase/bundle.sql` (migrations + seed, na ordem) |
| `npm run env:check` | Valida `.env.local` e testa a conexão real com o Supabase |
| `npm run db:types` | Regenera `src/types/database.types.ts` a partir do schema |

Os três últimos usam `embedded-postgres`: baixam binários reais do PostgreSQL e rodam
**sem Docker e sem privilégio de administrador**. Rode `npm run db:test` depois de qualquer
alteração em `supabase/migrations/`.

---

## Perfis de acesso

**Anônimo (link público)** — abre `/f/{token}`, preenche e envia. Não vê nada além do formulário.
O envio entra em fila de moderação e só vira projeto após aprovação. Ver
[`docs/LINKS-PUBLICOS.md`](docs/LINKS-PUBLICOS.md).

**Usuário** — só enxerga formulários. Preenche, salva rascunho, envia, anexa arquivos, consulta
os próprios protocolos. Não acessa nenhuma área administrativa.

**Administrador** — dashboard, projetos, submissões, versionamento de formulários, cadastros
(usuários, secretarias, departamentos, empresas), logs, auditoria, exportações e configurações.

A separação é imposta em **três camadas independentes**: middleware (sessão), layout de servidor
(`exigirAdmin()`) e Row Level Security no banco. Furar uma não é suficiente.

---

## Documentação

- [`docs/ARQUITETURA.md`](docs/ARQUITETURA.md) — decisões de projeto, motor de formulários dinâmicos, segurança
- [`docs/LINKS-PUBLICOS.md`](docs/LINKS-PUBLICOS.md) — preenchimento sem login, por token, com fila de moderação
- [`docs/BANCO-DE-DADOS.md`](docs/BANCO-DE-DADOS.md) — modelagem relacional, tabelas, triggers, RLS
- [`docs/IMPLANTACAO.md`](docs/IMPLANTACAO.md) — manual de implantação (Supabase + Vercel)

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
│   ├── formularios/        # tipos, Zod runtime, condicionais, normalização
│   ├── supabase/           # clients (navegador, servidor, admin)
│   ├── exportacao/         # CSV, Excel, PDF
│   ├── auth.ts             # obterPerfil, exigirUsuario, exigirAdmin
│   ├── enums.ts            # validação de enums vindos da query string
│   └── busca.ts            # sanitização de termo de busca
└── types/database.types.ts # GERADO — não editar

supabase/
├── migrations/             # 15 arquivos, ordem numérica
└── seed.sql

scripts/dev/                # harness de validação do banco (Postgres embarcado)
```

---

## Estado da verificação

| Verificação | Resultado |
| --- | --- |
| `npm run lint` | limpo |
| `npm run typecheck` | limpo |
| `npm run build` | 24 rotas compiladas |
| `npm run db:test` | 66/66 |
| `npm run db:test:publico` | 49/49 |

O que **não** foi verificado end-to-end: os fluxos de UI contra um Supabase real
(login, upload no Storage, envio de e-mail de redefinição). Ver
[`docs/IMPLANTACAO.md`](docs/IMPLANTACAO.md#3-checklist-de-homologação).
