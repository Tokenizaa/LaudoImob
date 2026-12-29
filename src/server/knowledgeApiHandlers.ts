/**
 * Handlers da API da Biblioteca Documental Técnica (/api/knowledge/*).
 *
 * Leitura: qualquer usuário autenticado da plataforma (acervo global).
 * Gravação e crawl: apenas roles owner/admin da organização (curadores
 * institucionais). O crawler roda servidor-side com service_role e grava
 * arquivos originais no bucket privado `knowledge-documents`.
 */

import type { Request, Response } from 'express';
import type { AiAuthContext } from './aiSecurity.ts';
import {
  completeIngestionRun,
  createIngestionRun,
  createKnowledgeSource,
  deleteKnowledgeDocument,
  documentExistsBySha256,
  getIngestionRun,
  getKnowledgeDocument,
  getKnowledgeDocumentWithChunks,
  getKnowledgeSource,
  listKnowledgeDocuments,
  listKnowledgeChunksByDocument,
  listKnowledgeSources,
  listProcessingHistory,
  recordProcessingHistory,
  setSourceLastCollection,
  updateDocumentProcessing,
  updateKnowledgeSource,
  upsertKnowledgeDocument,
  type ListDocumentFilters,
  type ListSourceFilters,
} from './knowledgeStore.ts';
import {
  crawlSource,
  downloadAndValidate,
} from './knowledgeCrawler.ts';
import { type CrawledFile, type KnowledgeSource, type KnowledgeSourceCreateInput, type KnowledgeProcessingStatus } from '../types/knowledge.ts';
import { indexDocumentFile } from './knowledgeIndex.ts';
import { searchKnowledge } from './knowledgeRetrieval.ts';
import { getSupabaseAdminClient } from './supabaseAdmin.ts';

function isAdmin(authCtx: AiAuthContext | undefined): boolean {
  return Boolean(authCtx && (authCtx.role === 'owner' || authCtx.role === 'admin'));
}

function getOrgId(req: Request): string | undefined {
  const authCtx = (req as unknown as { locals?: Record<string, unknown> }).locals
    ?.aiAuth as AiAuthContext | undefined;
  return authCtx?.orgId;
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
      error: 'Somente administradores da organizacao podem gerenciar a biblioteca documental.',
    };
  }
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Fontes
// ---------------------------------------------------------------------------

export async function handleListKnowledgeSources(
  req: Request,
  res: Response,
): Promise<void> {
  try {
    const filters: ListSourceFilters = {};
    if (typeof req.query.categoria === 'string') filters.categoria = req.query.categoria;
    if (typeof req.query.situacao === 'string') filters.situacao = req.query.situacao;
    if (typeof req.query.instituicao === 'string') filters.instituicao = req.query.instituicao;
    const limit = req.query.limit ? Number(req.query.limit) : undefined;
    if (Number.isFinite(limit)) filters.limit = limit;
    const sources = await listKnowledgeSources(filters);
    res.json({ count: sources.length, sources });
  } catch (error: unknown) {
    console.error('Erro ao listar fontes da biblioteca:', error);
    res.status(500).json({ error: 'Falha ao listar fontes da biblioteca documental.' });
  }
}

export async function handleCreateKnowledgeSource(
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
    const input: KnowledgeSourceCreateInput = {
      nome: typeof body.nome === 'string' ? body.nome.trim() : '',
      instituicao: typeof body.instituicao === 'string' ? body.instituicao.trim() : '',
      url: typeof body.url === 'string' ? body.url.trim() : '',
      categoria: (typeof body.categoria === 'string' ? body.categoria : 'outra') as any,
      tipo_fonte: (typeof body.tipo_fonte === 'string' ? body.tipo_fonte : 'site_institucional') as any,
      frequencia_verificacao: typeof body.frequencia_verificacao === 'string' ? body.frequencia_verificacao : 'mensal',
      condicoes_acesso: typeof body.condicoes_acesso === 'string' ? body.condicoes_acesso : undefined,
      licenca: typeof body.licenca === 'string' ? body.licenca : undefined,
      observacoes: typeof body.observacoes === 'string' ? body.observacoes : undefined,
    };
    if (!input.nome || !input.instituicao || !input.url) {
      res.status(400).json({ error: 'Nome, instituicao e url sao obrigatorios.' });
      return;
    }
    const source = await createKnowledgeSource(input, authCtx!.uid);
    res.status(201).json({ source });
  } catch (error: unknown) {
    console.error('Erro ao criar fonte da biblioteca:', error);
    res.status(500).json({ error: 'Falha ao cadastrar fonte da biblioteca documental.' });
  }
}

