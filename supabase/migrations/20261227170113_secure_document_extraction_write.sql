REVOKE ALL ON FUNCTION public.upsert_property_document_extraction(text, text, text, text, text, text, jsonb, jsonb, text[], integer, text, text) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.upsert_property_document_extraction_system(
  p_org_id text,
  p_document_id text,
  p_property_id text,
  p_source_sha256 text,
  p_status text,
  p_extracted_text text,
  p_structured_data jsonb,
  p_field_evidence jsonb,
  p_warnings text[],
  p_page_count integer,
  p_extractor_version text,
  p_model_name text,
  p_created_by uuid
)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $function$
DECLARE
  v_document public.documents;
  v_id text;
BEGIN
  IF p_created_by IS NULL THEN
    RAISE EXCEPTION 'Autor da extração não informado.';
  END IF;
  IF p_status NOT IN ('concluido', 'revisao_necessaria', 'falha', 'nao_suportado') THEN
    RAISE EXCEPTION 'Status de extração inválido.';
  END IF;
  IF p_extracted_text IS NOT NULL AND length(p_extracted_text) > 500000 THEN
    RAISE EXCEPTION 'Texto extraído excede o limite permitido.';
  END IF;

  SELECT * INTO v_document
  FROM public.documents
  WHERE id = p_document_id
    AND organization_id = p_org_id
    AND property_id = p_property_id
    AND sha256 = p_source_sha256;

  IF v_document.id IS NULL THEN
    RAISE EXCEPTION 'Documento original não encontrado ou hash divergente.';
  END IF;

  INSERT INTO public.property_document_extractions (
    organization_id, property_id, document_id, source_sha256, status,
    review_status, extracted_text, structured_data, field_evidence, warnings,
    page_count, extractor_version, model_name, created_by, reviewed_by, reviewed_at
  ) VALUES (
    p_org_id, p_property_id, p_document_id, p_source_sha256, p_status,
    'pendente', p_extracted_text, COALESCE(p_structured_data, '{}'::jsonb),
    COALESCE(p_field_evidence, '[]'::jsonb), COALESCE(p_warnings, ARRAY[]::text[]),
    p_page_count, p_extractor_version, p_model_name, p_created_by, NULL, NULL
  )
  ON CONFLICT (document_id, source_sha256) DO UPDATE SET
    status = EXCLUDED.status,
    review_status = 'pendente',
    extracted_text = EXCLUDED.extracted_text,
    structured_data = EXCLUDED.structured_data,
    field_evidence = EXCLUDED.field_evidence,
    warnings = EXCLUDED.warnings,
    page_count = EXCLUDED.page_count,
    extractor_version = EXCLUDED.extractor_version,
    model_name = EXCLUDED.model_name,
    created_by = EXCLUDED.created_by,
    reviewed_by = NULL,
    reviewed_at = NULL,
    updated_at = now()
  RETURNING id INTO v_id;

  RETURN v_id;
END;
$function$;

REVOKE ALL ON FUNCTION public.upsert_property_document_extraction_system(text, text, text, text, text, text, jsonb, jsonb, text[], integer, text, text, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.upsert_property_document_extraction_system(text, text, text, text, text, text, jsonb, jsonb, text[], integer, text, text, uuid) TO service_role;
