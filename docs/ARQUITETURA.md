# Arquitetura

Este documento registra as decisões de projeto e, sobretudo, **por que** foram tomadas.
Onde houver uma armadilha conhecida, ela está descrita — é o tipo de coisa que se paga caro
para redescobrir.

---

## 1. Formulários dinâmicos versionados

### O problema

O requisito central é: *alterar um formulário não pode alterar as respostas já enviadas*.
Um `ALTER TABLE` numa tabela `formulario_planejamento` viola isso na primeira mudança.

### O modelo

```
forms                 identidade estável (o slug nunca muda)
 └── form_versions    uma linha por versão; a publicada é IMUTÁVEL
      ├── form_sections
      │    └── form_fields
      │         └── form_field_options
      └── schema_snapshot (jsonb)   ← cópia congelada no ato da publicação
```

`submissions.form_version_id` aponta para a **versão**, nunca para o formulário. É isso que
preserva o passado: publicar a v2 não toca em nenhuma linha da v1.

### schema_snapshot: por que duplicar?

As tabelas normalizadas (`form_sections`/`form_fields`/`form_field_options`) são a superfície
de **edição**. O `schema_snapshot` é a superfície de **leitura**: um jsonb autocontido,
congelado no momento da publicação.

Isso resolve dois problemas de uma vez:

1. Renderizar uma resposta de 2024 não exige reconstruir o formulário de 2024 a partir de
   tabelas vivas que podem ter sido apagadas em cascata.
2. Uma única leitura devolve o formulário inteiro, sem N+1 de seções → campos → opções.

A duplicação não gera divergência porque o snapshot só é escrito **uma vez**, na publicação, e
os triggers `form_versions_imutavel` e `form_sections_imutavel` proíbem qualquer alteração
posterior. Testado em `scripts/dev/test-database.mjs` (seção 8).

### Publicação

`publicar_versao_formulario(versao_id, changelog)` faz tudo numa transação:

1. arquiva a versão publicada anterior;
2. congela `schema_snapshot` da nova;
3. marca como `publicada`;
4. **clona a estrutura para um novo rascunho** (v+1), para o admin continuar editando;
5. notifica os administradores.

A ordem importa: arquivar antes de publicar evita violar o índice parcial
`form_versions_uma_publicada`, que garante no máximo uma versão vigente por formulário.

### Armazenamento das respostas

`submissions.dados` (jsonb) é a **fonte da verdade**. Autosave de rascunho e round-trip de
renderização ficam triviais.

`submission_answers` é uma **projeção relacional tipada**, mantida por trigger
(`tg_sync_submission_answers`). É o que sustenta filtros, relatórios e agregações sem varrer
jsonb. Por ser derivada — nunca escrita pela aplicação — não há risco de divergir.

O trigger reprojeta do zero a cada escrita (`delete` + `insert`) em vez de reconciliar diffs:
o volume por submissão é de dezenas de campos, e a versão simples não tem estados intermediários
inconsistentes.

Casts tolerantes (`try_numeric`, `try_date`, `try_bool`): `dados` vem de JSON enviado pelo
cliente. Um valor inválido vira `NULL` na projeção em vez de abortar a submissão inteira.

### Campos condicionais

Um campo escondido **não pode ser obrigatório**. A obrigatoriedade, portanto, não pode ser
expressa no schema Zod de cada campo — ela depende do objeto de valores completo. Ela vive num
`superRefine` no final (`src/lib/formularios/zod.ts`).

`limparCamposOcultos` roda antes de gravar: sem isso, responder "Sim" em *Existe entrave?*,
descrever a pendência e depois voltar para "Não" deixaria a descrição órfã no banco.

### Promoção para `projetos`

Campos marcados com `mapeia_projeto` são promovidos para colunas de `public.projetos` quando a
submissão é enviada (`tg_promover_para_projeto`). É o que alimenta o dashboard e os filtros sem
varrer jsonb.

Não há SQL dinâmico. A constraint `form_fields_mapeia_projeto_ok` restringe `mapeia_projeto` a
uma **whitelist fechada** de colunas, e o `UPDATE` lê cada coluna explicitamente. Um nome de
coluna arbitrário nunca chega ao trigger.