export async function handleUpdateKnowledgeSource(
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
    const source = await updateKnowledgeSource(sourceId, body as Partial<KnowledgeSourceCreateInput>);
    res.json({ source });
  } catch (error: unknown) {
    console.error('Erro ao atualizar fonte da biblioteca:', error);
    res.status(500).json({ error: 'Falha ao atualizar fonte da biblioteca documental.' });
  }
}

// ---------------------------------------------------------------------------
// Documentos
// ---------------------------------------------------------------------------

export async function handleListKnowledgeDocuments(
  req: Request,
  res: Response,
): Promise<void> {
  try {
    const filters: ListDocumentFilters = {};
    if (typeof req.query.sourceId === 'string') filters.sourceId = req.query.sourceId;
    if (typeof req.query.status === 'string') filters.status = req.query.status as KnowledgeProcessingStatus;
    if (typeof req.query.tipoDocumental === 'string') filters.tipoDocumental = req.query.tipoDocumental;
    if (typeof req.query.tema === 'string') filters.tema = req.query.tema;
    if (typeof req.query.metodo === 'string') filters.metodo = req.query.metodo;
    if (typeof req.query.instituicao === 'string') filters.instituicao = req.query.instituicao;
    if (typeof req.query.search === 'string') filters.search = req.query.search;
    const limit = req.query.limit ? Number(req.query.limit) : undefined;
    const offset = req.query.offset ? Number(req.query.offset) : undefined;
    if (Number.isFinite(limit)) filters.limit = limit;
    if (Number.isFinite(offset)) filters.offset = offset;
    const documents = await listKnowledgeDocuments(filters);
    res.json({ count: documents.length, documents });
  } catch (error: unknown) {
    console.error('Erro ao listar documentos da biblioteca:', error);
    res.status(500).json({ error: 'Falha ao listar documentos da biblioteca documental.' });
  }
}

export async function handleKnowledgeReindexStatus(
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
    const documents = await listKnowledgeDocuments({ limit: 500 });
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
      const chunks = await listKnowledgeChunksByDocument(document.id);
      const chunksComEmbedding = chunks.filter(
        (chunk) => Array.isArray(chunk.embedding) && chunk.embedding.length > 0 && Boolean(chunk.embeddingModel),
      ).length;
      if (chunks.length === 0 || chunksComEmbedding !== chunks.length || status !== 'indexado') {
        pending.push({
          id: document.id,
          titulo: document.titulo,
          instituicao: document.instituicao ?? undefined,
          status,
          chunks: chunks.length,
          chunksComEmbedding,
        });
      }
    }

    res.json({
      library: 'technical',
      totalEligible: documents.filter((document) =>
        ['indexado', 'baixado', 'processado'].includes(
          String((document as any).statusProcessamento ?? (document as any).status_processamento ?? ''),
        ),
      ).length,
      pendingCount: pending.length,
      pending,
    });
  } catch (error: unknown) {
    console.error('Erro ao consultar pendências de indexação técnica:', error);
    res.status(500).json({ error: 'Falha ao consultar pendências da biblioteca técnica.' });
  }
}

export async function handleGetKnowledgeDocument(
  req: Request,
  res: Response,
): Promise<void> {
  try {
    const { documentId } = req.params;
    if (!documentId || typeof documentId !== 'string') {
      res.status(400).json({ error: 'documentId e obrigatorio.' });
      return;
    }
    const result = await getKnowledgeDocumentWithChunks(documentId);
    if (!result) {
      res.status(404).json({ error: 'Documento nao encontrado.' });
      return;
    }
    res.json({ document: result.document, chunks: result.chunks, count: result.chunks.length });
  } catch (error: unknown) {
    console.error('Erro ao obter documento da biblioteca:', error);
    res.status(500).json({ error: 'Falha ao obter documento da biblioteca documental.' });
  }
}

