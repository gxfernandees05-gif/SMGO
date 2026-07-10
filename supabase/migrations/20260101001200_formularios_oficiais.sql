-- =============================================================================
-- SMGO :: 12 :: Os três formulários oficiais, convertidos em versão 1 publicada
--
-- Fonte: /formularios/*.docx  (Formulários 01, 02 e 03)
-- Todos os campos, grupos, opções, datas, valores, cronogramas, pendências e
-- observações do documento original estão preservados aqui.
--
-- Vai como MIGRATION (e não como seed) porque são dados institucionais que o
-- ambiente de produção precisa ter, não massa de teste.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Helpers temporários (removidos ao final do arquivo)
-- -----------------------------------------------------------------------------
create or replace function public._seed_secao(
  p_versao uuid, p_ordem int, p_titulo text, p_descricao text default null
) returns uuid
language plpgsql as $$
declare v_id uuid;
begin
  insert into public.form_sections (form_version_id, ordem, titulo, descricao)
  values (p_versao, p_ordem, p_titulo, p_descricao)
  returning id into v_id;
  return v_id;
end;
$$;

create or replace function public._seed_campo(
  p_secao       uuid,
  p_versao      uuid,
  p_ordem       int,
  p_chave       text,
  p_label       text,
  p_tipo        public.field_type,
  p_obrigatorio boolean default false,
  p_largura     text    default 'full',
  p_config      jsonb   default '{}'::jsonb,
  p_condicional jsonb   default null,
  p_mapeia      text    default null,
  p_ajuda       text    default null,
  p_placeholder text    default null
) returns uuid
language plpgsql as $$
declare v_id uuid;
begin
  insert into public.form_fields (
    form_section_id, form_version_id, ordem, chave, label, tipo, obrigatorio,
    largura, config, condicional, mapeia_projeto, ajuda, placeholder
  ) values (
    p_secao, p_versao, p_ordem, p_chave, p_label, p_tipo, p_obrigatorio,
    p_largura, p_config, p_condicional, p_mapeia, p_ajuda, p_placeholder
  )
  returning id into v_id;
  return v_id;
end;
$$;

-- p_opcoes: [{"valor":"x","rotulo":"X"}, {"valor":"outro","rotulo":"Outro","livre":true}]
create or replace function public._seed_opcoes(p_campo uuid, p_opcoes jsonb)
returns void
language plpgsql as $$
begin
  insert into public.form_field_options (form_field_id, ordem, valor, rotulo, permite_texto_livre)
  select
    p_campo,
    (idx - 1)::int,
    op ->> 'valor',
    op ->> 'rotulo',
    coalesce((op ->> 'livre')::boolean, false)
  from jsonb_array_elements(p_opcoes) with ordinality as t(op, idx);
end;
$$;

-- Blocos reutilizados pelos três formulários -----------------------------------
create or replace function public._seed_identificacao(p_versao uuid, p_ordem int)
returns uuid
language plpgsql as $$
declare v_secao uuid;
begin
  v_secao := public._seed_secao(p_versao, p_ordem, 'Identificação Institucional');

  perform public._seed_campo(v_secao, p_versao, 0, 'secretaria_responsavel', 'Secretaria Responsável',
    'select', true, 'half', '{"fonte": "secretarias"}'::jsonb);
  perform public._seed_campo(v_secao, p_versao, 1, 'responsavel_preenchimento', 'Responsável pelo Preenchimento',
    'texto', true, 'half');
  perform public._seed_campo(v_secao, p_versao, 2, 'cargo', 'Cargo', 'texto', false, 'third');
  perform public._seed_campo(v_secao, p_versao, 3, 'telefone', 'Telefone', 'telefone', false, 'third',
    '{"mascara": "(00) 00000-0000"}'::jsonb);
  perform public._seed_campo(v_secao, p_versao, 4, 'email', 'E-mail', 'email', false, 'third');
  perform public._seed_campo(v_secao, p_versao, 5, 'data_preenchimento', 'Data de preenchimento',
    'data', true, 'half');

  return v_secao;
end;
$$;

-- =============================================================================
-- FORMULÁRIO 01 :: PROJETOS EM PLANEJAMENTO
-- =============================================================================
do $formulario_01$
declare
  v_form   uuid;
  v_versao uuid;
  v_secao  uuid;
  v_campo  uuid;
begin
  insert into public.forms (slug, nome, descricao, icone, fase_alvo, ordem)
  values (
    'projetos-em-planejamento',
    'Formulário 01 — Projetos em Planejamento',
    'Levantamento de projetos na fase de concepção, estudos e captação de recursos.',
    'ClipboardList',
    'planejamento',
    1
  )
  on conflict (slug) do nothing
  returning id into v_form;

  if v_form is null then
    return;  -- já semeado
  end if;

  insert into public.form_versions (form_id, versao, status, changelog)
  values (v_form, 1, 'rascunho', 'Versão inicial, convertida do formulário oficial em .docx.')
  returning id into v_versao;

  -- 1. Identificação Institucional
  perform public._seed_identificacao(v_versao, 0);

  -- 2. Informações Gerais
  v_secao := public._seed_secao(v_versao, 1, 'Informações Gerais');

  perform public._seed_campo(v_secao, v_versao, 0, 'nome_projeto', 'Nome do Projeto',
    'texto', true, 'full', '{"maxLength": 200}'::jsonb, null, 'nome');
  perform public._seed_campo(v_secao, v_versao, 1, 'objetivo_projeto', 'Objetivo do Projeto',
    'texto_longo', false, 'full', '{"maxLength": 2000}'::jsonb, null, 'objetivo');
  perform public._seed_campo(v_secao, v_versao, 2, 'endereco_referencia', 'Endereço / Ponto de Referência',
    'texto', false, 'full', '{}'::jsonb, null, 'endereco');
  perform public._seed_campo(v_secao, v_versao, 3, 'bairro', 'Bairro',
    'select', false, 'half', '{"fonte": "bairros"}'::jsonb);
  perform public._seed_campo(v_secao, v_versao, 4, 'coordenadas', 'Localização (coordenadas)',
    'coordenadas', false, 'half', '{}'::jsonb, null, 'coordenadas',
    'Clique no mapa ou informe latitude e longitude.');

  v_campo := public._seed_campo(v_secao, v_versao, 5, 'area_tematica', 'Área Temática',
    'radio', true, 'full', '{"colunas": 3}'::jsonb, null, 'area_tematica');
  perform public._seed_opcoes(v_campo, '[
    {"valor": "infraestrutura",           "rotulo": "Infraestrutura"},
    {"valor": "saude",                    "rotulo": "Saúde"},
    {"valor": "educacao",                 "rotulo": "Educação"},
    {"valor": "mobilidade",               "rotulo": "Mobilidade"},
    {"valor": "assistencia_social",       "rotulo": "Assistência Social"},
    {"valor": "esporte",                  "rotulo": "Esporte"},
    {"valor": "cultura",                  "rotulo": "Cultura"},
    {"valor": "meio_ambiente",            "rotulo": "Meio Ambiente"},
    {"valor": "seguranca",                "rotulo": "Segurança"},
    {"valor": "desenvolvimento_economico","rotulo": "Desenvolvimento Econômico"},
    {"valor": "outro",                    "rotulo": "Outro", "livre": true}
  ]'::jsonb);

  v_campo := public._seed_campo(v_secao, v_versao, 6, 'projeto_estruturante', 'Projeto Estruturante?',
    'radio', true, 'half', '{"colunas": 2}'::jsonb, null, 'estruturante');
  perform public._seed_opcoes(v_campo,
    '[{"valor": "sim", "rotulo": "Sim"}, {"valor": "nao", "rotulo": "Não"}]'::jsonb);

  v_campo := public._seed_campo(v_secao, v_versao, 7, 'prioridade', 'Prioridade',
    'radio', true, 'half', '{"colunas": 4}'::jsonb, null, 'prioridade');
  perform public._seed_opcoes(v_campo, '[
    {"valor": "muito_alta", "rotulo": "Muito Alta"},
    {"valor": "alta",       "rotulo": "Alta"},
    {"valor": "media",      "rotulo": "Média"},
    {"valor": "baixa",      "rotulo": "Baixa"}
  ]'::jsonb);

  -- 3. Situação Atual
  v_secao := public._seed_secao(v_versao, 2, 'Situação Atual');

  v_campo := public._seed_campo(v_secao, v_versao, 0, 'etapa_atual', 'Em qual etapa o Projeto se Encontra?',
    'radio', true, 'full', '{"colunas": 3}'::jsonb);
  perform public._seed_opcoes(v_campo, '[
    {"valor": "estudo_viabilidade",        "rotulo": "Estudo de viabilidade"},
    {"valor": "levantamentos_preliminares","rotulo": "Levantamentos preliminares"},
    {"valor": "anteprojeto",               "rotulo": "Anteprojeto"},
    {"valor": "projeto_basico",            "rotulo": "Projeto Básico"},
    {"valor": "projeto_executivo",         "rotulo": "Projeto Executivo"},
    {"valor": "orcamento",                 "rotulo": "Orçamento"},
    {"valor": "licenciamento_ambiental",   "rotulo": "Licenciamento Ambiental"},
    {"valor": "regularizacao_fundiaria",   "rotulo": "Regularização Fundiária"},
    {"valor": "aprovacao_orgaos_externos", "rotulo": "Aprovação em órgãos externos"},
    {"valor": "captacao_recursos",         "rotulo": "Captação de recursos"},
    {"valor": "outro",                     "rotulo": "Outro", "livre": true}
  ]'::jsonb);

  perform public._seed_campo(v_secao, v_versao, 1, 'percentual_desenvolvimento',
    'Percentual estimado de desenvolvimento', 'percentual', false, 'half',
    '{"min": 0, "max": 100, "step": 0.01}'::jsonb, null, 'percentual_desenvolvimento');

  -- 4. Cronograma
  v_secao := public._seed_secao(v_versao, 3, 'Cronograma');
  perform public._seed_campo(v_secao, v_versao, 0, 'data_conclusao_planejamento',
    'Data prevista para conclusão da fase de planejamento', 'data', false, 'third');
  perform public._seed_campo(v_secao, v_versao, 1, 'previsao_inicio_licitacao',
    'Previsão para início da licitação', 'data', false, 'third');
  perform public._seed_campo(v_secao, v_versao, 2, 'previsao_inicio_obra',
    'Previsão para início da obra', 'data', false, 'third');

  -- 5. Recursos
  v_secao := public._seed_secao(v_versao, 4, 'Recursos');
  perform public._seed_campo(v_secao, v_versao, 0, 'valor_estimado', 'Valor Estimado do Empreendimento',
    'moeda', false, 'half', '{"min": 0}'::jsonb, null, 'valor_estimado');

  v_campo := public._seed_campo(v_secao, v_versao, 1, 'previsto_ppa', 'Previsto em PPA?',
    'radio', false, 'half', '{"colunas": 2}'::jsonb);
  perform public._seed_opcoes(v_campo,
    '[{"valor": "sim", "rotulo": "Sim"}, {"valor": "nao", "rotulo": "Não"}]'::jsonb);

  v_campo := public._seed_campo(v_secao, v_versao, 2, 'fonte_recursos', 'Fonte Prevista dos Recursos',
    'checkbox', false, 'full', '{"colunas": 4}'::jsonb);
  perform public._seed_opcoes(v_campo, '[
    {"valor": "tesouro_municipal",  "rotulo": "Tesouro Municipal"},
    {"valor": "estado",             "rotulo": "Estado"},
    {"valor": "uniao",              "rotulo": "União"},
    {"valor": "convenio",           "rotulo": "Convênio"},
    {"valor": "financiamento",      "rotulo": "Financiamento"},
    {"valor": "emenda_parlamentar", "rotulo": "Emenda Parlamentar"},
    {"valor": "ppp",                "rotulo": "PPP"},
    {"valor": "nao_definida",       "rotulo": "Ainda não definida"}
  ]'::jsonb);

  -- 6. Pendências
  v_secao := public._seed_secao(v_versao, 5, 'Pendências');

  v_campo := public._seed_campo(v_secao, v_versao, 0, 'existe_entrave', 'Existe algum entrave?',
    'radio', true, 'half', '{"colunas": 2}'::jsonb);
  perform public._seed_opcoes(v_campo,
    '[{"valor": "nao", "rotulo": "Não"}, {"valor": "sim", "rotulo": "Sim"}]'::jsonb);

  v_campo := public._seed_campo(v_secao, v_versao, 1, 'tipos_entrave', 'Se sim, marque:',
    'checkbox', false, 'full', '{"colunas": 3}'::jsonb,
    '{"campo": "existe_entrave", "operador": "igual", "valor": "sim"}'::jsonb);
  perform public._seed_opcoes(v_campo, '[
    {"valor": "desapropriacao",                "rotulo": "Desapropriação"},
    {"valor": "regularizacao_fundiaria",       "rotulo": "Regularização Fundiária"},
    {"valor": "licenciamento",                 "rotulo": "Licenciamento (ambiental ou demais)"},
    {"valor": "projeto",                       "rotulo": "Projeto (elaboração ou alteração)"},
    {"valor": "orcamento_captacao",            "rotulo": "Orçamento / Captação de Recursos"},
    {"valor": "aprovacao_tecnica",             "rotulo": "Aprovação Técnica / Órgãos Externos"},
    {"valor": "decisao_administrativa",        "rotulo": "Decisão Administrativa"},
    {"valor": "questoes_judiciais",            "rotulo": "Questões Judiciais"},
    {"valor": "interferencias_concessionarias","rotulo": "Interferências de Concessionárias"},
    {"valor": "condicoes_climaticas",          "rotulo": "Condições Climáticas"},
    {"valor": "dependencia_outro_orgao",       "rotulo": "Dependência de outro órgão"},
    {"valor": "outro",                         "rotulo": "Outro", "livre": true}
  ]'::jsonb);

  perform public._seed_campo(v_secao, v_versao, 2, 'descricao_pendencias', 'Descreva as pendências',
    'texto_longo', false, 'full', '{"maxLength": 4000, "linhas": 6}'::jsonb,
    '{"campo": "existe_entrave", "operador": "igual", "valor": "sim"}'::jsonb);

  v_campo := public._seed_campo(v_secao, v_versao, 3, 'dependencia_outro_orgao',
    'Existe dependência de outro órgão?', 'radio', false, 'half', '{"colunas": 2}'::jsonb);
  perform public._seed_opcoes(v_campo,
    '[{"valor": "nao", "rotulo": "Não"}, {"valor": "sim", "rotulo": "Sim"}]'::jsonb);

  perform public._seed_campo(v_secao, v_versao, 4, 'qual_orgao', 'Qual?',
    'texto', false, 'half', '{}'::jsonb,
    '{"campo": "dependencia_outro_orgao", "operador": "igual", "valor": "sim"}'::jsonb);

  -- 7. Observações gerais
  v_secao := public._seed_secao(v_versao, 6, 'Observações Gerais');
  perform public._seed_campo(v_secao, v_versao, 0, 'observacoes', 'Observações gerais',
    'texto_longo', false, 'full', '{"maxLength": 4000, "linhas": 8}'::jsonb);

  -- Publica a versão 1.
  update public.form_versions
     set status          = 'publicada',
         publicada_em    = now(),
         schema_snapshot = public.montar_schema_snapshot(v_versao)
   where id = v_versao;
end;
$formulario_01$;

-- =============================================================================
-- FORMULÁRIO 02 :: PROJETOS EM LICITAÇÃO
-- =============================================================================
do $formulario_02$
declare
  v_form   uuid;
  v_versao uuid;
  v_secao  uuid;
  v_campo  uuid;
begin
  insert into public.forms (slug, nome, descricao, icone, fase_alvo, ordem)
  values (
    'projetos-em-licitacao',
    'Formulário 02 — Projetos em Licitação',
    'Acompanhamento de processos licitatórios, valores e cronograma de contratação.',
    'Gavel',
    'licitacao',
    2
  )
  on conflict (slug) do nothing
  returning id into v_form;

  if v_form is null then
    return;
  end if;

  insert into public.form_versions (form_id, versao, status, changelog)
  values (v_form, 1, 'rascunho', 'Versão inicial, convertida do formulário oficial em .docx.')
  returning id into v_versao;

  -- 1. Identificação Institucional
  perform public._seed_identificacao(v_versao, 0);

  -- 2. Informações Gerais
  v_secao := public._seed_secao(v_versao, 1, 'Informações Gerais');
  perform public._seed_campo(v_secao, v_versao, 0, 'nome_projeto', 'Nome do Projeto',
    'texto', true, 'full', '{"maxLength": 200}'::jsonb, null, 'nome');
  perform public._seed_campo(v_secao, v_versao, 1, 'endereco_referencia', 'Endereço / Ponto de Referência',
    'texto', false, 'full', '{}'::jsonb, null, 'endereco');
  perform public._seed_campo(v_secao, v_versao, 2, 'bairro', 'Bairro',
    'select', false, 'half', '{"fonte": "bairros"}'::jsonb);
  perform public._seed_campo(v_secao, v_versao, 3, 'coordenadas', 'Localização (coordenadas)',
    'coordenadas', false, 'half', '{}'::jsonb, null, 'coordenadas');

  -- 3. Situação da Licitação
  v_secao := public._seed_secao(v_versao, 2, 'Situação da Licitação');

  v_campo := public._seed_campo(v_secao, v_versao, 0, 'status_licitacao', 'Status',
    'radio', true, 'full', '{"colunas": 3}'::jsonb);
  perform public._seed_opcoes(v_campo, '[
    {"valor": "edital_em_elaboracao",    "rotulo": "Edital em elaboração"},
    {"valor": "edital_publicado",        "rotulo": "Edital publicado"},
    {"valor": "recebimento_propostas",   "rotulo": "Recebimento de propostas"},
    {"valor": "em_julgamento",           "rotulo": "Em julgamento"},
    {"valor": "homologado",              "rotulo": "Homologado"},
    {"valor": "licitado",                "rotulo": "Licitado"},
    {"valor": "contrato_em_elaboracao",  "rotulo": "Contrato em elaboração"},
    {"valor": "ordem_servico_pendente",  "rotulo": "Ordem de serviço pendente"},
    {"valor": "ordem_servico_emitida",   "rotulo": "Ordem de serviço emitida"}
  ]'::jsonb);

  perform public._seed_campo(v_secao, v_versao, 1, 'numero_processo', 'Número do Processo',
    'texto', false, 'half');
  perform public._seed_campo(v_secao, v_versao, 2, 'link_portal_compras',
    'Número/link do processo no portal de compras', 'url', false, 'half', '{}'::jsonb, null, null,
    'Informe a URL completa, iniciando por https://');

  v_campo := public._seed_campo(v_secao, v_versao, 3, 'modalidade', 'Modalidade',
    'radio', true, 'full', '{"colunas": 3}'::jsonb);
  perform public._seed_opcoes(v_campo, '[
    {"valor": "concorrencia",    "rotulo": "Concorrência"},
    {"valor": "pregao",          "rotulo": "Pregão"},
    {"valor": "rdc",             "rotulo": "RDC"},
    {"valor": "dispensa",        "rotulo": "Dispensa"},
    {"valor": "inexigibilidade", "rotulo": "Inexigibilidade"},
    {"valor": "outro",           "rotulo": "Outro", "livre": true}
  ]'::jsonb);

  -- 4. Valores
  v_secao := public._seed_secao(v_versao, 3, 'Valores');
  perform public._seed_campo(v_secao, v_versao, 0, 'valor_orcado', 'Valor Orçado',
    'moeda', false, 'half', '{"min": 0}'::jsonb, null, 'valor_orcado');
  perform public._seed_campo(v_secao, v_versao, 1, 'valor_contratado', 'Valor Contratado (caso exista)',
    'moeda', false, 'half', '{"min": 0}'::jsonb, null, 'valor_contratado');
  perform public._seed_campo(v_secao, v_versao, 2, 'empresa_vencedora', 'Empresa Vencedora',
    'select', false, 'half', '{"fonte": "empresas"}'::jsonb);
  perform public._seed_campo(v_secao, v_versao, 3, 'cnpj_empresa', 'CNPJ da Empresa Vencedora',
    'cnpj', false, 'half', '{"mascara": "00.000.000/0000-00"}'::jsonb);

  v_campo := public._seed_campo(v_secao, v_versao, 4, 'previsto_ppa', 'Previsto em PPA?',
    'radio', false, 'half', '{"colunas": 2}'::jsonb);
  perform public._seed_opcoes(v_campo,
    '[{"valor": "sim", "rotulo": "Sim"}, {"valor": "nao", "rotulo": "Não"}]'::jsonb);

  -- 5. Cronograma
  v_secao := public._seed_secao(v_versao, 4, 'Cronograma');
  perform public._seed_campo(v_secao, v_versao, 0, 'publicacao_edital', 'Publicação do edital',
    'data', false, 'half');
  perform public._seed_campo(v_secao, v_versao, 1, 'homologacao_prevista', 'Homologação prevista',
    'data', false, 'half');
  perform public._seed_campo(v_secao, v_versao, 2, 'assinatura_contrato', 'Assinatura do contrato',
    'data', false, 'half');
  -- Sem mapeia_projeto: é uma PREVISÃO. Só o Formulário 03 grava
  -- projetos.data_inicio, com a data em que a obra de fato começou.
  perform public._seed_campo(v_secao, v_versao, 3, 'previsao_inicio_obra', 'Previsão de início da obra',
    'data', false, 'half');

  -- 6. Situação
  v_secao := public._seed_secao(v_versao, 5, 'Situação');
  v_campo := public._seed_campo(v_secao, v_versao, 0, 'existe_recurso_inicio_obras',
    'Existe recurso para início de obras?', 'radio', false, 'half', '{"colunas": 2}'::jsonb);
  perform public._seed_opcoes(v_campo,
    '[{"valor": "nao", "rotulo": "Não"}, {"valor": "sim", "rotulo": "Sim"}]'::jsonb);

  -- 7. Pendências
  v_secao := public._seed_secao(v_versao, 6, 'Pendências');
  v_campo := public._seed_campo(v_secao, v_versao, 0, 'pendencias_licitacao', 'Marque as existentes',
    'checkbox', false, 'full', '{"colunas": 3}'::jsonb);
  perform public._seed_opcoes(v_campo, '[
    {"valor": "juridica",         "rotulo": "Jurídica"},
    {"valor": "impugnacao",       "rotulo": "Impugnação"},
    {"valor": "suspensao",        "rotulo": "Suspensão"},
    {"valor": "tecnica",          "rotulo": "Técnica"},
    {"valor": "financeira",       "rotulo": "Financeira"},
    {"valor": "orcamentaria",     "rotulo": "Orçamentária"},
    {"valor": "ambiental",        "rotulo": "Ambiental"},
    {"valor": "tribunal_contas",  "rotulo": "Tribunal de Contas"},
    {"valor": "licenciamento",    "rotulo": "Licenciamento"},
    {"valor": "desapropriacao",   "rotulo": "Desapropriação"},
    {"valor": "outro",            "rotulo": "Outro", "livre": true}
  ]'::jsonb);

  perform public._seed_campo(v_secao, v_versao, 1, 'descricao_pendencias', 'Descreva',
    'texto_longo', false, 'full', '{"maxLength": 4000, "linhas": 6}'::jsonb);

  -- 8. Observações Gerais
  v_secao := public._seed_secao(v_versao, 7, 'Observações Gerais');
  perform public._seed_campo(v_secao, v_versao, 0, 'observacoes', 'Observações gerais',
    'texto_longo', false, 'full', '{"maxLength": 4000, "linhas": 8}'::jsonb);

  update public.form_versions
     set status          = 'publicada',
         publicada_em    = now(),
         schema_snapshot = public.montar_schema_snapshot(v_versao)
   where id = v_versao;
end;
$formulario_02$;

-- =============================================================================
-- FORMULÁRIO 03 :: OBRAS EM EXECUÇÃO
-- =============================================================================
do $formulario_03$
declare
  v_form   uuid;
  v_versao uuid;
  v_secao  uuid;
  v_campo  uuid;
begin
  insert into public.forms (slug, nome, descricao, icone, fase_alvo, ordem)
  values (
    'obras-em-execucao',
    'Formulário 03 — Obras em Execução',
    'Monitoramento físico-financeiro, entraves e riscos das obras em andamento.',
    'HardHat',
    'execucao',
    3
  )
  on conflict (slug) do nothing
  returning id into v_form;

  if v_form is null then
    return;
  end if;

  insert into public.form_versions (form_id, versao, status, changelog)
  values (v_form, 1, 'rascunho', 'Versão inicial, convertida do formulário oficial em .docx.')
  returning id into v_versao;

  -- 1. Identificação Institucional
  perform public._seed_identificacao(v_versao, 0);

  -- 2. Informações Gerais
  v_secao := public._seed_secao(v_versao, 1, 'Informações Gerais');
  perform public._seed_campo(v_secao, v_versao, 0, 'nome_projeto', 'Nome do Projeto',
    'texto', true, 'full', '{"maxLength": 200}'::jsonb, null, 'nome');
  perform public._seed_campo(v_secao, v_versao, 1, 'endereco_referencia', 'Endereço / Ponto de Referência',
    'texto', false, 'full', '{}'::jsonb, null, 'endereco');
  perform public._seed_campo(v_secao, v_versao, 2, 'bairro', 'Bairro',
    'select', false, 'half', '{"fonte": "bairros"}'::jsonb);
  perform public._seed_campo(v_secao, v_versao, 3, 'coordenadas', 'Localização (coordenadas)',
    'coordenadas', false, 'half', '{}'::jsonb, null, 'coordenadas');
  perform public._seed_campo(v_secao, v_versao, 4, 'empresa_executora', 'Empresa Executora / Contratada',
    'select', false, 'half', '{"fonte": "empresas"}'::jsonb);
  perform public._seed_campo(v_secao, v_versao, 5, 'cnpj_empresa', 'CNPJ da Empresa Executora',
    'cnpj', false, 'half', '{"mascara": "00.000.000/0000-00"}'::jsonb);

  -- 3. Situação da Obra
  v_secao := public._seed_secao(v_versao, 2, 'Situação da Obra');

  v_campo := public._seed_campo(v_secao, v_versao, 0, 'status_obra', 'Status',
    'radio', true, 'full', '{"colunas": 3}'::jsonb);
  perform public._seed_opcoes(v_campo, '[
    {"valor": "mobilizacao",             "rotulo": "Mobilização"},
    {"valor": "em_execucao",             "rotulo": "Em execução"},
    {"valor": "paralisada",              "rotulo": "Paralisada"},
    {"valor": "em_fase_conclusao",       "rotulo": "Em fase de conclusão"},
    {"valor": "recebimento_provisorio",  "rotulo": "Recebimento provisório"},
    {"valor": "recebimento_definitivo",  "rotulo": "Recebimento definitivo"}
  ]'::jsonb);

  perform public._seed_campo(v_secao, v_versao, 1, 'data_inicio', 'Data de início',
    'data', false, 'third', '{}'::jsonb, null, 'data_inicio');
  perform public._seed_campo(v_secao, v_versao, 2, 'prazo_contratual_meses', 'Prazo contratual (meses)',
    'inteiro', false, 'third', '{"min": 0, "max": 600}'::jsonb);
  perform public._seed_campo(v_secao, v_versao, 3, 'data_prevista_conclusao', 'Data prevista de conclusão',
    'data', false, 'third', '{}'::jsonb, null, 'data_prevista_conclusao');

  -- 4. Evolução
  v_secao := public._seed_secao(v_versao, 3, 'Evolução');
  perform public._seed_campo(v_secao, v_versao, 0, 'percentual_fisico', 'Percentual físico executado',
    'percentual', true, 'half', '{"min": 0, "max": 100, "step": 0.01}'::jsonb, null, 'percentual_fisico');
  perform public._seed_campo(v_secao, v_versao, 1, 'percentual_financeiro', 'Percentual financeiro executado',
    'percentual', true, 'half', '{"min": 0, "max": 100, "step": 0.01}'::jsonb, null, 'percentual_financeiro');

  -- 5. Valores
  v_secao := public._seed_secao(v_versao, 4, 'Valores');
  perform public._seed_campo(v_secao, v_versao, 0, 'valor_contratado', 'Valor Contratado',
    'moeda', false, 'half', '{"min": 0}'::jsonb, null, 'valor_contratado');
  perform public._seed_campo(v_secao, v_versao, 1, 'valor_executado', 'Valor Executado',
    'moeda', false, 'half', '{"min": 0}'::jsonb, null, 'valor_executado');
  perform public._seed_campo(v_secao, v_versao, 2, 'numero_ultima_medicao', 'Nº da última medição aprovada',
    'texto', false, 'half');
  perform public._seed_campo(v_secao, v_versao, 3, 'data_medicao', 'Data da medição',
    'data', false, 'half');

  v_campo := public._seed_campo(v_secao, v_versao, 4, 'aditivos', 'Aditivos',
    'radio', false, 'half', '{"colunas": 2}'::jsonb);
  perform public._seed_opcoes(v_campo,
    '[{"valor": "nao", "rotulo": "Não"}, {"valor": "sim", "rotulo": "Sim"}]'::jsonb);

  perform public._seed_campo(v_secao, v_versao, 5, 'valor_aditivos', 'Valor total dos aditivos',
    'moeda', false, 'half', '{"min": 0}'::jsonb,
    '{"campo": "aditivos", "operador": "igual", "valor": "sim"}'::jsonb, 'valor_aditivos');

  -- 6. Cronograma
  v_secao := public._seed_secao(v_versao, 5, 'Cronograma');

  v_campo := public._seed_campo(v_secao, v_versao, 0, 'situacao_cronograma', 'Situação do Cronograma',
    'radio', true, 'full', '{"colunas": 2}'::jsonb, null, 'situacao_cronograma');
  perform public._seed_opcoes(v_campo, '[
    {"valor": "adiantado",            "rotulo": "Adiantado"},
    {"valor": "no_prazo",             "rotulo": "Dentro do prazo"},
    {"valor": "pequeno_atraso",       "rotulo": "Pequeno atraso"},
    {"valor": "atraso_significativo", "rotulo": "Atraso significativo"}
  ]'::jsonb);

  perform public._seed_campo(v_secao, v_versao, 1, 'dias_atraso', 'Dias de atraso',
    'inteiro', false, 'half', '{"min": 0}'::jsonb, null, 'dias_atraso',
    'Em relação ao cronograma vigente, considerando aditivos, se houver.');

  -- 7. Principais Entraves
  v_secao := public._seed_secao(v_versao, 6, 'Principais Entraves');
  v_campo := public._seed_campo(v_secao, v_versao, 0, 'tipos_entrave', 'Marque os existentes',
    'checkbox', false, 'full', '{"colunas": 3}'::jsonb);
  perform public._seed_opcoes(v_campo, '[
    {"valor": "desapropriacao",                "rotulo": "Desapropriação"},
    {"valor": "regularizacao_fundiaria",       "rotulo": "Regularização Fundiária"},
    {"valor": "licenciamento",                 "rotulo": "Licenciamento (ambiental ou demais)"},
    {"valor": "projeto",                       "rotulo": "Projeto (elaboração ou alteração)"},
    {"valor": "orcamento_captacao",            "rotulo": "Orçamento / Captação de Recursos"},
    {"valor": "aprovacao_tecnica",             "rotulo": "Aprovação Técnica / Órgãos Externos"},
    {"valor": "decisao_administrativa",        "rotulo": "Decisão Administrativa"},
    {"valor": "questoes_judiciais",            "rotulo": "Questões Judiciais"},
    {"valor": "interferencias_concessionarias","rotulo": "Interferências de Concessionárias"},
    {"valor": "condicoes_climaticas",          "rotulo": "Condições Climáticas"},
    {"valor": "dependencia_outro_orgao",       "rotulo": "Dependência de outro órgão"},
    {"valor": "outro",                         "rotulo": "Outro", "livre": true}
  ]'::jsonb);

  perform public._seed_campo(v_secao, v_versao, 1, 'descricao_entraves', 'Descreva',
    'texto_longo', false, 'full', '{"maxLength": 4000, "linhas": 6}'::jsonb);

  -- 8. Risco
  v_secao := public._seed_secao(v_versao, 7, 'Risco');
  v_campo := public._seed_campo(v_secao, v_versao, 0, 'risco',
    'O empreendimento encontra-se em risco?', 'radio', true, 'full', '{"colunas": 4}'::jsonb,
    null, 'risco');
  perform public._seed_opcoes(v_campo, '[
    {"valor": "nenhum", "rotulo": "Não"},
    {"valor": "baixo",  "rotulo": "Baixo"},
    {"valor": "medio",  "rotulo": "Médio"},
    {"valor": "alto",   "rotulo": "Alto"}
  ]'::jsonb);

  perform public._seed_campo(v_secao, v_versao, 1, 'descricao_risco', 'Caso exista risco, explique',
    'texto_longo', false, 'full', '{"maxLength": 4000, "linhas": 5}'::jsonb,
    '{"campo": "risco", "operador": "diferente", "valor": "nenhum"}'::jsonb);

  -- 9. Próximos Marcos
  v_secao := public._seed_secao(v_versao, 8, 'Próximos Marcos');
  perform public._seed_campo(v_secao, v_versao, 0, 'proxima_etapa', 'Próxima Etapa Relevante',
    'texto', false, 'half');
  perform public._seed_campo(v_secao, v_versao, 1, 'data_prevista_proxima_etapa', 'Data prevista',
    'data', false, 'half');

  -- 10. Observações gerais
  v_secao := public._seed_secao(v_versao, 9, 'Observações Gerais');
  perform public._seed_campo(v_secao, v_versao, 0, 'observacoes', 'Observações gerais',
    'texto_longo', false, 'full', '{"maxLength": 4000, "linhas": 8}'::jsonb);
  perform public._seed_campo(v_secao, v_versao, 1, 'registro_fotografico', 'Registro fotográfico',
    'arquivo', false, 'full',
    '{"accept": ["image/png", "image/jpeg", "application/pdf"], "multiplo": true, "maxArquivos": 10}'::jsonb,
    null, null, 'Anexe fotos da obra (PNG, JPG ou PDF).');

  update public.form_versions
     set status          = 'publicada',
         publicada_em    = now(),
         schema_snapshot = public.montar_schema_snapshot(v_versao)
   where id = v_versao;
end;
$formulario_03$;

-- -----------------------------------------------------------------------------
drop function public._seed_identificacao(uuid, int);
drop function public._seed_opcoes(uuid, jsonb);
drop function public._seed_campo(uuid, uuid, int, text, text, public.field_type, boolean, text, jsonb, jsonb, text, text, text);
drop function public._seed_secao(uuid, int, text, text);
