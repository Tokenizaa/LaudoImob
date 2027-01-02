-- Phase 3.P: typed market area and append-only source evidence history.
ALTER TABLE public.property_research_candidates
  ADD COLUMN IF NOT EXISTS area_type text,
  ADD COLUMN IF NOT EXISTS source_snapshot jsonb;

ALTER TABLE public.market_samples
  ADD COLUMN IF NOT EXISTS area_type text;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'property_research_candidates_area_type_check'
      AND conrelid = 'public.property_research_candidates'::regclass
  ) THEN
    ALTER TABLE public.property_research_candidates
      ADD CONSTRAINT property_research_candidates_area_type_check
      CHECK (area_type IS NULL OR area_type IN ('privativa','util','construida','terreno','total','nao_identificada'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'property_research_candidates_source_snapshot_object_check'
      AND conrelid = 'public.property_research_candidates'::regclass
  ) THEN
    ALTER TABLE public.property_research_candidates
      ADD CONSTRAINT property_research_candidates_source_snapshot_object_check
      CHECK (source_snapshot IS NULL OR jsonb_typeof(source_snapshot) = 'object');
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'market_samples_area_type_check'
      AND conrelid = 'public.market_samples'::regclass
  ) THEN
    ALTER TABLE public.market_samples
      ADD CONSTRAINT market_samples_area_type_check
      CHECK (area_type IS NULL OR area_type IN ('privativa','util','construida','terreno','total','nao_identificada'));
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS property_research_candidates_id_org_property_unique
  ON public.property_research_candidates (id, organization_id, property_id);

CREATE TABLE IF NOT EXISTS public.property_research_candidate_observations (
  id text PRIMARY KEY DEFAULT ('prco_' || replace(gen_random_uuid()::text, '-', '')),
  organization_id text NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  property_id text NOT NULL REFERENCES public.properties(id) ON DELETE CASCADE,
  candidate_id text NOT NULL,
  search_id text NOT NULL,
  snapshot_sha256 text NOT NULL CHECK (snapshot_sha256 ~ '^[0-9a-f]{64}$'),
  source_snapshot jsonb NOT NULL CHECK (jsonb_typeof(source_snapshot) = 'object'),
  collected_at timestamptz NOT NULL DEFAULT now(),
  is_demo boolean NOT NULL DEFAULT false,
  created_by uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT property_research_candidate_observations_candidate_scope_fkey
    FOREIGN KEY (candidate_id, organization_id, property_id)
    REFERENCES public.property_research_candidates (id, organization_id, property_id)
    ON DELETE RESTRICT,
  CONSTRAINT property_research_candidate_observations_candidate_hash_unique
    UNIQUE (candidate_id, snapshot_sha256)
);

CREATE INDEX IF NOT EXISTS property_research_candidate_observations_property_collected_idx
  ON public.property_research_candidate_observations (organization_id, property_id, collected_at DESC);

ALTER TABLE public.property_research_candidate_observations ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT ON public.property_research_candidate_observations TO authenticated;

DROP POLICY IF EXISTS property_research_candidate_observations_select
  ON public.property_research_candidate_observations;
CREATE POLICY property_research_candidate_observations_select
  ON public.property_research_candidate_observations
  FOR SELECT TO authenticated
  USING (public.is_active_org_member(organization_id));

DROP POLICY IF EXISTS property_research_candidate_observations_insert
  ON public.property_research_candidate_observations;
CREATE POLICY property_research_candidate_observations_insert
  ON public.property_research_candidate_observations
  FOR INSERT TO authenticated
  WITH CHECK (public.has_org_permission(organization_id, 'properties.write'));

COMMENT ON COLUMN public.property_research_candidates.area_type IS
  'Natureza explícita da área extraída; nao_identificada impede incorporação até revisão profissional.';
COMMENT ON COLUMN public.property_research_candidates.source_snapshot IS
  'Última evidência estruturada extraída da fonte, sem presumir direito de armazenar HTML integral.';
COMMENT ON COLUMN public.market_samples.area_type IS
  'Natureza da área usada na amostra: privativa, útil, construída, terreno ou total.';
COMMENT ON TABLE public.property_research_candidate_observations IS
  'Histórico append-only de snapshots de evidência por candidato e coleta; sem políticas UPDATE/DELETE para authenticated.';
