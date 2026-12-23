-- ============================================================================
-- Laudo Fácil V2 (BaseTécnica) — Initial PostgreSQL Schema for Supabase
-- Migration: 20261222000001_initial_schema.sql
-- Versioned, reproducible, multi-tenant, referentially integral.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- Shared updated_at trigger helper
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

-- ============================================================================
-- 1. IDENTITY, ORGANIZATIONS & RBAC
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.organizations (
  id text PRIMARY KEY,
  name text NOT NULL CHECK (char_length(btrim(name)) >= 2 AND char_length(name) <= 160),
  cnpj text CHECK (cnpj IS NULL OR char_length(cnpj) <= 32),
  city text CHECK (city IS NULL OR char_length(city) <= 100),
  state text CHECK (state IS NULL OR char_length(state) <= 10),
  address text,
  phone text,
  email text,
  technical_responsible text,
  professional_registration text,
  onboarding_completed boolean NOT NULL DEFAULT false,
  onboarding_step integer NOT NULL DEFAULT 1 CHECK (onboarding_step BETWEEN 1 AND 10),
  owner_uid uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  is_demo boolean NOT NULL DEFAULT false,
  deleted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_organizations_owner_uid ON public.organizations(owner_uid);
CREATE INDEX IF NOT EXISTS idx_organizations_active ON public.organizations(id) WHERE deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS public.user_profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  display_name text NOT NULL DEFAULT 'Profissional' CHECK (char_length(display_name) <= 120),
  email text NOT NULL DEFAULT '' CHECK (char_length(email) <= 180),
  avatar_path text,
  default_org_id text REFERENCES public.organizations(id) ON DELETE SET NULL,
  -- Global superadmin flag: NEVER writable by authenticated clients (enforced by trigger & RLS)
  is_superadmin boolean NOT NULL DEFAULT false,
  status text NOT NULL DEFAULT 'ativo' CHECK (status IN ('ativo', 'suspenso')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_user_profiles_email ON public.user_profiles(lower(email));
CREATE INDEX IF NOT EXISTS idx_user_profiles_default_org ON public.user_profiles(default_org_id);

CREATE TABLE IF NOT EXISTS public.organization_members (
  id text PRIMARY KEY DEFAULT ('mem_' || replace(gen_random_uuid()::text, '-', '')),
  organization_id text NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  display_name text NOT NULL DEFAULT '' CHECK (char_length(display_name) <= 120),
  email text NOT NULL DEFAULT '' CHECK (char_length(email) <= 180),
  role text NOT NULL CHECK (role IN (
    'owner',
    'admin',
    'gestor',
    'profissional',
    'avaliador',
    'perito',
    'revisor',
    'colaborador',
    'consulta'
  )),
  status text NOT NULL DEFAULT 'ativo' CHECK (status IN ('ativo', 'suspenso')),
  invited_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_org_members_org_status ON public.organization_members(organization_id, status);
CREATE INDEX IF NOT EXISTS idx_org_members_user_status ON public.organization_members(user_id, status);

CREATE TABLE IF NOT EXISTS public.organization_invitations (
  id text PRIMARY KEY DEFAULT ('inv_' || replace(gen_random_uuid()::text, '-', '')),
  organization_id text NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  email text NOT NULL CHECK (char_length(btrim(email)) >= 3 AND char_length(email) <= 180),
  role text NOT NULL CHECK (role IN (
    'admin',
    'gestor',
    'profissional',
    'avaliador',
    'perito',
    'revisor',
    'colaborador',
    'consulta'
  )),
  token_hash text NOT NULL UNIQUE,
  status text NOT NULL DEFAULT 'pendente' CHECK (status IN ('pendente', 'aceito', 'revogado', 'expirado')),
  invited_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  accepted_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  expires_at timestamptz NOT NULL,
  accepted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_org_invitations_org_email ON public.organization_invitations(organization_id, lower(email));

CREATE TABLE IF NOT EXISTS public.permissions (
  code text PRIMARY KEY,
  category text NOT NULL,
  description text NOT NULL
);

CREATE TABLE IF NOT EXISTS public.role_permissions (
  role text NOT NULL CHECK (role IN (
    'owner',
    'admin',
    'gestor',
    'profissional',
    'avaliador',
    'perito',
    'revisor',
    'colaborador',
    'consulta'
  )),
  permission_code text NOT NULL REFERENCES public.permissions(code) ON DELETE CASCADE,
  PRIMARY KEY (role, permission_code)
);

-- ============================================================================
-- 2. CORE ENGINEERING & VALUATION ENTITIES
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.professionals (
  id text PRIMARY KEY,
  organization_id text NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(btrim(name)) >= 2),
  formation text NOT NULL DEFAULT '',
  council_type text NOT NULL CHECK (council_type IN ('CREA', 'CAU', 'OUTRO')),
  registration_number text NOT NULL DEFAULT '',
  email text,
  phone text,
  default_art_rrt text,
  specialties text[] NOT NULL DEFAULT '{}',
  linked_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  deleted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_professionals_org ON public.professionals(organization_id) WHERE deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS public.clients (
  id text PRIMARY KEY,
  organization_id text NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  type text NOT NULL CHECK (type IN ('PF', 'PJ')),
  name text NOT NULL CHECK (char_length(btrim(name)) >= 2),
  document text,
  email text,
  phone text,
  address text,
  city text,
  state text,
  notes text,
  is_demo boolean NOT NULL DEFAULT false,
  created_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  deleted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_clients_org ON public.clients(organization_id, created_at DESC) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_clients_org_demo ON public.clients(organization_id, is_demo);

CREATE TABLE IF NOT EXISTS public.properties (
  id text PRIMARY KEY,
  organization_id text NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  client_id text REFERENCES public.clients(id) ON DELETE SET NULL,
  code text,
  title text NOT NULL CHECK (char_length(btrim(title)) >= 2),
  category text NOT NULL CHECK (category IN ('urbano', 'rural')),
  property_type text NOT NULL,
  purpose text,
  default_modality text CHECK (default_modality IS NULL OR default_modality IN (
    'avaliacao_urbana', 'avaliacao_rural', 'vistoria_constatacao',
    'vistoria_conformidade', 'vistoria_causalidade', 'exame_tecnico', 'pericia'
  )),
  requester_name text,
  address text,
  street text,
  street_number text,
  complement text,
  location_reference text,
  normalized_address text,
  neighborhood text,
  city text NOT NULL DEFAULT '',
  state text NOT NULL DEFAULT '',
  ibge_code text,
  zip_code text,
  latitude double precision,
  longitude double precision,
  geocode_source text,
  geocode_precision text CHECK (geocode_precision IS NULL OR geocode_precision IN (
    'exata', 'logradouro', 'bairro', 'municipio', 'manual', 'nenhuma'
  )),
  geocoded_at timestamptz,
  matricula text,
  cartorio text,
  inscricao_imobiliaria text,
  owner_name text,
  land_area numeric(14,2),
  built_area numeric(14,2),
  private_area numeric(14,2),
  useful_area numeric(14,2),
  rural_area_ha numeric(14,4),
  topography text,
  constructive_standard text,
  structural_system text,
  roof_type text,
  facade_material text,
  window_frames text,
  finishes text,
  installations text,
  apparent_age integer,
  conservation_state text,
  bedrooms integer,
  bathrooms integer,
  parking_spaces integer,
  floors integer,
  infrastructure text,
  surroundings text,
  region_characteristics text,
  field_verification jsonb NOT NULL DEFAULT '{}'::jsonb,
  notes text,
  cover_photo_url text,
  onboarding_completed boolean NOT NULL DEFAULT false,
  onboarding_step integer DEFAULT 1,
  market_research_status text CHECK (market_research_status IS NULL OR market_research_status IN (
    'aguardando_pesquisa', 'pesquisando', 'parcial', 'concluida',
    'sem_referencias', 'falha_temporaria', 'desatualizada'
  )),
  market_research_last_run_at timestamptz,
  market_research_last_run_id text,
  market_research_fingerprint text,
  market_research_count integer NOT NULL DEFAULT 0,
  market_research_error text,
  market_research_coverage_note text,
  dossier_last_version integer NOT NULL DEFAULT 0,
  is_demo boolean NOT NULL DEFAULT false,
  created_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  deleted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_properties_org ON public.properties(organization_id, created_at DESC) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_properties_client ON public.properties(client_id) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_properties_location ON public.properties(organization_id, state, city);

CREATE TABLE IF NOT EXISTS public.report_templates (
  id text PRIMARY KEY,
  organization_id text NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  code text NOT NULL,
  name text NOT NULL,
  modality text NOT NULL CHECK (modality IN (
    'avaliacao_urbana', 'avaliacao_rural', 'vistoria_constatacao',
    'vistoria_conformidade', 'vistoria_causalidade', 'exame_tecnico', 'pericia'
  )),
  version text NOT NULL DEFAULT '1.0',
  normative_edition text,
  normative_codes text[] NOT NULL DEFAULT '{}',
  description text,
  sections jsonb NOT NULL DEFAULT '[]'::jsonb,
  source_type text NOT NULL CHECK (source_type IN ('nativo', 'personalizado_upload')),
  is_active boolean NOT NULL DEFAULT true,
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_report_templates_org ON public.report_templates(organization_id, modality);

CREATE TABLE IF NOT EXISTS public.jobs (
  id text PRIMARY KEY,
  organization_id text NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  code text,
  title text NOT NULL CHECK (char_length(btrim(title)) >= 2),
  modality text NOT NULL CHECK (modality IN (
    'avaliacao_urbana', 'avaliacao_rural', 'vistoria_constatacao',
    'vistoria_conformidade', 'vistoria_causalidade', 'exame_tecnico', 'pericia'
  )),
  status text NOT NULL DEFAULT 'planejamento' CHECK (status IN (
    'planejamento', 'campo', 'analise', 'revisao', 'aprovado', 'emitido', 'retificado'
  )),
  client_id text REFERENCES public.clients(id) ON DELETE SET NULL,
  property_id text REFERENCES public.properties(id) ON DELETE SET NULL,
  responsible_prof_id text REFERENCES public.professionals(id) ON DELETE SET NULL,
  reviewer_name text,
  purpose text,
  objective text,
  market_info text,
  restrictions text,
  reference_date date,
  due_date date,
  art_rrt_number text,
  template_id text,
  template_version text,
  normative_edition text,
  valuation_method text CHECK (valuation_method IS NULL OR valuation_method IN (
    'comparativo_direto', 'evolutivo', 'involutivo', 'capitalizacao_renda'
  )),
  notes text,
  estimated_value numeric(16,2),
  is_demo boolean NOT NULL DEFAULT false,
  created_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  deleted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_jobs_org ON public.jobs(organization_id, created_at DESC) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_jobs_property ON public.jobs(property_id) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_jobs_client ON public.jobs(client_id) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_jobs_status ON public.jobs(organization_id, status) WHERE deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS public.job_assignments (
  id text PRIMARY KEY DEFAULT ('jas_' || replace(gen_random_uuid()::text, '-', '')),
  organization_id text NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  job_id text NOT NULL REFERENCES public.jobs(id) ON DELETE CASCADE,
  user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE,
  professional_id text REFERENCES public.professionals(id) ON DELETE SET NULL,
  assignment_role text NOT NULL CHECK (assignment_role IN ('responsavel', 'avaliador', 'perito', 'revisor', 'colaborador')),
  assigned_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (job_id, user_id, assignment_role)
);

CREATE INDEX IF NOT EXISTS idx_job_assignments_org_user ON public.job_assignments(organization_id, user_id);
CREATE INDEX IF NOT EXISTS idx_job_assignments_job ON public.job_assignments(job_id);

-- ============================================================================
-- 3. APPRAISALS, MARKET RESEARCH & CALCULATIONS
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.appraisals (
  id text PRIMARY KEY DEFAULT ('apr_' || replace(gen_random_uuid()::text, '-', '')),
  organization_id text NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  job_id text NOT NULL REFERENCES public.jobs(id) ON DELETE CASCADE,
  property_id text REFERENCES public.properties(id) ON DELETE SET NULL,
  method text NOT NULL CHECK (method IN (
    'comparativo_direto', 'evolutivo', 'involutivo', 'capitalizacao_renda'
  )),
  estimated_value numeric(16,2),
  estimated_unit_value numeric(14,2),
  min_interval_80 numeric(16,2),
  max_interval_80 numeric(16,2),
  framing_grade text,
  precision_grade text,
  status text NOT NULL DEFAULT 'rascunho' CHECK (status IN ('rascunho', 'em_revisao', 'aprovado', 'emitido', 'retificado')),
  summary text,
  parameters jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_appraisals_org_job ON public.appraisals(organization_id, job_id);

CREATE TABLE IF NOT EXISTS public.market_samples (
  id text PRIMARY KEY,
  organization_id text NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  job_id text NOT NULL REFERENCES public.jobs(id) ON DELETE CASCADE,
  code text NOT NULL,
  source text NOT NULL,
  collection_date date,
  address text,
  latitude double precision,
  longitude double precision,
  transaction_type text CHECK (transaction_type IS NULL OR transaction_type IN ('oferta', 'transacao')),
  total_price numeric(16,2) NOT NULL DEFAULT 0,
  area numeric(14,4) NOT NULL DEFAULT 0,
  unit_price numeric(16,2),
  standard text,
  conservation text,
  location_index numeric(10,4),
  age_years integer,
  factor_offer numeric(10,4),
  factor_location numeric(10,4),
  factor_conservation numeric(10,4),
  factor_area numeric(10,4),
  homogenized_unit_price numeric(16,2),
  notes text,
  excluded boolean NOT NULL DEFAULT false,
  exclusion_reason text,
  external_id text,
  listing_url text,
  published_at text,
  collected_at text,
  search_id text,
  provider_id text,
  property_category text CHECK (property_category IS NULL OR property_category IN ('urbano', 'rural')),
  property_type text,
  neighborhood text,
  city text,
  state text,
  bedrooms integer,
  bathrooms integer,
  parking_spaces integer,
  distance_km numeric(10,3),
  comparability_score numeric(6,2),
  update_history jsonb NOT NULL DEFAULT '[]'::jsonb,
  is_demo boolean NOT NULL DEFAULT false,
  created_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_market_samples_org_job ON public.market_samples(organization_id, job_id);

CREATE TABLE IF NOT EXISTS public.market_searches (
  id text PRIMARY KEY,
  organization_id text NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  job_id text NOT NULL REFERENCES public.jobs(id) ON DELETE CASCADE,
  property_id text REFERENCES public.properties(id) ON DELETE SET NULL,
  executed_at_iso timestamptz NOT NULL DEFAULT now(),
  criteria jsonb NOT NULL DEFAULT '{}'::jsonb,
  adjustments_applied text[] NOT NULL DEFAULT '{}',
  providers_queried jsonb NOT NULL DEFAULT '[]'::jsonb,
  counts jsonb NOT NULL DEFAULT '{}'::jsonb,
  warnings text[] NOT NULL DEFAULT '{}',
  lifecycle_status text,
  coverage_note text,
  property_fingerprint text,
  created_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_market_searches_job ON public.market_searches(job_id, executed_at_iso DESC);

CREATE TABLE IF NOT EXISTS public.market_candidates (
  id text PRIMARY KEY,
  organization_id text NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  job_id text NOT NULL REFERENCES public.jobs(id) ON DELETE CASCADE,
  search_id text NOT NULL,
  provider_id text NOT NULL,
  source_name text NOT NULL,
  external_id text,
  canonical_url text,
  listing_url text,
  title text,
  description text,
  property_category text,
  property_type text,
  transaction_type text NOT NULL DEFAULT 'oferta',
  data_nature text,
  usage_terms text,
  confidence_level text,
  limitations text,
  total_price numeric(16,2),
  area numeric(14,4),
  unit_price numeric(16,2),
  address text,
  neighborhood text,
  city text,
  state text,
  latitude double precision,
  longitude double precision,
  distance_km numeric(10,3),
  bedrooms integer,
  bathrooms integer,
  parking_spaces integer,
  age_years integer,
  standard text,
  conservation text,
  published_at text,
  collected_at text,
  images jsonb NOT NULL DEFAULT '[]'::jsonb,
  comparability_score numeric(6,2),
  validation_issues text[] NOT NULL DEFAULT '{}',
  duplicate_group_id text,
  is_duplicate boolean NOT NULL DEFAULT false,
  review_status text NOT NULL DEFAULT 'pendente' CHECK (review_status IN (
    'pendente', 'incorporado', 'descartado', 'duplicado', 'incompleto'
  )),
  exclusion_reason text,
  incorporated_sample_id text,
  is_demo boolean NOT NULL DEFAULT false,
  created_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_market_candidates_job ON public.market_candidates(job_id, comparability_score DESC NULLS LAST);

CREATE TABLE IF NOT EXISTS public.property_research_runs (
  id text PRIMARY KEY,
  organization_id text NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  property_id text NOT NULL REFERENCES public.properties(id) ON DELETE CASCADE,
  status text NOT NULL,
  trigger_reason text NOT NULL,
  property_fingerprint text,
  started_at_iso timestamptz NOT NULL DEFAULT now(),
  finished_at_iso timestamptz,
  criteria jsonb NOT NULL DEFAULT '{}'::jsonb,
  adjustments_applied text[] NOT NULL DEFAULT '{}',
  providers_queried jsonb NOT NULL DEFAULT '[]'::jsonb,
  counts jsonb NOT NULL DEFAULT '{}'::jsonb,
  warnings text[] NOT NULL DEFAULT '{}',
  coverage_note text,
  error_message text,
  attempt_number integer NOT NULL DEFAULT 1,
  created_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_prop_research_runs_prop ON public.property_research_runs(property_id, started_at_iso DESC);

CREATE TABLE IF NOT EXISTS public.property_research_candidates (
  id text PRIMARY KEY,
  organization_id text NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  property_id text NOT NULL REFERENCES public.properties(id) ON DELETE CASCADE,
  search_id text NOT NULL,
  provider_id text NOT NULL,
  source_name text NOT NULL,
  external_id text,
  canonical_url text,
  listing_url text,
  title text,
  description text,
  property_category text,
  property_type text,
  transaction_type text NOT NULL DEFAULT 'oferta',
  data_nature text,
  usage_terms text,
  confidence_level text,
  limitations text,
  total_price numeric(16,2),
  area numeric(14,4),
  unit_price numeric(16,2),
  address text,
  neighborhood text,
  city text,
  state text,
  latitude double precision,
  longitude double precision,
  distance_km numeric(10,3),
  bedrooms integer,
  bathrooms integer,
  parking_spaces integer,
  age_years integer,
  standard text,
  conservation text,
  published_at text,
  collected_at text,
  images jsonb NOT NULL DEFAULT '[]'::jsonb,
  comparability_score numeric(6,2),
  validation_issues text[] NOT NULL DEFAULT '{}',
  duplicate_group_id text,
  is_duplicate boolean NOT NULL DEFAULT false,
  review_status text NOT NULL DEFAULT 'pendente' CHECK (review_status IN (
    'pendente', 'incorporado', 'descartado', 'duplicado', 'incompleto'
  )),
  exclusion_reason text,
  incorporated_sample_id text,
  is_demo boolean NOT NULL DEFAULT false,
  created_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_prop_research_cand_prop ON public.property_research_candidates(property_id, comparability_score DESC NULLS LAST);

CREATE TABLE IF NOT EXISTS public.calculations (
  id text PRIMARY KEY,
  organization_id text NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  job_id text NOT NULL REFERENCES public.jobs(id) ON DELETE CASCADE,
  version_number integer NOT NULL,
  method text NOT NULL CHECK (method IN (
    'comparativo_direto', 'evolutivo', 'involutivo', 'capitalizacao_renda'
  )),
  model_name text NOT NULL,
  summary text,
  estimated_value numeric(16,2),
  estimated_unit_value numeric(16,2),
  min_interval_80 numeric(16,2),
  max_interval_80 numeric(16,2),
  r_squared double precision,
  adjusted_r_squared double precision,
  f_statistic double precision,
  std_error double precision,
  framing_grade text,
  precision_grade text,
  parameters jsonb NOT NULL DEFAULT '{}'::jsonb,
  results jsonb NOT NULL DEFAULT '{}'::jsonb,
  warnings text[] NOT NULL DEFAULT '{}',
  created_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_calculations_job ON public.calculations(job_id, version_number DESC);

-- ============================================================================
-- 4. INSPECTIONS, FINDINGS & PHOTOS
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.inspections (
  id text PRIMARY KEY,
  organization_id text NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  job_id text NOT NULL REFERENCES public.jobs(id) ON DELETE CASCADE,
  title text NOT NULL,
  inspection_date date,
  weather text,
  participants text,
  environments text[] NOT NULL DEFAULT '{}',
  checklist jsonb NOT NULL DEFAULT '[]'::jsonb,
  measurements text,
  general_notes text,
  sync_version integer NOT NULL DEFAULT 1,
  updated_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_inspections_job ON public.inspections(job_id);

CREATE TABLE IF NOT EXISTS public.inspection_findings (
  id text PRIMARY KEY,
  organization_id text NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  job_id text NOT NULL REFERENCES public.jobs(id) ON DELETE CASCADE,
  number integer,
  room text NOT NULL,
  element text NOT NULL,
  category text NOT NULL,
  severity text NOT NULL CHECK (severity IN ('baixa', 'media', 'alta', 'critica')),
  statement_type text NOT NULL CHECK (statement_type IN ('constatacao', 'hipotese')),
  description text NOT NULL,
  technical_note text,
  recommendation text,
  measurements text,
  photo_ids text[] NOT NULL DEFAULT '{}',
  sync_version integer NOT NULL DEFAULT 1,
  created_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_findings_job ON public.inspection_findings(job_id, number);

CREATE TABLE IF NOT EXISTS public.job_photos (
  id text PRIMARY KEY,
  organization_id text NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  job_id text NOT NULL REFERENCES public.jobs(id) ON DELETE CASCADE,
  finding_id text REFERENCES public.inspection_findings(id) ON DELETE SET NULL,
  number integer,
  room text NOT NULL,
  caption text NOT NULL,
  taken_date date,
  storage_bucket text NOT NULL DEFAULT 'property-images',
  storage_path text,
  storage_backend text NOT NULL DEFAULT 'supabase_storage' CHECK (storage_backend IN ('supabase_storage', 'indexeddb_local', 'metadata_only')),
  original_file_name text,
  mime_type text,
  file_size_bytes bigint,
  sha256 text,
  created_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_job_photos_job ON public.job_photos(job_id, number);

-- ============================================================================
-- 5. DOCUMENTS, EVIDENCE, HISTORY & DOSSIER SNAPSHOTS
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.documents (
  id text PRIMARY KEY,
  organization_id text NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  property_id text NOT NULL REFERENCES public.properties(id) ON DELETE CASCADE,
  job_id text REFERENCES public.jobs(id) ON DELETE SET NULL,
  report_id text,
  name text NOT NULL CHECK (char_length(btrim(name)) >= 1 AND char_length(name) <= 200),
  category text NOT NULL CHECK (category IN (
    'matricula_registro', 'certidao', 'escritura', 'planta',
    'projeto_arquitetonico', 'projeto_complementar', 'alvara_licenca',
    'habite_se', 'documento_municipal', 'documento_ambiental',
    'vistoria', 'avaliacao', 'pericia', 'laudo_parecer', 'memoria_calculo', 'outro'
  )),
  issue_date date,
  included_date date,
  source_origin text,
  notes text,
  conference_status text NOT NULL DEFAULT 'pendente' CHECK (conference_status IN (
    'conferido', 'pendente', 'inconsistente', 'rascunho', 'emitido', 'retificado'
  )),
  original_file_name text,
  mime_type text,
  file_size_bytes bigint,
  sha256 text,
  storage_backend text NOT NULL DEFAULT 'metadata_only' CHECK (storage_backend IN ('supabase_storage', 'indexeddb_local', 'metadata_only')),
  storage_bucket text DEFAULT 'documents',
  storage_path text,
  version_number integer DEFAULT 1,
  previous_doc_id text REFERENCES public.documents(id) ON DELETE SET NULL,
  statement_nature text,
  is_demo boolean NOT NULL DEFAULT false,
  created_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  created_by_name text,
  deleted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_documents_org_prop ON public.documents(organization_id, property_id, created_at DESC) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_documents_job ON public.documents(job_id) WHERE deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS public.property_evidence (
  id text PRIMARY KEY,
  organization_id text NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  property_id text NOT NULL REFERENCES public.properties(id) ON DELETE CASCADE,
  job_id text REFERENCES public.jobs(id) ON DELETE SET NULL,
  finding_id text REFERENCES public.inspection_findings(id) ON DELETE SET NULL,
  title text NOT NULL CHECK (char_length(btrim(title)) >= 1 AND char_length(title) <= 200),
  kind text NOT NULL CHECK (kind IN ('fotografia', 'video', 'medicao', 'documento_campo', 'registro_vistoria', 'outro')),
  description text,
  origin text,
  recorded_date date,
  statement_nature text NOT NULL,
  original_file_name text,
  mime_type text,
  file_size_bytes bigint,
  sha256 text,
  storage_backend text NOT NULL DEFAULT 'metadata_only' CHECK (storage_backend IN ('supabase_storage', 'indexeddb_local', 'metadata_only')),
  storage_bucket text DEFAULT 'property-images',
  storage_path text,
  is_demo boolean NOT NULL DEFAULT false,
  created_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  created_by_name text,
  deleted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_property_evidence_org_prop ON public.property_evidence(organization_id, property_id, created_at DESC) WHERE deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS public.property_history_events (
  id text PRIMARY KEY,
  organization_id text NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  property_id text NOT NULL REFERENCES public.properties(id) ON DELETE CASCADE,
  job_id text REFERENCES public.jobs(id) ON DELETE SET NULL,
  event_type text NOT NULL,
  title text NOT NULL,
  summary text NOT NULL,
  entity_type text,
  entity_id text,
  actor_uid uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  actor_name text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_property_history_prop ON public.property_history_events(property_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.dossier_snapshots (
  id text PRIMARY KEY,
  organization_id text NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  property_id text NOT NULL REFERENCES public.properties(id) ON DELETE CASCADE,
  version_number integer NOT NULL,
  title text NOT NULL,
  reason text,
  export_type text NOT NULL CHECK (export_type IN ('zip', 'pdf_consolidado', 'documento_independente')),
  selected_document_ids text[] NOT NULL DEFAULT '{}',
  selected_evidence_ids text[] NOT NULL DEFAULT '{}',
  selected_job_ids text[] NOT NULL DEFAULT '{}',
  item_count integer NOT NULL DEFAULT 0,
  created_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  created_by_name text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (property_id, version_number)
);

CREATE INDEX IF NOT EXISTS idx_dossier_snapshots_prop ON public.dossier_snapshots(property_id, version_number DESC);

-- ============================================================================
-- 6. REPORTS, IMMUTABLE VERSIONS & REPORT FILES
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.reports (
  id text PRIMARY KEY,
  organization_id text NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  job_id text NOT NULL REFERENCES public.jobs(id) ON DELETE CASCADE,
  title text NOT NULL,
  template_id text NOT NULL,
  template_version text NOT NULL DEFAULT '1.0',
  normative_edition text,
  status text NOT NULL DEFAULT 'rascunho' CHECK (status IN ('rascunho', 'em_revisao', 'aprovado', 'emitido', 'retificado')),
  active_version integer NOT NULL DEFAULT 1,
  locked boolean NOT NULL DEFAULT false,
  sections jsonb NOT NULL DEFAULT '[]'::jsonb,
  responsible_name text,
  responsible_council text,
  art_rrt_number text,
  reviewer_name text,
  executive_summary text,
  conclusions text,
  created_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_reports_org_job ON public.reports(organization_id, job_id);

CREATE TABLE IF NOT EXISTS public.report_versions (
  id text PRIMARY KEY,
  organization_id text NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  job_id text NOT NULL REFERENCES public.jobs(id) ON DELETE CASCADE,
  report_id text NOT NULL REFERENCES public.reports(id) ON DELETE CASCADE,
  version_number integer NOT NULL,
  status text NOT NULL CHECK (status IN ('emitido', 'retificado')),
  snapshot_reason text,
  template_id text,
  template_version text,
  normative_edition text,
  content_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  issued_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (report_id, version_number)
);

CREATE INDEX IF NOT EXISTS idx_report_versions_report ON public.report_versions(report_id, version_number DESC);

CREATE TABLE IF NOT EXISTS public.report_files (
  id text PRIMARY KEY DEFAULT ('rfl_' || replace(gen_random_uuid()::text, '-', '')),
  organization_id text NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  report_id text NOT NULL REFERENCES public.reports(id) ON DELETE CASCADE,
  report_version integer NOT NULL DEFAULT 1,
  file_name text NOT NULL,
  format text NOT NULL CHECK (format IN ('pdf', 'zip', 'docx', 'json')),
  storage_bucket text NOT NULL DEFAULT 'reports',
  storage_path text NOT NULL,
  mime_type text NOT NULL,
  file_size_bytes bigint,
  sha256 text,
  created_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_report_files_report ON public.report_files(report_id, report_version DESC);

-- ============================================================================
-- 7. MULTI-AGENT SYSTEM, WORKSPACE DOCS & CONVERSATIONS
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.agent_departments (
  id text PRIMARY KEY,
  code text NOT NULL,
  name text NOT NULL,
  lead_agent_id text NOT NULL,
  description text NOT NULL DEFAULT '',
  mission text NOT NULL DEFAULT '',
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.agents (
  id text PRIMARY KEY,
  organization_id text NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  name text NOT NULL,
  role_title text NOT NULL,
  short_bio text,
  avatar_url text,
  department_id text NOT NULL,
  reports_to text NOT NULL,
  mission text NOT NULL DEFAULT '',
  specialties text[] NOT NULL DEFAULT '{}',
  instructions text NOT NULL DEFAULT '',
  authorized_tools text[] NOT NULL DEFAULT '{}',
  access_level text NOT NULL CHECK (access_level IN ('human_authority', 'executive', 'lead', 'specialist', 'auditor')),
  success_criteria text[] NOT NULL DEFAULT '{}',
  limitations text[] NOT NULL DEFAULT '{}',
  version text NOT NULL DEFAULT '1.0.0',
  status text NOT NULL DEFAULT 'available' CHECK (status IN ('available', 'hired', 'disabled')),
  is_core boolean NOT NULL DEFAULT false,
  can_delegate_to text[] NOT NULL DEFAULT '{}',
  can_audit boolean NOT NULL DEFAULT false,
  tasks_completed integer NOT NULL DEFAULT 0,
  tasks_failed integer NOT NULL DEFAULT 0,
  avg_duration_ms integer,
  last_active_at timestamptz,
  hired_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  hired_at timestamptz,
  disabled_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  disabled_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id, id)
);

-- Allow same agent slug across multiple organizations
ALTER TABLE public.agents DROP CONSTRAINT IF EXISTS agents_pkey;
ALTER TABLE public.agents ADD PRIMARY KEY (organization_id, id);

CREATE TABLE IF NOT EXISTS public.agent_assignments (
  id text PRIMARY KEY DEFAULT ('aas_' || replace(gen_random_uuid()::text, '-', '')),
  organization_id text NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  agent_id text NOT NULL,
  job_id text REFERENCES public.jobs(id) ON DELETE CASCADE,
  property_id text REFERENCES public.properties(id) ON DELETE CASCADE,
  assigned_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  status text NOT NULL DEFAULT 'ativo' CHECK (status IN ('ativo', 'concluido', 'removido')),
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (organization_id, agent_id) REFERENCES public.agents(organization_id, id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_agent_assignments_org ON public.agent_assignments(organization_id, agent_id);

CREATE TABLE IF NOT EXISTS public.agent_workspace_documents (
  document_id text NOT NULL,
  organization_id text NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  agent_id text,
  scope text NOT NULL CHECK (scope IN ('individual', 'shared', 'legacy')),
  file_name text NOT NULL,
  content text NOT NULL,
  original_path text NOT NULL DEFAULT '',
  version integer NOT NULL DEFAULT 1,
  sha256 text NOT NULL,
  is_legacy boolean NOT NULL DEFAULT false,
  migrated_at timestamptz,
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  change_note text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (organization_id, document_id)
);

CREATE INDEX IF NOT EXISTS idx_agent_ws_docs_org_agent ON public.agent_workspace_documents(organization_id, scope, agent_id);

CREATE TABLE IF NOT EXISTS public.agent_document_versions (
  version_id text PRIMARY KEY,
  organization_id text NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  document_id text NOT NULL,
  version integer NOT NULL,
  content text NOT NULL,
  sha256 text NOT NULL,
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  change_note text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id, document_id, version)
);

CREATE TABLE IF NOT EXISTS public.agent_projects (
  project_id text PRIMARY KEY,
  organization_id text NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  property_id text REFERENCES public.properties(id) ON DELETE SET NULL,
  job_id text REFERENCES public.jobs(id) ON DELETE SET NULL,
  title text NOT NULL,
  goal text NOT NULL,
  workflow_type text NOT NULL CHECK (workflow_type IN (
    'full_valuation', 'market_research', 'calculation_review',
    'document_check', 'report_audit', 'pending_explanation'
  )),
  requested_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  requested_by_name text,
  chief_of_staff_id text NOT NULL,
  director_id text NOT NULL,
  status text NOT NULL DEFAULT 'running' CHECK (status IN (
    'planning', 'running', 'waiting_approval', 'completed', 'failed', 'cancelled'
  )),
  planner_mode text NOT NULL CHECK (planner_mode IN ('nvidia_nim', 'deterministic_workflow')),
  summary text,
  pending_items text[] NOT NULL DEFAULT '{}',
  completed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_agent_projects_org ON public.agent_projects(organization_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.agent_tasks (
  task_id text PRIMARY KEY,
  organization_id text NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  project_id text NOT NULL REFERENCES public.agent_projects(project_id) ON DELETE CASCADE,
  property_id text REFERENCES public.properties(id) ON DELETE SET NULL,
  parent_task_id text,
  agent_id text NOT NULL,
  created_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  title text NOT NULL,
  description text NOT NULL DEFAULT '',
  priority text NOT NULL DEFAULT 'media' CHECK (priority IN ('baixa', 'media', 'alta', 'critica')),
  status text NOT NULL DEFAULT 'queued' CHECK (status IN (
    'queued', 'assigned', 'running', 'waiting_dependency', 'waiting_approval',
    'completed', 'failed', 'cancelled', 'retrying'
  )),
  input jsonb NOT NULL DEFAULT '{}'::jsonb,
  output jsonb,
  dependencies text[] NOT NULL DEFAULT '{}',
  deadline timestamptz,
  attempts integer NOT NULL DEFAULT 0,
  max_attempts integer NOT NULL DEFAULT 3,
  lease_owner text,
  lease_expires_at timestamptz,
  heartbeat_at timestamptz,
  idempotency_key text NOT NULL,
  error jsonb,
  approval_required boolean NOT NULL DEFAULT false,
  approval_status text NOT NULL DEFAULT 'not_required' CHECK (approval_status IN ('not_required', 'pending', 'approved', 'rejected')),
  approval_action_type text,
  tools_planned text[] NOT NULL DEFAULT '{}',
  tools_used text[] NOT NULL DEFAULT '{}',
  sources text[] NOT NULL DEFAULT '{}',
  model_version text,
  prompt_version text,
  data_classification text,
  produced_by_agent_id text,
  audit_verified_by_agent_id text,
  limitations text[] NOT NULL DEFAULT '{}',
  started_at_iso timestamptz,
  completed_at_iso timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_agent_tasks_org_project ON public.agent_tasks(organization_id, project_id);
CREATE INDEX IF NOT EXISTS idx_agent_tasks_status ON public.agent_tasks(organization_id, status, updated_at DESC);

CREATE TABLE IF NOT EXISTS public.agent_task_events (
  event_id text PRIMARY KEY,
  organization_id text NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  project_id text NOT NULL,
  task_id text,
  agent_id text NOT NULL,
  actor_uid uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  event_type text NOT NULL,
  summary text NOT NULL,
  details jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_agent_task_events_org ON public.agent_task_events(organization_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.agent_approvals (
  approval_id text PRIMARY KEY,
  organization_id text NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  project_id text NOT NULL,
  task_id text,
  property_id text,
  action_type text NOT NULL CHECK (action_type IN (
    'official_premises', 'final_calculation', 'data_deletion',
    'report_emission', 'signature', 'external_sharing', 'hire_agent'
  )),
  title text NOT NULL,
  description text NOT NULL,
  requested_by_agent_id text NOT NULL,
  recommendation text,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  decided_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  decided_by_name text,
  decision_note text,
  decided_at_iso timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_agent_approvals_org ON public.agent_approvals(organization_id, status, created_at DESC);

CREATE TABLE IF NOT EXISTS public.agent_memories (
  memory_id text PRIMARY KEY,
  organization_id text NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  layer text NOT NULL CHECK (layer IN ('organizacional', 'projeto', 'imovel', 'avaliacao', 'agente', 'tarefa')),
  scope_id text NOT NULL,
  agent_id text,
  project_id text,
  property_id text,
  source_type text NOT NULL,
  source_id text NOT NULL,
  data_classification text NOT NULL,
  title text NOT NULL,
  content text NOT NULL,
  provenance text NOT NULL,
  created_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_agent_memories_org ON public.agent_memories(organization_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.agent_messages (
  message_id text PRIMARY KEY,
  organization_id text NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  project_id text,
  property_id text,
  from_type text NOT NULL CHECK (from_type IN ('human', 'agent', 'system')),
  from_id text NOT NULL,
  to_id text NOT NULL,
  channel text NOT NULL CHECK (channel IN ('chief_of_staff', 'agent_to_agent', 'audit', 'approval')),
  content text NOT NULL,
  linked_task_ids text[] NOT NULL DEFAULT '{}',
  model_version text,
  created_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_agent_messages_org ON public.agent_messages(organization_id, created_at ASC);

CREATE TABLE IF NOT EXISTS public.conversations (
  conversation_id text PRIMARY KEY,
  organization_id text NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  title text NOT NULL,
  context_type text NOT NULL CHECK (context_type IN ('general', 'property')),
  property_id text REFERENCES public.properties(id) ON DELETE SET NULL,
  property_title text,
  participant_agent_ids text[] NOT NULL DEFAULT '{}',
  created_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  created_by_name text,
  last_message_preview text,
  last_sender_name text,
  last_message_at_iso timestamptz NOT NULL DEFAULT now(),
  unread_count integer NOT NULL DEFAULT 0,
  archived boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_conversations_org ON public.conversations(organization_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS public.messages (
  message_id text PRIMARY KEY,
  conversation_id text NOT NULL REFERENCES public.conversations(conversation_id) ON DELETE CASCADE,
  organization_id text NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  property_id text,
  sender_type text NOT NULL CHECK (sender_type IN ('human', 'agent', 'system')),
  sender_id text NOT NULL,
  sender_name text NOT NULL,
  sender_role text,
  content text NOT NULL,
  mentioned_agent_ids text[] NOT NULL DEFAULT '{}',
  attachments jsonb NOT NULL DEFAULT '[]'::jsonb,
  linked_project_id text,
  status text NOT NULL DEFAULT 'sent' CHECK (status IN ('sent', 'processing', 'error')),
  error_message text,
  client_temp_id text,
  created_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_messages_conversation ON public.messages(conversation_id, created_at DESC);

-- ============================================================================
-- 8. NOTIFICATIONS, AUDIT, GOVERNANCE & SYSTEM TABLES
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.notifications (
  id text PRIMARY KEY DEFAULT ('ntf_' || replace(gen_random_uuid()::text, '-', '')),
  organization_id text REFERENCES public.organizations(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title text NOT NULL,
  body text NOT NULL,
  category text NOT NULL DEFAULT 'sistema' CHECK (category IN ('sistema', 'aprovacao', 'trabalho', 'laudo', 'convite', 'seguranca')),
  entity_type text,
  entity_id text,
  read_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_notifications_user_unread ON public.notifications(user_id, created_at DESC) WHERE read_at IS NULL;

CREATE TABLE IF NOT EXISTS public.audit_logs (
  id text PRIMARY KEY,
  organization_id text NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  actor_uid uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  actor_email text,
  action text NOT NULL,
  entity_type text NOT NULL,
  entity_id text NOT NULL,
  summary text NOT NULL,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_org ON public.audit_logs(organization_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.system_settings (
  key text PRIMARY KEY,
  value jsonb NOT NULL DEFAULT '{}'::jsonb,
  description text,
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.reconciliation_queue (
  id text PRIMARY KEY,
  organization_id text NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  entity_type text NOT NULL CHECK (entity_type IN ('property_document', 'property_evidence')),
  entity_id text NOT NULL,
  property_id text,
  storage_backend text NOT NULL CHECK (storage_backend IN ('supabase_storage', 'indexeddb_local')),
  storage_path text NOT NULL,
  error_message text NOT NULL,
  status text NOT NULL DEFAULT 'pendente' CHECK (status IN ('pendente', 'resolvido')),
  created_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz
);

CREATE INDEX IF NOT EXISTS idx_reconciliation_org ON public.reconciliation_queue(organization_id, status);

CREATE TABLE IF NOT EXISTS public.ai_execution_logs (
  id text PRIMARY KEY,
  organization_id text NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  job_id text,
  property_id text,
  task text NOT NULL,
  status text NOT NULL CHECK (status IN ('success', 'insufficient_evidence', 'all_models_failed')),
  selected_provider_id text,
  selected_model text,
  used_fallback boolean NOT NULL DEFAULT false,
  attempts jsonb NOT NULL DEFAULT '[]'::jsonb,
  evidence_count integer NOT NULL DEFAULT 0,
  evidence_ids text[] NOT NULL DEFAULT '{}',
  validation_issues text[] NOT NULL DEFAULT '{}',
  rag_mode text,
  actor_uid uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_ai_exec_logs_org ON public.ai_execution_logs(organization_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.valuation_evidence_links (
  id text PRIMARY KEY,
  organization_id text NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  job_id text NOT NULL REFERENCES public.jobs(id) ON DELETE CASCADE,
  property_id text,
  report_id text,
  report_version integer,
  search_id text,
  evidence_type text NOT NULL CHECK (evidence_type IN (
    'sample', 'research_candidate', 'property_document', 'property_evidence', 'calculation'
  )),
  evidence_id text NOT NULL,
  source_name text NOT NULL,
  data_nature text,
  snapshot_summary text NOT NULL,
  source_url text,
  collected_at_iso text,
  created_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_val_evidence_job ON public.valuation_evidence_links(job_id);

CREATE TABLE IF NOT EXISTS public.tutorial_progress (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  organization_id text NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  completed_ids text[] NOT NULL DEFAULT '{}',
  last_tutorial_id text,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, organization_id)
);

CREATE TABLE IF NOT EXISTS public.image_catalog (
  id text PRIMARY KEY,
  title text NOT NULL,
  category text NOT NULL,
  subcategory text NOT NULL,
  description text NOT NULL DEFAULT '',
  property_type text NOT NULL DEFAULT '',
  environment text NOT NULL DEFAULT '',
  construction_element text NOT NULL DEFAULT '',
  condition text NOT NULL DEFAULT '',
  tags text[] NOT NULL DEFAULT '{}',
  storage_path text NOT NULL,
  thumbnail_path text NOT NULL,
  mime_type text NOT NULL DEFAULT 'image/svg+xml',
  width integer NOT NULL DEFAULT 800,
  height integer NOT NULL DEFAULT 600,
  source text NOT NULL DEFAULT '',
  license text NOT NULL DEFAULT '',
  is_demo boolean NOT NULL DEFAULT true,
  storage_ok boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Attach updated_at triggers
DO $$
DECLARE
  tbl text;
BEGIN
  FOR tbl IN
    SELECT unnest(ARRAY[
      'organizations',
      'user_profiles',
      'organization_members',
      'organization_invitations',
      'professionals',
      'clients',
      'properties',
      'report_templates',
      'jobs',
      'appraisals',
      'market_samples',
      'market_candidates',
      'property_research_runs',
      'property_research_candidates',
      'inspections',
      'inspection_findings',
      'documents',
      'reports',
      'agent_departments',
      'agents',
      'agent_workspace_documents',
      'agent_projects',
      'agent_tasks',
      'agent_approvals',
      'conversations',
      'system_settings',
      'tutorial_progress',
      'image_catalog'
    ])
  LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS trg_%I_updated_at ON public.%I;', tbl, tbl);
    EXECUTE format(
      'CREATE TRIGGER trg_%I_updated_at BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();',
      tbl,
      tbl
    );
  END LOOP;
END;
$$;
