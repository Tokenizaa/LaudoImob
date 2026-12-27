CREATE TABLE IF NOT EXISTS public.property_document_extractions (
  id text PRIMARY KEY DEFAULT ('pdx_' || gen_random_uuid()::text),
  organization_id text NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  property_id text NOT NULL REFERENCES public.properties(id) ON DELETE CASCADE,
  document_id text NOT NULL REFERENCES public.documents(id) ON DELETE CASCADE,
  source_sha256 text NOT NULL CHECK (source_sha256 ~ '^[0-9a-f]{64}$'),
  status text NOT NULL DEFAULT 'revisao_necessaria'
    CHECK (status IN ('concluido', 'revisao_necessaria', 'falha', 'nao_suportado')),
  review_status text NOT NULL DEFAULT 'pendente'
    CHECK (review_status IN ('pendente', 'validado', 'rejeitado')),
  extracted_text text,
  structured_data jsonb NOT NULL DEFAULT '{}'::jsonb,
  field_evidence jsonb NOT NULL DEFAULT '[]'::jsonb,
  warnings text[] NOT NULL DEFAULT ARRAY[]::text[],
  page_count integer CHECK (page_count IS NULL OR page_count >= 0),
  extractor_version text NOT NULL,
  model_name text,
  created_by uuid NOT NULL REFERENCES auth.users(id),
  reviewed_by uuid REFERENCES auth.users(id),
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (document_id, source_sha256)
);

CREATE INDEX IF NOT EXISTS idx_property_document_extractions_property
  ON public.property_document_extractions (organization_id, property_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_property_document_extractions_document
  ON public.property_document_extractions (organization_id, document_id, created_at DESC);

ALTER TABLE public.property_document_extractions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS property_document_extractions_select ON public.property_document_extractions;
CREATE POLICY property_document_extractions_select
  ON public.property_document_extractions
  FOR SELECT TO authenticated
  USING (public.is_active_org_member(organization_id));

CREATE OR REPLACE FUNCTION public.upsert_property_document_extraction(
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
  p_model_name text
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
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Autenticação obrigatória.';
  END IF;
  IF NOT public.has_org_permission(p_org_id, 'documents.write') THEN
    RAISE EXCEPTION 'Sem permissão para processar documentos nesta organização.';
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
    p_page_count, p_extractor_version, p_model_name, auth.uid(), NULL, NULL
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
    created_by = auth.uid(),
    reviewed_by = NULL,
    reviewed_at = NULL,
    updated_at = now()
  RETURNING id INTO v_id;

  RETURN v_id;
END;
$function$;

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
  IF NOT (
    public.has_org_permission(p_org_id, 'documents.write')
    OR public.has_org_permission(p_org_id, 'documents.review')
  ) THEN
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

  UPDATE public.property_document_extractions
  SET review_status = p_review_status,
      reviewed_by = auth.uid(),
      reviewed_at = now(),
      updated_at = now()
  WHERE id = p_extraction_id
    AND organization_id = p_org_id;
END;
$function$;

REVOKE ALL ON FUNCTION public.upsert_property_document_extraction(text, text, text, text, text, text, jsonb, jsonb, text[], integer, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.upsert_property_document_extraction(text, text, text, text, text, text, jsonb, jsonb, text[], integer, text, text) TO authenticated;

REVOKE ALL ON FUNCTION public.review_property_document_extraction(text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.review_property_document_extraction(text, text, text) TO authenticated;
