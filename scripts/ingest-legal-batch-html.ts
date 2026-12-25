/**
 * Ingestão em lote de documentos jurídicos (versão com suporte a HTML).
 *
 * Baixa páginas HTML e PDFs de fontes jurídicas, extrai o texto e indexa
 * na Biblioteca Jurídica e Judicial.
 *
 * Uso:
 *   npx tsx scripts/ingest-legal-batch-html.ts <source_id> <url1> <titulo1> [instituicao1] ...
 */

import dotenv from 'dotenv';
dotenv.config();

import { createHash } from 'node:crypto';
import { validateSafeOutboundHttpsUrl } from '../src/server/marketResearch.ts';
import {
  createKnowledgeLegalSource,
  documentExistsByLegalSha256,
  getKnowledgeLegalSource,
  listKnowledgeLegalSources,
  recordLegalProcessingHistory,
  replaceLegalDocumentChunks,
  setLegalSourceLastCollection,
  upsertKnowledgeLegalDocument,
  updateLegalDocumentProcessing,
} from '../src/server/knowledgeLegalStore.ts';
import { indexLegalDocumentFile } from '../src/server/knowledgeLegalIndex.ts';
import { getSupabaseAdminClient } from '../src/server/supabaseAdmin.ts';

const USER_AGENT =
  'LaudoImob/1.0 (crawler jurídico institucional; coleta de fontes públicas)';
const MAX_DOWNLOAD_BYTES = 50 * 1024 * 1024;

