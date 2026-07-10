# Banco de dados

PostgreSQL. 23 tabelas, 11 views, 12 tipos enumerados.
Todas as tabelas de negócio têm Row Level Security habilitado.

---

## Migrations

Aplicadas em ordem numérica.

**Todas são idempotentes**: reaplicar qualquer arquivo (ou o `bundle.sql` inteiro) não duplica
nada nem lança `already exists`. Isso importa porque o SQL Editor do Supabase não tem tabela de
controle de migrations — quem cola à mão erra a ordem ou repete um arquivo.

Como a idempotência é obtida:

| Objeto | Técnica |
| --- | --- |
| tabelas, índices, sequências | `if not exists` |
| enums | bloco `DO` que captura `duplicate_object` |
| triggers, policies | `drop … if exists` imediatamente antes do `create` |
| funções, views | `create or replace` |
| linhas do seed e o bucket | `on conflict … do nothing` |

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
| `…001100_storage` | Bucket `anexos` e policies do Storage |
| `…001200_formularios_oficiais` | Os 3 formulários do `.docx`, como versão 1 publicada |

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
| `arquivos_tamanho_maximo` | 25 MB, coerente com a policy do bucket |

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
| `*_historico` | projetos, submissions, profiles, secretarias, empresas, departamentos, form_versions | Grava uma linha em `historico` por **campo alterado**, com IP e user-agent |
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
| `request_ip()`, `request_user_agent()` | Lêem os headers expostos pelo PostgREST |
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

Storage (`bucket anexos`): o primeiro segmento do path é o `submission_id`, e é isso que amarra
o objeto ao dono. Upload só em rascunho próprio; remoção só pelo administrador.

---

## Regenerar os tipos

```bash
npm run db:types
```

Sobe um Postgres embarcado, aplica as migrations e introspecta o `pg_catalog`.
Nunca edite `src/types/database.types.ts` à mão.
