# Banco de dados

PostgreSQL puro (imagem `postgres:18` no `docker-compose.yml`). 25 tabelas em `public` + 2 em
`auth` (sessões e tokens de redefinição), 12 views, 12 tipos enumerados.
Todas as tabelas de negócio têm Row Level Security habilitado.

---

## Migrations

Aplicadas em ordem numérica.

**Todas são idempotentes**: reaplicar qualquer arquivo (ou o `bundle.sql` inteiro) não duplica
nada nem lança `already exists`. Isso importa porque não há tabela de controle de migrations:
o `bundle.sql` (gerado por `npm run db:bundle`) é aplicado como um script único no primeiro
boot do container do Postgres, e **reaplicado por inteiro** a cada atualização — quem aplica à
mão erra a ordem ou repete um arquivo, e nada disso pode causar dano.

Como a idempotência é obtida:

| Objeto | Técnica |
| --- | --- |
| tabelas, índices, sequências | `if not exists` |
| enums | bloco `DO` que captura `duplicate_object` |
| triggers, policies | `drop … if exists` imediatamente antes do `create` |
| funções, views | `create or replace` |
| linhas do seed (e o registro legado do bucket) | `on conflict … do nothing` |

> Ressalva: `create table if not exists` **pula** uma tabela já existente, mesmo incompleta. Se
> uma execução anterior morreu no meio de um `CREATE TABLE`, rode `supabase/reset.sql` primeiro.

Verificado por `npm run db:reset:test`, que aplica o bundle duas vezes seguidas e confere que a
contagem de tabelas, views, enums, policies e triggers não mudou.

| Arquivo | Conteúdo |
| --- | --- |
| `…000000_extensions_and_enums` | `pgcrypto`, `pg_trgm`, `unaccent`, `btree_gin` + 12 enums |
| `…000050_utils` | `tg_set_updated_at`, `slugify`, `normalize_text`, `is_valid_cnpj` |
| `…000100_core_orgs` | `secretarias`, `departamentos`, `empresas`, `bairros` |
| `…000200_profiles_and_permissions` | `profiles`, `permissoes`, `role_permissoes`, `usuario_permissoes`, helpers de autorização |
| `…000300_dynamic_forms` | `forms`, `form_versions`, `form_sections`, `form_fields`, `form_field_options` |
| `…000400_projetos` | `projetos`, `projeto_eventos`, `comentarios` |
| `…000500_submissions` | `submissions`, `submission_answers` |
| `…000600_arquivos_notificacoes` | `arquivos`, `notificacoes`, `configuracoes` |
| `…000700_historico_auditoria` | `historico`, `auditoria` (append-only) |
| `…000800_functions_triggers` | Histórico genérico, imutabilidade de versão, `publicar_versao_formulario` |
| `…000850_submission_triggers` | Projeção de respostas, percentual, promoção para projeto, notificações |
| `…000900_views_dashboard` | 11 views com `security_invoker` |
| `…001000_rls_policies` | Todas as policies + `registrar_auditoria` + grants |
| `…001100_storage` | Convenção de caminho dos anexos, `storage_submission_owner()` e regras de acesso — hoje aplicadas pelas rotas `/api/anexos`, que executam as mesmas condições |
| `…001200_formularios_oficiais` | Os 3 formulários do `.docx`, como versão 1 publicada |
| `20260102…_links_publicos` | Links públicos por secretaria (`links_publicos`, funções `SECURITY DEFINER` do fluxo anônimo) |
| `20260103…_links_por_projeto` | Link público amarrado a um projeto (progressão de fases) |
| `20260104…_envio_publico_sem_identificacao` | Identificação individual opcional no envio público |
| `20260105…_coletas` | Coletas: janela de preenchimento por período |
| `20260106…_situacao_projeto` | Concluir/paralisar/cancelar projeto (função `SECURITY DEFINER`) |
| `20260107…_auth_local` | Auth própria: `auth.sessions` (revogação de sessão) e `auth.reset_tokens` (redefinição de senha); grants só para `service_role` |

### O schema `auth` agora é nosso

Não existe mais o `auth` gerenciado do Supabase. O schema, a tabela `auth.users` e as funções
`auth.uid()`/`auth.role()` são criados pelo bootstrap — `scripts/dev/supabase-shim.sql`, montado
em `/docker-entrypoint-initdb.d/` pelo `docker-compose.yml` (e o mesmo arquivo usado pelos
testes). Os roles `anon`/`authenticated`/`service_role` e o usuário de login `smgo` vêm de
`docker/initdb/01-roles.sh`.

`auth.uid()` continua lendo o GUC `request.jwt.claim.sub`, que a aplicação injeta com
`SET LOCAL` a cada transação (`src/lib/db.ts`) — por isso nenhuma policy precisou mudar.
As tabelas de sessão e de redefinição de senha vêm da migration `…auth_local`; `anon` e
`authenticated` não têm privilégio algum no schema `auth`.

---

## Modelo relacional

