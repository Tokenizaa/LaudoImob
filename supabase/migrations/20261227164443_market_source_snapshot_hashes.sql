ALTER TABLE public.property_research_candidates
  ADD COLUMN IF NOT EXISTS snapshot_sha256 text;

ALTER TABLE public.market_samples
  ADD COLUMN IF NOT EXISTS snapshot_sha256 text;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'property_research_candidates_snapshot_sha256_check'
      AND conrelid = 'public.property_research_candidates'::regclass
  ) THEN
    ALTER TABLE public.property_research_candidates
      ADD CONSTRAINT property_research_candidates_snapshot_sha256_check
      CHECK (snapshot_sha256 IS NULL OR snapshot_sha256 ~ '^[0-9a-f]{64}$');
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'market_samples_snapshot_sha256_check'
      AND conrelid = 'public.market_samples'::regclass
  ) THEN
    ALTER TABLE public.market_samples
      ADD CONSTRAINT market_samples_snapshot_sha256_check
      CHECK (snapshot_sha256 IS NULL OR snapshot_sha256 ~ '^[0-9a-f]{64}$');
  END IF;
END $$;
