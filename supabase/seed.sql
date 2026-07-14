-- =============================================================================
-- SMGO :: SEED
-- Executado por `supabase db reset`. Idempotente (on conflict do nothing).
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Permissões
-- -----------------------------------------------------------------------------
insert into public.permissoes (chave, modulo, descricao) values
  ('dashboard.visualizar',   'dashboard',    'Visualizar o dashboard administrativo'),
  ('usuarios.visualizar',    'usuarios',     'Listar usuários'),
  ('usuarios.criar',         'usuarios',     'Criar usuários'),
  ('usuarios.editar',        'usuarios',     'Editar usuários'),
  ('usuarios.bloquear',      'usuarios',     'Bloquear e desbloquear usuários'),
  ('usuarios.redefinir_senha','usuarios',    'Enviar redefinição de senha'),
  ('secretarias.gerenciar',  'secretarias',  'Cadastrar e editar secretarias'),
  ('empresas.gerenciar',     'empresas',     'Cadastrar e editar empresas'),
  ('departamentos.gerenciar','departamentos','Cadastrar e editar departamentos'),
  ('formularios.visualizar', 'formularios',  'Visualizar formulários e versões'),
  ('formularios.criar',      'formularios',  'Criar formulários'),
  ('formularios.editar',     'formularios',  'Editar rascunhos de formulários'),
  ('formularios.publicar',   'formularios',  'Publicar nova versão de formulário'),
  ('formularios.responder',  'formularios',  'Preencher e enviar formulários'),
  ('projetos.visualizar',    'projetos',     'Visualizar projetos'),
  ('projetos.editar',        'projetos',     'Editar projetos'),
  ('projetos.comentar',      'projetos',     'Comentar em projetos'),
  ('submissoes.visualizar',  'submissoes',   'Visualizar todas as submissões'),
  ('submissoes.avaliar',     'submissoes',   'Aprovar ou devolver submissões'),
  ('arquivos.upload',        'arquivos',     'Anexar arquivos'),
  ('arquivos.download',      'arquivos',     'Baixar arquivos'),
  ('relatorios.exportar',    'relatorios',   'Exportar relatórios (PDF, Excel, CSV)'),
  ('logs.visualizar',        'logs',         'Visualizar histórico e auditoria'),
  ('configuracoes.gerenciar','configuracoes','Alterar configurações do sistema')
on conflict (chave) do nothing;

-- Administrador: tudo.
insert into public.role_permissoes (role, permissao_id)
select 'admin', id from public.permissoes
on conflict do nothing;

-- Usuário comum: apenas responder formulários e anexar/baixar os próprios arquivos.
insert into public.role_permissoes (role, permissao_id)
select 'usuario', id from public.permissoes
where chave in ('formularios.responder', 'arquivos.upload', 'arquivos.download')
on conflict do nothing;

-- -----------------------------------------------------------------------------
-- Configurações
-- -----------------------------------------------------------------------------
insert into public.configuracoes (chave, valor, descricao, categoria) values
  ('sistema.nome',                     '"SMGO"'::jsonb,                 'Nome exibido no sistema', 'geral'),
  ('sistema.orgao',                    '"Secretaria Municipal de Grandes Obras"'::jsonb, 'Órgão responsável', 'geral'),
  ('projetos.dias_sem_atualizacao',    '30'::jsonb,                     'Dias sem atualização para alerta', 'projetos'),
  ('projetos.dias_alerta_atraso',      '15'::jsonb,                     'Dias de atraso que disparam alerta', 'projetos'),
  ('uploads.tamanho_maximo_mb',        '25'::jsonb,                     'Tamanho máximo por arquivo (MB)', 'uploads'),
  ('mapa.centro',                      '{"lat": -22.9068, "lng": -43.1729}'::jsonb, 'Centro padrão do mapa', 'mapa'),
  ('mapa.zoom',                        '11'::jsonb,                     'Zoom padrão do mapa', 'mapa')
on conflict (chave) do nothing;

-- -----------------------------------------------------------------------------
-- Secretarias
-- -----------------------------------------------------------------------------
insert into public.secretarias (nome, sigla, descricao) values
  ('Secretaria Municipal de Grandes Obras',            'SMGO',  'Coordenação e execução das grandes obras municipais'),
  ('Secretaria Municipal de Infraestrutura',           'SMI',   'Infraestrutura urbana e pavimentação'),
  ('Secretaria Municipal de Saúde',                    'SMS',   'Unidades de saúde e equipamentos'),
  ('Secretaria Municipal de Educação',                 'SME',   'Escolas e creches'),
  ('Secretaria Municipal de Mobilidade Urbana',        'SMMU',  'Transporte e mobilidade'),
  ('Secretaria Municipal de Meio Ambiente',            'SMMA',  'Parques, praças e drenagem'),
  ('Secretaria Municipal de Assistência Social',       'SMAS',  'Equipamentos de assistência social'),
  ('Secretaria Municipal de Esporte e Lazer',          'SMEL',  'Quadras, ginásios e centros esportivos'),
  ('Secretaria Municipal de Cultura',                  'SMC',   'Equipamentos culturais'),
  ('Secretaria Municipal de Segurança',                'SMSEG', 'Equipamentos de segurança pública')
on conflict (nome) do nothing;

-- -----------------------------------------------------------------------------
-- Departamentos
-- -----------------------------------------------------------------------------
insert into public.departamentos (secretaria_id, nome, sigla)
select s.id, d.nome, d.sigla
from public.secretarias s
cross join (values
  ('Departamento de Projetos',    'DPROJ'),
  ('Departamento de Licitações',  'DLIC'),
  ('Departamento de Obras',       'DOBR'),
  ('Departamento de Fiscalização','DFIS')
) as d(nome, sigla)
where s.sigla = 'SMGO'
on conflict (secretaria_id, nome) do nothing;

