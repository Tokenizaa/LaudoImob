import { randomUUID, timingSafeEqual } from 'node:crypto';
import type { Request, Response } from 'express';
import { getSupabaseAdminClient } from './supabaseAdmin.ts';
import {
  DEFAULT_NVIDIA_EMBED_MODEL,
  DEFAULT_NVIDIA_EMBED_URL,
  embedTextsWithNvidia,
  embedTextsWithLocalService,
  DEFAULT_LOCAL_EMBED_MODEL,
} from './ragEngine.ts';

const BATCH_SIZE = 1;
const EMBED_TIMEOUT_MS = 35_000;
const ELIGIBLE_STATUSES = ['indexado', 'baixado', 'processado'];

type PendingChunk = {
  id: string;
  document_id: string;
  conteudo: string;
};

export function isKnowledgeWorkerAuthorized(req: Request): boolean {
  const expectedCandidates = [
    process.env.VERCEL_AUTOMATION_BYPASS_SECRET,
    process.env.KNOWLEDGE_WORKER_SECRET,
  ].map((value) => value?.trim() ?? '').filter(Boolean);
  const providedCandidates = [
    typeof req.headers['x-vercel-protection-bypass'] === 'string'
      ? req.headers['x-vercel-protection-bypass']
      : '',
    req.headers.authorization?.replace(/^Bearer\s+/i, '') ?? '',
  ].map((value) => value.trim()).filter(Boolean);
  return expectedCandidates.some((expected) =>
    providedCandidates.some((provided) => {
      const a = Buffer.from(expected);
      const b = Buffer.from(provided);
      return a.length === b.length && timingSafeEqual(a, b);
    }),
  );
}

async function countPending(db: ReturnType<typeof getSupabaseAdminClient>, table: string): Promise<number> {
  const relation = table === 'knowledge_document_chunks' ? 'knowledge_documents' : 'knowledge_legal_documents';
  const { count, error } = await db
    .from(table)
    .select(`id,${relation}!inner(status_processamento)`, { count: 'exact', head: true })
    .in(`${relation}.status_processamento`, ELIGIBLE_STATUSES)
    .or('embedding.is.null,embedding_model.is.null');
  if (error) throw new Error(`Falha ao contar pendências em ${table}: ${error.message}`);
  return count ?? 0;
}

/**
 * Processador global e idempotente. Os próprios chunks sem embedding formam
 * a fila durável; a lease singleton impede dois workers de processarem em paralelo.
 */
