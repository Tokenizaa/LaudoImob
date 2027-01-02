alter table public.market_data_resources
  add column if not exists download_status text not null default 'not_started'
    check (download_status in ('not_started','downloaded','failed','blocked')),
  add column if not exists parse_status text not null default 'not_started'
    check (parse_status in ('not_started','parsed','partial','failed','not_applicable')),
  add column if not exists content_sha256 text
    check (content_sha256 is null or content_sha256 ~ '^[0-9a-f]{64}$'),
  add column if not exists downloaded_at timestamptz,
  add column if not exists parsed_at timestamptz,
  add column if not exists last_download_error text,
  add column if not exists parse_summary jsonb not null default '{}'::jsonb;

create index if not exists market_data_resources_processing_idx
  on public.market_data_resources(download_status, parse_status);

comment on column public.market_data_resources.download_status is 'Estado do download do recurso; separado da descoberta do dataset.';
comment on column public.market_data_resources.parse_status is 'Estado do parsing; dataset/resource não é registro imobiliário ou comparável.';
comment on column public.market_data_resources.content_sha256 is 'Hash do conteúdo exato baixado, somente após download concluído.';
