-- ============================================================================
-- Laudo Fácil V2 (BaseTécnica) — Biblioteca Documental Técnica
-- Migration: 20261222000006_knowledge_storage_bucket.sql
-- Bucket privado para arquivos originais do acervo documental técnico.
-- Acesso mediado por URLs assinadas geradas servidor-side (service role).
-- ============================================================================

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'knowledge-documents',
  'knowledge-documents',
  false,
  52428800, -- 50 MB
  ARRAY[
    'application/pdf',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/vnd.ms-excel',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'application/vnd.ms-powerpoint',
    'text/plain',
    'text/csv'
  ]
)
ON CONFLICT (id) DO UPDATE SET
  public = false,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

-- Somente leitura para usuários autenticados (downloads via URL assinada gerada no servidor).
-- Gravacao exclusiva do servico de crawler (chave service_role, ignora RLS do Storage).
DROP POLICY IF EXISTS bt_knowledge_objects_select ON storage.objects;
CREATE POLICY bt_knowledge_objects_select ON storage.objects
  FOR SELECT TO authenticated
  USING (bucket_id = 'knowledge-documents');

-- Sem política de insert/update/delete para authenticated: somente service_role grava.
