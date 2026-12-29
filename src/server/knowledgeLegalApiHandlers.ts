/**
 * Handlers da API da Biblioteca Jurídica e Judicial (/api/legal/*).
 *
 * Reutiliza o mesmo padrão de autorização da Biblioteca Documental Técnica:
 * leitura aberta a usuários autenticados; gravação e crawl restritos a
 * owner/admin da organização.
 */

import type { Request, Response } from 'express';
import type { AiAuthContext } from './aiSecurity.ts';
import {
  completeLegalIngestionRun,
  createLegalIngestionRun,
  createKnowledgeLegalSource,
  deleteKnowledgeLegalDocument,
  documentExistsByLegalSha256,
  getKnowledgeLegalDocument,
  getKnowledgeLegalDocumentWithChunks,
  getKnowledgeLegalSource,
  getLegalIngestionRun,
  listKnowledgeLegalDocuments,
  listKnowledgeLegalChunksByDocument,
  listKnowledgeLegalSources,
  listLegalDocumentVersions,
  listLegalProcessingHistory,
  recordLegalProcessingHistory,
  setLegalSourceLastCollection,
  updateLegalDocumentProcessing,
  updateKnowledgeLegalSource,
  upsertKnowledgeLegalDocument,
  type ListLegalDocumentFilters,
  type ListLegalSourceFilters,
} from './knowledgeLegalStore.ts';
import {
  crawlSource,
  downloadAndValidate,
  type CrawledFile,
} from './knowledgeCrawler.ts';
import { indexLegalDocumentFile } from './knowledgeLegalIndex.ts';
import {
  crossLegalTechnicalSearch,
  searchLegalKnowledge,
} from './knowledgeLegalRetrieval.ts';
import { getSupabaseAdminClient } from './supabaseAdmin.ts';
import type { KnowledgeLegalSource } from '../types/knowledgeLegal.ts';
import type { KnowledgeSource } from '../types/knowledge.ts';

function isAdmin(authCtx: AiAuthContext | undefined): boolean {
  return Boolean(authCtx && (authCtx.role === 'owner' || authCtx.role === 'admin'));
}

