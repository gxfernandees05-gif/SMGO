-- =============================================================================
-- SMGO :: FINALIZAR INSTALACAO
--
-- Rode este arquivo UMA VEZ no SQL Editor do Supabase, DEPOIS das 15 migrations.
-- Ele faz duas coisas, nesta ordem (a ordem importa):
--
--   1. o seed  -> cria secretarias, departamentos, bairros, empresas e o
--                 catalogo de permissoes
--   2. promove o seu usuario a administrador
--
-- O passo 2 depende do passo 1: ele procura a secretaria de sigla 'SMGO'.
--
-- Idempotente: pode ser reaplicado sem duplicar nada.
-- =============================================================================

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
-- Bairros
-- -----------------------------------------------------------------------------
insert into public.bairros (nome, regiao) values
  ('Centro',            'Central'),
  ('Copacabana',        'Zona Sul'),
  ('Ipanema',           'Zona Sul'),
  ('Botafogo',          'Zona Sul'),
  ('Tijuca',            'Zona Norte'),
  ('Méier',             'Zona Norte'),
  ('Madureira',         'Zona Norte'),
  ('Bangu',             'Zona Oeste'),
  ('Campo Grande',      'Zona Oeste'),
  ('Santa Cruz',        'Zona Oeste'),
  ('Barra da Tijuca',   'Zona Oeste'),
  ('Jacarepaguá',       'Zona Oeste'),
  ('São Cristóvão',     'Central'),
  ('Penha',             'Zona Norte'),
  ('Ilha do Governador','Zona Norte')
on conflict (nome) do nothing;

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

-- =============================================================================
-- PROMOCAO DO ADMINISTRADOR
--
-- O trigger `handle_new_user` cria TODO usuario com papel 'usuario', de
-- proposito: se ele lesse o papel de raw_user_meta_data, qualquer pessoa se
-- promoveria a admin no cadastro. A elevacao e' explicita, e so' aqui.
-- =============================================================================

update public.profiles
   set role          = 'admin',
       nome_completo = 'Secretaria Municipal de Grandes Obras',
       secretaria_id = (select id from public.secretarias where sigla = 'SMGO')
 where email = 'secgrandesobras@marica.rj.gov.br';

-- Conferencia: deve retornar 1 linha, com role=admin e status=ativo.
select email, role, status, secretaria_id is not null as tem_secretaria
  from public.profiles
 where email = 'secgrandesobras@marica.rj.gov.br';