```
                     ┌──────────────┐
                     │ secretarias  │──┐
                     └──────┬───────┘  │
                            │          │
                   ┌────────▼──────┐   │
                   │ departamentos │   │
                   └───────────────┘   │
                                       │
  ┌──────────┐   ┌──────────┐          │
  │ empresas │   │ bairros  │          │
  └────┬─────┘   └────┬─────┘          │
       │              │                │
       │   ┌──────────▼────────────────▼──┐
       └──▶│           projetos           │◀── profiles (responsavel_id)
           └───┬────────┬────────┬────────┘
               │        │        │
   ┌───────────▼──┐  ┌──▼─────┐ ┌▼──────────┐
   │projeto_eventos│  │arquivos│ │comentarios│
   └──────────────┘  └───┬────┘ └───────────┘
                         │
  ┌────────┐        ┌────▼──────────┐        ┌────────────────────┐
  │ forms  │───────▶│  submissions  │───────▶│ submission_answers │
  └───┬────┘        └───────┬───────┘        └────────────────────┘
      │                     │                         (projeção derivada)
  ┌───▼──────────┐          │
  │ form_versions│◀─────────┘  (submissions.form_version_id)
  └───┬──────────┘
      │
  ┌───▼──────────┐
  │form_sections │
  └───┬──────────┘
      │
  ┌───▼──────────┐     ┌────────────────────┐
  │ form_fields  │────▶│ form_field_options │
  └──────────────┘     └────────────────────┘

  append-only:  historico   auditoria
  suporte:      notificacoes   configuracoes   permissoes
```

---

## Enums

| Tipo | Valores |
| --- | --- |
| `user_role` | `admin`, `usuario` |
| `user_status` | `ativo`, `bloqueado`, `pendente` |
| `form_version_status` | `rascunho`, `publicada`, `arquivada` |
| `field_type` | `texto`, `texto_longo`, `inteiro`, `decimal`, `moeda`, `percentual`, `data`, `email`, `telefone`, `cnpj`, `url`, `select`, `radio`, `checkbox`, `booleano`, `coordenadas`, `arquivo` |
| `submission_status` | `rascunho`, `enviado`, `em_analise`, `aprovado`, `devolvido` |
| `projeto_fase` | `planejamento`, `licitacao`, `execucao`, `concluido`, `paralisado`, `cancelado` |
| `prioridade` | `muito_alta`, `alta`, `media`, `baixa` |
| `nivel_risco` | `nenhum`, `baixo`, `medio`, `alto` |
| `situacao_cronograma` | `adiantado`, `no_prazo`, `pequeno_atraso`, `atraso_significativo` |
| `historico_acao` | `insert`, `update`, `delete` |
| `audit_action` | `login`, `logout`, `criacao`, `alteracao`, `exclusao`, `download`, `exportacao`, `upload`, `publicacao` |
| `notificacao_tipo` | `formulario_enviado`, `projeto_atrasado`, `projeto_sem_atualizacao`, `nova_versao`, `pendencia`, `risco_alto`, `geral` |

> `historico.acao` e `auditoria.acao` são enums **diferentes**. Confundi-los quebra o filtro
> da tela de logs.

---

## Constraints que carregam regra de negócio

| Constraint | Regra |
| --- | --- |
| `empresas_cnpj_valido` | CNPJ validado pelos dois dígitos verificadores (mod 11), no banco |
| `projetos_coordenadas_par` | Ou latitude **e** longitude, ou nenhuma das duas |
| `projetos_pct_*_range` | Percentuais entre 0 e 100 |
| `submissions_submitted_coerente` | Rascunho nunca tem `submitted_at`; enviado sempre tem |
| `submissions_devolucao_exige_motivo` | Status `devolvido` exige `motivo_devolucao` |
| `form_versions_publicada_completa` | Versão publicada exige `publicada_em` **e** `schema_snapshot` |
| `form_fields_chave_unica_por_versao` | A chave identifica o campo em toda a versão (pois `dados` é um objeto plano) |
| `form_fields_secao_mesma_versao` | FK composta: campo e seção sempre na mesma versão |
| `form_fields_mapeia_projeto_ok` | Whitelist fechada de colunas promovíveis para `projetos` |
| `arquivos_mime_permitido` | Só PDF, DOCX, XLSX, PNG, JPG, ZIP |
| `arquivos_tamanho_maximo` | 25 MB, o mesmo limite imposto pela rota `/api/anexos` |

### Índices únicos parciais

| Índice | Garante |
| --- | --- |
| `form_versions_uma_publicada` | No máximo **uma** versão publicada por formulário |
| `form_versions_um_rascunho` | No máximo **um** rascunho aberto por formulário |
| `submissions_um_rascunho_por_usuario_versao` | Um rascunho por usuário por versão |

> Um índice único **parcial** não torna a relação 1-para-1. Isso importa na geração de tipos.

---

## Triggers

