alter table public.market_data_dictionary_versions
  alter column source_sha256 drop not null;

alter table public.market_data_dictionary_versions
  add column if not exists mapping_sha256 text;

alter table public.market_data_dictionary_versions
  add constraint market_data_dictionary_mapping_sha256_check
  check (mapping_sha256 is null or mapping_sha256 ~ '^[0-9a-f]{64}$');

comment on column public.market_data_dictionary_versions.source_sha256 is 'SHA-256 do arquivo original quando os bytes da fonte foram baixados e verificados; NULL significa que só os metadados/dicionário foram inspecionados.';
comment on column public.market_data_dictionary_versions.mapping_sha256 is 'SHA-256 do mapeamento e das regras semânticas versionadas.';
