-- Remove staged PDF artifacts only when no immutable report version was committed.
CREATE OR REPLACE FUNCTION public.discard_unissued_report_pdf_atomic(
  p_org_id text,
  p_document_id text,
  p_report_id text,
  p_version_number integer
)
RETURNS TABLE(storage_bucket text, storage_path text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_doc public.documents;
  v_file public.report_files;
BEGIN
  IF NOT public.has_org_permission(p_org_id, 'reports.approve_issue') THEN
    RAISE EXCEPTION 'Sem permissão para descartar arquivo de emissão.' USING ERRCODE = '42501';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.report_versions
    WHERE organization_id = p_org_id
      AND report_id = p_report_id
      AND version_number = p_version_number
  ) THEN
    RAISE EXCEPTION 'A versão já foi emitida; o arquivo original deve ser preservado.';
  END IF;

  SELECT * INTO v_doc
  FROM public.documents
  WHERE id = p_document_id
    AND organization_id = p_org_id
    AND report_id = p_report_id
    AND version_number = p_version_number
    AND conference_status = 'pendente'
  FOR UPDATE;

  IF v_doc.id IS NULL THEN
    RAISE EXCEPTION 'Arquivo pendente não encontrado ou já finalizado.';
  END IF;

  SELECT * INTO v_file
  FROM public.report_files
  WHERE organization_id = p_org_id
    AND report_id = p_report_id
    AND report_version = p_version_number
  FOR UPDATE;

  IF v_file.id IS NOT NULL THEN
    storage_bucket := v_file.storage_bucket;
    storage_path := v_file.storage_path;
    DELETE FROM public.report_files WHERE id = v_file.id;
  ELSE
    storage_bucket := v_doc.storage_bucket;
    storage_path := v_doc.storage_path;
  END IF;

  DELETE FROM public.documents WHERE id = v_doc.id;
  RETURN NEXT;
END;
$$;

REVOKE ALL ON FUNCTION public.discard_unissued_report_pdf_atomic(text, text, text, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.discard_unissued_report_pdf_atomic(text, text, text, integer) TO authenticated, service_role;
