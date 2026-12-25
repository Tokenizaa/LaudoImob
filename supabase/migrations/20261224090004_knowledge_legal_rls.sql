-- ============================================================================
-- Laudo Fácil V2 (BaseTécnica) — Biblioteca Jurídica e Judicial
-- Migration: 20261224090004_knowledge_legal_rls.sql
-- RLS: leitura aberta a usuários autenticados (acervo global da plataforma);
-- gravação restrita a Super Admin (crawler roda com service_role e ignora RLS).
-- ============================================================================

ALTER TABLE public.knowledge_legal_sources ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.knowledge_legal_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.knowledge_legal_document_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.knowledge_legal_chunks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.knowledge_legal_processing_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.knowledge_legal_ingestion_runs ENABLE ROW LEVEL SECURITY;

-- Leitura do catálogo de fontes e do acervo jurídico: qualquer usuário autenticado.
DO $$
DECLARE item record;
BEGIN
  FOR item IN SELECT * FROM (VALUES
    ('knowledge_legal_sources', 'knowledge_legal_sources_select_auth'),
    ('knowledge_legal_documents', 'knowledge_legal_documents_select_auth'),
    ('knowledge_legal_chunks', 'knowledge_legal_chunks_select_auth')
  ) AS t(table_name, policy_name)
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', item.policy_name, item.table_name);
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR SELECT TO authenticated USING (true)',
      item.policy_name, item.table_name
    );
  END LOOP;
END $$;

-- Histórico e runs de ingestão jurídica: leitura restrita a Super Admin (auditoria interna).
DO $$
BEGIN
  DROP POLICY IF EXISTS legal_history_select_superadmin ON public.knowledge_legal_processing_history;
  CREATE POLICY legal_history_select_superadmin ON public.knowledge_legal_processing_history
    FOR SELECT TO authenticated
    USING ((SELECT public.is_superadmin()));

  DROP POLICY IF EXISTS legal_runs_select_superadmin ON public.knowledge_legal_ingestion_runs;
  CREATE POLICY legal_runs_select_superadmin ON public.knowledge_legal_ingestion_runs
    FOR SELECT TO authenticated
    USING ((SELECT public.is_superadmin()));
END $$;

-- Gravacao (insert/update/delete) restrita a Super Admin em todas as tabelas jurídicas.
-- O servico de crawler utiliza SUPABASE_SERVICE_ROLE_KEY e ignora essas politicas.
DO $$
DECLARE item record;
BEGIN
  FOR item IN SELECT * FROM (VALUES
    ('knowledge_legal_sources', 'knowledge_legal_sources_write_superadmin'),
    ('knowledge_legal_documents', 'knowledge_legal_documents_write_superadmin'),
    ('knowledge_legal_document_versions', 'knowledge_legal_versions_write_superadmin'),
    ('knowledge_legal_chunks', 'knowledge_legal_chunks_write_superadmin'),
    ('knowledge_legal_processing_history', 'knowledge_legal_history_write_superadmin'),
    ('knowledge_legal_ingestion_runs', 'knowledge_legal_runs_write_superadmin')
  ) AS t(table_name, policy_name)
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', item.policy_name, item.table_name);
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR ALL TO authenticated USING ((SELECT public.is_superadmin())) WITH CHECK ((SELECT public.is_superadmin()))',
      item.policy_name, item.table_name
    );
  END LOOP;
END $$;