---

## 2. Segurança

### Camadas

| Camada | O que impede |
| --- | --- |
| `middleware.ts` | Navegação sem sessão; força de bruta nas rotas de auth |
| `layout.tsx` (`exigirAdmin`) | Usuário comum abrindo `/admin/*` |
| Row Level Security | Tudo o mais — inclusive um bug nas camadas acima |

O RLS é a única camada em que confiamos de verdade. As outras existem para dar boa experiência
e defesa em profundidade.

### Por que o RLS sobreviveu à saída do Supabase

A migração para Postgres puro trocou o transporte (PostgREST → SQL parametrizado via `pg`),
mas **não** o modelo de segurança. O truque está em `src/lib/db.ts`:

- O bootstrap (`docker/initdb/01-roles.sh`) cria os **mesmos roles** que o Supabase usava —
  `anon`, `authenticated`, `service_role` — e um usuário de login `smgo`, membro dos três.
- Cada operação roda numa **transação** que assume o papel adequado com `SET LOCAL ROLE` e
  injeta a identidade via `set_config('request.jwt.claim.sub', <uid>, true)` — exatamente o
  GUC que `auth.uid()` lê. As policies não precisaram mudar uma linha.
- O `true` no `set_config` (escopo local à transação) é o que impede a identidade de **vazar
  para a próxima requisição** que pegar a mesma conexão do pool. Sem ele, um usuário herdaria
  o `auth.uid()` do anterior.

Três entradas, uma por papel:

| Função | Papel assumido | RLS |
| --- | --- | --- |
| `comUsuario(userId, fn)` | `authenticated`, com `sub` = userId | aplicado |
| `comAnon(fn)` | `anon` (fluxo de link público) | aplicado — e `anon` não tem policy alguma |
| `comServico(fn)` | `service_role` (`bypassrls`) | **ignorado** |

`comServico` substitui o antigo client admin com a `service_role` key. Vale a mesma regra de
antes: só depois de já ter verificado que o chamador pode fazer a operação.

`SET ROLE` não aceita parâmetro de query — o nome do papel é interpolado. Não é injeção porque
`papel` vem de um tipo fechado (`'anon' | 'authenticated' | 'service_role'`), nunca de entrada
externa. A armadilha seria alguém "generalizar" essa assinatura para receber uma string.

### Escalada de privilégio: dois pontos fechados

**1. `handle_new_user` nunca lê `role` de `raw_user_meta_data`.**
Esse campo vem do chamador que insere em `auth.users`. Honrá-lo permitiria elevar uma conta no
ato da criação. Todo usuário nasce `usuario`; a elevação é feita depois, explicitamente, pela
Server Action administrativa (`criarUsuario`), dentro de `comServico`.

**2. RLS não compara `OLD` com `NEW`.**
A policy `profiles_update_proprio` deixa o usuário editar a própria linha. Sozinha, ela também
o deixaria trocar `role` para `admin`. Por isso existe o trigger
`profiles_protege_campos_sensiveis`, que bloqueia mudanças em `role`, `status` e `secretaria_id`.

Esse trigger tem uma saída deliberada: quando `auth.uid()` é nulo, não há usuário autenticado no
contexto — é `comServico` (que não injeta `sub`), uma migration ou o seed. Sem essa saída,
**nem o administrador conseguiria promover um usuário**, porque a `service_role` não carrega
identidade e `is_admin()` seria sempre falso. Esse bug existiu e foi pego pelo teste da seção 3.

### SQL parametrizado — e o que restou da injeção de filtro

Na era PostgREST, `.or("nome.ilike.%TERMO%,codigo.ilike.%TERMO%")` montava uma **string** de
filtro: um `TERMO` com vírgula ou parêntese fechava a expressão e anexava condições próprias.
Essa classe de injeção **deixou de existir** — todo acesso a dados agora é SQL parametrizado
(`$1`, `$2`, …) via `pg`; valor nunca vira sintaxe.

