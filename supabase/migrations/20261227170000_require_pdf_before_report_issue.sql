-- An immutable report version cannot be committed without its final PDF already stored.
CREATE OR REPLACE FUNCTION public.require_report_pdf_before_issue()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM public.report_files rf
    WHERE rf.organization_id = NEW.organization_id
      AND rf.report_id = NEW.report_id
      AND rf.report_version = NEW.version_number
      AND rf.format = 'pdf'
      AND rf.storage_path IS NOT NULL
      AND rf.sha256 IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'A versão do laudo exige PDF original armazenado e catalogado antes da emissão.';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.require_report_pdf_before_issue() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS report_version_requires_pdf ON public.report_versions;
CREATE TRIGGER report_version_requires_pdf
  BEFORE INSERT ON public.report_versions
  FOR EACH ROW EXECUTE FUNCTION public.require_report_pdf_before_issue();
