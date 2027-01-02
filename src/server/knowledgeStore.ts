/**
 * Camada de acesso aos dados da Biblioteca Documental Técnica.
 *
 * Todas as operações usam o cliente administrativo (SUPABASE_SERVICE_ROLE_KEY):
 * o crawler e os endpoints administrativos executam com privilégios de serviço.
 * A leitura pública filtrada por autenticado é protegida por RLS no banco e
 * por regras de permissões nos handlers de API.
 *
 * Reutiliza as tabelas criadas em supabase/migrations/20261224090000_*.sql.
 */

import { getSupabaseAdminClient, isSupabaseAdminConfigured } from './supabaseAdmin.ts';
import type {
  KnowledgeChunk,
  KnowledgeChunkCreateInput,
  KnowledgeDocument,
  KnowledgeDocumentCreateInput,
  KnowledgeIngestionRun,
  KnowledgeIngestionRunCreateInput,
  KnowledgeProcessingHistory,
  KnowledgeProcessingHistoryCreateInput,
  KnowledgeProcessingStatus,
  KnowledgeSearchResult,
  KnowledgeSource,
  KnowledgeSourceCreateInput,
} from '../types/knowledge.ts';

class KnowledgeStoreUnavailable extends Error {
  constructor(message = 'Supabase Admin não configurado para a Biblioteca Documental.') {
    super(message);
    this.name = 'KnowledgeStoreUnavailable';
  }
}

function requireAdmin(): ReturnType<typeof getSupabaseAdminClient> {
  if (!isSupabaseAdminConfigured()) {
    throw new KnowledgeStoreUnavailable();
  }
  return getSupabaseAdminClient();
}

function buildKnowledgeTsQuery(query: string): string {
  const stopWords = new Set(['de', 'do', 'da', 'dos', 'das', 'em', 'no', 'na', 'nos', 'nas', 'para', 'por', 'com', 'sem', 'uma', 'uns', 'umas', 'que', 'como', 'sobre', 'entre', 'este', 'esta', 'isso', 'esse', 'essa', 'mais', 'menos', 'muito', 'muita', 'tambem', 'qual', 'quais', 'sao']);
  const terms = (query.toLocaleLowerCase('pt-BR').match(/[\p{L}\p{N}]{2,}/gu) ?? [])
    .filter((term) => !stopWords.has(term));
  return [...new Set(terms)].slice(0, 12).join(' OR ');
}

function rowToCamel<T>(row: Record<string, unknown>): T {
  const mapped: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(row)) {
    const camel = key.replace(/_([a-z])/g, (_match, letter) => letter.toUpperCase());
    mapped[camel] = value;
  }
  return mapped as T;
}

export { KnowledgeStoreUnavailable };

// ---------------------------------------------------------------------------
// Fontes
// ---------------------------------------------------------------------------

export interface ListSourceFilters {
  categoria?: string;
  situacao?: string;
  instituicao?: string;
  limit?: number;
}

export async function listKnowledgeSources(
  filters: ListSourceFilters = {},
): Promise<KnowledgeSource[]> {
  const db = requireAdmin();
  let query = db.from('knowledge_sources').select('*').order('nome', { ascending: true });
  if (filters.categoria) query = query.eq('categoria', filters.categoria);
  if (filters.situacao) query = query.eq('situacao', filters.situacao);
  if (filters.instituicao) query = query.ilike('instituicao', `%${filters.instituicao}%`);
  if (filters.limit && Number.isFinite(filters.limit) && filters.limit > 0) {
    query = query.limit(Math.min(500, Math.floor(filters.limit)));
  }
  const { data, error } = await query;
  if (error) throw new Error(error.message);
  return (data ?? []).map((row) => rowToCamel<KnowledgeSource>(row as Record<string, unknown>));
}

export async function getKnowledgeSource(id: string): Promise<KnowledgeSource | null> {
  const db = requireAdmin();
  const { data, error } = await db
    .from('knowledge_sources')
    .select('*')
    .eq('id', id)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) return null;
  return rowToCamel<KnowledgeSource>(data as Record<string, unknown>);
}

