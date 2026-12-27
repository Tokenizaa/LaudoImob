CREATE OR REPLACE FUNCTION public.require_current_calculation_snapshot_before_issue()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'auth'
AS $function$
DECLARE
  v_job public.jobs;
  v_calc public.calculations;
  v_saved_snapshot jsonb;
  v_current_snapshot jsonb;
  v_excluded_items jsonb;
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

  IF v_job.valuation_method IS DISTINCT FROM 'comparativo_direto' THEN
    RETURN NEW;
  END IF;

  SELECT * INTO v_calc
  FROM public.calculations
  WHERE organization_id = NEW.organization_id
    AND job_id = NEW.job_id
  ORDER BY version_number DESC
  LIMIT 1;

  IF v_calc.id IS NULL THEN
    RAISE EXCEPTION 'A avaliação comparativa exige uma memória de cálculo salva.';
  END IF;

  IF jsonb_typeof(v_calc.parameters->'sampleSnapshot') IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'A memória de cálculo não preservou o conjunto completo de amostras usado na análise. Recalcule antes de emitir.';
  END IF;

  IF NULLIF(v_calc.parameters->>'inputHash', '') IS NULL
     OR v_calc.parameters->>'inputHash' IS DISTINCT FROM v_calc.results->>'inputHash' THEN
    RAISE EXCEPTION 'A memória de cálculo possui fingerprint de entrada ausente ou inconsistente.';
  END IF;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', item->'id',
        'code', item->'code',
        'totalPrice', item->'totalPrice',
        'area', item->'area',
        'transactionType', item->'transactionType',
        'factorOffer', item->'factorOffer',
        'factorOfferJustification', item->'factorOfferJustification',
        'factorLocation', item->'factorLocation',
        'factorConservation', item->'factorConservation',
        'factorArea', item->'factorArea',
        'excluded', item->'excluded',
        'exclusionReason', item->'exclusionReason',
        'isDemo', item->'isDemo',
        'locationIndex', item->'locationIndex',
        'ageYears', item->'ageYears',
        'source', item->'source',
        'listingUrl', item->'listingUrl',
        'sourceCandidateId', item->'sourceCandidateId',
        'snapshotSha256', item->'snapshotSha256'
      )
      ORDER BY item->>'id'
    ),
    '[]'::jsonb
  )
  INTO v_saved_snapshot
  FROM jsonb_array_elements(v_calc.parameters->'sampleSnapshot') AS sample(item);

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', ms.id,
        'code', ms.code,
        'totalPrice', ms.total_price,
        'area', ms.area,
        'transactionType', ms.transaction_type,
        'factorOffer', ms.factor_offer,
        'factorOfferJustification', ms.factor_offer_justification,
        'factorLocation', ms.factor_location,
        'factorConservation', ms.factor_conservation,
        'factorArea', ms.factor_area,
        'excluded', ms.excluded,
        'exclusionReason', ms.exclusion_reason,
        'isDemo', ms.is_demo,
        'locationIndex', ms.location_index,
        'ageYears', ms.age_years,
        'source', ms.source,
        'listingUrl', ms.listing_url,
        'sourceCandidateId', ms.source_candidate_id,
        'snapshotSha256', ms.snapshot_sha256
      )
      ORDER BY ms.id
    ),
    '[]'::jsonb
  )
  INTO v_current_snapshot
  FROM public.market_samples ms
  WHERE ms.organization_id = NEW.organization_id
    AND ms.job_id = NEW.job_id;

  IF v_saved_snapshot IS DISTINCT FROM v_current_snapshot THEN
    RAISE EXCEPTION 'As amostras ou seus fatores foram alterados depois da memória de cálculo. Recalcule e salve uma nova versão antes de emitir.';
  END IF;

  v_excluded_items := v_calc.results->'sanitizationDiagnostics'->'excludedItems';
  IF jsonb_typeof(v_excluded_items) = 'array'
     AND jsonb_array_length(v_excluded_items) > 0
     AND (
       COALESCE((v_calc.results->>'sanitizationReviewAcknowledged')::boolean, false) IS NOT TRUE
       OR v_calc.results->>'sanitizationReviewHash' IS DISTINCT FROM v_calc.results->>'inputHash'
     ) THEN
    RAISE EXCEPTION 'A memória possui amostras fora da faixa de saneamento sem revisão confirmada para este conjunto de dados.';
  END IF;

  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_require_current_calculation_snapshot_before_issue ON public.report_versions;
CREATE TRIGGER trg_require_current_calculation_snapshot_before_issue
  BEFORE INSERT ON public.report_versions
  FOR EACH ROW
  EXECUTE FUNCTION public.require_current_calculation_snapshot_before_issue();

COMMENT ON FUNCTION public.require_current_calculation_snapshot_before_issue() IS
  'Impede a emissão de laudos comparativos quando a memória de cálculo não corresponde ao conjunto atual de amostras ou quando o saneamento automático não foi revisado.';
