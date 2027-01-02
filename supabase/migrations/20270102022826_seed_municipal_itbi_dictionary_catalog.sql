alter table public.market_data_dictionary_versions
  alter column mapping_sha256 set not null;

-- Porto Alegre: catálogo e dicionário, sem classificar base_de_calculo como preço declarado.
with dataset as (
  insert into public.market_data_datasets (
    catalog_provider, external_dataset_id, title, publisher, description, landing_url,
    license_review_status, data_nature, topic_tags, metadata_sha256, source_metadata
  ) values (
    'municipal_ckan',
    'dd8ee5be-06f4-4107-a3bf-5e15aebba6c1',
    'Dados Abertos ITBI — Porto Alegre',
    'Prefeitura de Porto Alegre — Receita Municipal',
    'Conjunto municipal de guias de ITBI. O dicionário descreve base_de_calculo como base de cálculo da guia, não preço declarado de aquisição.',
    'https://dadosabertos.poa.br/dataset/dd8ee5be-06f4-4107-a3bf-5e15aebba6c1',
    'unknown',
    'outra_referencia',
    array['ITBI','transações imobiliárias'],
    encode(digest(convert_to(jsonb_build_object('datasetKey','porto_alegre_itbi','dictionaryVersion','published-current')::text,'UTF8'),'sha256'),'hex'),
    jsonb_build_object(
      'datasetKey','porto_alegre_itbi',
      'dictionaryUrl','https://dadosabertos.poa.br/dataset/dd8ee5be-06f4-4107-a3bf-5e15aebba6c1/resource/b0fe9643-82bb-4b91-be26-b6292b7aeac7/download/dicionario-de-dados.pdf',
      'semanticNotes',jsonb_build_object(
        'base_de_calculo','Base de cálculo da guia de ITBI; não é preço declarado da transação.',
        'data_pagamento','Data de pagamento da guia; não assumir como data do negócio sem confirmação documental.',
        'multipleUnits','Guias com mais de uma unidade podem repetir o número da guia e apresentar base_de_calculo apenas na primeira linha.'
      )
    )
  )
  on conflict (catalog_provider, external_dataset_id) do update set
    title=excluded.title, publisher=excluded.publisher, description=excluded.description,
    landing_url=excluded.landing_url, data_nature=excluded.data_nature,
    metadata_sha256=excluded.metadata_sha256, source_metadata=excluded.source_metadata,
    last_seen_at=now(), updated_at=now()
  returning id
), resource as (
  insert into public.market_data_resources (
    dataset_id, external_resource_id, title, format, download_url, resource_metadata
  )
  select dataset.id, 'b0fe9643-82bb-4b91-be26-b6292b7aeac7',
    'Dicionário de Dados — ITBI Porto Alegre', 'PDF',
    'https://dadosabertos.poa.br/dataset/dd8ee5be-06f4-4107-a3bf-5e15aebba6c1/resource/b0fe9643-82bb-4b91-be26-b6292b7aeac7/download/dicionario-de-dados.pdf',
    jsonb_build_object('kind','dictionary','datasetKey','porto_alegre_itbi')
  from dataset
  on conflict (dataset_id, download_url) do update set
    title=excluded.title, format=excluded.format, resource_metadata=excluded.resource_metadata,
    last_seen_at=now(), updated_at=now()
  returning id, dataset_id
)
insert into public.market_data_dictionary_versions (
  dataset_id, resource_id, version, source_url, source_sha256, mapping_sha256,
  field_mapping, semantic_rules, comparability_policy, review_status
)
select
  resource.dataset_id,
  resource.id,
  'published-current',
  'https://dadosabertos.poa.br/dataset/dd8ee5be-06f4-4107-a3bf-5e15aebba6c1/resource/b0fe9643-82bb-4b91-be26-b6292b7aeac7/download/dicionario-de-dados.pdf',
  null,
  encode(digest(convert_to(jsonb_build_object(
    'fieldMapping',jsonb_build_object(
      'sourceRowKey','numero_guia','paymentDate','data_pagamento','taxBaseValue','base_de_calculo',
      'transferredPercentage','perc_transmitido','totalLandArea','area_total_terreno',
      'totalBuiltArea','area_constr_total','privateBuiltArea','area_constr_privativa',
      'constructionYear','ano_construcao','registryNumber','n_matricula_reg_imoveis',
      'neighborhood','bairro','address','logradouro+n_endereco+n_unidade+complemento_endereco',
      'postalCode','cep','status','situacao'
    ),
    'semanticRules',jsonb_build_object(
      'base_de_calculo','Base de cálculo da guia de ITBI; não é preço declarado da transação.',
      'data_pagamento','Data de pagamento da guia; não assumir como data do negócio sem confirmação documental.',
      'multipleUnits','Guias com mais de uma unidade podem repetir o número da guia e apresentar base_de_calculo apenas na primeira linha.'
    ),
    'comparabilityPolicy',jsonb_build_object('eligible',false,'reason','O dicionário não fornece preço de aquisição declarado. base_de_calculo não pode ser usado como preço de transação.')
  )::text,'UTF8'),'sha256'),'hex'),
  jsonb_build_object(
    'sourceRowKey','numero_guia','paymentDate','data_pagamento','taxBaseValue','base_de_calculo',
    'transferredPercentage','perc_transmitido','totalLandArea','area_total_terreno',
    'totalBuiltArea','area_constr_total','privateBuiltArea','area_constr_privativa',
    'constructionYear','ano_construcao','registryNumber','n_matricula_reg_imoveis',
    'neighborhood','bairro','address','logradouro+n_endereco+n_unidade+complemento_endereco',
    'postalCode','cep','status','situacao'
  ),
  jsonb_build_object(
    'base_de_calculo','Base de cálculo da guia de ITBI; não é preço declarado da transação.',
    'data_pagamento','Data de pagamento da guia; não assumir como data do negócio sem confirmação documental.',
    'multipleUnits','Guias com mais de uma unidade podem repetir o número da guia e apresentar base_de_calculo apenas na primeira linha.'
  ),
  jsonb_build_object('eligible',false,'reason','O dicionário não fornece preço de aquisição declarado. base_de_calculo não pode ser usado como preço de transação.'),
  'pending'
