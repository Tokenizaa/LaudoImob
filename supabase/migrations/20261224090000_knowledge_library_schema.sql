-- ============================================================================
-- Laudo Fácil V2 (BaseTécnica) — Biblioteca Documental Técnica
-- Migration: 20261222000005_knowledge_library_schema.sql
-- Tabelas de fontes, documentos, trechos, histórico de processamento e runs
-- de ingestão do crawler. Sem duplicar tabelas existentes (agente, org, RBAC).
-- ============================================================================

-- ------------------------------------------------------------
-- 1. Fontes de coleta (cadastro de origens do acervo)
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.knowledge_sources (
  id text PRIMARY KEY DEFAULT ('src_' || replace(gen_random_uuid()::text, '-', '')),
  nome text NOT NULL CHECK (char_length(btrim(nome)) >= 2 AND char_length(nome) <= 200),
  instituicao text NOT NULL DEFAULT '',
  url text NOT NULL,
  categoria text NOT NULL DEFAULT 'outra' CHECK (categoria IN (
    'governo_federal',
    'governo_estadual',
    'governo_municipal',
    'ibape_nacional',
    'ibape_estadual',
    'abnt',
    'universidade',
    'tribunal',
    'entidade_tecnica',
    'outra'
  )),
  tipo_fonte text NOT NULL DEFAULT 'site_institucional' CHECK (tipo_fonte IN (
    'portal',
    'repositorio',
    'biblioteca',
    'downloads',
    'site_institucional',
    'outra'
  )),
  frequencia_verificacao text NOT NULL DEFAULT 'mensal' CHECK (frequencia_verificacao IN (
    'semanal',
    'mensal',
    'trimestral',
    'semestral',
    'anual',
    'nao_programada'
  )),
  ultima_coleta timestamptz,
  situacao text NOT NULL DEFAULT 'ativa' CHECK (situacao IN ('ativa', 'pausada', 'inativa', 'erro')),
  condicoes_acesso text,
  licenca text,
  observacoes text,
  criado_em timestamptz NOT NULL DEFAULT now(),
  atualizado_em timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_knowledge_sources_situacao ON public.knowledge_sources(situacao);
CREATE INDEX IF NOT EXISTS idx_knowledge_sources_categoria ON public.knowledge_sources(categoria);

-- ------------------------------------------------------------
-- 2. Documentos coletados (arquivos originais preservados no Storage)
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.knowledge_documents (
  id text PRIMARY KEY DEFAULT ('kdoc_' || replace(gen_random_uuid()::text, '-', '')),
  source_id text NOT NULL REFERENCES public.knowledge_sources(id) ON DELETE CASCADE,
  titulo text NOT NULL,
  descricao text,
  autor text,
  instituicao text,
  data_publicacao date,
  versao text,
  tipo_documental text NOT NULL DEFAULT 'outro' CHECK (tipo_documental IN (
    'laudo_completo',
    'laudo_simplificado',
    'parecer',
    'relatorio',
    'manual',
    'modelo',
    'estudo',
    'artigo',
    'norma',
    'cartilha',
    'apresentacao',
    'dissertacao',
    'tese',
    'outro'
  )),
  assunto_tecnico text[] NOT NULL DEFAULT '{}',
  metodo_avaliacao text[] NOT NULL DEFAULT '{}',
  url_original text NOT NULL,
  sha256 text NOT NULL UNIQUE,
  storage_bucket text NOT NULL DEFAULT 'knowledge-documents',
  storage_path text NOT NULL,
  tamanho_bytes bigint NOT NULL,
  mime_type text NOT NULL,
  paginas integer,
  status_processamento text NOT NULL DEFAULT 'recebido' CHECK (status_processamento IN (
    'recebido',
    'baixado',
    'processado',
    'indexado',
    'erro',
    'revisao_licenca'
  )),
  condicoes_uso text,
  indexado_em timestamptz,
  criado_em timestamptz NOT NULL DEFAULT now(),
  atualizado_em timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_knowledge_documents_source ON public.knowledge_documents(source_id);
CREATE INDEX IF NOT EXISTS idx_knowledge_documents_sha256 ON public.knowledge_documents(sha256);
CREATE INDEX IF NOT EXISTS idx_knowledge_documents_status ON public.knowledge_documents(status_processamento);
CREATE INDEX IF NOT EXISTS idx_knowledge_documents_assunto ON public.knowledge_documents USING gin(assunto_tecnico);
CREATE INDEX IF NOT EXISTS idx_knowledge_documents_metodo ON public.knowledge_documents USING gin(metodo_avaliacao);
CREATE INDEX IF NOT EXISTS idx_knowledge_documents_tipo ON public.knowledge_documents(tipo_documental);

-- ------------------------------------------------------------
-- 3. Trechos documentais (unidade de indexação, com página/seção)
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.knowledge_document_chunks (
  id text PRIMARY KEY DEFAULT ('kchk_' || replace(gen_random_uuid()::text, '-', '')),
  document_id text NOT NULL REFERENCES public.knowledge_documents(id) ON DELETE CASCADE,
  pagina integer,
  secao text,
  subsecao text,
  ordem integer NOT NULL DEFAULT 0,
  conteudo text NOT NULL,
  conteudo_estruturado jsonb NOT NULL DEFAULT '{}'::jsonb, -- tabelas, imagens, fórmulas identificadas
  metadados jsonb NOT NULL DEFAULT '{}'::jsonb,
  embedding jsonb, -- vetor de embeddings (array de números) quando disponível
  embedding_model text,
  criado_em timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_knowledge_chunks_document ON public.knowledge_document_chunks(document_id, ordem);
CREATE INDEX IF NOT EXISTS idx_knowledge_chunks_embedding ON public.knowledge_document_chunks(embedding_model) WHERE embedding IS NOT NULL;

-- ------------------------------------------------------------
-- 4. Histórico de processamento (auditabilidade e retomada)
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.knowledge_processing_history (
  id text PRIMARY KEY DEFAULT ('kph_' || replace(gen_random_uuid()::text, '-', '')),
  execution_id text,
  source_id text REFERENCES public.knowledge_sources(id) ON DELETE SET NULL,
  document_id text REFERENCES public.knowledge_documents(id) ON DELETE SET NULL,
  operacao text NOT NULL CHECK (operacao IN (
    'cadastro_fonte',
    'descoberta',
    'download',
    'validacao',
    'extracao',
    'fragmentacao',
    'embedding',
    'indexacao',
    'atualizacao',
    'reprocessamento'
  )),
  resultado text NOT NULL CHECK (resultado IN ('sucesso', 'falha', 'aviso', 'pulado')),
  erro text,
  tentativas integer NOT NULL DEFAULT 0,
  tempo_processamento_ms integer,
  metadados jsonb NOT NULL DEFAULT '{}'::jsonb,
  criado_em timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_knowledge_history_document ON public.knowledge_processing_history(document_id);
CREATE INDEX IF NOT EXISTS idx_knowledge_history_execution ON public.knowledge_processing_history(execution_id);
CREATE INDEX IF NOT EXISTS idx_knowledge_history_created ON public.knowledge_processing_history(criado_em DESC);

-- ------------------------------------------------------------
-- 5. Runs de ingestão (execuções do crawler, retomada e lotes)
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.knowledge_ingestion_runs (
  id text PRIMARY KEY DEFAULT ('kir_' || replace(gen_random_uuid()::text, '-', '')),
  source_id text REFERENCES public.knowledge_sources(id) ON DELETE SET NULL,
  status text NOT NULL DEFAULT 'em_andamento' CHECK (status IN ('em_andamento', 'concluido', 'falhou', 'parcial')),
  documentos_encontrados integer NOT NULL DEFAULT 0,
  documentos_baixados integer NOT NULL DEFAULT 0,
  documentos_processados integer NOT NULL DEFAULT 0,
  trechos_indexados integer NOT NULL DEFAULT 0,
  erro text,
  iniciado_em timestamptz NOT NULL DEFAULT now(),
  finalizado_em timestamptz
);

CREATE INDEX IF NOT EXISTS idx_knowledge_runs_source ON public.knowledge_ingestion_runs(source_id);
CREATE INDEX IF NOT EXISTS idx_knowledge_runs_status ON public.knowledge_ingestion_runs(status);

-- ------------------------------------------------------------
-- 6. Triggers de updated_at (reutiliza helper existente do esquema inicial)
-- ------------------------------------------------------------
DROP TRIGGER IF EXISTS trg_knowledge_sources_updated_at ON public.knowledge_sources;
CREATE TRIGGER trg_knowledge_sources_updated_at
  BEFORE UPDATE ON public.knowledge_sources
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_knowledge_documents_updated_at ON public.knowledge_documents;
CREATE TRIGGER trg_knowledge_documents_updated_at
  BEFORE UPDATE ON public.knowledge_documents
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