export async function createKnowledgeSource(
  input: KnowledgeSourceCreateInput,
  createdBy: string,
): Promise<KnowledgeSource> {
  const db = requireAdmin();
  const nowIso = new Date().toISOString();
  const row = {
    nome: input.nome.trim(),
    instituicao: input.instituicao.trim(),
    url: input.url.trim(),
    categoria: input.categoria,
    tipo_fonte: input.tipo_fonte,
    frequencia_verificacao: input.frequencia_verificacao || 'mensal',
    situacao: 'ativa',
    condicoes_acesso: input.condicoes_acesso ?? null,
    licenca: input.licenca ?? null,
    observacoes: input.observacoes ?? null,
    criado_em: nowIso,
    atualizado_em: nowIso,
  };
  const { data, error } = await db.from('knowledge_sources').insert(row).select('*').single();
  if (error) throw new Error(error.message);
  return rowToCamel<KnowledgeSource>(data as Record<string, unknown>);
}

export async function updateKnowledgeSource(
  id: string,
  patch: Partial<KnowledgeSourceCreateInput>,
): Promise<KnowledgeSource> {
  const db = requireAdmin();
  const updates: Record<string, unknown> = { atualizado_em: new Date().toISOString() };
  const fieldMap: Record<string, string> = {
    nome: 'nome',
    instituicao: 'instituicao',
    url: 'url',
    categoria: 'categoria',
    tipo_fonte: 'tipo_fonte',
    frequencia_verificacao: 'frequencia_verificacao',
    situacao: 'situacao',
    condicoes_acesso: 'condicoes_acesso',
    licenca: 'licenca',
    observacoes: 'observacoes',
  };
  for (const [key, value] of Object.entries(patch)) {
    const col = fieldMap[key];
    if (col && value !== undefined) updates[col] = value;
  }
  const { data, error } = await db
    .from('knowledge_sources')
    .update(updates)
    .eq('id', id)
    .select('*')
    .single();
  if (error) throw new Error(error.message);
  if (!data) throw new Error('Fonte não encontrada.');
  return rowToCamel<KnowledgeSource>(data as Record<string, unknown>);
}

export async function setSourceLastCollection(
  id: string,
  status: KnowledgeSource['situacao'] = 'ativa',
): Promise<void> {
  const db = requireAdmin();
  const nowIso = new Date().toISOString();
  const { error } = await db
    .from('knowledge_sources')
    .update({ ultima_coleta: nowIso, situacao: status, atualizado_em: nowIso })
    .eq('id', id);
  if (error) throw new Error(error.message);
}

// ---------------------------------------------------------------------------
// Documentos
// ---------------------------------------------------------------------------

export interface ListDocumentFilters {
  sourceId?: string;
  status?: KnowledgeProcessingStatus;
  tipoDocumental?: string;
  tema?: string;
  metodo?: string;
  instituicao?: string;
  search?: string;
  limit?: number;
  offset?: number;
}

export async function listKnowledgeDocuments(
  filters: ListDocumentFilters = {},
): Promise<KnowledgeDocument[]> {
  const db = requireAdmin();
  let query = db.from('knowledge_documents').select('*, knowledge_sources(nome, instituicao)');
  if (filters.sourceId) query = query.eq('source_id', filters.sourceId);
  if (filters.status) query = query.eq('status_processamento', filters.status);
  if (filters.tipoDocumental) query = query.eq('tipo_documental', filters.tipoDocumental);
  if (filters.instituicao) query = query.ilike('instituicao', `%${filters.instituicao}%`);
  if (filters.tema) {
    query = query.filter('assunto_tecnico', 'cs', `{${filters.tema}}`);
  }
  if (filters.metodo) {
    query = query.filter('metodo_avaliacao', 'cs', `{${filters.metodo}}`);
  }
  if (filters.search) {
    const term = `%${filters.search}%`;
    query = query.or(`titulo.ilike.${term},descricao.ilike.${term},autor.ilike.${term}`);
  }
  query = query.order('criado_em', { ascending: false });
  if (filters.limit && Number.isFinite(filters.limit) && filters.limit > 0) {
    query = query.limit(Math.min(1000, Math.floor(filters.limit)));
  }
  if (filters.offset && Number.isFinite(filters.offset) && filters.offset > 0) {
    query = query.range(filters.offset, filters.offset + (filters.limit ?? 1000) - 1);
  }
  const { data, error } = await query;
  if (error) throw new Error(error.message);
  return (data ?? []).map((row: Record<string, unknown>) => {
    const mapped = rowToCamel<KnowledgeDocument & { knowledge_sources?: unknown }>(
      row as Record<string, unknown>,
    );
    return {
      ...mapped,
      source_nome:
        mapped.knowledge_sources &&
        typeof mapped.knowledge_sources === 'object' &&
        !Array.isArray(mapped.knowledge_sources)
          ? (mapped.knowledge_sources as Record<string, unknown>).nome
          : undefined,
    } as KnowledgeDocument;
  });
}