async function safeFetch(url: string, timeoutMs = 45_000): Promise<Response> {
  const parsed = validateSafeOutboundHttpsUrl(url);
  if (!parsed) {
    throw new Error('URL bloqueada pela política de segurança (SSRF/HTTP inseguro).');
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(parsed.toString(), {
      method: 'GET',
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'pt-BR,pt;q=0.9,en;q=0.8',
        'Referer': 'https://www.google.com/',
      },
      redirect: 'follow',
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

async function readResponseBodyLimited(response: Response, maxBytes: number): Promise<Buffer> {
  const chunks: Buffer[] = [];
  let received = 0;
  const reader = response.body?.getReader();
  if (!reader) {
    throw new Error('Resposta sem corpo leitível.');
  }
  // eslint-disable-next-line no-constant-condition
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    const buffer = Buffer.from(value);
    received += buffer.length;
    if (received > maxBytes) {
      throw new Error(`Arquivo excede o limite de ${Math.round(maxBytes / 1024 / 1024)} MB.`);
    }
    chunks.push(buffer);
  }
  return Buffer.concat(chunks);
}

function sha256(buffer: Buffer): string {
  return createHash('sha256').update(buffer).digest('hex');
}

function stripHtml(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

async function downloadLegalFile(url: string): Promise<{
  url: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  sha256: string;
  buffer: Buffer;
}> {
  const response = await safeFetch(url);
  const contentType = (response.headers.get('content-type') || '')
    .split(';')[0]
    .trim()
    .toLowerCase();

  const buffer = await readResponseBodyLimited(response, MAX_DOWNLOAD_BYTES);
  const hash = sha256(buffer);
  const pathname = new URL(url).pathname;
  const dot = pathname.lastIndexOf('.');
  const ext = dot < 0 ? '' : pathname.slice(dot).toLowerCase();
  const baseName = pathname.split('/').pop() || `documento_${hash.slice(0, 12)}`;
  const fileName = baseName.length > 120 ? `doc_${hash.slice(0, 12)}${ext}` : baseName;

  let mimeType = contentType || 'application/octet-stream';
  let textBuffer = buffer;

  // Se for HTML (por content-type ou extensão), extrai o texto e re-encoda como texto puro para processamento.
  const isHtmlByExt = ext === '.html' || ext === '.htm';
  if (contentType.includes('text/html') || isHtmlByExt) {
    const text = stripHtml(buffer.toString('utf8'));
    textBuffer = Buffer.from(text, 'utf8');
    mimeType = 'text/plain';
  }

  return {
    url,
    fileName,
    mimeType,
    sizeBytes: textBuffer.length,
    sha256: hash,
    buffer: textBuffer,
  };
}

async function ingestOne(
  url: string,
  sourceId: string,
  tituloArg: string,
  instituicaoArg: string,
  executionId: string,
): Promise<{ ok: boolean; titulo: string; paginas: number; chunks: number; erro?: string }> {
  const t0 = Date.now();
  try {
    const { getKnowledgeLegalSource } = await import('../src/server/knowledgeLegalStore.ts');
    const source = await getKnowledgeLegalSource(sourceId);
    if (!source) return { ok: false, titulo: url, paginas: 0, chunks: 0, erro: 'Fonte não encontrada' };

    let file;
    try {
      file = await downloadLegalFile(url);
    } catch (err) {
      await recordLegalProcessingHistory({
        execution_id: executionId,
        source_id: sourceId,
        operacao: 'download',
        resultado: 'falha',
        erro: String(err instanceof Error ? err.message : err),
        tentativas: 1,
        metadados: { url },
      });
      return { ok: false, titulo: url, paginas: 0, chunks: 0, erro: String(err instanceof Error ? err.message : err) };
    }

    const db = getSupabaseAdminClient();
    const safeFileName = file.fileName.replace(/[^a-zA-Z0-9._-]/g, '_');
    const storagePath = `legal/${sourceId}/${file.sha256}_${safeFileName}`;
    const { error: uploadError } = await db.storage
      .from('knowledge-documents')
      .upload(storagePath, file.buffer, { contentType: file.mimeType, upsert: false });
    if (uploadError) {
      await recordLegalProcessingHistory({
        execution_id: executionId,
        source_id: sourceId,
        operacao: 'download',
        resultado: 'falha',
        erro: String(uploadError.message),
        tentativas: 1,
        metadados: { url },
      });
      return { ok: false, titulo: file.fileName, paginas: 0, chunks: 0, erro: String(uploadError.message) };
    }

    const shaAlready = await documentExistsByLegalSha256(file.sha256);
    if (shaAlready) {
      await recordLegalProcessingHistory({
        execution_id: executionId,
        source_id: sourceId,
        operacao: 'download',
        resultado: 'pulado',
        tentativas: 1,
        metadados: { url, motivo: 'sha256_ja_cadastrado' },
      });
      return { ok: true, titulo: file.fileName, paginas: 0, chunks: 0, erro: 'duplicado' };
    }

    const { document } = await upsertKnowledgeLegalDocument({
      source_id: sourceId,
      tipo_ato: 'outro',
      ementa: undefined,
      titulo: tituloArg || file.fileName,
      autor_orgao: instituicaoArg || source.instituicao,
      juriscao: 'federal',
      texto_consolidado: false,
      situacao: 'vigente',
      assunto_juridico: [],
      ramo_direito: [],
      url_original: url,
      sha256: file.sha256,
      storage_bucket: 'knowledge-documents',
      storage_path: storagePath,
      tamanho_bytes: file.sizeBytes,
      mime_type: file.mimeType,
      condicoes_uso: source.licenca ?? undefined,
      status_processamento: 'indexado',
    });

    const { indexLegalDocumentFile } = await import('../src/server/knowledgeLegalIndex.ts');
    const result = await indexLegalDocumentFile(
      file as any,
      source as any,
      executionId,
    );

    console.log('  OK: ' + document.titulo + ' | ' + result.chunksIndexed + ' trechos');
    return { ok: true, titulo: document.titulo, paginas: 0, chunks: result.chunksIndexed };
  } catch (err) {
    console.log('  ERRO: ' + url + ' -> ' + (err instanceof Error ? err.message : err));
    return { ok: false, titulo: url, paginas: 0, chunks: 0, erro: String(err instanceof Error ? err.message : err) };
  }
}

async function main() {
  const args = process.argv.slice(2);
  const sourceId = args[0];
  if (!sourceId) {
    console.log('Uso: npx tsx scripts/ingest-legal-batch-html.ts <source_id> <url> <titulo> [instituicao] ...');
    process.exit(1);
  }

  const { listKnowledgeLegalSources } = await import('../src/server/knowledgeLegalStore.ts');
  const sources = await listKnowledgeLegalSources();
  const source = sources.find((s) => s.id === sourceId);
  if (!source) {
    console.log('Fonte não encontrada: ' + sourceId);
    process.exit(1);
  }

  console.log('Fonte: ' + source.nome + ' (' + source.categoria + ')');
  const executionId = 'batch_legal_html_' + Date.now();
  let totalOk = 0, totalChunks = 0;
  let i = 1;
  while (i < args.length) {
    const url = args[i++];
    const titulo = args[i++];
    const instituicao = i < args.length && !args[i].startsWith('http') ? args[i++] : source.instituicao;
    console.log('Processando: ' + url);
    const r = await ingestOne(url, sourceId, titulo, instituicao, executionId);
    if (r.ok && !r.erro) { totalOk++; totalChunks += r.chunks; }
    console.log('   -> ' + (r.ok ? 'SUCESSO' : 'FALHA') + ' | ' + r.titulo + ' | ' + r.chunks + ' trechos' + (r.erro ? ' | ERRO: ' + r.erro : ''));
  }
  try { await setLegalSourceLastCollection(sourceId, 'ativa'); } catch { /* ok */ }
  console.log('\n=== BATCH JURÍDICO (HTML) CONCLUÍDO ===');
  console.log('Documentos processados: ' + totalOk);
  console.log('Total trechos indexados: ' + totalChunks);
}

main().catch(function(err) { console.error('ERRO FATAL:', err instanceof Error ? err.message : err); process.exit(1); });
