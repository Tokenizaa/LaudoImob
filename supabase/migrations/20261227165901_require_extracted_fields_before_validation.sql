CREATE OR REPLACE FUNCTION public.review_property_document_extraction(
  p_org_id text,
  p_extraction_id text,
  p_review_status text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $function$
DECLARE
  v_extraction public.property_document_extractions;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Autenticação obrigatória.';
  END IF;
  IF p_review_status NOT IN ('validado', 'rejeitado') THEN
    RAISE EXCEPTION 'Decisão de revisão inválida.';
  END IF;
  IF NOT public.has_org_permission(p_org_id, 'documents.write') THEN
    RAISE EXCEPTION 'Sem permissão para revisar extrações documentais.';
  END IF;

  SELECT * INTO v_extraction
  FROM public.property_document_extractions
  WHERE id = p_extraction_id
    AND organization_id = p_org_id;

  IF v_extraction.id IS NULL THEN
    RAISE EXCEPTION 'Extração documental não encontrada.';
  END IF;
  IF p_review_status = 'validado' AND v_extraction.status NOT IN ('concluido', 'revisao_necessaria') THEN
    RAISE EXCEPTION 'Somente uma extração concluída pode ser validada.';
  END IF;
  IF p_review_status = 'validado' AND jsonb_array_length(COALESCE(v_extraction.field_evidence, '[]'::jsonb)) = 0 THEN
    RAISE EXCEPTION 'Não há campos estruturados para validar. Revise o documento e registre os dados manualmente.';
  END IF;

  UPDATE public.property_document_extractions
  SET review_status = p_review_status,
      reviewed_by = auth.uid(),
      reviewed_at = now(),
      updated_at = now()
  WHERE id = p_extraction_id
    AND organization_id = p_org_id;
END;
$function$;

REVOKE ALL ON FUNCTION public.review_property_document_extraction(text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.review_property_document_extraction(text, text, text) TO authenticated;
