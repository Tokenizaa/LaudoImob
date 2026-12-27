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
      AND transaction_type IS DISTINCT FROM 'transacao'
      AND (
        factor_offer IS NULL
        OR factor_offer <= 0
        OR NULLIF(trim(factor_offer_justification), '') IS NULL
      )
  ) THEN
    RAISE EXCEPTION 'Toda oferta ativa da pesquisa comparativa precisa de fator positivo e justificativa técnica antes da emissão do laudo.';
  END IF;

  IF v_job.valuation_method = 'comparativo_direto' AND EXISTS (
    SELECT 1
    FROM public.market_samples
    WHERE organization_id = NEW.organization_id
      AND job_id = NEW.job_id
      AND COALESCE(excluded, false) = false
      AND COALESCE(is_demo, false) = false
      AND transaction_type = 'transacao'
      AND factor_offer IS NOT NULL
      AND abs(factor_offer - 1.0) > 0.0000001
  ) THEN
    RAISE EXCEPTION 'Transações realizadas não podem receber fator de oferta diferente de 1,00.';
  END IF;

  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.require_offer_factor_justification_before_issue() FROM PUBLIC, anon, authenticated;