export async function handleDocumentSignedUrl(
  req: Request,
  res: Response,
): Promise<void> {
  try {
    const { documentId } = req.params;
    if (!documentId || typeof documentId !== 'string') {
      res.status(400).json({ error: 'documentId e obrigatorio.' });
      return;
    }
    const document = await getKnowledgeDocument(documentId);
    if (!document) {
      res.status(404).json({ error: 'Documento nao encontrado.' });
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
    console.error('Erro ao gerar URL assinada do documento:', error);
    res.status(500).json({ error: 'Falha ao gerar URL de download.' });
  }
}

// ---------------------------------------------------------------------------
// Busca RAG sobre o acervo
// ---------------------------------------------------------------------------

export async function handleKnowledgeSearch(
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
    const result = await searchKnowledge({
      query,
      tema: typeof body.tema === 'string' ? body.tema : undefined,
      metodo: typeof body.metodo === 'string' ? body.metodo : undefined,
      tipoDocumental: typeof body.tipo_documental === 'string' ? body.tipo_documental : undefined,
      instituicao: typeof body.instituicao === 'string' ? body.instituicao : undefined,
      topK: typeof body.top_k === 'number' ? body.top_k : 10,
    });
    res.json(result);
  } catch (error: unknown) {
    console.error('Erro na busca da biblioteca documental:', error);
    res.status(500).json({ error: 'Falha ao buscar na biblioteca documental.' });
  }
}

// ---------------------------------------------------------------------------
// Crawl / ingestão
// ---------------------------------------------------------------------------

export async function handleKnowledgeCrawlRun(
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

    const source = await getKnowledgeSource(sourceId);
    if (!source) {
      res.status(404).json({ error: 'Fonte nao encontrada.' });
      return;
    }

    const run = await createIngestionRun({ source_id: sourceId });
    runId = run.id;

    const summary = await crawlSource(
      { sourceId, sourceUrl: source.url, executionId: run.id, batchLimit, usePlaywright },
      async (file: CrawledFile, src: KnowledgeSource, executionId: string) => {
        // Grava o arquivo original no bucket privado (service role ignora RLS do Storage).
        const db = getSupabaseAdminClient();
        const safeFileName = file.fileName.replace(/[^a-zA-Z0-9._-]/g, '_');
        const storagePath = `knowledge/${src.id}/${file.sha256}_${safeFileName}`;
        const { error: uploadError } = await db.storage
          .from('knowledge-documents')
          .upload(storagePath, file.buffer as unknown as Buffer, {
            contentType: file.mimeType,
            upsert: false,
          });
        if (uploadError) throw uploadError;

        const shaAlready = await documentExistsBySha256(file.sha256);
        if (shaAlready) {
          await recordProcessingHistory({
            execution_id: executionId,
            source_id: src.id,
            operacao: 'download',
            resultado: 'pulado',
            tentativas: 1,
            metadados: { url: file.url, motivo: 'sha256_ja_cadastrado' },
          });
          return { chunksIndexed: 0, skippedDuplicate: true };
        }

        const { document } = await upsertKnowledgeDocument({
          source_id: src.id,
          titulo: file.fileName,
          descricao: `Coletado automaticamente de ${src.nome} (${src.instituicao}).`,
          instituicao: src.instituicao,
          tipo_documental: 'outro',
          url_original: file.url,
          sha256: file.sha256,
          storage_bucket: 'knowledge-documents',
          storage_path: storagePath,
          tamanho_bytes: file.sizeBytes,
          mime_type: file.mimeType,
          condicoes_uso: src.licenca ?? undefined,
        });

        const { chunksIndexed } = await indexDocumentFile(file, src, executionId);
        await updateDocumentProcessing(document.id, {
          status_processamento: 'indexado',
          paginas: 0,
          indexado_em: new Date().toISOString(),
        });
        return { chunksIndexed };
      },
    );

    await setSourceLastCollection(sourceId, 'ativa');
    await completeIngestionRun(run.id, {
      status: summary.errors.length > 0 && summary.documentsProcessed === 0 ? 'falhou' : 'concluido',
      documentos_encontrados: summary.documentsFound,
      documentos_baixados: summary.documentsDownloaded,
      documentos_processados: summary.documentsProcessed,
      trechos_indexados: summary.chunksIndexed,
    });
    res.status(200).json({ runId: run.id, ...summary });
  } catch (error: unknown) {
    console.error('Erro na execucao do crawler da biblioteca:', error);
    try {
      if (runId) {
        await completeIngestionRun(runId, { status: 'falhou', erro: String(error instanceof Error ? error.message : 'erro desconhecido') });
      }
    } catch {
      // nao falha a resposta de erro por causa de um historico
    }
    res.status(500).json({ error: 'Falha ao executar a coleta da biblioteca documental.' });
  }
}

