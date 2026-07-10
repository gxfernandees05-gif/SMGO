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

### Escalada de privilégio: dois pontos fechados

**1. `handle_new_user` nunca lê `role` de `raw_user_meta_data`.**
Esse campo é controlado pelo cliente no fluxo de signup. Honrá-lo permitiria a qualquer pessoa
criar uma conta admin. Todo usuário nasce `usuario`; a elevação é feita depois, explicitamente,
por uma rota administrativa com a `service_role`.

**2. RLS não compara `OLD` com `NEW`.**
A policy `profiles_update_proprio` deixa o usuário editar a própria linha. Sozinha, ela também
o deixaria trocar `role` para `admin`. Por isso existe o trigger
`profiles_protege_campos_sensiveis`, que bloqueia mudanças em `role`, `status` e `secretaria_id`.

Esse trigger tem uma saída deliberada: quando `auth.uid()` é nulo, não há usuário autenticado no
contexto — é a `service_role` (rota administrativa), uma migration ou o seed. Sem essa saída,
**nem o administrador conseguiria promover um usuário**, porque a `service_role` não carrega JWT
e `is_admin()` seria sempre falso. Esse bug existiu e foi pego pelo teste da seção 3.

### Injeção de filtro no PostgREST

`.or("nome.ilike.%TERMO%,codigo.ilike.%TERMO%")` monta uma **string** de filtro. Um `TERMO`
contendo vírgula ou parêntese fecha a expressão e permite ao usuário anexar condições próprias.
O RLS continua valendo, mas o resultado da consulta deixa de ser o pedido.

Todo termo passa por `sanitizarTermoBusca` (`src/lib/busca.ts`), que remove os metacaracteres do
parser e os curingas do `LIKE`.

Da mesma forma, valores de enum vindos da query string passam por `src/lib/enums.ts` antes de
chegarem a `.eq()`. Isso evita erro de conversão no Postgres **e** elimina a necessidade de
`as never`.

### Views e `security_invoker`

Uma view no Postgres executa, por padrão, com os privilégios do seu **dono** — o que faz o RLS
das tabelas-base ser ignorado. É um vazamento silencioso.

Todas as views deste projeto declaram `with (security_invoker = true)`.

### UPDATE barrado por RLS não lança erro

Ele afeta **zero linhas**. Toda mutação usa `.select()` no retorno e verifica se veio alguma
linha:

```ts
const { data, error } = await supabase.from('submissions').update({...}).eq('id', id).select('id');
if (!data || data.length === 0) return { ok: false, erro: 'Rascunho não encontrado ou já enviado.' };
```

Sem isso, a UI reportaria sucesso numa operação que não aconteceu.

### Histórico e auditoria são append-only

Não há policy de `UPDATE` ou `DELETE` em `historico` e `auditoria` — para ninguém, nem para o
administrador. Além disso, há `REVOKE update, delete, truncate` explícito. As escritas vêm de
triggers e RPCs `SECURITY DEFINER`, que rodam como owner.

### Validação no servidor

O Zod do cliente é conforto de UX. `enviarSubmissao` **refaz a validação inteira** no servidor,
contra o `schema_snapshot`, e `normalizarDados` descarta qualquer chave que não pertença à versão
do formulário — o que impede injeção de campos arbitrários em `submissions.dados`.

### Rate limit

`src/lib/rate-limit.ts` implementa janela fixa **em memória**. Limitação conhecida e documentada
no código: em serverless, cada instância tem seu contador, então o limite efetivo é
`limite × instâncias`. Freia força bruta ingênua; não é defesa distribuída. Para isso, troque o
`Map` por Upstash Redis / Vercel KV — a assinatura de `verificarLimite` foi mantida compatível.

---

## 3. Decisões de implementação

### `getUser()`, nunca `getSession()`

`getSession()` lê o cookie e devolve o que estiver lá; pode ser forjado. `getUser()` valida o JWT
contra o servidor de auth. Toda decisão de acesso usa `getUser()`.

### `cache()` em `obterPerfil`

Layout, página e componentes aninhados chamam `obterPerfil()` na mesma renderização. O
`cache()` do React deduplica: uma consulta por request, não cinco.

### Base UI, não Radix

A versão atual do shadcn/ui é construída sobre **Base UI**. A prop `asChild` **não existe** —
a composição é feita com `render`:

```tsx
<Button render={<Link href="/x" />}>Texto</Button>
```

Isso vale para `DialogTrigger`, `DropdownMenuItem`, `PopoverTrigger`, `TabsTrigger` etc.
Também não existe `components/ui/form.tsx`; usamos React Hook Form diretamente com `Controller`.

### Tipos do banco: gerador próprio

`supabase gen types` sobe um container (docker/podman) mesmo com `--db-url`. Como o ambiente-alvo
não tem Docker, `scripts/dev/gen-types.mjs` sobe um Postgres embarcado, aplica as migrations e
introspecta o `pg_catalog` diretamente.

Dois detalhes que custaram um bug cada:

- `supabase-js` exige `Tables`, `Views`, **`Functions`** e `Relationships` no tipo `Database`.
  Sem `Functions`, toda query cai para `never` — inclusive as de tabela.
- Um índice único **parcial** (`WHERE status = 'publicada'`) **não** torna a relação 1-para-1.
  Tratá-lo como tal fazia `forms.form_versions` ser tipado como objeto em vez de array.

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
anexos, porque o caminho do objeto no Storage começa pelo `submission_id`, e é assim que as
policies amarram o arquivo ao seu dono.

---

## 4. Testes

`scripts/dev/test-database.mjs` sobe um PostgreSQL embarcado (sem Docker), aplica as 15
migrations e o seed, e exercita **66 asserções** sobre o comportamento real:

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