| Trigger | Tabela(s) | O que faz |
| --- | --- | --- |
| `*_historico` | projetos, submissions, profiles, secretarias, empresas, departamentos, form_versions | Grava uma linha em `historico` por **campo alterado** (com IP/user-agent — ver `request_ip()` abaixo) |
| `form_versions_imutavel` | form_versions | Versão publicada só pode ir para `arquivada` |
| `form_*_imutavel` | sections, fields, options | Estrutura de versão não-rascunho é congelada |
| `submissions_sync_answers` | submissions | Reprojeta `dados` em `submission_answers` e calcula o percentual |
| `submissions_promover_projeto` | submissions | No envio, promove campos mapeados para `projetos`, cria/vincula o projeto e registra a timeline |
| `submissions_notificar` | submissions | Broadcast aos administradores na transição `rascunho → enviado` |
| `projetos_notificar_risco` | projetos | Notifica quando o risco passa a `alto` |
| `profiles_protege_campos_sensiveis` | profiles | Bloqueia auto-promoção (`role`, `status`, `secretaria_id`) |
| `on_auth_user_created` | auth.users | Cria o `profile` — **sempre** com papel `usuario` |

### Nota de implementação (plpgsql)

Um `CASE` sobre `tg_table_name` **prepara todos os ramos**. Referenciar `new.form_field_id` num
ramo quebra o trigger nas tabelas que não têm essa coluna. Pelo mesmo motivo, `NEW` não existe em
`DELETE` e `OLD` não existe em `INSERT`. Use `IF/ELSIF` com `TG_OP`.

---

## Funções

| Função | Uso |
| --- | --- |
| `is_admin()`, `is_ativo()`, `current_secretaria()` | Helpers de RLS. `SECURITY DEFINER` para quebrar a recursão das policies de `profiles` |
| `has_permission(chave)` | Resolve papel + override individual |
| `publicar_versao_formulario(id, changelog)` | Publica, congela snapshot, arquiva a anterior, clona o próximo rascunho |
| `montar_schema_snapshot(id)` | Serializa seções + campos + opções em jsonb |
| `registrar_auditoria(...)` | Único caminho de escrita em `auditoria` para o usuário autenticado |
| `request_ip()`, `request_user_agent()` | Lêem o GUC `request.headers`, que o PostgREST injetava. A aplicação o injeta em `comPapel` (`src/lib/db.ts`) a partir dos headers da requisição Next (`x-forwarded-for`/`x-real-ip`/`user-agent`); fora de uma requisição (build, script) o GUC não é definido e as colunas `ip`/`user_agent` ficam nulas |
| `try_numeric/date/bool` | Casts tolerantes: JSON inválido vira `NULL`, não aborta a transação |
| `is_valid_cnpj(text)` | Espelha `cnpjValido` em `src/lib/validadores.ts` — **mantenha os dois em sincronia** |

---

## Views

Todas com `security_invoker = true`.

| View | Uso |
| --- | --- |
| `vw_dashboard_resumo` | Linha única com todos os cards |
| `vw_projetos_listagem` | Tela de projetos + exportações |
| `vw_projetos_por_secretaria` / `_fase` / `_bairro` / `_risco` | Gráficos |
| `vw_evolucao_mensal` | 12 meses, **com meses vazios preenchidos com zero** |
| `vw_ranking_secretarias` / `vw_ranking_empresas` | Rankings |
| `vw_projetos_mapa` | Só o necessário para os marcadores |
| `vw_submissoes_listagem` | Área do usuário e fila administrativa |
| `vw_coletas_abertas` | Coletas com janela de preenchimento vigente |

---

## Row Level Security — resumo

| Tabela | Usuário comum | Administrador |
| --- | --- | --- |
| `profiles` | lê e edita só a própria linha (sem `role`/`status`/`secretaria_id`) | tudo |
| `secretarias`, `empresas`, `bairros`, `departamentos`, `configuracoes` | leitura | tudo |
| `forms`, `form_versions`, `form_sections`, `form_fields`, `form_field_options` | leitura **apenas da versão publicada** | tudo |
| `submissions` | lê as próprias; cria; edita e apaga **só enquanto rascunho** | tudo |
| `submission_answers` | leitura acompanhando a submissão; **nenhuma escrita** | leitura |
| `projetos` | leitura restrita à própria secretaria (para vincular formulários) | tudo |
| `projeto_eventos`, `comentarios` | nada | tudo |
| `arquivos` | anexa só em rascunho próprio; lê os próprios | tudo |
| `notificacoes` | lê as suas; marca como lida | as suas + broadcasts |
| `historico`, `auditoria` | nada | **somente leitura** |

Anexos (disco, via `/api/anexos`): o primeiro segmento do caminho é o `submission_id`, e é isso
que amarra o arquivo ao dono (`storage_submission_owner()`). Upload só em rascunho próprio (ou
por token de link público válido, sob `publico/{token}/`); download só para o dono ou o
administrador. As rotas executam essas condições como o usuário (`comUsuario`/`comAnon`), então
as regras vivem no banco, não em `if`s do TypeScript.

---

## Regenerar os tipos

```bash
npm run db:types
```

Sobe um Postgres embarcado, aplica as migrations e introspecta o `pg_catalog`.
Nunca edite `src/types/database.types.ts` à mão.
