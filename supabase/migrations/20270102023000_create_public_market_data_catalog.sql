create table if not exists public.market_data_datasets (
  id uuid primary key default gen_random_uuid(),
  catalog_provider text not null check (catalog_provider in ('dados_gov_rest','dados_gov_ckan','municipal_ckan')),
  external_dataset_id text not null,
  title text not null,
  publisher text,
  description text,
  landing_url text not null,
  license_label text,
  license_url text,
  license_review_status text not null default 'pending' check (license_review_status in ('pending','approved','restricted','unknown')),
  temporal_coverage_start date,
  temporal_coverage_end date,
  spatial_coverage text,
  data_nature text not null default 'outra_referencia' check (data_nature in ('transacao','cadastro_imobiliario','estatistica_agregada','outra_referencia')),
  topic_tags text[] not null default '{}',
  source_updated_at timestamptz,
  metadata_sha256 text not null check (metadata_sha256 ~ '^[0-9a-f]{64}$'),
  source_metadata jsonb not null default '{}'::jsonb,
  discovered_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (catalog_provider, external_dataset_id)
);

create index if not exists market_data_datasets_nature_idx on public.market_data_datasets(data_nature);
create index if not exists market_data_datasets_publisher_idx on public.market_data_datasets using gin (to_tsvector('simple', coalesce(publisher,'') || ' ' || title));

create table if not exists public.market_data_resources (
  id uuid primary key default gen_random_uuid(),
  dataset_id uuid not null references public.market_data_datasets(id) on delete cascade,
  external_resource_id text,
  title text not null,
  description text,
  format text,
  download_url text not null,
  license_label text,
  size_bytes bigint check (size_bytes is null or size_bytes >= 0),
  source_updated_at timestamptz,
  resource_metadata jsonb not null default '{}'::jsonb,
  discovered_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (dataset_id, download_url)
);

create index if not exists market_data_resources_dataset_idx on public.market_data_resources(dataset_id);

create table if not exists public.market_data_dictionary_versions (
  id uuid primary key default gen_random_uuid(),
  dataset_id uuid not null references public.market_data_datasets(id) on delete cascade,
  resource_id uuid references public.market_data_resources(id) on delete set null,
  version text not null,
  source_url text not null,
  source_sha256 text not null check (source_sha256 ~ '^[0-9a-f]{64}$'),
  field_mapping jsonb not null,
  semantic_rules jsonb not null default '{}'::jsonb,
  comparability_policy jsonb not null default '{}'::jsonb,
  review_status text not null default 'pending' check (review_status in ('pending','approved','rejected','superseded')),
  reviewed_by uuid references auth.users(id),
  reviewed_at timestamptz,
  effective_from date,
  effective_until date,
  created_at timestamptz not null default now(),
  unique (dataset_id, version),
  check ((review_status = 'approved' and reviewed_by is not null and reviewed_at is not null) or review_status <> 'approved')
);

alter table public.market_data_datasets enable row level security;
alter table public.market_data_resources enable row level security;
alter table public.market_data_dictionary_versions enable row level security;

revoke all on public.market_data_datasets from anon, authenticated;
revoke all on public.market_data_resources from anon, authenticated;
revoke all on public.market_data_dictionary_versions from anon, authenticated;

grant select on public.market_data_datasets to authenticated;
grant select on public.market_data_resources to authenticated;
grant select on public.market_data_dictionary_versions to authenticated;
grant all on public.market_data_datasets to service_role;
grant all on public.market_data_resources to service_role;
grant all on public.market_data_dictionary_versions to service_role;

drop policy if exists market_data_datasets_authenticated_read on public.market_data_datasets;
create policy market_data_datasets_authenticated_read on public.market_data_datasets
for select to authenticated using (true);
drop policy if exists market_data_resources_authenticated_read on public.market_data_resources;
create policy market_data_resources_authenticated_read on public.market_data_resources
for select to authenticated using (true);
drop policy if exists market_data_dictionary_authenticated_read on public.market_data_dictionary_versions;
create policy market_data_dictionary_authenticated_read on public.market_data_dictionary_versions
for select to authenticated using (true);

comment on table public.market_data_datasets is 'Catálogo global de metadados de conjuntos públicos. Nunca representa imóvel individual ou comparável.';
comment on table public.market_data_resources is 'Recursos/arquivos publicados associados a datasets; metadados separados dos registros individuais.';
comment on table public.market_data_dictionary_versions is 'Dicionários versionados e revisões semânticas dos campos de cada dataset/resource.';
