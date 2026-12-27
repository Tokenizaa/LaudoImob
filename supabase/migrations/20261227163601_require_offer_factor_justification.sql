ALTER TABLE public.market_samples
  ADD COLUMN IF NOT EXISTS factor_offer_justification text;

CREATE OR REPLACE FUNCTION public.require_offer_factor_justification_before_issue()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $function$
DECLARE
  v_job public.jobs;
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

  IF v_job.valuation_method = 'comparativo_direto' AND EXISTS (
    SELECT 1
    FROM public.market_samples
    WHERE organization_id = NEW.organization_id
      AND job_id = NEW.job_id
      AND COALESCE(excluded, false) = false
      AND COALESCE(is_demo, false) = false
      AND transaction_type = 'oferta'
      AND NULLIF(trim(factor_offer_justification), '') IS NULL
  ) THEN
    RAISE EXCEPTION 'Toda oferta ativa da pesquisa comparativa precisa de justificativa técnica para o fator de oferta antes da emissão do laudo.';
  END IF;

  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.require_offer_factor_justification_before_issue() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_require_offer_factor_justification_before_issue ON public.report_versions;
CREATE TRIGGER trg_require_offer_factor_justification_before_issue
  BEFORE INSERT ON public.report_versions
  FOR EACH ROW
  EXECUTE FUNCTION public.require_offer_factor_justification_before_issue();
