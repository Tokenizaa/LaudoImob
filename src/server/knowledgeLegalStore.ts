/**
 * Camada de acesso aos dados da Biblioteca Jurídica e Judicial.
 *
 * Reutiliza a mesma infraestrutura da Biblioteca Documental Técnica
 * (knowledgeStore.ts): cliente administrativo (SUPABASE_SERVICE_ROLE_KEY),
 * RLS no banco, hash SHA-256 para detecção de duplicidade, histórico de
 * processamento e runs de ingestão.
 *
 * Reutiliza as tabelas criadas em supabase/migrations/20261224090003_*.sql
 * e 20261224090004_*.sql.
 */

import { getSupabaseAdminClient, isSupabaseAdminConfigured } from './supabaseAdmin.ts';
import type {
  KnowledgeLegalChunk,
  KnowledgeLegalChunkCreateInput,
  KnowledgeLegalDocument,
  KnowledgeLegalDocumentCreateInput,
  KnowledgeLegalDocumentVersion,
  KnowledgeLegalDocumentVersionCreateInput,
  KnowledgeLegalIngestionRun,
  KnowledgeLegalIngestionRunCreateInput,
  KnowledgeLegalProcessingHistory,
  KnowledgeLegalProcessingHistoryCreateInput,
  KnowledgeLegalSearchResult,
  KnowledgeLegalSource,
  KnowledgeLegalSourceCreateInput,
} from '../types/knowledgeLegal.ts';

class KnowledgeLegalStoreUnavailable extends Error {
  constructor(message = 'Supabase Admin não configurado para a Biblioteca Jurídica.') {
    super(message);
    this.name = 'KnowledgeLegalStoreUnavailable';
  }
}

