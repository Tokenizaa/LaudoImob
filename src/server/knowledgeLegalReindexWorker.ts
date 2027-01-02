import type { Request, Response } from 'express';
import { createHash } from 'node:crypto';
import { getSupabaseAdminClient } from './supabaseAdmin.ts';
import { extractDocument } from './knowledgeProcessor.ts';
import { chunkLegalDocument } from './knowledgeLegalIndex.ts';
import { replaceLegalDocumentChunks, updateLegalDocumentProcessing } from './knowledgeLegalStore.ts';
import { isKnowledgeWorkerAuthorized } from './knowledgeEmbeddingWorker.ts';
import { isKnowledgeLicenseExplicitlyApproved } from './knowledgeLicense.ts';

const MAX_REINDEX_BATCH = 3;

type ReindexResult = {
  documentId: string;
  status: 'reindexed' | 'invalid_source' | 'skipped' | 'failed';
  chunks?: number;
  articleTaggedChunks?: number;
  error?: string;
  refreshed?: boolean;
};

export async function handleKnowledgeLegalReindexWorker(req: Request, res: Response): Promise<void> {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Método não permitido.' });
    return;
  }
  if (!isKnowledgeWorkerAuthorized(req)) {
    res.status(401).json({ error: 'Credencial interna inválida.' });
    return;
  }

  const body = req.body && typeof req.body === 'object' ? req.body as Record<string, unknown> : {};
  const requestedIds = Array.isArray(body.document_ids)
    ? body.document_ids.filter((value): value is string => typeof value === 'string' && value.length > 0)
    : [];
  if (requestedIds.length === 0 || requestedIds.length > 30) {
    res.status(400).json({ error: 'Informe document_ids com 1 a 30 IDs.' });
    return;
  }
  const batchSize = Math.max(1, Math.min(MAX_REINDEX_BATCH, Number(body.batch_size) || MAX_REINDEX_BATCH));
  const refreshFromUrl = body.refresh_from_url === true;
  const selectedIds = requestedIds.slice(0, batchSize);
  const db = getSupabaseAdminClient();
  const results: ReindexResult[] = [];

  for (const documentId of selectedIds) {
    let processingStarted = false;
    try {
      const { data: document, error: documentError } = await db
        .from('knowledge_legal_documents')
        .select('*')
        .eq('id', documentId)
        .maybeSingle();
      if (documentError) throw new Error(documentError.message);
      if (!document) {
        results.push({ documentId, status: 'skipped', error: 'Documento não encontrado.' });
        continue;
      }
      if (document.status_processamento === 'revisao_licenca' || !isKnowledgeLicenseExplicitlyApproved(String(document.condicoes_uso ?? ''))) {
        if (document.status_processamento !== 'revisao_licenca') {
          await updateLegalDocumentProcessing(documentId, { status_processamento: 'revisao_licenca' });
        }
        results.push({ documentId, status: 'skipped', error: 'Documento retido: licença não aprovada explicitamente; reindexação e recuperação bloqueadas.' });
        continue;
      }
      if (document.status_processamento === 'duplicado') {
        results.push({ documentId, status: 'skipped', error: 'Documento duplicado não participa da busca.' });
        continue;
      }
      if (!document.storage_bucket || !document.storage_path) {
        results.push({ documentId, status: 'failed', error: 'Original ausente no Storage.' });
        continue;
      }

      const { count: existingEmbeddings, error: embeddingCheckError } = await db
        .from('knowledge_legal_chunks')
        .select('id', { count: 'exact', head: true })
        .eq('document_id', documentId)
        .not('embedding_vector', 'is', null);
      if (embeddingCheckError) throw new Error(embeddingCheckError.message);
      if ((existingEmbeddings ?? 0) > 0) {
        results.push({ documentId, status: 'skipped', error: 'Embeddings existentes preservados; reindexação estrutural bloqueada.' });
        continue;
      }

      let filename = String(document.storage_path).split('/').pop() || (String(documentId) + '.html');
      let sourceMimeType = String(document.mime_type || '');
      let sourceSha256 = String(document.sha256 || '');
      let buffer: Buffer;
      let refreshed = false;

      const suppliedSourceBase64 =
        typeof body.source_content_base64 === 'string' &&
        String(body.source_document_id || '') === documentId
          ? body.source_content_base64
          : null;

      if (suppliedSourceBase64) {
        if (suppliedSourceBase64.length > 2600000) throw new Error('Snapshot de fonte excede o limite de 2 MB.');
        buffer = Buffer.from(suppliedSourceBase64, 'base64');
        if (buffer.length < 120) throw new Error('Snapshot da fonte está vazio ou incompleto.');
        sourceMimeType = String(body.source_mime_type || 'text/html; charset=utf-8');
        filename = String(body.source_filename || filename);
        sourceSha256 = createHash('sha256').update(buffer).digest('hex');
        const sourceId = String(document.source_id || documentId);
        const newStoragePath = 'legal/' + sourceId + '/' + sourceSha256 + '_' + filename;
        const { error: uploadError } = await db.storage
          .from(String(document.storage_bucket))
          .upload(newStoragePath, buffer, { contentType: sourceMimeType, upsert: true });
        if (uploadError) throw new Error('Falha ao preservar snapshot da fonte: ' + uploadError.message);
        const patch: Record<string, unknown> = {
          sha256: sourceSha256,
          storage_path: newStoragePath,
          mime_type: sourceMimeType,
          tamanho_bytes: buffer.length,
        };
        if (/compilad[oa]/i.test(filename)) {
          patch.texto_consolidado = true;
          patch.versao = 'Texto oficial consolidado';
        }
        (document as Record<string, unknown>).__pendingVersionSnapshot = Boolean(document.sha256 && document.storage_path);
        (document as Record<string, unknown>).__pendingDocumentPatch = patch;
        refreshed = true;
      } else if (refreshFromUrl) {
        const sourceUrl = String(document.url_original || '');
        const parsedUrl = new URL(sourceUrl);
        const host = parsedUrl.hostname.toLowerCase();
        const isOfficialHost = host === 'atos.cnj.jus.br' || host === 'planalto.gov.br' || host.endsWith('.planalto.gov.br');
        if (parsedUrl.protocol !== 'https:' || !isOfficialHost) {
          throw new Error('Atualização remota bloqueada: a fonte não pertence a um domínio oficial autorizado.');
        }

        const response = await fetch(sourceUrl, {
          headers: {
            'User-Agent': 'LaudoImob-KnowledgeIndexer/1.0',
            Accept: 'text/html,application/xhtml+xml,application/pdf;q=0.9,*/*;q=0.8',
          },
          redirect: 'follow',
          signal: AbortSignal.timeout(15000),
        });
        if (!response.ok) {
          throw new Error('Falha ao atualizar fonte oficial: HTTP ' + response.status + '.');
        }
        buffer = Buffer.from(await response.arrayBuffer());
        if (buffer.length < 120) throw new Error('A fonte oficial retornou um arquivo vazio ou incompleto.');

        sourceMimeType = response.headers.get('content-type') || sourceMimeType || 'text/html';
        const finalUrl = new URL(response.url || sourceUrl);
        const urlFilename = decodeURIComponent(finalUrl.pathname.split('/').pop() || '');
        const extension = urlFilename.match(/\.[a-z0-9]{2,5}$/i)?.[0];
        filename = urlFilename || filename;
        if (!extension) filename += sourceMimeType.includes('pdf') ? '.pdf' : '.html';
        sourceSha256 = createHash('sha256').update(buffer).digest('hex');

        const bucket = String(document.storage_bucket);
        const sourceId = String(document.source_id || documentId);
        const newStoragePath = 'legal/' + sourceId + '/' + sourceSha256 + '_' + filename;

        const { error: uploadError } = await db.storage
          .from(bucket)
          .upload(newStoragePath, buffer, { contentType: sourceMimeType, upsert: true });
        if (uploadError) throw new Error('Falha ao preservar original atualizado: ' + uploadError.message);

        const patch: Record<string, unknown> = {
          sha256: sourceSha256,
          storage_path: newStoragePath,
          mime_type: sourceMimeType,
          tamanho_bytes: buffer.length,
        };
        if (finalUrl.pathname.toLowerCase().includes('compilada')) {
          patch.texto_consolidado = true;
          patch.versao = 'Texto oficial consolidado';
        }
        (document as Record<string, unknown>).__pendingVersionSnapshot = Boolean(document.sha256 && document.storage_path);
        (document as Record<string, unknown>).__pendingDocumentPatch = patch;
        refreshed = true;
      } else {
        const { data: original, error: downloadError } = await db.storage
          .from(document.storage_bucket)
          .download(document.storage_path);
        if (downloadError || !original) {
          throw new Error(downloadError?.message || 'Falha ao baixar original do Storage.');
        }
        buffer = Buffer.from(await original.arrayBuffer());
      }

      const extracted = await extractDocument(buffer, sourceMimeType, filename);
      const normalizedText = extracted.textoIntegral.replace(/\s+/g, ' ').trim();

      if (
        normalizedText.length < 120 ||
        /ocorreu um erro.{0,180}conte[uú]do n[aã]o foi encontrado/i.test(normalizedText)
      ) {
        await updateLegalDocumentProcessing(documentId, { status_processamento: 'erro' });
        results.push({
          documentId,
          status: 'invalid_source',
          error: 'A URL/original armazenado contém página de erro ou texto insuficiente; removido da busca ativa.',
        });
        continue;
      }

      const chunks = chunkLegalDocument(extracted, {
        documentoTitulo: String(document.titulo || filename),
        arquivo: filename,
      });
      const articleTaggedChunks = chunks.filter((chunk) => Boolean(chunk.artigo)).length;
      if (chunks.length === 0 || articleTaggedChunks === 0) {
        results.push({
          documentId,
          status: 'failed',
          error: 'Fragmentador não encontrou dispositivos legais identificáveis; versão anterior preservada.',
        });
        continue;
      }

      const chunkInputs = chunks.map((chunk) => ({
        document_id: documentId,
        artigo: chunk.artigo ?? null,
        paragrafo: chunk.paragrafo ?? null,
        inciso: chunk.inciso ?? null,
        alinea: chunk.alinea ?? null,
        pagina: chunk.pagina ?? null,
        ordem: chunk.ordem,
        conteudo: chunk.conteudo,
        conteudo_estruturado: chunk.conteudo_estruturado,
        metadados: {
          ...chunk.metadados,
          chunkerVersion: 'legal-article-v2',
          originalSha256: sourceSha256,
        },
        embedding: null,
        embedding_model: null,
      }));

      if (refreshed && (document as Record<string, unknown>).__pendingVersionSnapshot) {
        const { data: oldVersion, error: versionCheckError } = await db
          .from('knowledge_legal_document_versions')
          .select('id')
          .eq('document_id', documentId)
          .eq('sha256', document.sha256)
          .maybeSingle();
        if (versionCheckError) throw new Error(versionCheckError.message);
        if (!oldVersion) {
          const { error: versionInsertError } = await db.from('knowledge_legal_document_versions').insert({
            document_id: documentId,
            versao: document.versao || ('snapshot-' + String(document.sha256).slice(0, 12)),
            texto_consolidado: Boolean(document.texto_consolidado),
            norma_modificadora: null,
            data_publicacao: document.data_publicacao,
            url_original: document.url_original,
            sha256: document.sha256,
            storage_bucket: document.storage_bucket,
            storage_path: document.storage_path,
          });
          if (versionInsertError) throw new Error('Falha ao preservar versão anterior: ' + versionInsertError.message);
        }
      }

      await updateLegalDocumentProcessing(documentId, { status_processamento: 'processado' });
      processingStarted = true;
      await replaceLegalDocumentChunks(documentId, chunkInputs);

      const pendingPatch = (document as Record<string, unknown>).__pendingDocumentPatch as Record<string, unknown> | undefined;
      if (refreshed && pendingPatch) {
        const { error: updateSourceError } = await db
          .from('knowledge_legal_documents')
          .update(pendingPatch)
          .eq('id', documentId);
        if (updateSourceError) throw new Error('Falha ao atualizar metadados do original: ' + updateSourceError.message);
      }

      await updateLegalDocumentProcessing(documentId, {
        status_processamento: 'indexado',
        paginas: extracted.paginas,
        indexado_em: new Date().toISOString(),
      });
      results.push({
        documentId,
        status: 'reindexed',
        chunks: chunkInputs.length,
        articleTaggedChunks,
        refreshed,
      });
    } catch (error) {
      if (processingStarted) {
        try { await updateLegalDocumentProcessing(documentId, { status_processamento: 'erro' }); } catch { /* preserve original failure */ }
      }
      results.push({
        documentId,
        status: 'failed',
        error: error instanceof Error ? error.message : 'Erro desconhecido ao reindexar documento jurídico.',
      });
    }
  }

  res.status(200).json({
    processed: results.length,
    reindexed: results.filter((result) => result.status === 'reindexed').length,
    invalidSources: results.filter((result) => result.status === 'invalid_source').length,
    failed: results.filter((result) => result.status === 'failed').length,
    results,
    remainingDocumentIds: requestedIds.slice(selectedIds.length),
  });
}
