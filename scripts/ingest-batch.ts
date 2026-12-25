/**
 * Ingestao em lote de documentos para uma mesma fonte.
 * Uso: npx tsx scripts/ingest-batch.ts <source_id> <url1> <titulo1> [instituicao1] <url2> <titulo2> [instituicao2] ...
 * Os argumentos apos source_id sao grupos de 3: url, titulo, instituicao(opcional).
 */

import dotenv from 'dotenv';
dotenv.config();

import {
  downloadAndValidate,
} from '../src/server/knowledgeCrawler.ts';
import {
  getKnowledgeSource,
  setSourceLastCollection,
  upsertKnowledgeDocument,
  recordProcessingHistory,
  replaceDocumentChunks,
} from '../src/server/knowledgeStore.ts';
import {
  extractDocument,
  chunkExtractedDocument,
  classifyThemes,
  type ExtractedDocument,
} from '../src/server/knowledgeProcessor.ts';
import { getSupabaseAdminClient } from '../src/server/supabaseAdmin.ts';

async function ingestOne(url: string, sourceId: string, tituloArg: string, instituicaoArg: string, executionId: string): Promise<{ ok: boolean; titulo: string; paginas: number; chunks: number; erro?: string }> {
  const t0 = Date.now();
  try {
    const source = await getKnowledgeSource(sourceId);
    if (!source) return { ok: false, titulo: url, paginas: 0, chunks: 0, erro: 'Fonte nao encontrada' };

    let file;
    try {
      file = await downloadAndValidate(url, url);
    } catch (err) {
      await recordProcessingHistory({ execution_id: executionId, source_id: sourceId, operacao: 'download', resultado: 'falha', erro: String(err instanceof Error ? err.message : err), tentativas: 1, metadados: { url } });
      return { ok: false, titulo: url, paginas: 0, chunks: 0, erro: String(err instanceof Error ? err.message : err) };
    }

    const db = getSupabaseAdminClient();
    const safeFileName = file.fileName.replace(/[^a-zA-Z0-9._-]/g, '_');
    const storagePath = 'knowledge/' + sourceId + '/' + file.sha256 + '_' + safeFileName;
    const { error: uploadError } = await db.storage.from('knowledge-documents').upload(storagePath, Buffer.from(file.buffer), { contentType: file.mimeType, upsert: false });
    if (uploadError) {
      await recordProcessingHistory({ execution_id: executionId, source_id: sourceId, operacao: 'download', resultado: 'falha', erro: String(uploadError.message), tentativas: 1, metadados: { url } });
      return { ok: false, titulo: file.fileName, paginas: 0, chunks: 0, erro: String(uploadError.message) };
    }

    const { documentExistsBySha256 } = await import('../src/server/knowledgeStore.ts');
    const shaAlready = await documentExistsBySha256(file.sha256);
    if (shaAlready) {
      await recordProcessingHistory({ execution_id: executionId, source_id: sourceId, operacao: 'download', resultado: 'pulado', tentativas: 1, metadados: { url, motivo: 'sha256_ja_cadastrado' } });
      return { ok: true, titulo: file.fileName, paginas: 0, chunks: 0, erro: 'duplicado' };
    }

    const { document } = await upsertKnowledgeDocument({
      source_id: sourceId, titulo: tituloArg || file.fileName, descricao: 'Coletado de ' + source.nome + ' (' + source.instituicao + ').', instituicao: instituicaoArg || source.instituicao, tipo_documental: 'outro', url_original: url, sha256: file.sha256, storage_bucket: 'knowledge-documents', storage_path: storagePath, tamanho_bytes: file.sizeBytes, mime_type: file.mimeType, condicoes_uso: source.licenca ?? undefined, status_processamento: 'indexado',
    });

    let extracted: ExtractedDocument;
    try {
      extracted = await extractDocument(Buffer.from(file.buffer), file.mimeType, file.fileName);
    } catch (err) {
      await recordProcessingHistory({ execution_id: executionId, source_id: sourceId, document_id: document.id, operacao: 'extracao', resultado: 'falha', erro: String(err instanceof Error ? err.message : err), tentativas: 1, tempo_processamento_ms: Date.now() - t0, metadados: { url } });
      return { ok: false, titulo: document.titulo, paginas: 0, chunks: 0, erro: String(err instanceof Error ? err.message : err) };
    }

    const temas = classifyThemes(tituloArg || file.fileName, extracted.textoIntegral);
    const chunks = chunkExtractedDocument(extracted, { documentoTitulo: file.fileName, arquivo: file.fileName });
    const chunkInputs = chunks.map(function(c) {
      return { document_id: document.id, pagina: c.pagina, secao: c.secao, subsecao: c.subsecao, ordem: c.ordem, conteudo: c.conteudo, conteudo_estruturado: c.conteudo_estruturado, metadados: c.metadados, embedding: null, embedding_model: null };
    });
    await replaceDocumentChunks(document.id, chunkInputs);
    await recordProcessingHistory({ execution_id: executionId, source_id: sourceId, document_id: document.id, operacao: 'indexacao', resultado: 'sucesso', tentativas: 1, tempo_processamento_ms: Date.now() - t0, metadados: { url, chunks: chunkInputs.length, temas } });

    console.log('  OK: ' + document.titulo + ' | ' + extracted.paginas + ' pag | ' + chunks.length + ' trechos | temas: ' + temas.join(', '));
    return { ok: true, titulo: document.titulo, paginas: extracted.paginas, chunks: chunks.length };
  } catch (err) {
    console.log('  ERRO: ' + url + ' -> ' + (err instanceof Error ? err.message : err));
    return { ok: false, titulo: url, paginas: 0, chunks: 0, erro: String(err instanceof Error ? err.message : err) };
  }
}

async function main() {
  const args = process.argv.slice(2);
  const sourceId = args[0];
  if (!sourceId) {
    console.log('Uso: npx tsx scripts/ingest-batch.ts <source_id> <url> <titulo> [instituicao] ...');
    process.exit(1);
  }

  const source = await getKnowledgeSource(sourceId);
  if (!source) { console.log('Fonte nao encontrada: ' + sourceId); process.exit(1); }

  const executionId = 'batch_' + Date.now();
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
  try { await setSourceLastCollection(sourceId, 'ativa'); } catch { /* ok */ }
  console.log('\n=== BATCH CONCLUIDO ===');
  console.log('Documentos processados: ' + totalOk);
  console.log('Total paginas: ' + totalPaginas);
  console.log('Total trechos indexados: ' + totalChunks);
}

main().catch(function(err) { console.error('ERRO FATAL:', err instanceof Error ? err.message : err); process.exit(1); });