function requireAdmin(): ReturnType<typeof getSupabaseAdminClient> {
  if (!isSupabaseAdminConfigured()) {
    throw new KnowledgeLegalStoreUnavailable();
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

export { KnowledgeLegalStoreUnavailable };

// ---------------------------------------------------------------------------
// Fontes jurídicas
// ---------------------------------------------------------------------------

export interface ListLegalSourceFilters {
  categoria?: string;
  situacao?: string;
  instituicao?: string;
  limit?: number;
}

export async function listKnowledgeLegalSources(
  filters: ListLegalSourceFilters = {},
): Promise<KnowledgeLegalSource[]> {
  const db = requireAdmin();
  let query = db.from('knowledge_legal_sources').select('*').order('nome', { ascending: true });
  if (filters.categoria) query = query.eq('categoria', filters.categoria);
  if (filters.situacao) query = query.eq('situacao', filters.situacao);
  if (filters.instituicao) query = query.ilike('instituicao', `%${filters.instituicao}%`);
  if (filters.limit && Number.isFinite(filters.limit) && filters.limit > 0) {
    query = query.limit(Math.min(500, Math.floor(filters.limit)));
  }
  const { data, error } = await query;
  if (error) throw new Error(error.message);
  return (data ?? []).map((row) =>
    rowToCamel<KnowledgeLegalSource>(row as Record<string, unknown>),
  );
}

export async function getKnowledgeLegalSource(
  id: string,
): Promise<KnowledgeLegalSource | null> {
  const db = requireAdmin();
  const { data, error } = await db
    .from('knowledge_legal_sources')
    .select('*')
    .eq('id', id)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) return null;
  return rowToCamel<KnowledgeLegalSource>(data as Record<string, unknown>);
}

export async function createKnowledgeLegalSource(
  input: KnowledgeLegalSourceCreateInput,
  createdBy: string,
): Promise<KnowledgeLegalSource> {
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
  const { data, error } = await db
    .from('knowledge_legal_sources')
    .insert(row)
    .select('*')
    .single();
  if (error) throw new Error(error.message);
  return rowToCamel<KnowledgeLegalSource>(data as Record<string, unknown>);
}

export async function updateKnowledgeLegalSource(
  id: string,
  patch: Partial<KnowledgeLegalSourceCreateInput>,
): Promise<KnowledgeLegalSource> {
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
    .from('knowledge_legal_sources')
    .update(updates)
    .eq('id', id)
    .select('*')
    .single();
  if (error) throw new Error(error.message);
  if (!data) throw new Error('Fonte jurídica não encontrada.');
  return rowToCamel<KnowledgeLegalSource>(data as Record<string, unknown>);
}

export async function setLegalSourceLastCollection(
  id: string,
  status: KnowledgeLegalSource['situacao'] = 'ativa',
): Promise<void> {
  const db = requireAdmin();
  const nowIso = new Date().toISOString();
  const { error } = await db
    .from('knowledge_legal_sources')
    .update({ ultima_coleta: nowIso, situacao: status, atualizado_em: nowIso })
    .eq('id', id);
  if (error) throw new Error(error.message);
}

// ---------------------------------------------------------------------------
// Documentos jurídicos
// ---------------------------------------------------------------------------

export interface ListLegalDocumentFilters {
  sourceId?: string;
  status?: string;
  tipoAto?: string;
  juriscao?: string;
  uf?: string;
  tribunal?: string;
  assuntoJuridico?: string;
  ramoDireito?: string;
  situacao?: string;
  textoConsolidado?: boolean;
  numeroProcesso?: string;
  search?: string;
  limit?: number;
  offset?: number;
}

export async function listKnowledgeLegalDocuments(
  filters: ListLegalDocumentFilters = {},
): Promise<KnowledgeLegalDocument[]> {
  const db = requireAdmin();
  let query = db
    .from('knowledge_legal_documents')
    .select('*, knowledge_legal_sources(nome, instituicao)');
  if (filters.sourceId) query = query.eq('source_id', filters.sourceId);
  if (filters.status) query = query.eq('status_processamento', filters.status);
  if (filters.tipoAto) query = query.eq('tipo_ato', filters.tipoAto);
  if (filters.juriscao) query = query.eq('juriscao', filters.juriscao);
  if (filters.uf) query = query.eq('uf', filters.uf);
  if (filters.tribunal) query = query.ilike('tribunal', `%${filters.tribunal}%`);
  if (filters.assuntoJuridico) {
    query = query.filter('assunto_juridico', 'cs', `{${filters.assuntoJuridico}}`);
  }
  if (filters.ramoDireito) {
    query = query.filter('ramo_direito', 'cs', `{${filters.ramoDireito}}`);
  }
  if (filters.situacao) query = query.eq('situacao', filters.situacao);
  if (filters.textoConsolidado !== undefined) {
    query = query.eq('texto_consolidado', filters.textoConsolidado);
  }
  if (filters.numeroProcesso) {
    query = query.ilike('numero_processo', `%${filters.numeroProcesso}%`);
  }
  if (filters.search) {
    const term = `%${filters.search}%`;
    query = query.or(`titulo.ilike.${term},ementa.ilike.${term},autor_orgao.ilike.${term}`);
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
    const mapped = rowToCamel<KnowledgeLegalDocument & {
      knowledge_legal_sources?: unknown;
    }>(row as Record<string, unknown>);
    return {
      ...mapped,
      source_nome:
        mapped.knowledge_legal_sources &&
        typeof mapped.knowledge_legal_sources === 'object' &&
        !Array.isArray(mapped.knowledge_legal_sources)
          ? (mapped.knowledge_legal_sources as Record<string, unknown>).nome
          : undefined,
    } as KnowledgeLegalDocument;
  });
}

export async function getKnowledgeLegalDocument(
  id: string,
): Promise<KnowledgeLegalDocument | null> {
  const db = requireAdmin();
  const { data, error } = await db
    .from('knowledge_legal_documents')
    .select('*, knowledge_legal_sources(nome, instituicao)')
    .eq('id', id)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) return null;
  const mapped = rowToCamel<KnowledgeLegalDocument & {
    knowledge_legal_sources?: unknown;
  }>(data as Record<string, unknown>);
  return {
    ...mapped,
    source_nome:
      mapped.knowledge_legal_sources &&
      typeof mapped.knowledge_legal_sources === 'object' &&
      !Array.isArray(mapped.knowledge_legal_sources)
        ? (mapped.knowledge_legal_sources as Record<string, unknown>).nome
        : undefined,
  } as KnowledgeLegalDocument;
}

/**
 * Registra um documento jurídico baixado. Usa upsert por sha256 para evitar
 * duplicatas quando a mesma fonte é recrawlada (atualização incremental).
 */