export async function handleKnowledgeEmbeddingWorker(req: Request, res: Response): Promise<void> {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Método não permitido.' });
    return;
  }
  if (!isKnowledgeWorkerAuthorized(req)) {
    res.status(401).json({ error: 'Credencial interna inválida.' });
    return;
  }

  const provider = process.env.EMBEDDING_PROVIDER?.trim() || 'nvidia';
  const localUrl = process.env.EMBEDDING_SERVICE_URL?.trim();
  const localSecret = process.env.EMBEDDING_SERVICE_SECRET?.trim();
  const nvidiaApiKey = process.env.NVIDIA_API_KEY?.trim();
  if (provider === 'local' && (!localUrl || !localSecret)) {
    res.status(503).json({ error: 'Serviço local de embeddings não está configurado no runtime.' });
    return;
  }
  if (provider !== 'local' && (!nvidiaApiKey || nvidiaApiKey.length < 10)) {
    res.status(503).json({ error: 'Nenhum provedor de embeddings está configurado no runtime.' });
    return;
  }

  const db = getSupabaseAdminClient();
  const leaseToken = randomUUID();
  let acquired = false;
  let processed = 0;
  let failure: string | null = null;

  try {
    const lease = await db.rpc('acquire_knowledge_embedding_worker_lease', {
      p_token: leaseToken,
      p_lease_seconds: 90,
    });
    if (lease.error) throw new Error(`Falha ao adquirir lease do worker: ${lease.error.message}`);
    acquired = lease.data === true;
    if (!acquired) {
      res.status(200).json({ status: 'busy', processed: 0 });
      return;
    }

    const [technical, legal] = await Promise.all([
      db.from('knowledge_document_chunks')
        .select('id,document_id,conteudo,knowledge_documents!inner(status_processamento)')
        .in('knowledge_documents.status_processamento', ELIGIBLE_STATUSES)
        .or('embedding.is.null,embedding_model.is.null')
        .order('document_id', { ascending: true })
        .order('ordem', { ascending: true })
        .limit(BATCH_SIZE),
      db.from('knowledge_legal_chunks')
        .select('id,document_id,conteudo,knowledge_legal_documents!inner(status_processamento)')
        .in('knowledge_legal_documents.status_processamento', ELIGIBLE_STATUSES)
        .or('embedding.is.null,embedding_model.is.null')
        .order('document_id', { ascending: true })
        .order('ordem', { ascending: true })
        .limit(Math.max(0, BATCH_SIZE)),
    ]);

    if (technical.error) throw new Error(`Falha ao carregar chunks técnicos: ${technical.error.message}`);
    if (legal.error) throw new Error(`Falha ao carregar chunks jurídicos: ${legal.error.message}`);

    const technicalRows = (technical.data ?? []) as unknown as PendingChunk[];
    const legalRows = (legal.data ?? []) as unknown as PendingChunk[];
    const rows = [...technicalRows.map((row) => ({ ...row, table: 'knowledge_document_chunks' })), ...legalRows.map((row) => ({ ...row, table: 'knowledge_legal_chunks' }))].slice(0, BATCH_SIZE);

    if (rows.length > 0) {
      const result = provider === 'local'
        ? await embedTextsWithLocalService({
            texts: rows.map((row) => row.conteudo),
            inputType: 'passage',
            endpointUrl: localUrl,
            apiKey: localSecret,
            timeoutMs: 60_000,
          })
        : await embedTextsWithNvidia({
            texts: rows.map((row) => row.conteudo),
            inputType: 'passage',
            apiKey: nvidiaApiKey!,
            model: process.env.NVIDIA_EMBED_MODEL?.trim() || DEFAULT_NVIDIA_EMBED_MODEL,
            endpointUrl: process.env.NVIDIA_EMBED_URL?.trim() || DEFAULT_NVIDIA_EMBED_URL,
            timeoutMs: EMBED_TIMEOUT_MS,
          });

      if (result.vectors.length !== rows.length) {
        throw new Error('A NVIDIA retornou quantidade de vetores diferente da quantidade de chunks.');
      }

      for (let index = 0; index < rows.length; index += 1) {
        const row = rows[index];
        const vector = result.vectors[index];
        if (!Array.isArray(vector) || vector.length === 0 || vector.some((value) => !Number.isFinite(value))) {
          throw new Error(`Embedding inválido retornado para o chunk ${row.id}.`);
        }
        const { error } = await db.from(row.table)
          .update({ embedding: vector, embedding_model: result.model })
          .eq('id', row.id)
          .or('embedding.is.null,embedding_model.is.null');
        if (error) throw new Error(`Falha ao persistir embedding do chunk ${row.id}: ${error.message}`);
        processed += 1;
      }

      const technicalDocumentIds = [...new Set(rows.filter((row) => row.table === 'knowledge_document_chunks').map((row) => row.document_id))];
      const legalDocumentIds = [...new Set(rows.filter((row) => row.table === 'knowledge_legal_chunks').map((row) => row.document_id))];

      for (const documentId of technicalDocumentIds) {
        const { count, error } = await db.from('knowledge_document_chunks')
          .select('id', { count: 'exact', head: true })
          .eq('document_id', documentId)
          .or('embedding.is.null,embedding_model.is.null');
        if (error) throw new Error(`Falha ao validar documento técnico ${documentId}: ${error.message}`);
        if ((count ?? 0) === 0) {
          await db.from('knowledge_documents')
            .update({ status_processamento: 'indexado', indexado_em: new Date().toISOString() })
            .eq('id', documentId)
            .in('status_processamento', ['baixado', 'processado']);
        }
      }
      for (const documentId of legalDocumentIds) {
        const { count, error } = await db.from('knowledge_legal_chunks')
          .select('id', { count: 'exact', head: true })
          .eq('document_id', documentId)
          .or('embedding.is.null,embedding_model.is.null');
        if (error) throw new Error(`Falha ao validar documento jurídico ${documentId}: ${error.message}`);
        if ((count ?? 0) === 0) {
          await db.from('knowledge_legal_documents')
            .update({ status_processamento: 'indexado', indexado_em: new Date().toISOString() })
            .eq('id', documentId)
            .in('status_processamento', ['baixado', 'processado']);
        }
      }
    }

    const [technicalPending, legalPending] = await Promise.all([
      countPending(db, 'knowledge_document_chunks'),
      countPending(db, 'knowledge_legal_chunks'),
    ]);
    res.status(200).json({
      status: technicalPending + legalPending === 0 ? 'complete' : 'processing',
      processed,
      remaining: { technical: technicalPending, legal: legalPending, total: technicalPending + legalPending },
      model: provider === 'local' ? DEFAULT_LOCAL_EMBED_MODEL : (process.env.NVIDIA_EMBED_MODEL?.trim() || DEFAULT_NVIDIA_EMBED_MODEL),
    });
  } catch (error) {
    failure = error instanceof Error ? error.message : 'Falha desconhecida no worker de embeddings.';
    console.error('[knowledge-embedding-worker]', failure);
    res.status(500).json({ error: 'Falha no processamento automático de embeddings.' });
  } finally {
    if (acquired) {
      const released = await db.rpc('release_knowledge_embedding_worker_lease', {
        p_token: leaseToken,
        p_error: failure,
        p_processed: processed,
      });
      if (released.error) console.error('[knowledge-embedding-worker] Falha ao liberar lease:', released.error.message);
    }
  }
}