export async function handleKnowledgeCrawlStatus(
  req: Request,
  res: Response,
): Promise<void> {
  try {
    const runId = typeof req.query.run_id === 'string' ? req.query.run_id : undefined;
    if (!runId) {
      res.status(400).json({ error: 'run_id e obrigatorio.' });
      return;
    }
    const run = await getIngestionRun(runId);
    if (!run) {
      res.status(404).json({ error: 'Run de ingestao nao encontrado.' });
      return;
    }
    const history = await listProcessingHistory({ executionId: runId, limit: 50 });
    res.json({ run, recentHistory: history });
  } catch (error: unknown) {
    console.error('Erro ao consultar status do crawler:', error);
    res.status(500).json({ error: 'Falha ao consultar status da ingestao.' });
  }
}

// ---------------------------------------------------------------------------
// Reprocessamento de documento (download da URL original + reindexacao)
// ---------------------------------------------------------------------------

export async function handleReindexDocument(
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
    const result = await getKnowledgeDocumentWithChunks(documentId);
    if (!result) {
      res.status(404).json({ error: 'Documento nao encontrado.' });
      return;
    }
    const { document } = result;
    const source = await getKnowledgeSource(document.source_id);
    if (!source) {
      res.status(404).json({ error: 'Fonte do documento nao encontrada.' });
      return;
    }

    const file = await downloadAndValidate(document.url_original, document.url_original);
    const db = getSupabaseAdminClient();
    const storagePath = `knowledge/${source.id}/${file.sha256}_${file.fileName}`;
    const { error: uploadError } = await db.storage
      .from('knowledge-documents')
      .upload(storagePath, file.buffer as unknown as Buffer, {
        contentType: file.mimeType,
        upsert: true,
      });
    if (uploadError) throw uploadError;

    const executionId = `reindex_${Date.now()}`;
    const { chunksIndexed } = await indexDocumentFile(file, source, executionId);
    await upsertKnowledgeDocument({
      source_id: source.id,
      titulo: document.titulo,
      descricao: document.descricao ?? undefined,
      autor: document.autor ?? undefined,
      instituicao: document.instituicao ?? undefined,
      data_publicacao: document.data_publicacao ?? undefined,
      versao: document.versao ?? undefined,
      tipo_documental: document.tipo_documental,
      assunto_tecnico: document.assunto_tecnico,
      metodo_avaliacao: document.metodo_avaliacao,
      url_original: document.url_original,
      sha256: file.sha256,
      storage_bucket: 'knowledge-documents',
      storage_path: storagePath,
      tamanho_bytes: file.sizeBytes,
      mime_type: file.mimeType,
      paginas: 0,
      condicoes_uso: document.condicoes_uso ?? undefined,
    });
    await updateDocumentProcessing(document.id, {
      status_processamento: 'indexado',
      indexado_em: new Date().toISOString(),
    });

    res.json({ documentId, chunksIndexed, storagePath });
  } catch (error: unknown) {
    console.error('Erro ao reprocessar documento da biblioteca:', error);
    res.status(500).json({ error: 'Falha ao reprocessar o documento.' });
  }
}

export async function handleDeleteKnowledgeDocument(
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
    await deleteKnowledgeDocument(documentId);
    res.json({ ok: true });
  } catch (error: unknown) {
    console.error('Erro ao remover documento da biblioteca:', error);
    res.status(500).json({ error: 'Falha ao remover documento da biblioteca documental.' });
  }
}
