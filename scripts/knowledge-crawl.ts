/**
 * CLI da Biblioteca Documental Técnica — execução do crawler em lote.
 *
 * Executa fora do ciclo de requisição HTTP (tsx), sem o limite de 60s do
 * Vercel, com retomada por execucao e processamento assincrono por fonte.
 *
 * Exemplos:
 *   npx tsx scripts/knowledge-crawl.ts --list
 *   npx tsx scripts/knowledge-crawl.ts --source <source_id>
 *   npx tsx scripts/knowledge-crawl.ts --all --batch-limit 30 --playwright
 */

import dotenv from 'dotenv';
dotenv.config();

import {
  completeIngestionRun,
  createIngestionRun,
  documentExistsBySha256,
  getKnowledgeSource,
  listKnowledgeSources,
  setSourceLastCollection,
  upsertKnowledgeDocument,
  updateDocumentProcessing,
} from '../src/server/knowledgeStore.ts';
import { crawlSource } from '../src/server/knowledgeCrawler.ts';
import { indexDocumentFile } from '../src/server/knowledgeIndex.ts';
import { getSupabaseAdminClient } from '../src/server/supabaseAdmin.ts';
import type { CrawledFile, KnowledgeSource } from '../src/types/knowledge.ts';

function print(msg: string): void {
  process.stdout.write(`${new Date().toISOString()}  ${msg}\n`);
}

async function processDocument(
  file: CrawledFile,
  source: KnowledgeSource,
  executionId: string,
): Promise<{ chunksIndexed: number; skippedDuplicate?: boolean }> {
  const db = getSupabaseAdminClient();
  const storagePath = `knowledge/${source.id}/${file.sha256}_${file.fileName}`;
  const { error: uploadError } = await db.storage
    .from('knowledge-documents')
    .upload(storagePath, Buffer.from(file.buffer), {
      contentType: file.mimeType,
      upsert: false,
    });
  if (uploadError) throw uploadError;

  const shaAlready = await documentExistsBySha256(file.sha256);
  if (shaAlready) {
    return { chunksIndexed: 0, skippedDuplicate: true };
  }

  const { document } = await upsertKnowledgeDocument({
    source_id: source.id,
    titulo: file.fileName,
    descricao: `Coletado automaticamente de ${source.nome} (${source.instituicao}).`,
    instituicao: source.instituicao,
    tipo_documental: 'outro',
    url_original: file.url,
    sha256: file.sha256,
    storage_bucket: 'knowledge-documents',
    storage_path: storagePath,
    tamanho_bytes: file.sizeBytes,
    mime_type: file.mimeType,
    condicoes_uso: source.licenca ?? undefined,
  });

  const { chunksIndexed } = await indexDocumentFile(file, source, executionId);
  await updateDocumentProcessing(document.id, {
    status_processamento: 'indexado',
    paginas: 0,
    indexado_em: new Date().toISOString(),
  });
  return { chunksIndexed };
}

async function run(): Promise<void> {
  const args = process.argv.slice(2);
  const list = args.includes('--list');
  const all = args.includes('--all');
  const sourceFlag = args.indexOf('--source');
  const sourceId = sourceFlag >= 0 ? args[sourceFlag + 1] : undefined;
  const batchLimitFlag = args.indexOf('--batch-limit');
  const batchLimit = batchLimitFlag >= 0 ? Number(args[batchLimitFlag + 1]) : 30;
  const usePlaywright = args.includes('--playwright');

  if (list) {
    const sources = await listKnowledgeSources();
    print(`Fontes cadastradas (${sources.length}):`);
    for (const s of sources) {
      print(`  ${s.id}  [${s.situacao}]  ${s.nome} — ${s.instituicao} — ${s.url}`);
    }
    return;
  }

  if (!process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    print('SUPABASE_URL/SUPABASE_SERVICE_ROLE_KEY nao configurada. Abortando.');
    process.exit(1);
  }

  let sources: KnowledgeSource[];
  if (sourceId) {
    const s = await getKnowledgeSource(sourceId);
    if (!s) {
      print(`Fonte nao encontrada: ${sourceId}`);
      process.exit(1);
    }
    sources = [s];
  } else if (all) {
    sources = await listKnowledgeSources({ situacao: 'ativa' });
  } else {
    print('Use --list, --source <id> ou --all');
    process.exit(1);
  }

  if (sources.length === 0) {
    print('Nenhuma fonte para processar.');
    return;
  }

  for (const source of sources) {
    print(`=== Fonte: ${source.nome} (${source.instituicao}) ===`);
    const run = await createIngestionRun({ source_id: source.id });
    try {
      const summary = await crawlSource(
        {
          sourceId: source.id,
          sourceUrl: source.url,
          executionId: run.id,
          batchLimit,
          usePlaywright,
        },
        (file, src) => processDocument(file, src, run.id),
      );
      await setSourceLastCollection(source.id, 'ativa');
      await completeIngestionRun(run.id, {
        status: summary.errors.length > 0 && summary.documentsProcessed === 0 ? 'falhou' : 'concluido',
        documentos_encontrados: summary.documentsFound,
        documentos_baixados: summary.documentsDownloaded,
        documentos_processados: summary.documentsProcessed,
        trechos_indexados: summary.chunksIndexed,
      });
      print(
        `Concluido: ${summary.documentsFound} encontrado(s), ${summary.documentsDownloaded} baixado(s), ` +
          `${summary.documentsProcessed} processado(s), ${summary.chunksIndexed} trecho(s) indexado(s), ` +
          `${summary.skippedDuplicates} duplicado(s) pulado(s), ${summary.errors.length} erro(s).`,
      );
    } catch (err) {
      await completeIngestionRun(run.id, {
        status: 'falhou',
        erro: String(err instanceof Error ? err.message : 'erro desconhecido'),
      });
      print(`Falha na fonte ${source.nome}: ${err instanceof Error ? err.message : err}`);
    }
  }
}

run().catch((err) => {
  print(`Erro fatal: ${err instanceof Error ? err.message : err}`);
  process.exit(1);
});
