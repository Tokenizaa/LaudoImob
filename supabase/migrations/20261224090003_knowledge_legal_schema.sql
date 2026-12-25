-- ============================================================================
-- Laudo Fácil V2 (BaseTécnica) — Biblioteca Jurídica e Judicial
-- Migration: 20261224090003_knowledge_legal_schema.sql
-- Tabelas de fontes, documentos, versões, trechos, histórico e runs da
-- biblioteca jurídica. Estende a infraestrutura existente (knowledge_*)
-- sem duplicar tabelas operacionais dos agentes.
-- ============================================================================

-- ------------------------------------------------------------
-- 1. Fontes jurídicas (legislação, tribunais, CNJ, portais oficiais)
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.knowledge_legal_sources (
  id text PRIMARY KEY DEFAULT ('lsrc_' || replace(gen_random_uuid()::text, '-', '')),
  nome text NOT NULL CHECK (char_length(btrim(nome)) >= 2 AND char_length(nome) <= 200),
  instituicao text NOT NULL DEFAULT '',
  url text NOT NULL,
  categoria text NOT NULL DEFAULT 'legislacao_federal' CHECK (categoria IN (
    'legislacao_federal',
    'legislacao_estadual',
    'legislacao_municipal',
    'cnj',
    'stf',
    'stj',
    'trf',
    'tj',
    'tribunal',
    'diario_oficial',
    'camara_deputados',
    'senado_federal',
    'lexml',
    'outra'
  )),
  tipo_fonte text NOT NULL DEFAULT 'portal_legislacao' CHECK (tipo_fonte IN (
    'portal_legislacao',
    'portal_tribunal',
    'repositorio',
    'diario_oficial',
    'api_publica',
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

CREATE INDEX IF NOT EXISTS idx_legal_sources_situacao ON public.knowledge_legal_sources(situacao);
CREATE INDEX IF NOT EXISTS idx_legal_sources_categoria ON public.knowledge_legal_sources(categoria);

-- ------------------------------------------------------------
-- 2. Documentos jurídicos (leis, acórdãos, decisões, atos normativos)
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.knowledge_legal_documents (
  id text PRIMARY KEY DEFAULT ('ldoc_' || replace(gen_random_uuid()::text, '-', '')),
  source_id text NOT NULL REFERENCES public.knowledge_legal_sources(id) ON DELETE CASCADE,
  numero_ato text, -- número da lei, decreto, resolução, etc.
  ano_ato integer,
  tipo_ato text NOT NULL DEFAULT 'outro' CHECK (tipo_ato IN (
    'constitucao',
    'lei',
    'decreto_lei',
    'decreto',
    'medida_provisoria',
    'resolucao',
    'portaria',
    'instrucao_normativa',
    'acordao',
    'decisao_monocratica',
    'súmula',
    'tema',
    'orientacao_jurisprudencial',
    'informativo',
    'processo_judicial',
    'laudo_pericial_judicial',
    'parecer_tecnico',
    'quesitos',
    'impugnacao',
    'esclarecimento',
    'doutrina',
    'outro'
  )),
  ementa text,
  titulo text NOT NULL,
  autor_orgao text, -- tribunal, câmara, senado, etc.
  juriscao text DEFAULT 'federal' CHECK (juriscao IN ('federal', 'estadual', 'municipal')),
  uf text CHECK (char_length(uf) <= 2),
  data_publicacao date,
  data_vigencia date,
  texto_consolidado boolean NOT NULL DEFAULT false, -- se é texto consolidado com alterações
  versao text, -- versão do texto (ex: "atualizado até LEI X/YYYY")
  situacao text NOT NULL DEFAULT 'vigente' CHECK (situacao IN (
    'vigente',
    'revogado',
    'parcialmente_revogado',
    'alterado',
    'historico',
    'suspendido'
  )),
  assunto_juridico text[] NOT NULL DEFAULT '{}', -- propriedade, desapropriação, perícia, etc.
  ramo_direito text[] NOT NULL DEFAULT '{}', -- civil, processual, administrativo, constitucional, etc.
  numero_processo text, -- para jurisprudência e processos
  classe_processual text,
  tribunal text,
  relator text,
  data_julgamento date,
  tipo_decisao text, -- acórdão, decisão monocrática, etc.
  repercussao_geral boolean NOT NULL DEFAULT false,
  repetitivo boolean NOT NULL DEFAULT false,
  url_original text NOT NULL,
  sha256 text NOT NULL UNIQUE,
  storage_bucket text NOT NULL DEFAULT 'knowledge-documents',
  storage_path text NOT NULL,
  tamanho_bytes bigint NOT NULL,
  mime_type text NOT NULL,
  paginas integer,
  condicoes_uso text,
  status_processamento text NOT NULL DEFAULT 'recebido' CHECK (status_processamento IN (
    'recebido',
    'baixado',
    'processado',
    'indexado',
    'erro',
    'revisao_licenca'
  )),
  indexado_em timestamptz,
  criado_em timestamptz NOT NULL DEFAULT now(),
  atualizado_em timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_legal_documents_source ON public.knowledge_legal_documents(source_id);
CREATE INDEX IF NOT EXISTS idx_legal_documents_sha256 ON public.knowledge_legal_documents(sha256);
CREATE INDEX IF NOT EXISTS idx_legal_documents_status ON public.knowledge_legal_documents(status_processamento);
CREATE INDEX IF NOT EXISTS idx_legal_documents_assunto ON public.knowledge_legal_documents USING gin(assunto_juridico);
CREATE INDEX IF NOT EXISTS idx_legal_documents_ramo ON public.knowledge_legal_documents USING gin(ramo_direito);
CREATE INDEX IF NOT EXISTS idx_legal_documents_tipo ON public.knowledge_legal_documents(tipo_ato);
CREATE INDEX IF NOT EXISTS idx_legal_documents_processo ON public.knowledge_legal_documents(numero_processo);
CREATE INDEX IF NOT EXISTS idx_legal_documents_tribunal ON public.knowledge_legal_documents(tribunal);
CREATE INDEX IF NOT EXISTS idx_legal_documents_data_pub ON public.knowledge_legal_documents(data_publicacao);

-- ------------------------------------------------------------
-- 3. Versões de documentos jurídicos (histórico legislativo)
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.knowledge_legal_document_versions (
  id text PRIMARY KEY DEFAULT ('ldv_' || replace(gen_random_uuid()::text, '-', '')),
  document_id text NOT NULL REFERENCES public.knowledge_legal_documents(id) ON DELETE CASCADE,
  versao text NOT NULL,
  texto_consolidado boolean NOT NULL DEFAULT false,
  norma_modificadora text, -- ato que alterou esta versão
  data_publicacao date,
  url_original text,
  sha256 text,
  storage_bucket text,
  storage_path text,
  criado_em timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_legal_versions_document ON public.knowledge_legal_document_versions(document_id);

-- ------------------------------------------------------------
-- 4. Trechos jurídicos (unidade de indexação: artigo, parágrafo, inciso, alínea)
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.knowledge_legal_chunks (
  id text PRIMARY KEY DEFAULT ('lchk_' || replace(gen_random_uuid()::text, '-', '')),
  document_id text NOT NULL REFERENCES public.knowledge_legal_documents(id) ON DELETE CASCADE,
  artigo text,
  paragrafo text,
  inciso text,
  alinea text,
  capitulo text,
  secao text,
  pagina integer,
  ordem integer NOT NULL DEFAULT 0,
  conteudo text NOT NULL,
  conteudo_estruturado jsonb NOT NULL DEFAULT '{}'::jsonb, -- estrutura hierárquica do dispositivo
  metadados jsonb NOT NULL DEFAULT '{}'::jsonb,
  embedding jsonb, -- vetor de embeddings quando disponível
  embedding_model text,
  criado_em timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_legal_chunks_document ON public.knowledge_legal_chunks(document_id, ordem);
CREATE INDEX IF NOT EXISTS idx_legal_chunks_artigo ON public.knowledge_legal_chunks(artigo);
CREATE INDEX IF NOT EXISTS idx_legal_chunks_embedding ON public.knowledge_legal_chunks(embedding_model) WHERE embedding IS NOT NULL;

-- ------------------------------------------------------------
-- 5. Histórico de processamento (auditabilidade e retomada)
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.knowledge_legal_processing_history (
  id text PRIMARY KEY DEFAULT ('lph_' || replace(gen_random_uuid()::text, '-', '')),
  execution_id text,
  source_id text REFERENCES public.knowledge_legal_sources(id) ON DELETE SET NULL,
  document_id text REFERENCES public.knowledge_legal_documents(id) ON DELETE SET NULL,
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

CREATE INDEX IF NOT EXISTS idx_legal_history_document ON public.knowledge_legal_processing_history(document_id);
CREATE INDEX IF NOT EXISTS idx_legal_history_execution ON public.knowledge_legal_processing_history(execution_id);
CREATE INDEX IF NOT EXISTS idx_legal_history_created ON public.knowledge_legal_processing_history(criado_em DESC);

-- ------------------------------------------------------------
-- 6. Runs de ingestão jurídica
-- ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.knowledge_legal_ingestion_runs (
  id text PRIMARY KEY DEFAULT ('lir_' || replace(gen_random_uuid()::text, '-', '')),
  source_id text REFERENCES public.knowledge_legal_sources(id) ON DELETE SET NULL,
  status text NOT NULL DEFAULT 'em_andamento' CHECK (status IN ('em_andamento', 'concluido', 'falhou', 'parcial')),
  documentos_encontrados integer NOT NULL DEFAULT 0,
  documentos_baixados integer NOT NULL DEFAULT 0,
  documentos_processados integer NOT NULL DEFAULT 0,
  trechos_indexados integer NOT NULL DEFAULT 0,
  erro text,
  iniciado_em timestamptz NOT NULL DEFAULT now(),
  finalizado_em timestamptz
);

CREATE INDEX IF NOT EXISTS idx_legal_runs_source ON public.knowledge_legal_ingestion_runs(source_id);
CREATE INDEX IF NOT EXISTS idx_legal_runs_status ON public.knowledge_legal_ingestion_runs(status);

-- ------------------------------------------------------------
-- 7. Triggers de updated_at (reutiliza helper existente do esquema inicial)
-- ------------------------------------------------------------
DROP TRIGGER IF EXISTS trg_legal_sources_updated_at ON public.knowledge_legal_sources;
CREATE TRIGGER trg_legal_sources_updated_at
  BEFORE UPDATE ON public.knowledge_legal_sources
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_legal_documents_updated_at ON public.knowledge_legal_documents;
CREATE TRIGGER trg_legal_documents_updated_at
  BEFORE UPDATE ON public.knowledge_legal_documents
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
