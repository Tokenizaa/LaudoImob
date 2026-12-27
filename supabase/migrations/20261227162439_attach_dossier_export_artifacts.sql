ALTER TABLE public.dossier_snapshots
  ADD COLUMN IF NOT EXISTS storage_bucket text,
  ADD COLUMN IF NOT EXISTS storage_path text,
  ADD COLUMN IF NOT EXISTS file_name text,
  ADD COLUMN IF NOT EXISTS mime_type text,
  ADD COLUMN IF NOT EXISTS file_size_bytes bigint,
  ADD COLUMN IF NOT EXISTS sha256 text;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'dossier_snapshots_storage_bucket_check'
      AND conrelid = 'public.dossier_snapshots'::regclass
  ) THEN
    ALTER TABLE public.dossier_snapshots
      ADD CONSTRAINT dossier_snapshots_storage_bucket_check
      CHECK (storage_bucket IS NULL OR storage_bucket = 'reports');
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'dossier_snapshots_file_size_check'
      AND conrelid = 'public.dossier_snapshots'::regclass
  ) THEN
    ALTER TABLE public.dossier_snapshots
      ADD CONSTRAINT dossier_snapshots_file_size_check
      CHECK (file_size_bytes IS NULL OR file_size_bytes > 0);
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'dossier_snapshots_sha256_check'
      AND conrelid = 'public.dossier_snapshots'::regclass
  ) THEN
    ALTER TABLE public.dossier_snapshots
      ADD CONSTRAINT dossier_snapshots_sha256_check
      CHECK (sha256 IS NULL OR sha256 ~ '^[0-9a-f]{64}$');
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.attach_dossier_snapshot_file(
  p_org_id text,
  p_property_id text,
  p_snapshot_id text,
  p_storage_bucket text,
  p_storage_path text,
  p_file_name text,
  p_mime_type text,
  p_file_size_bytes bigint,
  p_sha256 text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, storage
AS $function$
DECLARE
  v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Autenticação obrigatória.' USING ERRCODE = '42501';
  END IF;
  IF NOT public.has_org_permission(p_org_id, 'exports.create') THEN
    RAISE EXCEPTION 'Sem permissão para anexar o arquivo ao histórico do dossiê.' USING ERRCODE = '42501';
  END IF;
  IF p_storage_bucket <> 'reports'
     OR p_storage_path NOT LIKE 'organizations/' || p_org_id || '/properties/' || p_property_id || '/reports/%'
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
  UPDATE public.dossier_snapshots
  SET storage_bucket = p_storage_bucket, storage_path = p_storage_path,
      file_name = left(p_file_name, 240), mime_type = left(p_mime_type, 120),
      file_size_bytes = p_file_size_bytes, sha256 = p_sha256
  WHERE id = p_snapshot_id AND organization_id = p_org_id
    AND property_id = p_property_id AND created_by = v_uid;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Snapshot não encontrado ou não pertence ao usuário autenticado.';
  END IF;
END;
$function$;

REVOKE ALL ON FUNCTION public.attach_dossier_snapshot_file(text,text,text,text,text,text,text,bigint,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.attach_dossier_snapshot_file(text,text,text,text,text,text,text,bigint,text) TO authenticated;