from resource
on conflict (dataset_id, version) do update set
  resource_id=excluded.resource_id, source_url=excluded.source_url,
  mapping_sha256=excluded.mapping_sha256, field_mapping=excluded.field_mapping,
  semantic_rules=excluded.semantic_rules, comparability_policy=excluded.comparability_policy,
  review_status='pending';

-- Belo Horizonte: Valor Declarado separado do Valor Base Cálculo; área adquirida não prova área integral.
with dataset as (
  insert into public.market_data_datasets (
    catalog_provider, external_dataset_id, title, publisher, description, landing_url,
    license_review_status, data_nature, topic_tags, metadata_sha256, source_metadata
  ) values (
    'municipal_ckan',
    '0e13bf71-5355-47ce-8607-966413b08c0a',
    'ITBI Relatórios — Belo Horizonte',
    'Prefeitura de Belo Horizonte — Secretaria Municipal de Fazenda',
    'Relatórios mensais de ITBI quitado. O dicionário separa Valor Declarado, Valor Base Cálculo e áreas adquiridas.',
    'https://dados.pbh.gov.br/dataset/itbi-relatorios',
    'unknown',
    'outra_referencia',
    array['ITBI','transações imobiliárias'],
    encode(digest(convert_to(jsonb_build_object('datasetKey','belo_horizonte_itbi_reports','dictionaryVersion','2025-01')::text,'UTF8'),'sha256'),'hex'),
    jsonb_build_object(
      'datasetKey','belo_horizonte_itbi_reports',
      'dictionaryVersion','2025-01',
      'dictionaryUrl','https://ckan.pbh.gov.br/dataset/0e13bf71-5355-47ce-8607-966413b08c0a/resource/2e0419d2-068b-43a7-8b3b-ad3b4f3fefd9/download/dicionario_de_dados_itbi_relatorios_atualizado_2025_01.pdf',
      'semanticNotes',jsonb_build_object(
        'declaredPrice','Valor de aquisição declarado pelo contribuinte.',
        'taxBaseValue','Valor venal dos bens ou direitos transmitidos em condições normais de mercado.',
        'acquiredBuiltArea','Resultado da aplicação do percentual adquirido pela área de construção da unidade.',
        'acquiredUnitsAreaSum','Somatório das unidades em situações com vários tipos construtivos.'
      )
    )
  )
  on conflict (catalog_provider, external_dataset_id) do update set
    title=excluded.title, publisher=excluded.publisher, description=excluded.description,
    landing_url=excluded.landing_url, data_nature=excluded.data_nature,
    metadata_sha256=excluded.metadata_sha256, source_metadata=excluded.source_metadata,
    last_seen_at=now(), updated_at=now()
  returning id
), resources as (
  insert into public.market_data_resources (
    dataset_id, external_resource_id, title, format, download_url, resource_metadata
  )
  select dataset.id, '2e0419d2-068b-43a7-8b3b-ad3b4f3fefd9',
    'Dicionário de Dados ITBI Relatórios atualizado em 01/2025', 'PDF',
    'https://ckan.pbh.gov.br/dataset/0e13bf71-5355-47ce-8607-966413b08c0a/resource/2e0419d2-068b-43a7-8b3b-ad3b4f3fefd9/download/dicionario_de_dados_itbi_relatorios_atualizado_2025_01.pdf',
    jsonb_build_object('kind','dictionary','datasetKey','belo_horizonte_itbi_reports')
  from dataset
  on conflict (dataset_id, download_url) do update set
    title=excluded.title, format=excluded.format, resource_metadata=excluded.resource_metadata,
    last_seen_at=now(), updated_at=now()
  returning id, dataset_id
), csv_resource as (
  insert into public.market_data_resources (
    dataset_id, external_resource_id, title, format, download_url, resource_metadata
  )
  select dataset.id, '7f8955aa-0b30-4157-bbc2-7dd444941728',
    'ITBI Relatórios — 01/2008 a 05/2024', 'CSV',
    'https://dados.pbh.gov.br/dataset/itbi-relatorios/resource/7f8955aa-0b30-4157-bbc2-7dd444941728/download/pda_itbi_relatorio_200801_a_202405.csv',
    jsonb_build_object('kind','data_resource','datasetKey','belo_horizonte_itbi_reports')
  from dataset
  on conflict (dataset_id, download_url) do update set
    title=excluded.title, format=excluded.format, resource_metadata=excluded.resource_metadata,
    last_seen_at=now(), updated_at=now()
  returning id
)
insert into public.market_data_dictionary_versions (
  dataset_id, resource_id, version, source_url, source_sha256, mapping_sha256,
  field_mapping, semantic_rules, comparability_policy, review_status
)
select
  resources.dataset_id,
  resources.id,
  '2025-01',
  'https://ckan.pbh.gov.br/dataset/0e13bf71-5355-47ce-8607-966413b08c0a/resource/2e0419d2-068b-43a7-8b3b-ad3b4f3fefd9/download/dicionario_de_dados_itbi_relatorios_atualizado_2025_01.pdf',
  null,
  encode(digest(convert_to(jsonb_build_object(
    'fieldMapping',jsonb_build_object(
      'address','Endereço','neighborhood','Bairro','constructionYear','Ano Construção Unidade',
      'totalLandArea','Área Terreno Total','acquiredBuiltArea','Área Construída Adquirida',
      'acquiredUnitsAreaSum','Área Adquirida Unidades Somadas','declaredPrice','Valor Declarado',
      'taxBaseValue','Valor Base Cálculo','constructionType','Tipo Construtivo Preponderante',
      'occupancyType','Descrição Tipo Ocupação Unidade','transactionDate','Data Quitação Transação',
      'zoning','Zona Uso ITBI'
    ),
    'semanticRules',jsonb_build_object(
      'declaredPrice','Valor de aquisição declarado pelo contribuinte; não confundir com Valor Base Cálculo.',
      'taxBaseValue','Valor venal dos bens ou direitos transmitidos em condições normais de mercado; não substituir o preço declarado.',
      'acquiredBuiltArea','Resultado da aplicação do percentual adquirido pela área de construção da unidade; não representa necessariamente a área integral.',
      'acquiredUnitsAreaSum','Somatório de áreas de unidades nos casos descritos no dicionário; não assumir uma única unidade autônoma.',
      'transactionDate','Data em que o ITBI foi quitado.'
    ),
    'comparabilityPolicy',jsonb_build_object('eligible',false,'reason','A área publicada é proporcionalmente adquirida ou agregada entre unidades; o dicionário não prova a área integral da unidade transacionada.')
  )::text,'UTF8'),'sha256'),'hex'),
  jsonb_build_object(
    'address','Endereço','neighborhood','Bairro','constructionYear','Ano Construção Unidade',
    'totalLandArea','Área Terreno Total','acquiredBuiltArea','Área Construída Adquirida',
    'acquiredUnitsAreaSum','Área Adquirida Unidades Somadas','declaredPrice','Valor Declarado',
    'taxBaseValue','Valor Base Cálculo','constructionType','Tipo Construtivo Preponderante',
    'occupancyType','Descrição Tipo Ocupação Unidade','transactionDate','Data Quitação Transação',
    'zoning','Zona Uso ITBI'
  ),
  jsonb_build_object(
    'declaredPrice','Valor de aquisição declarado pelo contribuinte; não confundir com Valor Base Cálculo.',
    'taxBaseValue','Valor venal dos bens ou direitos transmitidos em condições normais de mercado; não substituir o preço declarado.',
    'acquiredBuiltArea','Resultado da aplicação do percentual adquirido pela área de construção da unidade; não representa necessariamente a área integral.',
    'acquiredUnitsAreaSum','Somatório de áreas de unidades nos casos descritos no dicionário; não assumir uma única unidade autônoma.',
    'transactionDate','Data em que o ITBI foi quitado.'
  ),
  jsonb_build_object('eligible',false,'reason','A área publicada é proporcionalmente adquirida ou agregada entre unidades; o dicionário não prova a área integral da unidade transacionada.'),
  'pending'
from resources
on conflict (dataset_id, version) do update set
  resource_id=excluded.resource_id, source_url=excluded.source_url,
  mapping_sha256=excluded.mapping_sha256, field_mapping=excluded.field_mapping,
  semantic_rules=excluded.semantic_rules, comparability_policy=excluded.comparability_policy,
  review_status='pending';
