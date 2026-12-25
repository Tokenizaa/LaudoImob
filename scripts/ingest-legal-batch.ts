/**
 * Ingestão em lote de documentos jurídicos.
 *
 * Uso:
 *   npx tsx scripts/ingest-legal-batch.ts <source_id> <url1> <titulo1> [instituicao1] <url2> <titulo2> [instituicao2] ...
 *
 * Os argumentos após source_id são grupos de 3: url, titulo, instituicao(opcional).
 */

import dotenv from 'dotenv';
dotenv.config();

import {
  downloadAndValidate,
} from '../src/server/knowledgeCrawler.ts';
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

async function ingestOne(
  url: string,
  sourceId: string,
  tituloArg: string,
  instituicaoArg: string,
  executionId: string,
): Promise<{ ok: boolean; titulo: string; paginas: number; chunks: number; erro?: string }> {
  const t0 = Date.now();
  try {
    const source = await getKnowLegalSourceHelper(sourceId);
    if (!source) return { ok: false, titulo: url, paginas: 0, chunks: 0, erro: 'Fonte não encontrada' };

    let file;
    try {
      file = await downloadAndValidate(url, url);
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
      .upload(storagePath, Buffer.from(file.buffer), { contentType: file.mimeType, upsert: false });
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

    let extracted;
    try {
      extracted = await indexLegalDocumentFileHelper(file, source as any, executionId);
    } catch (err) {
      await recordLegalProcessingHistory({
        execution_id: executionId,
        source_id: sourceId,
        document_id: document.id,
        operacao: 'extracao',
        resultado: 'falha',
        erro: String(err instanceof Error ? err.message : err),
        tentativas: 1,
        tempo_processamento_ms: Date.now() - t0,
        metadados: { url },
      });
      return { ok: false, titulo: document.titulo, paginas: 0, chunks: 0, erro: String(err instanceof Error ? err.message : err) };
    }

    console.log('  OK: ' + document.titulo + ' | ' + extracted.chunksIndexed + ' trechos');
    return { ok: true, titulo: document.titulo, paginas: 0, chunks: extracted.chunksIndexed };
  } catch (err) {
    console.log('  ERRO: ' + url + ' -> ' + (err instanceof Error ? err.message : err));
    return { ok: false, titulo: url, paginas: 0, chunks: 0, erro: String(err instanceof Error ? err.message : err) };
  }
}

// Helper para evitar import circular - usa o index direto
async function indexLegalDocumentFileHelper(file: any, source: any, executionId: string): Promise<{ chunksIndexed: number }> {
  const mod = await import('../src/server/knowledgeLegalIndex.ts');
  return mod.indexLegalDocumentFile(file, source, executionId);
}

async function getKnowLegalSourceHelper(sourceId: string): Promise<any> {
  const { getKnowledgeLegalSource } = await import('../src/server/knowledgeLegalStore.ts');
  return getKnowledgeLegalSource(sourceId);
}

async function main() {
  const args = process.argv.slice(2);
  const sourceId = args[0];
  if (!sourceId) {
    console.log('Uso: npx tsx scripts/ingest-legal-batch.ts <source_id> <url> <titulo> [instituicao] ...');
    process.exit(1);
  }

  const sources = await (await import('../src/server/knowledgeLegalStore.ts')).listKnowledgeLegalSources();
  const source = sources.find((s) => s.id === sourceId);
  if (!source) {
    console.log('Fonte não encontrada: ' + sourceId);
    console.log('Fontes disponíveis:');
    for (const s of sources) {
      console.log('  ' + s.id + ' — ' + s.nome + ' (' + s.categoria + ')');
    }
    process.exit(1);
  }

  console.log('Fonte: ' + source.nome + ' (' + source.categoria + ')');
  const executionId = 'batch_legal_' + Date.now();
  let totalOk = 0, totalChunks = 0, totalPaginas = 0;
  let i = 1;
  while (i < args.length) {
    const url = args[i++];
    const titulo = args[i++];
    const instituicao = i < args.length && !args[i].startsWith('http') ? args[i++] : source.instituicao;
    console.log('Processando: ' + url);
    const r = await ingestOne(url, sourceId, titulo, instituicao, executionId);
    if (r.ok && !r.erro) { totalOk++; totalChunks += r.chunks; totalPaginas += r.paginas; }
  }
  try { await setLegalSourceLastCollection(sourceId, 'ativa'); } catch { /* ok */ }
  console.log('\n=== BATCH JURÍDICO CONCLUÍDO ===');
  console.log('Documentos processados: ' + totalOk);
  console.log('Total páginas: ' + totalPaginas);
  console.log('Total trechos indexados: ' + totalChunks);
}

main().catch(function(err) { console.error('ERRO FATAL:', err instanceof Error ? err.message : err); process.exit(1); });