export async function upsertKnowledgeLegalDocument(
  input: KnowledgeLegalDocumentCreateInput,
): Promise<{ document: KnowledgeLegalDocument; created: boolean }> {
  const db = requireAdmin();
  const nowIso = new Date().toISOString();
  const row = {
    source_id: input.source_id,
    numero_ato: input.numero_ato ?? null,
    ano_ato: input.ano_ato ?? null,
    tipo_ato: input.tipo_ato,
    ementa: input.ementa ?? null,
    titulo: input.titulo.trim(),
    autor_orgao: input.autor_orgao ?? null,
    juriscao: input.juriscao ?? 'federal',
    uf: input.uf ?? null,
    data_publicacao: input.data_publicacao ?? null,
    data_vigencia: input.data_vigencia ?? null,
    texto_consolidado: input.texto_consolidado ?? false,
    versao: input.versao ?? null,
    situacao: input.situacao ?? 'vigente',
    assunto_juridico: input.assunto_juridico ?? [],
    ramo_direito: input.ramo_direito ?? [],
    numero_processo: input.numero_processo ?? null,
    classe_processual: input.classe_processual ?? null,
    tribunal: input.tribunal ?? null,
    relator: input.relator ?? null,
    data_julgamento: input.data_julgamento ?? null,
    tipo_decisao: input.tipo_decisao ?? null,
    repercussao_geral: input.repercussao_geral ?? false,
    repetitivo: input.repetitivo ?? false,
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
    .from('knowledge_legal_documents')
    .select('id, status_processamento')
    .eq('sha256', input.sha256)
    .maybeSingle();
  if (selError) throw new Error(selError.message);

  if (existing) {
    // Documento já cadastrado por hash: não reescreve.
    return {
      document: rowToCamel<KnowledgeLegalDocument>(existing as Record<string, unknown>),
      created: false,
    };
  }

  const { data, error } = await db
    .from('knowledge_legal_documents')
    .insert(row)
    .select('*')
    .single();
  if (error) throw new Error(error.message);
  return { document: rowToCamel<KnowledgeLegalDocument>(data as Record<string, unknown>), created: true };
}

export async function updateLegalDocumentProcessing(
  id: string,
  patch: Partial<Pick<KnowledgeLegalDocument, 'status_processamento' | 'paginas' | 'indexado_em'>>,
): Promise<KnowledgeLegalDocument> {
  const db = requireAdmin();
  const updates: Record<string, unknown> = { atualizado_em: new Date().toISOString() };
  if (patch.status_processamento) updates.status_processamento = patch.status_processamento;
  if (patch.paginas !== undefined) updates.paginas = patch.paginas;
  if (patch.indexado_em !== undefined) updates.indexado_em = patch.indexado_em;
  const { data, error } = await db
    .from('knowledge_legal_documents')
    .update(updates)
    .eq('id', id)
    .select('*')
    .single();
  if (error) throw new Error(error.message);
  if (!data) throw new Error('Documento jurídico não encontrado.');
  return rowToCamel<KnowledgeLegalDocument>(data as Record<string, unknown>);
}

export async function deleteKnowledgeLegalDocument(id: string): Promise<void> {
  const db = requireAdmin();
  const { error } = await db.from('knowledge_legal_documents').delete().eq('id', id);
  if (error) throw new Error(error.message);
}

export async function documentExistsByLegalSha256(sha256: string): Promise<string | null> {
  const db = requireAdmin();
  const { data, error } = await db
    .from('knowledge_legal_documents')
    .select('id')
    .eq('sha256', sha256)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return (data as { id: string } | null)?.id ?? null;
}

// ---------------------------------------------------------------------------
// Versões de documentos jurídicos
// ---------------------------------------------------------------------------

export async function createLegalDocumentVersion(
  input: KnowledgeLegalDocumentVersionCreateInput,
): Promise<KnowledgeLegalDocumentVersion> {
  const db = requireAdmin();
  const row = {
    document_id: input.document_id,
    versao: input.versao,
    texto_consolidado: input.texto_consolidado ?? false,
    norma_modificadora: input.norma_modificadora ?? null,
    data_publicacao: input.data_publicacao ?? null,
    url_original: input.url_original ?? null,
    sha256: input.sha256 ?? null,
    storage_bucket: input.storage_bucket ?? null,
    storage_path: input.storage_path ?? null,
    criado_em: new Date().toISOString(),
  };
  const { data, error } = await db
    .from('knowledge_legal_document_versions')
    .insert(row)
    .select('*')
    .single();
  if (error) throw new Error(error.message);
  return rowToCamel<KnowledgeLegalDocumentVersion>(data as Record<string, unknown>);
}

export async function listLegalDocumentVersions(
  documentId: string,
): Promise<KnowledgeLegalDocumentVersion[]> {
  const db = requireAdmin();
  const { data, error } = await db
    .from('knowledge_legal_document_versions')
    .select('*')
    .eq('document_id', documentId)
    .order('versao', { ascending: false });
  if (error) throw new Error(error.message);
  return (data ?? []).map((row) =>
    rowToCamel<KnowledgeLegalDocumentVersion>(row as Record<string, unknown>),
  );
}

// ---------------------------------------------------------------------------
// Trechos jurídicos
// ---------------------------------------------------------------------------

export async function listKnowledgeLegalChunksByDocument(
  documentId: string,
): Promise<KnowledgeLegalChunk[]> {
  const db = requireAdmin();
  const { data, error } = await db
    .from('knowledge_legal_chunks')
    .select('*')
    .eq('document_id', documentId)
    .order('ordem', { ascending: true });
  if (error) throw new Error(error.message);
  return (data ?? []).map((row) =>
    rowToCamel<KnowledgeLegalChunk>(row as Record<string, unknown>),
  );
}

export async function replaceLegalDocumentChunks(
  documentId: string,
  chunks: KnowledgeLegalChunkCreateInput[],
): Promise<KnowledgeLegalChunk[]> {
  const db = requireAdmin();
  const nowIso = new Date().toISOString();
  const { error: delError } = await db
    .from('knowledge_legal_chunks')
    .delete()
    .eq('document_id', documentId);
  if (delError) throw new Error(delError.message);

  if (chunks.length === 0) return [];
  const rows: Record<string, unknown>[] = chunks.map((chunk, idx) => ({
    document_id: documentId,
    artigo: chunk.artigo ?? null,
    paragrafo: chunk.paragrafo ?? null,
    inciso: chunk.inciso ?? null,
    alinea: chunk.alinea ?? null,
    capitulo: chunk.capitulo ?? null,
    secao: chunk.secao ?? null,
    pagina: chunk.pagina ?? null,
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
    .from('knowledge_legal_chunks')
    .insert(rows)
    .select('*')
    .order('ordem', { ascending: true });
  if (error) throw new Error(error.message);
  return (data ?? []).map((row) =>
    rowToCamel<KnowledgeLegalChunk>(row as Record<string, unknown>),
  );
}

/**
 * Busca trechos jurídicos indexados com filtros. Retorna todos os trechos
 * candidatos para pontuação híbrida feita em memória.
 */
export async function searchKnowledgeLegalChunks(opts: {
  query?: string;
  categoria?: string;
  tipoAto?: string;
  juriscao?: string;
  uf?: string;
  tribunal?: string;
  assuntoJuridico?: string;
  ramoDireito?: string;
  situacao?: string;
  textoConsolidado?: boolean;
  sourceId?: string;
  limit?: number;
}): Promise<Array<KnowledgeLegalChunk & { document: Pick<KnowledgeLegalDocument, 'id' | 'titulo' | 'tipo_ato' | 'numero_ato' | 'ano_ato' | 'ementa' | 'autor_orgao' | 'juriscao' | 'uf' | 'data_publicacao' | 'data_vigencia' | 'versao' | 'situacao' | 'texto_consolidado' | 'url_original' | 'sha256' | 'status_processamento' | 'condicoes_uso' | 'indexado_em'> }>> {
  const db = requireAdmin();
  let query = db
    .from('knowledge_legal_chunks')
    .select(
      `*,
      document:knowledge_legal_documents(
        id, titulo, tipo_ato, numero_ato, ano_ato, ementa, autor_orgao,
        juriscao, uf, data_publicacao, data_vigencia, versao, situacao,
        texto_consolidado, url_original, sha256, status_processamento,
        condicoes_uso, indexado_em
      )`,
    );
  if (opts.sourceId) query = query.eq('document_id', opts.sourceId);
  if (opts.query?.trim()) {
    const tsQuery = buildKnowledgeTsQuery(opts.query);
    if (tsQuery) query = query.textSearch('search_vector', tsQuery, { type: 'websearch', config: 'portuguese' });
  }
  // Exclude duplicate captures, drafts and documents awaiting legal review.
  query = query.eq('document:knowledge_legal_documents.status_processamento', 'indexado');
  if (opts.tipoAto) query = query.eq('document:knowledge_legal_documents.tipo_ato', opts.tipoAto);
  if (opts.juriscao) {
    query = query.eq('document:knowledge_legal_documents.juriscao', opts.juriscao);
  }
  if (opts.uf) query = query.eq('document:knowledge_legal_documents.uf', opts.uf);
  if (opts.tribunal) {
    query = query.ilike('document:knowledge_legal_documents.tribunal', `%${opts.tribunal}%`);
  }
  if (opts.assuntoJuridico) {
    query = query.filter('document:knowledge_legal_documents.assunto_juridico', 'cs', `{${opts.assuntoJuridico}}`);
  }
  if (opts.ramoDireito) {
    query = query.filter('document:knowledge_legal_documents.ramo_direito', 'cs', `{${opts.ramoDireito}}`);
  }
  if (opts.situacao) {
    query = query.eq('document:knowledge_legal_documents.situacao', opts.situacao);
  }
  if (opts.textoConsolidado !== undefined) {
    query = query.eq('document:knowledge_legal_documents.texto_consolidado', opts.textoConsolidado);
  }
  query = query.order('criado_em', { ascending: false });
  if (opts.limit && Number.isFinite(opts.limit) && opts.limit > 0) {
    query = query.limit(Math.min(5000, Math.floor(opts.limit)));
  }
  const { data, error } = await query;
  if (error) throw new Error(error.message);
  let rows = (data ?? []) as Array<Record<string, unknown>>;
  if (rows.length === 0 && opts.query?.trim()) {
    const { data: fuzzyData, error: fuzzyError } = await db.rpc('search_knowledge_legal_chunks_fuzzy', {
      p_query: opts.query,
      p_limit: opts.limit ?? 200,
      p_tipo_ato: opts.tipoAto ?? null,
      p_juriscao: opts.juriscao ?? null,
      p_uf: opts.uf ?? null,
      p_tribunal: opts.tribunal ?? null,
      p_assunto_juridico: opts.assuntoJuridico ?? null,
      p_ramo_direito: opts.ramoDireito ?? null,
      p_situacao: opts.situacao ?? null,
      p_texto_consolidado: opts.textoConsolidado ?? null,
      p_document_id: opts.sourceId ?? null,
    });
    if (fuzzyError) throw new Error(fuzzyError.message);
    rows = (fuzzyData ?? []) as Array<Record<string, unknown>>;
  }
  return rows.map((row) => {
    const mapped = rowToCamel<KnowledgeLegalChunk & { document?: unknown }>(
      row as Record<string, unknown>,
    );
    return {
      ...mapped,
      document: mapped.document
        ? (mapped.document as Record<string, unknown>)
        : ({} as Record<string, unknown>),
    } as unknown as KnowledgeLegalChunk & {
      document: Pick<
        KnowledgeLegalDocument,
        | 'id'
        | 'titulo'
        | 'tipo_ato'
        | 'numero_ato'
        | 'ano_ato'
        | 'ementa'
        | 'autor_orgao'
        | 'juriscao'
        | 'uf'
        | 'data_publicacao'
        | 'data_vigencia'
        | 'versao'
        | 'situacao'
        | 'texto_consolidado'
        | 'url_original'
        | 'sha256'
        | 'status_processamento'
        | 'condicoes_uso'
        | 'indexado_em'
      >;
    };
  });
}

/** Busca os melhores dispositivos jurídicos diretamente pelo índice PGVector. */
export async function searchKnowledgeLegalChunksByVector(opts: {
  queryEmbedding: number[];
  limit?: number;
  tipoAto?: string;
  juriscao?: string;
  uf?: string;
  tribunal?: string;
  assuntoJuridico?: string;
  ramoDireito?: string;
  situacao?: string;
  textoConsolidado?: boolean;
  sourceId?: string;
}): Promise<Array<KnowledgeLegalChunk & { document: Record<string, unknown>; vectorSimilarity: number }>> {
  const db = requireAdmin();
  const { data, error } = await db.rpc('search_knowledge_legal_chunks_vector', {
    p_query_embedding: `[${opts.queryEmbedding.join(',')}]`,
    p_limit: opts.limit ?? 100,
    p_tipo_ato: opts.tipoAto ?? null,
    p_juriscao: opts.juriscao ?? null,
    p_uf: opts.uf ?? null,
    p_tribunal: opts.tribunal ?? null,
    p_assunto_juridico: opts.assuntoJuridico ?? null,
    p_ramo_direito: opts.ramoDireito ?? null,
    p_situacao: opts.situacao ?? null,
    p_texto_consolidado: opts.textoConsolidado ?? null,
    p_document_id: opts.sourceId ?? null,
  });
  if (error) throw new Error(`Falha na busca vetorial jurídica: ${error.message}`);
  return (data ?? []).map((row: Record<string, unknown>) => {
    const mapped = rowToCamel<KnowledgeLegalChunk & { document?: unknown; similarity?: number }>(row as Record<string, unknown>);
    return {
      ...mapped,
      document: mapped.document && typeof mapped.document === 'object' ? mapped.document as Record<string, unknown> : {},
      vectorSimilarity: Number(mapped.similarity ?? 0),
    };
  });
}

// ---------------------------------------------------------------------------
// Histórico e runs jurídicos
// ---------------------------------------------------------------------------

export async function recordLegalProcessingHistory(
  input: KnowledgeLegalProcessingHistoryCreateInput,
): Promise<KnowledgeLegalProcessingHistory> {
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
    .from('knowledge_legal_processing_history')
    .insert(row)
    .select('*')
    .single();
  if (error) throw new Error(error.message);
  return rowToCamel<KnowledgeLegalProcessingHistory>(data as Record<string, unknown>);
}

export async function listLegalProcessingHistory(opts: {
  documentId?: string;
  sourceId?: string;
  executionId?: string;
  limit?: number;
}): Promise<KnowledgeLegalProcessingHistory[]> {
  const db = requireAdmin();
  let query = db
    .from('knowledge_legal_processing_history')
    .select('*')
    .order('criado_em', { ascending: false });
  if (opts.documentId) query = query.eq('document_id', opts.documentId);
  if (opts.sourceId) query = query.eq('source_id', opts.sourceId);
  if (opts.executionId) query = query.eq('execution_id', opts.executionId);
  if (opts.limit && Number.isFinite(opts.limit) && opts.limit > 0) {
    query = query.limit(Math.min(1000, Math.floor(opts.limit)));
  }
  const { data, error } = await query;
  if (error) throw new Error(error.message);
  return (data ?? []).map((row) =>
    rowToCamel<KnowledgeLegalProcessingHistory>(row as Record<string, unknown>),
  );
}

export async function createLegalIngestionRun(
  input: KnowledgeLegalIngestionRunCreateInput,
): Promise<KnowledgeLegalIngestionRun> {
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
  const { data, error } = await db
    .from('knowledge_legal_ingestion_runs')
    .insert(row)
    .select('*')
    .single();
  if (error) throw new Error(error.message);
  return rowToCamel<KnowledgeLegalIngestionRun>(data as Record<string, unknown>);
}

export async function completeLegalIngestionRun(
  id: string,
  patch: {
    status?: KnowledgeLegalIngestionRun['status'];
    erro?: string | null;
    documentos_encontrados?: number;
    documentos_baixados?: number;
    documentos_processados?: number;
    trechos_indexados?: number;
  },
): Promise<KnowledgeLegalIngestionRun> {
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
    .from('knowledge_legal_ingestion_runs')
    .update(updates)
    .eq('id', id)
    .select('*')
    .single();
  if (error) throw new Error(error.message);
  if (!data) throw new Error('Run de ingestão jurídica não encontrado.');
  return rowToCamel<KnowledgeLegalIngestionRun>(data as Record<string, unknown>);
}

export async function getLegalIngestionRun(
  id: string,
): Promise<KnowledgeLegalIngestionRun | null> {
  const db = requireAdmin();
  const { data, error } = await db
    .from('knowledge_legal_ingestion_runs')
    .select('*')
    .eq('id', id)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) return null;
  return rowToCamel<KnowledgeLegalIngestionRun>(data as Record<string, unknown>);
}

// ---------------------------------------------------------------------------
// View consolidada para busca (documento + trechos)
// ---------------------------------------------------------------------------

export async function getKnowledgeLegalDocumentWithChunks(
  id: string,
): Promise<{ document: KnowledgeLegalDocument; chunks: KnowledgeLegalChunk[] } | null> {
  const document = await getKnowledgeLegalDocument(id);
  if (!document) return null;
  const chunks = await listKnowledgeLegalChunksByDocument(id);
  return { document, chunks };
}
