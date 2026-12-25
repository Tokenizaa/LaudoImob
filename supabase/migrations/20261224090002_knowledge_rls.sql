-- ============================================================================
-- Laudo Fácil V2 (BaseTécnica) — Biblioteca Documental Técnica
-- Migration: 20261222000007_knowledge_rls.sql
-- RLS: leitura aberta a usuários autenticados (acervo global da plataforma);
-- gravação restrita a Super Admin (crawler roda com service_role e ignora RLS).
-- ============================================================================

ALTER TABLE public.knowledge_sources ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.knowledge_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.knowledge_document_chunks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.knowledge_processing_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.knowledge_ingestion_runs ENABLE ROW LEVEL SECURITY;

-- Leitura do catálogo de fontes e do acervo: qualquer usuário autenticado da plataforma.
DO $$
DECLARE item record;
BEGIN
  FOR item IN SELECT * FROM (VALUES
    ('knowledge_sources', 'knowledge_sources_select_auth'),
    ('knowledge_documents', 'knowledge_documents_select_auth'),
    ('knowledge_document_chunks', 'knowledge_chunks_select_auth')
  ) AS t(table_name, policy_name)
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', item.policy_name, item.table_name);
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR SELECT TO authenticated USING (true)',
      item.policy_name, item.table_name
    );
  END LOOP;
END $$;

-- Histórico e runs de ingestão: leitura restrita a Super Admin (auditoria interna).
DO $$
BEGIN
  DROP POLICY IF EXISTS knowledge_history_select_superadmin ON public.knowledge_processing_history;
  CREATE POLICY knowledge_history_select_superadmin ON public.knowledge_processing_history
    FOR SELECT TO authenticated
    USING ((SELECT public.is_superadmin()));

  DROP POLICY IF EXISTS knowledge_runs_select_superadmin ON public.knowledge_ingestion_runs;
  CREATE POLICY knowledge_runs_select_superadmin ON public.knowledge_ingestion_runs
    FOR SELECT TO authenticated
    USING ((SELECT public.is_superadmin()));
END $$;

-- Gravacao (insert/update/delete) restrita a Super Admin em todas as tabelas da biblioteca.
-- O servico de crawler utiliza SUPABASE_SERVICE_ROLE_KEY e ignora essas politicas.
DO $$
DECLARE item record;
BEGIN
  FOR item IN SELECT * FROM (VALUES
    ('knowledge_sources', 'knowledge_sources_write_superadmin'),
    ('knowledge_documents', 'knowledge_documents_write_superadmin'),
    ('knowledge_document_chunks', 'knowledge_chunks_write_superadmin'),
    ('knowledge_processing_history', 'knowledge_history_write_superadmin'),
    ('knowledge_ingestion_runs', 'knowledge_runs_write_superadmin')
  ) AS t(table_name, policy_name)
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', item.policy_name, item.table_name);
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR ALL TO authenticated USING ((SELECT public.is_superadmin())) WITH CHECK ((SELECT public.is_superadmin()))',
      item.policy_name, item.table_name
    );
  END LOOP;
END $$;