Duas defesas continuam necessárias, por outros motivos:

- `sanitizarTermoBusca` (`src/lib/busca.ts`) segue em uso: `%` e `_` são curingas **do `LIKE`**,
  não do transporte. Sem a sanitização, um termo `%` devolveria a tabela inteira e um `_`
  casaria qualquer caractere — o termo do usuário deve ser tratado como literal.
- Valores de enum vindos da query string passam por `src/lib/enums.ts` antes de entrar na
  consulta. Um valor fora do enum viraria erro de conversão no Postgres (aborta a transação
  inteira, não só a consulta).

### Views e `security_invoker`

Uma view no Postgres executa, por padrão, com os privilégios do seu **dono** — o que faz o RLS
das tabelas-base ser ignorado. É um vazamento silencioso.

Todas as views deste projeto declaram `with (security_invoker = true)`.

### UPDATE barrado por RLS não lança erro

Ele afeta **zero linhas**. Toda mutação verifica o número de linhas afetadas (`db.exec`
devolve o `rowCount`):

```ts
const afetadas = await comUsuario(perfil.id, (db) =>
  db.exec("delete from public.submissions where id = $1 and status = 'rascunho'", [submissionId]),
);
if (afetadas === 0) return { ok: false, erro: 'Rascunho não encontrado.' };
```

Sem isso, a UI reportaria sucesso numa operação que não aconteceu.

### Sessão: cookie HMAC **mais** linha em `auth.sessions`

A autenticação é própria (sem Supabase Auth) e a sessão tem duas metades, cada uma com um
papel distinto:

- **O cookie prova a identidade.** É um token `base64url(payload).base64url(assinatura)`
  assinado com HMAC-SHA256 (`src/lib/auth/token.ts`), carregando `sub` (usuário), `sid`
  (sessão) e `exp`. Usa **Web Crypto**, não `node:crypto`, de propósito: o middleware roda no
  runtime Edge, onde só a Web Crypto existe.
- **A linha em `auth.sessions` prova que a sessão ainda vale.** Logout, troca de senha e
  bloqueio **apagam a linha** — a sessão morre na hora, mesmo com o cookie ainda válido
  criptograficamente. Sem essa linha, revogar uma sessão seria impossível até o `exp`.

A divisão de trabalho decorre de uma restrição real: **o middleware não acessa o banco**. Ele
roda em toda requisição e só verifica a assinatura e a expiração do cookie (barato, sem I/O).
Quem decide acesso de verdade é `sessaoAtual()` (`src/lib/auth/sessao.ts`), no servidor, que
confere assinatura **e** a linha viva em `auth.sessions`.

Armadilha correspondente: passar pelo middleware **não** significa sessão válida — significa
cookie bem-assinado. Qualquer decisão de autorização precisa partir de
`sessaoAtual()`/`obterPerfil()`, nunca do fato de a requisição ter chegado.

Detalhes que importam:

- `verificarToken` devolve `null` para qualquer defeito (formato, assinatura, expiração) e
  **nunca lança**: cookie corrompido é "não logado", não erro 500.
- Senhas: scrypt via `node:crypto` (`src/lib/auth/senha.ts`), formato
  `scrypt:N:r:p:salt_b64:hash_b64` em `auth.users.encrypted_password` — sem dependência externa,
  e a comparação usa `timingSafeEqual`.
- Redefinição de senha: token aleatório de 32 bytes circula **por e-mail** (Resend); no banco
  fica só o **SHA-256** em `auth.reset_tokens` (`src/lib/auth/redefinicao.ts`). Um dump do banco
  não redefine a senha de ninguém. Consumo e troca de senha acontecem na mesma transação, e a
  troca invalida todas as sessões do usuário.
- O login responde com mensagem genérica e verifica a senha **mesmo quando o e-mail não
  existe** — a latência não denuncia contas válidas.

### Anexos em disco, com as policies antigas viradas rota

O Supabase Storage foi substituído por arquivos em disco (`UPLOADS_DIR`, um volume no Docker).
A **convenção de caminho foi preservada**, porque é ela que amarra o arquivo ao dono:

```
{submission_id}/{id}-{nome}          fluxo autenticado
publico/{token}/{id}-{nome}          fluxo por link público
```

A autorização não vive no filesystem — vive nas rotas de `/api/anexos`, que **espelham uma a
uma as antigas policies do Storage**, executando a mesma condição SQL sob o mesmo papel:

| Rota | Policy espelhada | Regra |
| --- | --- | --- |
| `POST /api/anexos` | `anexos_insert` | usuário ativo dono do **rascunho** (via `comUsuario`, então `auth.uid()` e `is_admin()` valem), ou admin |
| `POST /api/anexos` (base `publico/{token}`) | `anexos_insert_publico` | `link_publico_valido(token)` via `comAnon`, sem login |
| `GET /api/anexos/[...caminho]` | `anexos_select` | dono da submissão do primeiro segmento (`storage_submission_owner`), ou admin |

`src/lib/arquivos.ts` cuida só do que o Storage fazia por baixo: `caminhoAbsoluto` resolve o
caminho e **lança** se o resultado escapar de `UPLOADS_DIR/anexos` (path traversal); limites de
MIME e de 25 MB reproduzem os do bucket — e continuam também como constraints em `arquivos`.

### Histórico e auditoria são append-only

Não há policy de `UPDATE` ou `DELETE` em `historico` e `auditoria` — para ninguém, nem para o
administrador. Além disso, há `REVOKE update, delete, truncate` explícito. As escritas vêm de
triggers e RPCs `SECURITY DEFINER`, que rodam como owner.

### Validação no servidor

O Zod do cliente é conforto de UX. `enviarSubmissao` **refaz a validação inteira** no servidor,
contra o `schema_snapshot`, e `normalizarDados` descarta qualquer chave que não pertença à versão
do formulário — o que impede injeção de campos arbitrários em `submissions.dados`.

### Rate limit

`src/lib/rate-limit.ts` implementa janela fixa **em memória**. No deploy Docker a aplicação é
**um único processo Node**, então o contador funciona como anunciado — a antiga ressalva de
serverless (um contador por instância) só volta a valer se você escalar para múltiplas réplicas.
Duas limitações permanecem: reiniciar o container zera os contadores, e não há coordenação
entre réplicas. Para uma defesa distribuída, troque o `Map` por um Redis — a assinatura de
`verificarLimite` foi mantida compatível de propósito.

---

## 3. Decisões de implementação

### `sessaoAtual()` → `obterPerfil()`, nunca o cookie sozinho

Os antigos `getUser()`/`getSession()` do Supabase não existem mais. O equivalente da distinção
que eles carregavam sobreviveu: **ler o cookie não é validar a sessão**. `verificarToken` (só
assinatura, usada no middleware) é o novo `getSession()`; `sessaoAtual()` — assinatura **mais**
linha viva em `auth.sessions` — é o novo `getUser()`. Toda decisão de acesso passa por
`sessaoAtual()`, via `obterPerfil()`/`exigirUsuario()`/`exigirAdmin()` (`src/lib/auth.ts`).

### `cache()` em `obterPerfil`

Layout, página e componentes aninhados chamam `obterPerfil()` na mesma renderização. O
`cache()` do React deduplica: uma consulta por request, não cinco.

### O navegador não fala com o banco

Não há client de banco no cliente — nem anon key, nem endpoint REST exposto. As consultas que o
navegador dispara (notificações, comentários, opções de select) viraram **Server Actions**
(`src/app/actions/consultas.ts`), consumidas via TanStack Query. A autorização é a mesma de
qualquer outra rota: `exigirUsuario()` + `comUsuario` (RLS). O que mudou foi só o transporte;
a superfície exposta encolheu.

### Shapes do PostgREST preservados nos type parsers

O PostgREST devolvia `numeric`/`int8` como `number` e datas como string ISO — e todo o código
foi escrito sobre esses shapes. O `pg`, por padrão, devolve `numeric` como **string** e
`timestamptz` como `Date`. Em vez de revisar cada consumidor, `src/lib/db.ts` configura
`types.setTypeParser` para reproduzir os shapes antigos (INT8/NUMERIC → `Number`,
TIMESTAMPTZ → string ISO). Remover esses parsers quebraria formatação e aritmética em pontos
silenciosos do app.

