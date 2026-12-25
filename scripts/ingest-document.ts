/**
 * Ingestão direta de um documento para a Biblioteca Documental Técnica.
 *
 * Uso:
 *   npx tsx scripts/ingest-document.ts <url> <source_id> [titulo] [instituicao]
 *
 * Faz: download -> validacao -> hash -> storage -> upsert documento ->
 * extração -> fragmentação -> classificação -> gravação de trechos -> indexação.
 */

import dotenv from 'dotenv';
dotenv.config();

import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

import {
  downloadAndValidate,
} from '../src/server/knowledgeCrawler.ts';
import {
  createKnowledgeSource,
  getKnowledgeSource,
  setSourceLastCollection,
  upsertKnowledgeDocument,
  updateDocumentProcessing,
  recordProcessingHistory,
  replaceDocumentChunks,
} from '../src/server/knowledgeStore.ts';
import {
  extractDocument,
  chunkExtractedDocument,
  classifyThemes,
  type ExtractedDocument,
} from '../src/server/knowledgeProcessor.ts';
import { indexDocumentFile } from '../src/server/knowledgeIndex.ts';
import { getSupabaseAdminClient } from '../src/server/supabaseAdmin.ts';

const t0 = () => Date.now();

async function main() {
  const url = process.argv[2];
  const sourceId = process.argv[3];
  const tituloArg = process.argv[4];
  const instituicaoArg = process.argv[5];

  if (!url || !sourceId) {
    console.log('Uso: npx tsx scripts/ingest-document.ts <url> <source_id> [titulo] [instituicao]');
    process.exit(1);
  }

  const start = t0();
  const source = await getKnowledgeSource(sourceId);
  if (!source) {
    console.log('Fonte nao encontrada: ' + sourceId);
    process.exit(1);
  }

  // 1. Download + validacao
  console.log('Baixando: ' + url);
  let file;
  try {
    file = await downloadAndValidate(url, url);
    console.log('  OK: ' + file.fileName + ' (' + file.sizeBytes + ' bytes, ' + file.mimeType + ', sha256=' + file.sha256.slice(0,12) + ')');
  } catch (err) {
    console.log('  FALHA download: ' + (err instanceof Error ? err.message : err));
    process.exit(1);
  }

  const executionId = 'ingest_' + Date.now();

  await recordProcessingHistory({
    execution_id: executionId,
    source_id: sourceId,
    operacao: 'download',
    resultado: 'sucesso',
    tentativas: 1,
    tempo_processamento_ms: t0() - start,
    metadados: { url, fileName: file.fileName, mimeType: file.mimeType, sizeBytes: file.sizeBytes },
  });

  // 2. Upload original para storage privado
  const db = getSupabaseAdminClient();
  const safeFileName = file.fileName.replace(/[^a-zA-Z0-9._-]/g, '_');
  const storagePath = 'knowledge/' + sourceId + '/' + file.sha256 + '_' + safeFileName;
  const { error: uploadError } = await db.storage
    .from('knowledge-documents')
    .upload(storagePath, Buffer.from(file.buffer), {
      contentType: file.mimeType,
      upsert: false,
    });
  if (uploadError) {
    console.log('  FALHA upload storage: ' + uploadError.message);
    process.exit(1);
  }
  console.log('  Arquivo original armazenado: ' + storagePath);

  // 3. Upsert documento (detecta duplicidade por sha256)
  const shaAlready = await (await import('../src/server/knowledgeStore.ts')).documentExistsBySha256(file.sha256);
  if (shaAlready) {
    console.log('  Duplicado por hash (ja cadastrado): ' + shaAlready);
    await recordProcessingHistory({
      execution_id: executionId,
      source_id: sourceId,
      operacao: 'download',
      resultado: 'pulado',
      tentativas: 1,
      metadados: { url, motivo: 'sha256_ja_cadastrado' },
    });
    process.exit(0);
  }

  const { document } = await upsertKnowledgeDocument({
    source_id: sourceId,
    titulo: tituloArg || file.fileName,
    descricao: 'Coletado de ' + source.nome + ' (' + source.instituicao + ').',
    instituicao: instituicaoArg || source.instituicao,
    tipo_documental: 'outro',
    url_original: url,
    sha256: file.sha256,
    storage_bucket: 'knowledge-documents',
    storage_path: storagePath,
    tamanho_bytes: file.sizeBytes,
    mime_type: file.mimeType,
    condicoes_uso: source.licenca ?? undefined,
    status_processamento: 'indexado',
  });
  console.log('  Documento registrado: ' + document.id);

  // 4. Extração
  let extracted: ExtractedDocument;
  try {
    extracted = await extractDocument(Buffer.from(file.buffer), file.mimeType, file.fileName);
    console.log('  Extracao OK: ' + extracted.paginas + ' pagina(s), ' + extracted.textoIntegral.length + ' caracteres, metodo=' + extracted.metodo);
  } catch (err) {
    console.log('  FALHA extracao: ' + (err instanceof Error ? err.message : err));
    process.exit(1);
  }

  await recordProcessingHistory({
    execution_id: executionId,
    source_id: sourceId,
    document_id: document.id,
    operacao: 'extracao',
    resultado: 'sucesso',
    tentativas: 1,
    tempo_processamento_ms: t0() - start,
    metadados: { metodo: extracted.metodo, paginas: extracted.paginas, caracteres: extracted.textoIntegral.length },
  });

  // 5. Classificação temática
  const temas = classifyThemes(tituloArg || file.fileName, extracted.textoIntegral);
  console.log('  Temas: ' + temas.join(', '));

  // 6. Fragmentação semântica
  const chunks = chunkExtractedDocument(extracted, { documentoTitulo: file.fileName, arquivo: file.fileName });
  console.log('  Fragmentos: ' + chunks.length);

  // 7. Grava trechos (sem embeddings se NVIDIA não estiver configurado)
  const chunkInputs = chunks.map(function(c) {
    return {
      document_id: document.id,
      pagina: c.pagina,
      secao: c.secao,
      subsecao: c.subsecao,
      ordem: c.ordem,
      conteudo: c.conteudo,
      conteudo_estruturado: c.conteudo_estruturado,
      metadados: c.metadados,
      embedding: null,
      embedding_model: null,
    };
  });
  await replaceDocumentChunks(document.id, chunkInputs);

  await recordProcessingHistory({
    execution_id: executionId,
    source_id: sourceId,
    document_id: document.id,
    operacao: 'indexacao',
    resultado: 'sucesso',
    tentativas: 1,
    tempo_processamento_ms: t0() - start,
    metadados: { url, chunks: chunkInputs.length, temas: temas },
  });

  try {
    await setSourceLastCollection(sourceId, 'ativa');
  } catch {
    // trigger de banco indisponível; nao bloqueia a ingestao
  }

  console.log('\n=== INGESTAO CONCLUIDA ===');
  console.log('Documento: ' + document.id);
  console.log('Titulo: ' + document.titulo);
  console.log('Paginas: ' + extracted.paginas);
  console.log('Trechos indexados: ' + chunkInputs.length);
  console.log('Tempo total: ' + ((t0() - start) / 1000).toFixed(1) + 's');
  console.log('Embeddings: NAO configurados (busca lexical apenas)');
}

main().catch(function(err) {
  console.error('ERRO FATAL:', err instanceof Error ? err.message : err);
  process.exit(1);
});
