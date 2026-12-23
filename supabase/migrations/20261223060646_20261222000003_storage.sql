-- ============================================================================
-- Laudo Fácil V2 (BaseTécnica) — Private Supabase Storage Buckets & Policies
-- Migration: 20261222000003_storage.sql
--
-- All buckets are PRIVATE (public = false). Access is mediated via RLS +
-- signed URLs scoped to organizations/{organizationId}/... (or avatars/{userId}/...).
-- ============================================================================

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES
  (
    'documents',
    'documents',
    false,
    52428800, -- 50 MB
    ARRAY[
      'application/pdf',
      'image/jpeg',
      'image/png',
      'image/webp',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'text/plain',
      'text/csv',
      'application/zip'
    ]
  ),
  (
    'reports',
    'reports',
    false,
    52428800, -- 50 MB
    ARRAY['application/pdf', 'application/zip', 'application/json', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document']
  ),
  (
    'property-images',
    'property-images',
    false,
    15728640, -- 15 MB
    ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/svg+xml']
  ),
  (
    'avatars',
    'avatars',
    false,
    5242880, -- 5 MB
    ARRAY['image/jpeg', 'image/png', 'image/webp']
  ),
  (
    'attachments',
    'attachments',
    false,
    26214400, -- 25 MB
    ARRAY[
      'application/pdf',
      'image/jpeg',
      'image/png',
      'image/webp',
      'text/plain',
      'text/csv',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    ]
  )
ON CONFLICT (id) DO UPDATE SET
  public = false,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

-- Helper: extracts organizationId from path "organizations/{orgId}/..."
CREATE OR REPLACE FUNCTION public.storage_org_id(p_name text)
RETURNS text
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT CASE
    WHEN split_part(p_name, '/', 1) = 'organizations' AND char_length(split_part(p_name, '/', 2)) > 0
      THEN split_part(p_name, '/', 2)
    ELSE NULL
  END;
$$;

-- Drop old policies safely for idempotent re-run
DROP POLICY IF EXISTS bt_org_objects_select ON storage.objects;
DROP POLICY IF EXISTS bt_org_objects_insert ON storage.objects;
DROP POLICY IF EXISTS bt_org_objects_update ON storage.objects;
DROP POLICY IF EXISTS bt_org_objects_delete ON storage.objects;
DROP POLICY IF EXISTS bt_avatars_select ON storage.objects;
DROP POLICY IF EXISTS bt_avatars_write ON storage.objects;
DROP POLICY IF EXISTS bt_avatars_delete ON storage.objects;

-- Organization-scoped private buckets (documents, reports, property-images, attachments)
CREATE POLICY bt_org_objects_select ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id IN ('documents', 'reports', 'property-images', 'attachments')
    AND public.storage_org_id(name) IS NOT NULL
    AND public.is_active_org_member(public.storage_org_id(name))
  );

CREATE POLICY bt_org_objects_insert ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id IN ('documents', 'reports', 'property-images', 'attachments')
    AND public.storage_org_id(name) IS NOT NULL
    AND (
      (bucket_id IN ('documents', 'attachments') AND public.has_org_permission(public.storage_org_id(name), 'documents.write'))
      OR (bucket_id = 'property-images' AND (
        public.has_org_permission(public.storage_org_id(name), 'inspection.record')
        OR public.has_org_permission(public.storage_org_id(name), 'documents.write')
      ))
      OR (bucket_id = 'reports' AND public.has_org_permission(public.storage_org_id(name), 'exports.create'))
    )
  );

CREATE POLICY bt_org_objects_update ON storage.objects
  FOR UPDATE TO authenticated
  USING (
    bucket_id IN ('documents', 'reports', 'property-images', 'attachments')
    AND public.storage_org_id(name) IS NOT NULL
    AND public.has_org_permission(public.storage_org_id(name), 'documents.write')
  )
  WITH CHECK (
    bucket_id IN ('documents', 'reports', 'property-images', 'attachments')
    AND public.storage_org_id(name) IS NOT NULL
    AND public.has_org_permission(public.storage_org_id(name), 'documents.write')
  );

CREATE POLICY bt_org_objects_delete ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id IN ('documents', 'reports', 'property-images', 'attachments')
    AND public.storage_org_id(name) IS NOT NULL
    AND public.has_org_permission(public.storage_org_id(name), 'documents.delete')
  );

-- User avatars: avatars/{auth.uid()}/...
CREATE POLICY bt_avatars_select ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'avatars'
    AND (split_part(name, '/', 1) = auth.uid()::text OR public.is_superadmin())
  );

CREATE POLICY bt_avatars_write ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'avatars'
    AND split_part(name, '/', 1) = auth.uid()::text
  );

CREATE POLICY bt_avatars_delete ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'avatars'
    AND (split_part(name, '/', 1) = auth.uid()::text OR public.is_superadmin())
  );