### Base UI, não Radix

A versão atual do shadcn/ui é construída sobre **Base UI**. A prop `asChild` **não existe** —
a composição é feita com `render`:

```tsx
<Button render={<Link href="/x" />}>Texto</Button>
```

Isso vale para `DialogTrigger`, `DropdownMenuItem`, `PopoverTrigger`, `TabsTrigger` etc.
Também não existe `components/ui/form.tsx`; usamos React Hook Form diretamente com `Controller`.

### Tipos do banco: gerador próprio

O supabase-js se foi, mas `src/types/database.types.ts` ficou: as Server Actions continuam
tipando linhas com `Tables<'profiles'>` etc. `scripts/dev/gen-types.mjs` sobe um Postgres
embarcado (sem Docker), aplica as migrations e introspecta o `pg_catalog` diretamente — os
tipos saem do schema **real**, não de uma descrição paralela dele.

Detalhe que custou um bug: um índice único **parcial** (`WHERE status = 'publicada'`) **não**
torna a relação 1-para-1. Tratá-lo como tal fazia `forms.form_versions` ser tipado como objeto
em vez de array.

### `extract(year from timestamptz)` não é indexável

Depende do `TimeZone` da sessão, logo é `STABLE`, e o Postgres só aceita expressões `IMMUTABLE`
em índices. O filtro "Ano" usa um range sobre `created_at`, que aproveita o índice existente.

### Leaflet

- `ssr: false` obrigatório: o pacote toca `window` no import.
- O ícone padrão referencia PNGs por caminho relativo e some sob bundlers. Usamos SVG inline em
  `data:` URI (`src/lib/mapa/icones.ts`).
- OpenStreetMap não exige chave de API — adequado para um sistema municipal.

### Autosave

`src/hooks/use-autosave.ts`:

- a primeira renderização não dispara salvamento (senão todo formulário aberto criaria um
  rascunho vazio);
- `aoSalvar` vive numa ref, então trocar a identidade da função entre renders não reinicia o
  timer;
- o debounce compara o **conteúdo** serializado, não a referência do objeto, que muda a cada
  tecla no React Hook Form;
- salvamentos não se sobrepõem.

O `submissionId` só existe **depois** do primeiro salvamento — é ele que habilita o upload de
anexos, porque o caminho do arquivo em disco começa pelo `submission_id`, e é assim que as
regras de `/api/anexos` amarram o arquivo ao seu dono.

---

## 4. Testes

`scripts/dev/test-database.mjs` sobe um PostgreSQL embarcado (sem Docker), aplica o
`scripts/dev/supabase-shim.sql` (o mesmo arquivo que o Docker usa no bootstrap: cria os schemas
`auth`/`storage`, os roles e `auth.uid()`), as migrations e o seed, e exercita dezenas de
asserções sobre o comportamento real:

| Seção | O que prova |
| --- | --- |
| 1 | Os 3 formulários oficiais existem, publicados, com snapshot e todas as opções |
| 2 | Constraints de domínio (CNPJ com DV, coordenadas em par, percentual ≤ 100) |
| 3 | Provisionamento de perfil; papel **não** herdado de metadata |
| 4 | Usuário não consegue se promover, se desbloquear ou trocar de secretaria |
| 5 | Projeção tipada de `dados` e cálculo do percentual de preenchimento |
| 6 | Envio promove valores para `projetos`, cria timeline e notificação |
| 7 | Histórico com diff campo-a-campo; append-only comprovado |
| 8 | Versão publicada é imutável (campos, seções, status) |
| 9 | Publicar a v2 preserva integralmente as respostas da v1 |
| 10 | RLS: isolamento entre usuários; UPDATE barrado afeta 0 linhas |
| 11 | Views do dashboard respondem |

Rode `npm run db:test` após qualquer alteração em `supabase/migrations/`.