export async function getKnowledgeDocument(id: string): Promise<KnowledgeDocument | null> {
  const db = requireAdmin();
  const { data, error } = await db
    .from('knowledge_documents')
    .select('*, knowledge_sources(nome, instituicao)')
    .eq('id', id)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) return null;
  const mapped = rowToCamel<KnowledgeDocument & { knowledge_sources?: unknown }>(
    data as Record<string, unknown>,
  );
  return {
    ...mapped,
    source_nome:
      mapped.knowledge_sources &&
      typeof mapped.knowledge_sources === 'object' &&
      !Array.isArray(mapped.knowledge_sources)
        ? (mapped.knowledge_sources as Record<string, unknown>).nome
        : undefined,
  } as KnowledgeDocument;
}

/**
 * Registra um documento baixado. Usa upsert por sha256 para evitar duplicatas
 * quando a mesma fonte é recrawlada (atualização incremental).
 */
export async function upsertKnowledgeDocument(
  input: KnowledgeDocumentCreateInput,
): Promise<{ document: KnowledgeDocument; created: boolean }> {
  const db = requireAdmin();
  const nowIso = new Date().toISOString();
  const row = {
    source_id: input.source_id,
    titulo: input.titulo.trim(),
    descricao: input.descricao ?? null,
    autor: input.autor ?? null,
    instituicao: input.instituicao ?? null,
    data_publicacao: input.data_publicacao ?? null,
    versao: input.versao ?? null,
    tipo_documental: input.tipo_documental,
    assunto_tecnico: input.assunto_tecnico ?? [],
    metodo_avaliacao: input.metodo_avaliacao ?? [],
    url_original: input.url_original.trim(),
    sha256: input.sha256,
    storage_bucket: input.storage_bucket,
    storage_path: input.storage_path,
    tamanho_bytes: input.tamanho_bytes,
    mime_type: input.mime_type,
    paginas: input.paginas ?? null,
    status_processamento: input.status_processamento ?? 'baixado',
    condicoes_uso: input.condicoes_uso ?? null,
    indexado_em: null,
    atualizado_em: nowIso,
  };
  const { data: existing, error: selError } = await db
    .from('knowledge_documents')
    .select('id, status_processamento')
    .eq('sha256', input.sha256)
    .maybeSingle();
  if (selError) throw new Error(selError.message);

  if (existing) {
    // Documento ja cadastrado por hash: nao reescreve (evita UPDATE que
    // dependeria de trigger de banco indisponível neste ambiente).
    return {
      document: rowToCamel<KnowledgeDocument>(existing as Record<string, unknown>),
      created: false,
    };
  }

  const { data, error } = await db.from('knowledge_documents').insert(row).select('*').single();
  if (error) throw new Error(error.message);
  return { document: rowToCamel<KnowledgeDocument>(data as Record<string, unknown>), created: true };
}

export async function updateDocumentProcessing(
  id: string,
  patch: Partial<Pick<KnowledgeDocument, 'status_processamento' | 'paginas' | 'indexado_em'>>,
): Promise<KnowledgeDocument> {
  const db = requireAdmin();
  const updates: Record<string, unknown> = { atualizado_em: new Date().toISOString() };
  if (patch.status_processamento) updates.status_processamento = patch.status_processamento;
  if (patch.paginas !== undefined) updates.paginas = patch.paginas;
  if (patch.indexado_em !== undefined) updates.indexado_em = patch.indexado_em;
  const { data, error } = await db
    .from('knowledge_documents')
    .update(updates)
    .eq('id', id)
    .select('*')
    .single();
  if (error) throw new Error(error.message);
  if (!data) throw new Error('Documento não encontrado.');
  return rowToCamel<KnowledgeDocument>(data as Record<string, unknown>);
}

