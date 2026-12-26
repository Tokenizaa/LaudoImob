-- Publicly visible real-estate listing metadata used only for internal end-to-end test scenarios.
-- These remain offers, never transaction records or verified valuation conclusions.
create table if not exists public.demo_real_property_catalog (
  id text primary key,
  provider_id text not null,
  source_name text not null,
  external_id text not null,
  canonical_url text not null,
  listing_url text not null,
  title text not null,
  description text,
  property_category text not null check (property_category in ('urbano','rural')),
  property_type text not null,
  transaction_type text not null default 'oferta' check (transaction_type = 'oferta'),
  data_nature text not null default 'anuncio' check (data_nature = 'anuncio'),
  total_price numeric not null check (total_price > 0),
  area numeric not null check (area > 0),
  unit_price numeric not null check (unit_price > 0),
  address text,
  neighborhood text,
  city text not null,
  state text not null,
  bedrooms integer,
  bathrooms integer,
  parking_spaces integer,
  postal_code text,
  latitude double precision,
  longitude double precision,
  condo_price numeric,
  iptu numeric,
  suites integer,
  amenities jsonb not null default '[]'::jsonb,
  installations jsonb not null default '[]'::jsonb,
  remarks text,
  is_furnished boolean,
  images jsonb not null default '[]'::jsonb,
  published_at text,
  collected_at timestamptz not null default now(),
  usage_terms text not null,
  limitations text not null,
  validation_issues text[] not null default '{}',
  is_demo boolean not null default true check (is_demo = true),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(provider_id, external_id)
);

create index if not exists demo_real_property_catalog_lookup_idx
  on public.demo_real_property_catalog (city, state, property_type, is_active);

alter table public.demo_real_property_catalog enable row level security;

grant select on public.demo_real_property_catalog to authenticated;

drop policy if exists "Authenticated users can read active demo real listings"
  on public.demo_real_property_catalog;

create policy "Authenticated users can read active demo real listings"
  on public.demo_real_property_catalog
  for select
  to authenticated
  using (is_active = true and is_demo = true);

comment on table public.demo_real_property_catalog is
  'Metadata of publicly visible real-estate offers captured for internal LaudoImob E2E testing. Never treat offers as transactions or synthetic valuation evidence.';