function requireAdminResponse(
  authCtx: AiAuthContext | undefined,
): { ok: true } | { ok: false; status: number; error: string } {
  if (!authCtx) {
    return { ok: false, status: 401, error: 'Contexto de autenticacao ausente.' };
  }
  if (!isAdmin(authCtx)) {
    return {
      ok: false,
      status: 403,
      error: 'Somente administradores da organizacao podem gerenciar a biblioteca jurídica.',
    };
  }
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Fontes jurídicas
// ---------------------------------------------------------------------------

export async function handleListKnowledgeLegalSources(
  req: Request,
  res: Response,
): Promise<void> {
  try {
    const filters: ListLegalSourceFilters = {};
    if (typeof req.query.categoria === 'string') filters.categoria = req.query.categoria;
    if (typeof req.query.situacao === 'string') filters.situacao = req.query.situacao;
    if (typeof req.query.instituicao === 'string') filters.instituicao = req.query.instituicao;
    const limit = req.query.limit ? Number(req.query.limit) : undefined;
    if (Number.isFinite(limit)) filters.limit = limit;
    const sources = await listKnowledgeLegalSources(filters);
    res.json({ count: sources.length, sources });
  } catch (error: unknown) {
    console.error('Erro ao listar fontes jurídicas:', error);
    res.status(500).json({ error: 'Falha ao listar fontes da biblioteca jurídica.' });
  }
}

export async function handleCreateKnowledgeLegalSource(
  req: Request,
  res: Response,
): Promise<void> {
  const authCtx = res.locals.aiAuth as AiAuthContext | undefined;
  const admin = requireAdminResponse(authCtx);
  if (!admin.ok) {
    res.status(admin.status).json({ error: admin.error });
    return;
  }
  try {
    const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
    const input = {
      nome: typeof body.nome === 'string' ? body.nome.trim() : '',
      instituicao: typeof body.instituicao === 'string' ? body.instituicao.trim() : '',
      url: typeof body.url === 'string' ? body.url.trim() : '',
      categoria: (typeof body.categoria === 'string' ? body.categoria : 'legislacao_federal') as any,
      tipo_fonte: (typeof body.tipo_fonte === 'string' ? body.tipo_fonte : 'portal_legislacao') as any,
      frequencia_verificacao: typeof body.frequencia_verificacao === 'string' ? body.frequencia_verificacao : 'mensal',
      condicoes_acesso: typeof body.condicoes_acesso === 'string' ? body.condicoes_acesso : undefined,
      licenca: typeof body.licenca === 'string' ? body.licenca : undefined,
      observacoes: typeof body.observacoes === 'string' ? body.observacoes : undefined,
    };
    if (!input.nome || !input.instituicao || !input.url) {
      res.status(400).json({ error: 'Nome, instituicao e url sao obrigatorios.' });
      return;
    }
    const source = await createKnowledgeLegalSource(input as any, authCtx!.uid);
    res.status(201).json({ source });
  } catch (error: unknown) {
    console.error('Erro ao criar fonte jurídica:', error);
    res.status(500).json({ error: 'Falha ao cadastrar fonte da biblioteca jurídica.' });
  }
}

export async function handleUpdateKnowledgeLegalSource(
  req: Request,
  res: Response,
): Promise<void> {
  const authCtx = res.locals.aiAuth as AiAuthContext | undefined;
  const admin = requireAdminResponse(authCtx);
  if (!admin.ok) {
    res.status(admin.status).json({ error: admin.error });
    return;
  }
  try {
    const { sourceId } = req.params;
    if (!sourceId || typeof sourceId !== 'string') {
      res.status(400).json({ error: 'sourceId e obrigatorio.' });
      return;
    }
    const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
    const source = await updateKnowledgeLegalSource(sourceId, body as any);
    res.json({ source });
  } catch (error: unknown) {
    console.error('Erro ao atualizar fonte jurídica:', error);
    res.status(500).json({ error: 'Falha ao atualizar fonte da biblioteca jurídica.' });
  }
}

// ---------------------------------------------------------------------------
// Documentos jurídicos
// ---------------------------------------------------------------------------

export async function handleListKnowledgeLegalDocuments(
  req: Request,
  res: Response,
): Promise<void> {
  try {
    const filters: ListLegalDocumentFilters = {};
    if (typeof req.query.sourceId === 'string') filters.sourceId = req.query.sourceId;
    if (typeof req.query.status === 'string') filters.status = req.query.status;
    if (typeof req.query.tipoAto === 'string') filters.tipoAto = req.query.tipoAto;
    if (typeof req.query.juriscao === 'string') filters.juriscao = req.query.juriscao;
    if (typeof req.query.uf === 'string') filters.uf = req.query.uf;
    if (typeof req.query.tribunal === 'string') filters.tribunal = req.query.tribunal;
    if (typeof req.query.assuntoJuridico === 'string') filters.assuntoJuridico = req.query.assuntoJuridico;
    if (typeof req.query.ramoDireito === 'string') filters.ramoDireito = req.query.ramoDireito;
    if (typeof req.query.situacao === 'string') filters.situacao = req.query.situacao;
    if (typeof req.query.textoConsolidado === 'string') filters.textoConsolidado = req.query.textoConsolidado === 'true';
    if (typeof req.query.numeroProcesso === 'string') filters.numeroProcesso = req.query.numeroProcesso;
    if (typeof req.query.search === 'string') filters.search = req.query.search;
    const limit = req.query.limit ? Number(req.query.limit) : undefined;
    const offset = req.query.offset ? Number(req.query.offset) : undefined;
    if (Number.isFinite(limit)) filters.limit = limit;
    if (Number.isFinite(offset)) filters.offset = offset;
    const documents = await listKnowledgeLegalDocuments(filters);
    res.json({ count: documents.length, documents });
  } catch (error: unknown) {
    console.error('Erro ao listar documentos jurídicos:', error);
    res.status(500).json({ error: 'Falha ao listar documentos da biblioteca jurídica.' });
  }
}

export async function handleKnowledgeLegalReindexStatus(
  _req: Request,
  res: Response,
): Promise<void> {
  const authCtx = res.locals.aiAuth as AiAuthContext | undefined;
  const admin = requireAdminResponse(authCtx);
  if (!admin.ok) {
    res.status(admin.status).json({ error: admin.error });
    return;
  }
  try {
    const documents = await listKnowledgeLegalDocuments({ limit: 500 });
    const pending: Array<{
      id: string;
      titulo: string;
      instituicao?: string;
      status: string;
      chunks: number;
      chunksComEmbedding: number;
    }> = [];

    for (const document of documents) {
      const status = String((document as any).statusProcessamento ?? (document as any).status_processamento ?? '');
      if (!['indexado', 'baixado', 'processado'].includes(status)) continue;
      const chunks = await listKnowledgeLegalChunksByDocument(document.id);
      const chunksComEmbedding = chunks.filter(
        (chunk) => Array.isArray(chunk.embedding) && chunk.embedding.length > 0 && Boolean(chunk.embeddingModel),
      ).length;
      if (chunks.length === 0 || chunksComEmbedding !== chunks.length || status !== 'indexado') {
        pending.push({
          id: document.id,
          titulo: document.titulo,
          instituicao: document.autor_orgao ?? undefined,
          status,
          chunks: chunks.length,
          chunksComEmbedding,
        });
      }
    }

    res.json({
      library: 'legal',
      totalEligible: documents.filter((document) =>
        ['indexado', 'baixado', 'processado'].includes(
          String((document as any).statusProcessamento ?? (document as any).status_processamento ?? ''),
        ),
      ).length,
      pendingCount: pending.length,
      pending,
    });
  } catch (error: unknown) {
    console.error('Erro ao consultar pendências de indexação jurídica:', error);
    res.status(500).json({ error: 'Falha ao consultar pendências da biblioteca jurídica.' });
  }
}

export async function handleGetKnowledgeLegalDocument(
  req: Request,
  res: Response,
): Promise<void> {
  try {
    const { documentId } = req.params;
    if (!documentId || typeof documentId !== 'string') {
      res.status(400).json({ error: 'documentId e obrigatorio.' });
      return;
    }
    const result = await getKnowledgeLegalDocumentWithChunks(documentId);
    if (!result) {
      res.status(404).json({ error: 'Documento jurídico nao encontrado.' });
      return;
    }
    res.json({ document: result.document, chunks: result.chunks, count: result.chunks.length });
  } catch (error: unknown) {
    console.error('Erro ao obter documento jurídico:', error);
    res.status(500).json({ error: 'Falha ao obter documento da biblioteca jurídica.' });
  }
}

export async function handleListLegalDocumentVersions(
  req: Request,
  res: Response,
): Promise<void> {
  try {
    const { documentId } = req.params;
    if (!documentId || typeof documentId !== 'string') {
      res.status(400).json({ error: 'documentId e obrigatorio.' });
      return;
    }
    const versions = await listLegalDocumentVersions(documentId);
    res.json({ documentId, count: versions.length, versions });
  } catch (error: unknown) {
    console.error('Erro ao listar versões do documento jurídico:', error);
    res.status(500).json({ error: 'Falha ao listar versões do documento jurídico.' });
  }
}

export async function handleLegalDocumentSignedUrl(
  req: Request,
  res: Response,
): Promise<void> {
  try {
    const { documentId } = req.params;
    if (!documentId || typeof documentId !== 'string') {
      res.status(400).json({ error: 'documentId e obrigatorio.' });
      return;
    }
    const document = await getKnowledgeLegalDocument(documentId);
    if (!document) {
      res.status(404).json({ error: 'Documento jurídico nao encontrado.' });
      return;
    }
    const db = getSupabaseAdminClient();
    const { data, error } = await db.storage
      .from(document.storage_bucket)
      .createSignedUrl(document.storage_path, 900);
    if (error || !data?.signedUrl) {
      res.status(500).json({ error: 'Nao foi possível gerar URL de download do documento.' });
      return;
    }
    res.json({ signedUrl: data.signedUrl, expiresInSeconds: 900, fileName: document.storage_path.split('/').pop() });
  } catch (error: unknown) {
    console.error('Erro ao gerar URL assinada do documento jurídico:', error);
    res.status(500).json({ error: 'Falha ao gerar URL de download.' });
  }
}

// ---------------------------------------------------------------------------
// Busca jurídica e Cross-RAG
// ---------------------------------------------------------------------------

export async function handleLegalSearch(
  req: Request,
  res: Response,
): Promise<void> {
  try {
    const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
    const query = typeof body.query === 'string' ? body.query.trim() : '';
    if (!query) {
      res.status(400).json({ error: 'Informe o termo de busca (query).' });
      return;
    }
    if (query.length > 1000) {
      res.status(400).json({ error: 'A consulta excede o limite de 1.000 caracteres.' });
      return;
    }
    const result = await searchLegalKnowledge({
      query,
      categoria: typeof body.categoria === 'string' ? body.categoria : undefined,
      tipoAto: typeof body.tipo_ato === 'string' ? body.tipo_ato : undefined,
      juriscao: typeof body.juriscao === 'string' ? body.juriscao : undefined,
      uf: typeof body.uf === 'string' ? body.uf : undefined,
      tribunal: typeof body.tribunal === 'string' ? body.tribunal : undefined,
      assuntoJuridico: typeof body.assunto_juridico === 'string' ? body.assunto_juridico : undefined,
      ramoDireito: typeof body.ramo_direito === 'string' ? body.ramo_direito : undefined,
      situacao: typeof body.situacao === 'string' ? body.situacao : undefined,
      textoConsolidado: typeof body.texto_consolidado === 'boolean' ? body.texto_consolidado : undefined,
      topK: typeof body.top_k === 'number' ? body.top_k : 10,
    });
    res.json(result);
  } catch (error: unknown) {
    console.error('Erro na busca jurídica:', error);
    res.status(500).json({ error: 'Falha ao buscar na biblioteca jurídica.' });
  }
}

export async function handleLegalCrossSearch(
  req: Request,
  res: Response,
): Promise<void> {
  try {
    const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
    const query = typeof body.query === 'string' ? body.query.trim() : '';
    if (!query) {
      res.status(400).json({ error: 'Informe o termo de busca (query).' });
      return;
    }
    if (query.length > 1000) {
      res.status(400).json({ error: 'A consulta excede o limite de 1.000 caracteres.' });
      return;
    }
    const result = await crossLegalTechnicalSearch({
      query,
      topK: typeof body.top_k === 'number' ? body.top_k : 10,
      legalTopK: typeof body.legal_top_k === 'number' ? body.legal_top_k : undefined,
      technicalTopK: typeof body.technical_top_k === 'number' ? body.technical_top_k : undefined,
    });
    res.json(result);
  } catch (error: unknown) {
    console.error('Erro na busca cruzada jurídico-técnica:', error);
    res.status(500).json({ error: 'Falha na busca cruzada jurídico-técnica.' });
  }
}

// ---------------------------------------------------------------------------
// Crawl / ingestão jurídica
// ---------------------------------------------------------------------------

export async function handleLegalCrawlRun(
  req: Request,
  res: Response,
): Promise<void> {
  const authCtx = res.locals.aiAuth as AiAuthContext | undefined;
  const admin = requireAdminResponse(authCtx);
  if (!admin.ok) {
    res.status(admin.status).json({ error: admin.error });
    return;
  }
  let runId: string | undefined = undefined;
  try {
    const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
    const sourceId = typeof body.source_id === 'string' ? body.source_id : undefined;
    const batchLimit = typeof body.batch_limit === 'number' ? body.batch_limit : 20;
    const usePlaywright = body.use_playwright === true;

    if (!sourceId) {
      res.status(400).json({ error: 'source_id e obrigatorio.' });
      return;
    }

    const source = await getKnowledgeLegalSource(sourceId);
    if (!source) {
      res.status(404).json({ error: 'Fonte jurídica nao encontrada.' });
      return;
    }

    const run = await createLegalIngestionRun({ source_id: sourceId });
    runId = run.id;

    const summary = await crawlSource(
      { sourceId, sourceUrl: source.url, executionId: run.id, batchLimit, usePlaywright },
      async (file: CrawledFile, src: KnowledgeSource, executionId: string) => {
        const db = getSupabaseAdminClient();
        const safeFileName = file.fileName.replace(/[^a-zA-Z0-9._-]/g, '_');
        const storagePath = `legal/${src.id}/${file.sha256}_${safeFileName}`;
        const { error: uploadError } = await db.storage
          .from('knowledge-documents')
          .upload(storagePath, file.buffer as unknown as Buffer, {
            contentType: file.mimeType,
            upsert: false,
          });
        if (uploadError) throw uploadError;

        const shaAlready = await documentExistsByLegalSha256(file.sha256);
        if (shaAlready) {
          await recordLegalProcessingHistory({
            execution_id: executionId,
            source_id: src.id,
            operacao: 'download',
            resultado: 'pulado',
            tentativas: 1,
            metadados: { url: file.url, motivo: 'sha256_ja_cadastrado' },
          });
          return { chunksIndexed: 0, skippedDuplicate: true };
        }

        const { document } = await upsertKnowledgeLegalDocument({
          source_id: src.id,
          tipo_ato: 'outro',
          ementa: undefined,
          titulo: file.fileName,
          autor_orgao: src.instituicao,
          juriscao: 'federal',
          texto_consolidado: false,
          situacao: 'vigente',
          assunto_juridico: [],
          ramo_direito: [],
          url_original: file.url,
          sha256: file.sha256,
          storage_bucket: 'knowledge-documents',
          storage_path: storagePath,
          tamanho_bytes: file.sizeBytes,
          mime_type: file.mimeType,
          condicoes_uso: src.licenca ?? undefined,
          status_processamento: 'indexado',
        });

        const { chunksIndexed } = await indexLegalDocumentFile(file, src as any, executionId);
        await updateLegalDocumentProcessing(document.id, {
          status_processamento: 'indexado',
          paginas: 0,
          indexado_em: new Date().toISOString(),
        });
        return { chunksIndexed };
      },
    );

    await setLegalSourceLastCollection(sourceId, 'ativa');
    await completeLegalIngestionRun(run.id, {
      status: summary.errors.length > 0 && summary.documentsProcessed === 0 ? 'falhou' : 'concluido',
      documentos_encontrados: summary.documentsFound,
      documentos_baixados: summary.documentsDownloaded,
      documentos_processados: summary.documentsProcessed,
      trechos_indexados: summary.chunksIndexed,
    });
    res.status(200).json({ runId: run.id, ...summary });
  } catch (error: unknown) {
    console.error('Erro na execucao do crawler jurídico:', error);
    try {
      if (runId) {
        await completeLegalIngestionRun(runId, { status: 'falhou', erro: String(error instanceof Error ? error.message : 'erro desconhecido') });
      }
    } catch {
      // nao falha a resposta de erro por causa de um historico
    }
    res.status(500).json({ error: 'Falha ao executar a coleta da biblioteca jurídica.' });
  }
}

export async function handleLegalCrawlStatus(
  req: Request,
  res: Response,
): Promise<void> {
  try {
    const runId = typeof req.query.run_id === 'string' ? req.query.run_id : undefined;
    if (!runId) {
      res.status(400).json({ error: 'run_id e obrigatorio.' });
      return;
    }
    const run = await getLegalIngestionRun(runId);
    if (!run) {
      res.status(404).json({ error: 'Run de ingestão jurídica nao encontrado.' });
      return;
    }
    const history = await listLegalProcessingHistory({ executionId: runId, limit: 50 });
    res.json({ run, recentHistory: history });
  } catch (error: unknown) {
    console.error('Erro ao consultar status do crawler jurídico:', error);
    res.status(500).json({ error: 'Falha ao consultar status da ingestão jurídica.' });
  }
}

// ---------------------------------------------------------------------------
// Reprocessamento de documento jurídico
// ---------------------------------------------------------------------------

export async function handleReindexLegalDocument(
  req: Request,
  res: Response,
): Promise<void> {
  const authCtx = res.locals.aiAuth as AiAuthContext | undefined;
  const admin = requireAdminResponse(authCtx);
  if (!admin.ok) {
    res.status(admin.status).json({ error: admin.error });
    return;
  }
  try {
    const { documentId } = req.params;
    if (!documentId || typeof documentId !== 'string') {
      res.status(400).json({ error: 'documentId e obrigatorio.' });
      return;
    }
    const result = await getKnowledgeLegalDocumentWithChunks(documentId);
    if (!result) {
      res.status(404).json({ error: 'Documento jurídico nao encontrado.' });
      return;
    }
    const { document } = result;
    const source = await getKnowledgeLegalSource(document.source_id);
    if (!source) {
      res.status(404).json({ error: 'Fonte do documento jurídico nao encontrada.' });
      return;
    }

    const file = await downloadAndValidate(document.url_original, document.url_original);
    const db = getSupabaseAdminClient();
    const storagePath = `legal/${source.id}/${file.sha256}_${file.fileName.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
    const { error: uploadError } = await db.storage
      .from('knowledge-documents')
      .upload(storagePath, file.buffer as unknown as Buffer, {
        contentType: file.mimeType,
        upsert: true,
      });
    if (uploadError) throw uploadError;

    const executionId = `reindex_${Date.now()}`;
    const { chunksIndexed } = await indexLegalDocumentFile(file, source as any, executionId);
    await upsertKnowledgeLegalDocument({
      source_id: source.id,
      tipo_ato: document.tipo_ato,
      ementa: document.ementa ?? undefined,
      titulo: document.titulo,
      autor_orgao: document.autor_orgao ?? undefined,
      juriscao: document.juriscao,
      uf: document.uf ?? undefined,
      data_publicacao: document.data_publicacao ?? undefined,
      data_vigencia: document.data_vigencia ?? undefined,
      texto_consolidado: document.texto_consolidado,
      versao: document.versao ?? undefined,
      situacao: document.situacao,
      assunto_juridico: document.assunto_juridico,
      ramo_direito: document.ramo_direito,
      numero_processo: document.numero_processo ?? undefined,
      classe_processual: document.classe_processual ?? undefined,
      tribunal: document.tribunal ?? undefined,
      relator: document.relator ?? undefined,
      data_julgamento: document.data_julgamento ?? undefined,
      tipo_decisao: document.tipo_decisao ?? undefined,
      repercussao_geral: document.repercussao_geral,
      repetitivo: document.repetitivo,
      url_original: document.url_original,
      sha256: file.sha256,
      storage_bucket: 'knowledge-documents',
      storage_path: storagePath,
      tamanho_bytes: file.sizeBytes,
      mime_type: file.mimeType,
      paginas: 0,
      condicoes_uso: document.condicoes_uso ?? undefined,
    });
    await updateLegalDocumentProcessing(document.id, {
      status_processamento: 'indexado',
      indexado_em: new Date().toISOString(),
    });

    res.json({ documentId, chunksIndexed, storagePath });
  } catch (error: unknown) {
    console.error('Erro ao reprocessar documento jurídico:', error);
    res.status(500).json({ error: 'Falha ao reprocessar o documento jurídico.' });
  }
}

export async function handleDeleteKnowledgeLegalDocument(
  req: Request,
  res: Response,
): Promise<void> {
  const authCtx = res.locals.aiAuth as AiAuthContext | undefined;
  const admin = requireAdminResponse(authCtx);
  if (!admin.ok) {
    res.status(admin.status).json({ error: admin.error });
    return;
  }
  try {
    const { documentId } = req.params;
    if (!documentId || typeof documentId !== 'string') {
      res.status(400).json({ error: 'documentId e obrigatorio.' });
      return;
    }
    await deleteKnowledgeLegalDocument(documentId);
    res.json({ ok: true });
  } catch (error: unknown) {
    console.error('Erro ao remover documento jurídico:', error);
    res.status(500).json({ error: 'Falha ao remover documento da biblioteca jurídica.' });
  }
}
