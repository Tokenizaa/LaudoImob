ALTER TABLE public.report_templates
  ADD COLUMN IF NOT EXISTS source_reference text,
  ADD COLUMN IF NOT EXISTS source_institution text,
  ADD COLUMN IF NOT EXISTS source_sha256 text;

CREATE INDEX IF NOT EXISTS idx_report_templates_source_reference
  ON public.report_templates(organization_id, source_institution)
  WHERE source_reference IS NOT NULL;
