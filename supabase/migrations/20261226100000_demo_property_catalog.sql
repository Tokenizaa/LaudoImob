-- Catálogo global de imóveis sintéticos para preencher fluxos de demonstração.
-- Não são anúncios, ofertas, transações ou amostras de mercado; nunca devem alimentar cálculos reais.
create table if not exists public.demo_property_catalog (
  id text primary key,
  title text not null,
  property_category text not null check (property_category in ('urbano','rural')),
  property_type text not null,
  city text not null,
  state text not null check (char_length(state) = 2),
  neighborhood text,
  address text,
  zip_code text,
  land_area numeric,
  built_area numeric,
  useful_area numeric,
  area numeric not null check (area > 0),
  illustrative_price numeric not null check (illustrative_price > 0),
  bedrooms integer,
  bathrooms integer,
  parking_spaces integer,
  floors integer,
  constructive_standard text,
  conservation_state text,
  apparent_age integer,
  images jsonb not null default '[]'::jsonb,
  notes text not null default 'DADO SINTÉTICO DE DEMONSTRAÇÃO — NÃO É ANÚNCIO OU AMOSTRA DE MERCADO.',
  dataset_version text not null default '2026-12-v1',
  is_demo boolean not null default true check (is_demo = true),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists demo_property_catalog_lookup_idx
  on public.demo_property_catalog (is_active, property_category, property_type, state, city);

alter table public.demo_property_catalog enable row level security;
revoke all on public.demo_property_catalog from anon, authenticated;
grant select on public.demo_property_catalog to authenticated;

drop policy if exists "Authenticated users can read active demo property fixtures" on public.demo_property_catalog;
create policy "Authenticated users can read active demo property fixtures"
  on public.demo_property_catalog
  for select
  to authenticated
  using (is_active = true and is_demo = true);

comment on table public.demo_property_catalog is
  'Catálogo global de imóveis sintéticos para testes de interface. Não usar como comparáveis, anúncios, evidências ou dados de avaliação profissional.';

insert into public.demo_property_catalog
(id,title,property_category,property_type,city,state,neighborhood,address,zip_code,land_area,built_area,useful_area,area,illustrative_price,bedrooms,bathrooms,parking_spaces,floors,constructive_standard,conservation_state,apparent_age,images,notes)
values
('demo_prop_poa_apto_001','[DEMO] Apartamento residencial — Moinhos de Vento','urbano','Apartamento','Porto Alegre','RS','Moinhos de Vento','Rua fictícia das Acácias, 120, unidade 402','90570-000',null,118,92,92,785000,3,2,2,8,'Alto','Bom',12,'[{"id":"img_apartamento_fachada_predio","storagePath":"demo/catalogo_imagens/A/apartamento_fachada_predio.svg"},{"id":"img_sala_estar","storagePath":"demo/catalogo_imagens/B/sala_estar.svg"}]'::jsonb,'DADO SINTÉTICO DE DEMONSTRAÇÃO — endereço e valores ilustrativos.'),
('demo_prop_poa_apto_002','[DEMO] Apartamento residencial — Centro Histórico','urbano','Apartamento','Porto Alegre','RS','Centro Histórico','Avenida fictícia Central, 455, unidade 701','90010-000',null,86,68,68,498000,2,2,1,10,'Médio','Bom',18,'[{"id":"img_apartamento_fachada_predio","storagePath":"demo/catalogo_imagens/A/apartamento_fachada_predio.svg"},{"id":"img_sala_estar","storagePath":"demo/catalogo_imagens/B/sala_estar.svg"}]'::jsonb,'DADO SINTÉTICO DE DEMONSTRAÇÃO — endereço e valores ilustrativos.'),
('demo_prop_poa_casa_001','[DEMO] Casa residencial — Tristeza','urbano','Casa','Porto Alegre','RS','Tristeza','Rua fictícia dos Ipês, 88','91920-000',300,185,160,160,920000,3,3,2,2,'Alto','Bom',9,'[{"id":"img_fachada_residencial_moderna","storagePath":"demo/catalogo_imagens/A/fachada_residencial_moderna.svg"},{"id":"img_casa_pavimento_unico","storagePath":"demo/catalogo_imagens/A/casa_pavimento_unico.svg"}]'::jsonb,'DADO SINTÉTICO DE DEMONSTRAÇÃO — endereço e valores ilustrativos.'),
('demo_prop_poa_terreno_001','[DEMO] Terreno urbano — Jardim Itu','urbano','Terreno urbano','Porto Alegre','RS','Jardim Itu','Rua fictícia do Horizonte, lote 14','91220-000',420,null,null,420,365000,null,null,null,null,null,null,null,'[{"id":"img_terreno_urbano_lote","storagePath":"demo/catalogo_imagens/A/terreno_urbano_lote.svg"}]'::jsonb,'DADO SINTÉTICO DE DEMONSTRAÇÃO — endereço e valores ilustrativos.'),
('demo_prop_poa_sala_001','[DEMO] Sala comercial — Praia de Belas','urbano','Sala comercial','Porto Alegre','RS','Praia de Belas','Avenida fictícia Empresarial, 900, sala 508','90110-000',null,74,58,58,430000,null,1,1,12,'Médio','Bom',7,'[{"id":"img_edificio_comercial","storagePath":"demo/catalogo_imagens/A/edificio_comercial.svg"},{"id":"img_sala_estar","storagePath":"demo/catalogo_imagens/B/sala_estar.svg"}]'::jsonb,'DADO SINTÉTICO DE DEMONSTRAÇÃO — endereço e valores ilustrativos.'),
('demo_prop_caxias_galpao_001','[DEMO] Galpão industrial — Distrito Industrial','urbano','Galpão / Industrial','Caxias do Sul','RS','Distrito Industrial','Rua fictícia da Indústria, 300','95000-000',1200,780,740,740,1850000,null,2,4,1,'Médio','Regular',15,'[{"id":"img_edificio_comercial","storagePath":"demo/catalogo_imagens/A/edificio_comercial.svg"}]'::jsonb,'DADO SINTÉTICO DE DEMONSTRAÇÃO — endereço e valores ilustrativos.'),
('demo_prop_sp_apto_001','[DEMO] Apartamento residencial — Vila Mariana','urbano','Apartamento','São Paulo','SP','Vila Mariana','Rua fictícia dos Jasmins, 210, unidade 81','04101-000',null,104,82,82,1090000,3,2,2,15,'Alto','Bom',6,'[{"id":"img_apartamento_fachada_predio","storagePath":"demo/catalogo_imagens/A/apartamento_fachada_predio.svg"},{"id":"img_sala_estar","storagePath":"demo/catalogo_imagens/B/sala_estar.svg"}]'::jsonb,'DADO SINTÉTICO DE DEMONSTRAÇÃO — endereço e valores ilustrativos.'),
('demo_prop_sp_loja_001','[DEMO] Loja comercial — Pinheiros','urbano','Loja / Ponto comercial','São Paulo','SP','Pinheiros','Avenida fictícia do Comércio, 77','05422-000',null,132,118,118,1480000,null,2,1,1,'Alto','Bom',5,'[{"id":"img_fachada_comercial_loja","storagePath":"demo/catalogo_imagens/A/fachada_comercial_loja.svg"},{"id":"img_edificio_comercial","storagePath":"demo/catalogo_imagens/A/edificio_comercial.svg"}]'::jsonb,'DADO SINTÉTICO DE DEMONSTRAÇÃO — endereço e valores ilustrativos.'),
('demo_prop_recife_casa_001','[DEMO] Casa residencial — Casa Forte','urbano','Casa','Recife','PE','Casa Forte','Rua fictícia das Palmeiras, 56','52060-000',360,220,190,190,1320000,4,3,2,2,'Alto','Bom',8,'[{"id":"img_fachada_residencial_moderna","storagePath":"demo/catalogo_imagens/A/fachada_residencial_moderna.svg"},{"id":"img_casa_pavimento_unico","storagePath":"demo/catalogo_imagens/A/casa_pavimento_unico.svg"}]'::jsonb,'DADO SINTÉTICO DE DEMONSTRAÇÃO — endereço e valores ilustrativos.'),
('demo_prop_poa_rural_001','[DEMO] Área rural — zona rural de Porto Alegre','rural','Fazenda / Área rural','Porto Alegre','RS','Lami','Estrada rural fictícia da Colina, gleba 02','91787-000',25000,340,280,25000,2150000,null,2,2,1,'Rústico','Regular',20,'[{"id":"img_terreno_urbano_lote","storagePath":"demo/catalogo_imagens/A/terreno_urbano_lote.svg"},{"id":"img_area_externa_residencial","storagePath":"demo/catalogo_imagens/A/area_externa_residencial.svg"}]'::jsonb,'DADO SINTÉTICO DE DEMONSTRAÇÃO — endereço e valores ilustrativos.'),
('demo_prop_poa_rural_002','[DEMO] Sítio — zona rural de Porto Alegre','rural','Sítio','Porto Alegre','RS','Belém Novo','Estrada rural fictícia do Arroio, gleba 07','91780-000',48000,210,175,48000,1680000,null,2,2,1,'Simples','Bom',14,'[{"id":"img_area_externa_residencial","storagePath":"demo/catalogo_imagens/A/area_externa_residencial.svg"},{"id":"img_casa_pavimento_unico","storagePath":"demo/catalogo_imagens/A/casa_pavimento_unico.svg"}]'::jsonb,'DADO SINTÉTICO DE DEMONSTRAÇÃO — endereço e valores ilustrativos.'),
('demo_prop_sp_terreno_001','[DEMO] Terreno urbano — Butantã','urbano','Terreno urbano','São Paulo','SP','Butantã','Rua fictícia do Bosque, lote 21','05508-000',500,null,null,500,890000,null,null,null,null,null,null,null,'[{"id":"img_terreno_urbano_lote","storagePath":"demo/catalogo_imagens/A/terreno_urbano_lote.svg"}]'::jsonb,'DADO SINTÉTICO DE DEMONSTRAÇÃO — endereço e valores ilustrativos.')
on conflict (id) do update set
 title=excluded.title, property_category=excluded.property_category, property_type=excluded.property_type,
 city=excluded.city,state=excluded.state,neighborhood=excluded.neighborhood,address=excluded.address,
 zip_code=excluded.zip_code,land_area=excluded.land_area,built_area=excluded.built_area,useful_area=excluded.useful_area,
 area=excluded.area,illustrative_price=excluded.illustrative_price,bedrooms=excluded.bedrooms,bathrooms=excluded.bathrooms,
 parking_spaces=excluded.parking_spaces,floors=excluded.floors,constructive_standard=excluded.constructive_standard,
 conservation_state=excluded.conservation_state,apparent_age=excluded.apparent_age,images=excluded.images,
 notes=excluded.notes,is_active=true,updated_at=now();