export async function deleteKnowledgeDocument(id: string): Promise<void> {
  const db = requireAdmin();
  const { error } = await db.from('knowledge_documents').delete().eq('id', id);
  if (error) throw new Error(error.message);
}

export async function documentExistsBySha256(sha256: string): Promise<string | null> {
  const db = requireAdmin();
  const { data, error } = await db
    .from('knowledge_documents')
    .select('id')
    .eq('sha256', sha256)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return (data as { id: string } | null)?.id ?? null;
}

// ---------------------------------------------------------------------------
// Trechos
// ---------------------------------------------------------------------------

export async function listKnowledgeChunksByDocument(
  documentId: string,
): Promise<KnowledgeChunk[]> {
  const db = requireAdmin();
  const { data, error } = await db
    .from('knowledge_document_chunks')
    .select('*')
    .eq('document_id', documentId)
    .order('ordem', { ascending: true });
  if (error) throw new Error(error.message);
  return (data ?? []).map((row) =>
    rowToCamel<KnowledgeChunk>(row as Record<string, unknown>),
  );
}

export async function replaceDocumentChunks(
  documentId: string,
  chunks: KnowledgeChunkCreateInput[],
): Promise<KnowledgeChunk[]> {
  const db = requireAdmin();
  const nowIso = new Date().toISOString();
  const { error: delError } = await db
    .from('knowledge_document_chunks')
    .delete()
    .eq('document_id', documentId);
  if (delError) throw new Error(delError.message);

  if (chunks.length === 0) return [];
  const rows: Record<string, unknown>[] = chunks.map((chunk, idx) => ({
    document_id: documentId,
    pagina: chunk.pagina ?? null,
    secao: chunk.secao ?? null,
    subsecao: chunk.subsecao ?? null,
    ordem: chunk.ordem ?? idx,
    conteudo: chunk.conteudo,
    conteudo_estruturado: chunk.conteudo_estruturado ?? {},
    metadados: chunk.metadados ?? {},
    embedding: chunk.embedding ?? null,
    embedding_vector: chunk.embedding_vector ?? null,
    embedding_model: chunk.embedding_model ?? null,
    criado_em: nowIso,
  }));
  const { data, error } = await db
    .from('knowledge_document_chunks')
    .insert(rows)
    .select('*')
    .order('ordem', { ascending: true });
  if (error) throw new Error(error.message);
  return (data ?? []).map((row) =>
    rowToCamel<KnowledgeChunk>(row as Record<string, unknown>),
  );
}

/**
 * Busca trechos indexados com filtros. Retorna todos os trechos candidatos
 * (com embeddings quando existirem) para pontuação híbrida feita em memória.
 */
