ALTER TABLE public.market_samples
  ADD COLUMN IF NOT EXISTS source_candidate_id text,
  ADD COLUMN IF NOT EXISTS source_snapshot jsonb,
  ADD COLUMN IF NOT EXISTS images jsonb NOT NULL DEFAULT '[]'::jsonb;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'market_samples_images_array_check'
      AND conrelid = 'public.market_samples'::regclass
  ) THEN
    ALTER TABLE public.market_samples
      ADD CONSTRAINT market_samples_images_array_check
      CHECK (jsonb_typeof(images) = 'array');
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'market_samples_source_snapshot_object_check'
      AND conrelid = 'public.market_samples'::regclass
  ) THEN
    ALTER TABLE public.market_samples
      ADD CONSTRAINT market_samples_source_snapshot_object_check
      CHECK (source_snapshot IS NULL OR jsonb_typeof(source_snapshot) = 'object');
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS market_samples_source_candidate_unique
  ON public.market_samples (organization_id, job_id, source_candidate_id)
  WHERE source_candidate_id IS NOT NULL;

COMMENT ON COLUMN public.market_samples.images IS
  'URLs e metadados das imagens públicas da oferta original; não substitui fotografia técnica do imóvel.';
COMMENT ON COLUMN public.market_samples.source_snapshot IS
  'Snapshot estruturado da referência pública no momento da incorporação, preservado para rastreabilidade.';
COMMENT ON COLUMN public.market_samples.source_candidate_id IS
  'Identificador do candidato de pesquisa de mercado que originou esta amostra.';
