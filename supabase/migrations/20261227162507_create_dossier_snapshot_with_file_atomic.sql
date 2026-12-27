CREATE OR REPLACE FUNCTION public.create_dossier_snapshot_with_file_atomic(
  p_org_id text,
  p_property_id text,
  p_title text,
  p_reason text,
  p_export_type text,
  p_selected_document_ids text[],
  p_selected_evidence_ids text[],
  p_selected_job_ids text[],
  p_item_count integer,
  p_storage_bucket text,
  p_storage_path text,
  p_file_name text,
  p_mime_type text,
  p_file_size_bytes bigint,
  p_sha256 text
)
RETURNS TABLE(id text, version_number integer)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, storage
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_next integer;
  v_snap_id text;
  v_actor_name text;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Autenticação obrigatória.' USING ERRCODE = '42501';
  END IF;
  IF NOT public.has_org_permission(p_org_id, 'exports.create') THEN
    RAISE EXCEPTION 'Sem permissão para criar snapshots de dossiê.' USING ERRCODE = '42501';
  END IF;
  IF p_export_type NOT IN ('zip', 'pdf_consolidado', 'documento_independente')
     OR p_storage_bucket <> 'reports'
     OR p_storage_path NOT LIKE 'organizations/' || p_org_id || '/properties/' || p_property_id || '/reports/%'
     OR p_mime_type NOT IN ('application/pdf', 'application/zip')
     OR p_file_size_bytes <= 0 OR p_sha256 !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'Metadados do arquivo de dossiê inválidos.';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM storage.objects
    WHERE bucket_id = p_storage_bucket AND name = p_storage_path
      AND public.storage_org_id(name) = p_org_id
  ) THEN
    RAISE EXCEPTION 'O arquivo não foi encontrado no armazenamento privado da organização.';
  END IF;

  UPDATE public.properties
  SET dossier_last_version = dossier_last_version + 1
  WHERE id = p_property_id AND organization_id = p_org_id
  RETURNING dossier_last_version INTO v_next;
  IF v_next IS NULL THEN
    RAISE EXCEPTION 'Imóvel não encontrado na organização.';
  END IF;

  v_snap_id := p_property_id || '_v' || v_next::text;
  SELECT COALESCE(NULLIF(display_name, ''), email, '') INTO v_actor_name
  FROM public.user_profiles WHERE id = v_uid;

  INSERT INTO public.dossier_snapshots (
    id, organization_id, property_id, version_number, title, reason, export_type,
    selected_document_ids, selected_evidence_ids, selected_job_ids, item_count,
    created_by, created_by_name, storage_bucket, storage_path, file_name,
    mime_type, file_size_bytes, sha256
  ) VALUES (
    v_snap_id, p_org_id, p_property_id, v_next, left(p_title, 200), left(COALESCE(p_reason, ''), 400),
    p_export_type, COALESCE(p_selected_document_ids, '{}'),
    COALESCE(p_selected_evidence_ids, '{}'), COALESCE(p_selected_job_ids, '{}'),
    GREATEST(0, COALESCE(p_item_count, 0)), v_uid, v_actor_name,
    p_storage_bucket, p_storage_path, left(p_file_name, 240),
    left(p_mime_type, 120), p_file_size_bytes, p_sha256
  );

  INSERT INTO public.property_history_events (
    id, organization_id, property_id, event_type, title, summary,
    entity_type, entity_id, actor_uid, actor_name
  ) VALUES (
    'his_' || replace(gen_random_uuid()::text, '-', ''),
    p_org_id, p_property_id, 'snapshot_dossie',
    'Snapshot v' || v_next || ': ' || left(p_title, 150),
    'Exportação (' || p_export_type || ') com ' || COALESCE(p_item_count, 0) ||
      ' item(ns). Arquivo preservado no Storage; SHA-256: ' || left(p_sha256, 12) || '.',
    'dossier_snapshot', v_snap_id, v_uid, v_actor_name
  );

  RETURN QUERY SELECT v_snap_id, v_next;
END;
$function$;

REVOKE ALL ON FUNCTION public.create_dossier_snapshot_with_file_atomic(text,text,text,text,text,text[],text[],text[],integer,text,text,text,text,bigint,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_dossier_snapshot_with_file_atomic(text,text,text,text,text,text[],text[],text[],integer,text,text,text,text,bigint,text) TO authenticated;