export async function searchKnowledgeChunks(opts: {
  query?: string;
  tema?: string;
  metodo?: string;
  tipoDocumental?: string;
  instituicao?: string;
  sourceId?: string;
  status?: KnowledgeProcessingStatus;
  limit?: number;
}): Promise<Array<KnowledgeChunk & { document: Pick<KnowledgeDocument, 'id' | 'titulo' | 'instituicao' | 'versao' | 'tipo_documental' | 'url_original' | 'sha256' | 'status_processamento' | 'condicoes_uso' | 'indexado_em'> }>> {
  const db = requireAdmin();
  let query = db
    .from('knowledge_document_chunks')
    .select(
      `*,
      document:knowledge_documents(id, titulo, instituicao, versao, tipo_documental, url_original, sha256, status_processamento, condicoes_uso, indexado_em)`,
    );
  if (opts.sourceId) query = query.eq('document_id', opts.sourceId);
  if (opts.query?.trim()) {
    const tsQuery = buildKnowledgeTsQuery(opts.query);
    if (tsQuery) query = query.textSearch('search_vector', tsQuery, { type: 'websearch', config: 'portuguese' });
  }
  // Only approved, fully classified documents participate in technical RAG by default.
  query = query.eq(
    'document:knowledge_documents.status_processamento',
    opts.status ?? 'indexado',
  );
  if (opts.tema) query = query.filter('document:knowledge_documents.assunto_tecnico', 'cs', `{${opts.tema}}`);
  if (opts.metodo) {
    query = query.filter('document:knowledge_documents.metodo_avaliacao', 'cs', `{${opts.metodo}}`);
  }
  if (opts.tipoDocumental) {
    query = query.eq('document:knowledge_documents.tipo_documental', opts.tipoDocumental);
  }
  if (opts.instituicao) {
    query = query.ilike('document:knowledge_documents.instituicao', `%${opts.instituicao}%`);
  }
  query = query.order('criado_em', { ascending: false });
  if (opts.limit && Number.isFinite(opts.limit) && opts.limit > 0) {
    query = query.limit(Math.min(5000, Math.floor(opts.limit)));
  }
  const { data, error } = await query;
  if (error) throw new Error(error.message);
  let rows = (data ?? []) as Array<Record<string, unknown>>;
  if (rows.length === 0 && opts.query?.trim()) {
    const { data: fuzzyData, error: fuzzyError } = await db.rpc('search_knowledge_document_chunks_fuzzy', {
      p_query: opts.query,
      p_limit: opts.limit ?? 200,
      p_tema: opts.tema ?? null,
      p_metodo: opts.metodo ?? null,
      p_tipo_documental: opts.tipoDocumental ?? null,
      p_instituicao: opts.instituicao ?? null,
      p_document_id: opts.sourceId ?? null,
    });
    if (fuzzyError) throw new Error(fuzzyError.message);
    rows = (fuzzyData ?? []) as Array<Record<string, unknown>>;
  }
  return rows.map((row) => {
    const mapped = rowToCamel<KnowledgeChunk & { document?: unknown }>(
      row as Record<string, unknown>,
    );
    return {
      ...mapped,
      document: mapped.document
        ? (mapped.document as Record<string, unknown>)
        : ({} as Record<string, unknown>),
    } as unknown as KnowledgeChunk & {
      document: Pick<
        KnowledgeDocument,
        | 'id'
        | 'titulo'
        | 'instituicao'
        | 'versao'
        | 'tipo_documental'
        | 'url_original'
        | 'sha256'
        | 'status_processamento'
        | 'condicoes_uso'
        | 'indexado_em'
      >;
    };
  });
}

/** Busca os melhores trechos técnicos diretamente pelo índice PGVector. */
export async function searchKnowledgeChunksByVector(opts: {
  queryEmbedding: number[];
  limit?: number;
  tema?: string;
  metodo?: string;
  tipoDocumental?: string;
  instituicao?: string;
  sourceId?: string;
}): Promise<Array<KnowledgeChunk & { document: Record<string, unknown>; vectorSimilarity: number }>> {
  const db = requireAdmin();
  const { data, error } = await db.rpc('search_knowledge_document_chunks_vector', {
    p_query_embedding: `[${opts.queryEmbedding.join(',')}]`,
    p_limit: opts.limit ?? 100,
    p_tema: opts.tema ?? null,
    p_metodo: opts.metodo ?? null,
    p_tipo_documental: opts.tipoDocumental ?? null,
    p_instituicao: opts.instituicao ?? null,
    p_document_id: opts.sourceId ?? null,
  });
  if (error) throw new Error(`Falha na busca vetorial técnica: ${error.message}`);
  return (data ?? []).map((row: Record<string, unknown>) => {
    const mapped = rowToCamel<KnowledgeChunk & { document?: unknown; similarity?: number }>(row as Record<string, unknown>);
    return {
      ...mapped,
      document: mapped.document && typeof mapped.document === 'object' ? mapped.document as Record<string, unknown> : {},
      vectorSimilarity: Number(mapped.similarity ?? 0),
    };
  });
}

// ---------------------------------------------------------------------------
// Histórico e runs
// ---------------------------------------------------------------------------