-- -----------------------------------------------------------------------------
-- Bairros de Maricá (agrupados por distrito na coluna `regiao`).
-- Remove os bairros do Rio semeados anteriormente — as referências viram NULL
-- pela FK `on delete set null`. Só apaga os nomes conhecidos do seed antigo,
-- preservando bairros cadastrados manualmente.
-- -----------------------------------------------------------------------------
delete from public.bairros where nome in (
  'Copacabana', 'Ipanema', 'Botafogo', 'Tijuca', 'Méier', 'Madureira', 'Bangu',
  'Campo Grande', 'Santa Cruz', 'Barra da Tijuca', 'Jacarepaguá', 'São Cristóvão',
  'Penha', 'Ilha do Governador'
);

insert into public.bairros (nome, regiao) values
  -- 1º Distrito — Sede
  ('Araçatiba',                '1º Distrito - Sede'),
  ('Barra de Maricá',          '1º Distrito - Sede'),
  ('Camburi',                  '1º Distrito - Sede'),
  ('Caxito',                   '1º Distrito - Sede'),
  ('Centro',                   '1º Distrito - Sede'),
  ('Condado de Maricá',        '1º Distrito - Sede'),
  ('Flamengo',                 '1º Distrito - Sede'),
  ('Itapeba',                  '1º Distrito - Sede'),
  ('Jacaroá',                  '1º Distrito - Sede'),
  ('Lagarto',                  '1º Distrito - Sede'),
  ('Marquês de Maricá',        '1º Distrito - Sede'),
  ('Mumbuca',                  '1º Distrito - Sede'),
  ('Parque Nanci',             '1º Distrito - Sede'),
  ('Pilar',                    '1º Distrito - Sede'),
  ('Pindobas',                 '1º Distrito - Sede'),
  ('Ponta Grossa',             '1º Distrito - Sede'),
  ('Restinga de Maricá',       '1º Distrito - Sede'),
  ('Retiro',                   '1º Distrito - Sede'),
  ('São José do Imbassaí',     '1º Distrito - Sede'),
  ('Silvado',                  '1º Distrito - Sede'),
  ('Ubatiba',                  '1º Distrito - Sede'),
  ('Zacarias',                 '1º Distrito - Sede'),
  -- 2º Distrito — Ponta Negra
  ('Balneário Bambuí',         '2º Distrito - Ponta Negra'),
  ('Bananal',                  '2º Distrito - Ponta Negra'),
  ('Caju',                     '2º Distrito - Ponta Negra'),
  ('Cordeirinho',              '2º Distrito - Ponta Negra'),
  ('Espraiado',                '2º Distrito - Ponta Negra'),
  ('Guaratiba',                '2º Distrito - Ponta Negra'),
  ('Jaconé',                   '2º Distrito - Ponta Negra'),
  ('Jardim Interlagos',        '2º Distrito - Ponta Negra'),
  ('Manoel Ribeiro',           '2º Distrito - Ponta Negra'),
  ('Pindobal',                 '2º Distrito - Ponta Negra'),
  ('Ponta Negra',              '2º Distrito - Ponta Negra'),
  ('Vale da Figueira',         '2º Distrito - Ponta Negra'),
  -- 3º Distrito — Inoã
  ('Calaboca',                 '3º Distrito - Inoã'),
  ('Cassorotiba',              '3º Distrito - Inoã'),
  ('Chácaras de Inoã',         '3º Distrito - Inoã'),
  ('Inoã',                     '3º Distrito - Inoã'),
  ('Santa Paula',              '3º Distrito - Inoã'),
  ('Spar',                     '3º Distrito - Inoã'),
  -- 4º Distrito — Itaipuaçu
  ('Barroco',                  '4º Distrito - Itaipuaçu'),
  ('Cajueiros',                '4º Distrito - Itaipuaçu'),
  ('Itaocaia Valley',          '4º Distrito - Itaipuaçu'),
  ('Jardim Atlântico Central', '4º Distrito - Itaipuaçu'),
  ('Jardim Atlântico Leste',   '4º Distrito - Itaipuaçu'),
  ('Jardim Atlântico Oeste',   '4º Distrito - Itaipuaçu'),
  ('Morada das Águias',        '4º Distrito - Itaipuaçu'),
  ('Praia de Itaipuaçu',       '4º Distrito - Itaipuaçu'),
  ('Recanto de Itaipuaçu',     '4º Distrito - Itaipuaçu'),
  ('Rincão Mimoso',            '4º Distrito - Itaipuaçu')
on conflict (nome) do update set regiao = excluded.regiao, ativo = true;

-- -----------------------------------------------------------------------------
-- Empresas (CNPJs com dígito verificador válido)
-- -----------------------------------------------------------------------------
insert into public.empresas (razao_social, nome_fantasia, cnpj, email) values
  ('Construtora Alfa Engenharia Ltda',   'Alfa Engenharia', '19131243000197', 'contato@alfaeng.com.br'),
  ('Beta Infraestrutura e Obras S.A.',   'Beta Obras',      '27865757000102', 'contato@betaobras.com.br'),
  ('Gama Construções e Serviços Ltda',   'Gama Construções','34028316000103', 'contato@gamaconstrucoes.com.br'),
  ('Delta Engenharia Urbana Ltda',       'Delta Urbana',    '33000167000101', 'contato@deltaurbana.com.br'),
  ('Ômega Empreendimentos Ltda',         'Ômega',           '60746948000112', 'contato@omegaemp.com.br')
on conflict (cnpj) do nothing;
