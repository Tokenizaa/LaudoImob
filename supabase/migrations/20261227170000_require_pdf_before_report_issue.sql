-- An immutable report version cannot be committed without its final PDF already stored.
CREATE OR REPLACE FUNCTION public.require_report_pdf_before_issue()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $body$
DECLARE
  v_file public.report_files;
BEGIN
  SELECT * INTO v_file
  FROM public.report_files rf
  WHERE rf.organization_id = NEW.organization_id
    AND rf.report_id = NEW.report_id
    AND rf.report_version = NEW.version_number
    AND rf.format = 'pdf'
    AND rf.storage_path IS NOT NULL
    AND rf.sha256 IS NOT NULL
    AND rf.input_sha256 IS NOT NULL
    AND rf.engine_version IS NOT NULL
  LIMIT 1;

  IF v_file.id IS NULL THEN
    RAISE EXCEPTION 'A versão do laudo exige PDF original armazenado, hash de saída e proveniência de entrada antes da emissão.';
  END IF;

  NEW.engine_version := v_file.engine_version;
  NEW.input_sha256 := v_file.input_sha256;
  NEW.output_sha256 := v_file.sha256;
  NEW.generation_metadata := v_file.generation_metadata;
  NEW.generated_at := now();
  RETURN NEW;
END;
$body$;

REVOKE ALL ON FUNCTION public.require_report_pdf_before_issue() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS report_version_requires_pdf ON public.report_versions;
CREATE TRIGGER report_version_requires_pdf
  BEFORE INSERT ON public.report_versions
  FOR EACH ROW EXECUTE FUNCTION public.require_report_pdf_before_issue();