export async function recordProcessingHistory(
  input: KnowledgeProcessingHistoryCreateInput,
): Promise<KnowledgeProcessingHistory> {
  const db = requireAdmin();
  const row = {
    execution_id: input.execution_id ?? null,
    source_id: input.source_id ?? null,
    document_id: input.document_id ?? null,
    operacao: input.operacao,
    resultado: input.resultado,
    erro: input.erro ?? null,
    tentativas: input.tentativas ?? 0,
    tempo_processamento_ms: input.tempo_processamento_ms ?? null,
    metadados: input.metadados ?? {},
    criado_em: new Date().toISOString(),
  };
  const { data, error } = await db
    .from('knowledge_processing_history')
    .insert(row)
    .select('*')
    .single();
  if (error) throw new Error(error.message);
  return rowToCamel<KnowledgeProcessingHistory>(data as Record<string, unknown>);
}

export async function listProcessingHistory(opts: {
  documentId?: string;
  sourceId?: string;
  executionId?: string;
  limit?: number;
}): Promise<KnowledgeProcessingHistory[]> {
  const db = requireAdmin();
  let query = db.from('knowledge_processing_history').select('*').order('criado_em', { ascending: false });
  if (opts.documentId) query = query.eq('document_id', opts.documentId);
  if (opts.sourceId) query = query.eq('source_id', opts.sourceId);
  if (opts.executionId) query = query.eq('execution_id', opts.executionId);
  if (opts.limit && Number.isFinite(opts.limit) && opts.limit > 0) {
    query = query.limit(Math.min(1000, Math.floor(opts.limit)));
  }
  const { data, error } = await query;
  if (error) throw new Error(error.message);
  return (data ?? []).map((row) =>
    rowToCamel<KnowledgeProcessingHistory>(row as Record<string, unknown>),
  );
}

export async function createIngestionRun(
  input: KnowledgeIngestionRunCreateInput,
): Promise<KnowledgeIngestionRun> {
  const db = requireAdmin();
  const row = {
    source_id: input.source_id ?? null,
    status: 'em_andamento',
    documentos_encontrados: input.documentos_encontrados ?? 0,
    documentos_baixados: input.documentos_baixados ?? 0,
    documentos_processados: input.documentos_processados ?? 0,
    trechos_indexados: input.trechos_indexados ?? 0,
    erro: input.erro ?? null,
    iniciado_em: new Date().toISOString(),
    finalizado_em: null,
  };
  const { data, error } = await db.from('knowledge_ingestion_runs').insert(row).select('*').single();
  if (error) throw new Error(error.message);
  return rowToCamel<KnowledgeIngestionRun>(data as Record<string, unknown>);
}

export async function completeIngestionRun(
  id: string,
  patch: {
    status?: KnowledgeIngestionRun['status'];
    erro?: string | null;
    documentos_encontrados?: number;
    documentos_baixados?: number;
    documentos_processados?: number;
    trechos_indexados?: number;
  },
): Promise<KnowledgeIngestionRun> {
  const db = requireAdmin();
  const updates: Record<string, unknown> = { finalizado_em: new Date().toISOString() };
  if (patch.status) updates.status = patch.status;
  if (patch.erro !== undefined) updates.erro = patch.erro;
  for (const key of [
    'documentos_encontrados',
    'documentos_baixados',
    'documentos_processados',
    'trechos_indexados',
  ] as const) {
    if (typeof patch[key] === 'number') updates[key] = patch[key];
  }
  const { data, error } = await db
    .from('knowledge_ingestion_runs')
    .update(updates)
    .eq('id', id)
    .select('*')
    .single();
  if (error) throw new Error(error.message);
  if (!data) throw new Error('Run de ingestão não encontrado.');
  return rowToCamel<KnowledgeIngestionRun>(data as Record<string, unknown>);
}

export async function getIngestionRun(id: string): Promise<KnowledgeIngestionRun | null> {
  const db = requireAdmin();
  const { data, error } = await db
    .from('knowledge_ingestion_runs')
    .select('*')
    .eq('id', id)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) return null;
  return rowToCamel<KnowledgeIngestionRun>(data as Record<string, unknown>);
}

// ---------------------------------------------------------------------------
// View consolidada para busca (documento + trechos)
// ---------------------------------------------------------------------------

export async function getKnowledgeDocumentWithChunks(
  id: string,
): Promise<{ document: KnowledgeDocument; chunks: KnowledgeChunk[] } | null> {
  const document = await getKnowledgeDocument(id);
  if (!document) return null;
  const chunks = await listKnowledgeChunksByDocument(id);
  return { document, chunks };
}
