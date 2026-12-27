CREATE OR REPLACE FUNCTION public.require_clean_calculation_before_issue()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $function$
DECLARE
  v_job public.jobs;
  v_warnings text[];
BEGIN
  IF NEW.status NOT IN ('emitido', 'retificado') THEN
    RETURN NEW;
  END IF;

  SELECT * INTO v_job
  FROM public.jobs
  WHERE id = NEW.job_id
    AND organization_id = NEW.organization_id;

  IF v_job.id IS NULL OR v_job.modality NOT LIKE 'avaliacao%' THEN
    RETURN NEW;
  END IF;

  SELECT warnings INTO v_warnings
  FROM public.calculations
  WHERE organization_id = NEW.organization_id
    AND job_id = NEW.job_id
  ORDER BY version_number DESC
  LIMIT 1;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Não existe memória de cálculo versionada para este trabalho.';
  END IF;

  IF cardinality(COALESCE(v_warnings, ARRAY[]::text[])) > 0 THEN
    RAISE EXCEPTION 'A memória de cálculo mais recente contém alertas técnicos não resolvidos. Revise os dados e salve uma nova memória antes da emissão.';
  END IF;

  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.require_clean_calculation_before_issue() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_require_clean_calculation_before_issue ON public.report_versions;
CREATE TRIGGER trg_require_clean_calculation_before_issue
  BEFORE INSERT ON public.report_versions
  FOR EACH ROW
  EXECUTE FUNCTION public.require_clean_calculation_before_issue();
