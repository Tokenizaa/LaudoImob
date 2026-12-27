-- Deterministic report generation provenance and issued PDF catalog.
ALTER TABLE public.report_versions
  ADD COLUMN IF NOT EXISTS engine_version text,
  ADD COLUMN IF NOT EXISTS input_sha256 text,
  ADD COLUMN IF NOT EXISTS output_sha256 text,
  ADD COLUMN IF NOT EXISTS generation_metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS generated_at timestamptz;

ALTER TABLE public.report_files
  ADD COLUMN IF NOT EXISTS engine_version text,
  ADD COLUMN IF NOT EXISTS input_sha256 text,
  ADD COLUMN IF NOT EXISTS generation_metadata jsonb NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE public.report_files
  ADD CONSTRAINT report_files_sha256_format
  CHECK (sha256 IS NULL OR sha256 ~ '^[0-9a-f]{64}$');

CREATE INDEX IF NOT EXISTS idx_report_files_report_version
  ON public.report_files(organization_id, report_id, report_version);

CREATE INDEX IF NOT EXISTS idx_report_versions_input_sha256
  ON public.report_versions(organization_id, input_sha256)
  WHERE input_sha256 IS NOT NULL;
