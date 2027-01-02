/**
 * Indexação vetorial da Biblioteca Documental Técnica.
 *
 * Executa, para cada arquivo coletado:
 * 1. Extração de texto por formato (PDF/DOCX/XLSX/PPTX/TXT)
 * 2. Fragmentação semântica preservando página, seção e ordem
 * 3. Classificação temática (títulos/métodos do domínio de avaliações)
 * 4. Geração de embeddings via NVIDIA NIM (nvidia/nemotron-3.5-embed-1b)
 *    somente quando a licença da fonte estiver explicitamente aprovada
 * 5. Persistência de trechos em knowledge_document_chunks
 *
 * Reutiliza extractTextsWithNvidia/embedTextsWithNvidia de ragEngine.ts para
 * manter um único provedor de embeddings na plataforma.
 */

import {
  DEFAULT_NVIDIA_EMBED_DIMENSIONS,
  DEFAULT_NVIDIA_EMBED_URL,
  embedTextsWithNvidia,
  getKnowledgeEmbeddingModel,
} from './ragEngine.ts';
import {
  chunkExtractedDocument,
  classifyThemes,
  extractDocument,
  type ExtractedDocument,
} from './knowledgeProcessor.ts';
import {
  documentExistsBySha256,
  getKnowledgeDocument,
  listKnowledgeChunksByDocument,
  recordProcessingHistory,
  replaceDocumentChunks,
  updateDocumentProcessing,
  upsertKnowledgeDocument,
} from './knowledgeStore.ts';
import type { CrawledFile, KnowledgeSource } from '../types/knowledge.ts';
import { isKnowledgeLicenseExplicitlyApproved } from './knowledgeLicense.ts';

const EMBED_BATCH = 16;
const EMBED_TIMEOUT_MS = 60_000;

function apiKeyFromEnv(): string | undefined {
  const key = process.env.NVIDIA_API_KEY?.trim();
  return key && !key.startsWith('SUA_') && key.length > 10 ? key : undefined;
}

/**
 * Processa um arquivo baixado pelo crawler até a indexação dos trechos.
 * Retorna { chunksIndexed, skippedDuplicate } para o relatório do crawl.
 */
export async function indexDocumentFile(
  file: CrawledFile,
  source: KnowledgeSource,
  executionId: string,
): Promise<{ chunksIndexed: number; skippedDuplicate?: boolean }> {
  const t0 = Date.now();

  // Duplicidade por SHA-256: mesmo arquivo já coletado em outra fonte ou
  // recrawl de fonte já processada → atualiza apenas o histórico.
  const existingId = await documentExistsBySha256(file.sha256);
  if (existingId) {
    const existing = await getKnowledgeDocument(existingId);
    if (existing?.status_processamento === 'revisao_licenca') {
      await recordProcessingHistory({
        execution_id: executionId,
        source_id: source.id,
        document_id: existingId,
        operacao: 'validacao',
        resultado: 'aviso',
        erro: 'Documento mantido em revisão de licença; a ingestão automática não pode promovê-lo.',
        tentativas: 1,
        tempo_processamento_ms: Date.now() - t0,
        metadados: { motivo: 'revisao_licenca' },
      });
      return { chunksIndexed: 0, skippedDuplicate: true };
    }
    if (existing?.status_processamento === 'indexado') {
      const persistedChunks = await listKnowledgeChunksByDocument(existingId);
      // Embeddings são opcionais: chunks existentes já tornam o documento pesquisável.
      if (persistedChunks.length > 0) {
        await recordProcessingHistory({
          execution_id: executionId,
          source_id: source.id,
          document_id: existingId,
          operacao: 'descoberta',
          resultado: 'pulado',
          tentativas: 1,
          tempo_processamento_ms: Date.now() - t0,
          metadados: {
            url: file.url,
            motivo: 'sha256_ja_indexado_com_chunks_pesquisaveis',
            chunks: persistedChunks.length,
          },
        });
        return { chunksIndexed: 0, skippedDuplicate: true };
      }
      await recordProcessingHistory({
        execution_id: executionId,
        source_id: source.id,
        document_id: existingId,
        operacao: 'reprocessamento',
        resultado: 'aviso',
        tentativas: 1,
        tempo_processamento_ms: Date.now() - t0,
        metadados: {
          motivo: 'reindexacao_obrigatoria',
          chunksExistentes: persistedChunks.length,
          chunksComEmbedding: persistedChunks.filter(
            (chunk) => Array.isArray(chunk.embedding) && chunk.embedding.length > 0,
          ).length,
        },
      });
    }
  }

  // 1. Extração
  let extracted: ExtractedDocument;
  try {
    extracted = await extractDocument(Buffer.from(file.buffer), file.mimeType, file.fileName);
  } catch (err) {
    await recordProcessingHistory({
      execution_id: executionId,
      source_id: source.id,
      operacao: 'extracao',
      resultado: 'falha',
      erro: String(err instanceof Error ? err.message : 'erro desconhecido'),
      tentativas: 1,
      tempo_processamento_ms: Date.now() - t0,
      metadados: { url: file.url, mimeType: file.mimeType },
    });
    throw err;
  }

  await recordProcessingHistory({
    execution_id: executionId,
    source_id: source.id,
    operacao: 'extracao',
    resultado: 'sucesso',
    tentativas: 1,
    tempo_processamento_ms: Date.now() - t0,
    metadados: {
      url: file.url,
      metodo: extracted.metodo,
      paginas: extracted.paginas,
      tamanhoBytes: file.sizeBytes,
    },
  });

  // 2. Fragmentação semântica
  const chunks = chunkExtractedDocument(extracted, {
    documentoTitulo: file.fileName,
    arquivo: file.fileName,
  });

  // 3. Classificação temática a partir do título + texto integral
  const temas = classifyThemes(file.fileName, extracted.textoIntegral);
  const metodos = detectMetodos(extracted.textoIntegral);

  // 4. Registro/atualização do documento
  const licenseApproved = isKnowledgeLicenseExplicitlyApproved(source.licenca);
  const licenseStatus = licenseApproved ? 'indexado' : 'revisao_licenca';
  const { document: documentRow, created } = await upsertKnowledgeDocument({
    source_id: source.id,
    titulo: file.fileName,
    descricao: `Coletado automaticamente de ${source.nome} (${source.instituicao}).`,
    autor: undefined,
    instituicao: source.instituicao,
    tipo_documental: detectTipoDocumental(file.fileName, extracted.textoIntegral),
    assunto_tecnico: temas,
    metodo_avaliacao: metodos,
    url_original: file.url,
    sha256: file.sha256,
    storage_bucket: 'knowledge-documents',
    storage_path: `knowledge/${source.id}/${file.sha256}_${file.fileName}`,
    tamanho_bytes: file.sizeBytes,
    mime_type: file.mimeType,
    paginas: extracted.paginas,
    condicoes_uso: source.licenca ?? undefined,
    status_processamento: licenseStatus,
  });
  const documentId = documentRow.id;

  // 5. Embeddings (opcional: depende de NVIDIA_API_KEY real)
  const apiKey = licenseApproved && process.env.KNOWLEDGE_ENABLE_EMBEDDINGS === 'true' ? apiKeyFromEnv() : undefined;
  let embeddingModel: string | null = null;
  let vectors: number[][] | null = null;

  if (apiKey && chunks.length > 0) {
    try {
      const texts = chunks.map((c) => c.conteudo);
      const result = await embedTextsInBatches(texts, 'passage', apiKey);
      if (
        result.vectors.length !== chunks.length ||
        result.vectors.some((vector) =>
          !Array.isArray(vector) ||
          vector.length !== DEFAULT_NVIDIA_EMBED_DIMENSIONS ||
          vector.some((value) => !Number.isFinite(value)),
        )
      ) {
        throw new Error(`A NVIDIA retornou vetores inválidos; eram esperadas ${DEFAULT_NVIDIA_EMBED_DIMENSIONS} dimensões e os fragmentos anteriores serão preservados.`);
      }
      vectors = result.vectors;
      embeddingModel = result.model;
      await recordProcessingHistory({
        execution_id: executionId,
        source_id: source.id,
        document_id: documentId,
        operacao: 'embedding',
        resultado: 'sucesso',
        tentativas: 1,
        tempo_processamento_ms: Date.now() - t0,
        metadados: {
          modelo: embeddingModel,
          vetores: vectors.length,
          url: file.url,
        },
      });
    } catch (err) {
      await recordProcessingHistory({
        execution_id: executionId,
        source_id: source.id,
        document_id: documentId,
        operacao: 'embedding',
        resultado: 'falha',
        erro: String(err instanceof Error ? err.message : 'erro desconhecido'),
        tentativas: 1,
        tempo_processamento_ms: Date.now() - t0,
        metadados: { url: file.url },
      });
      // Não bloqueia a indexação: busca lexical continua funcionando.
    }
  }

  if (chunks.length === 0) {
    await recordProcessingHistory({
      execution_id: executionId,
      source_id: source.id,
      document_id: documentId,
      operacao: 'fragmentacao',
      resultado: 'falha',
      erro: 'A extração não produziu fragmentos pesquisáveis; o documento não será marcado como indexado.',
      tentativas: 1,
      tempo_processamento_ms: Date.now() - t0,
      metadados: { url: file.url, metodo: extracted.metodo, paginas: extracted.paginas },
    });
    await updateDocumentProcessing(documentId, { status_processamento: 'erro' });
    throw new Error('Documento sem conteúdo pesquisável após a extração.');
  }

  if (!licenseApproved) {
    await recordProcessingHistory({
      execution_id: executionId,
      source_id: source.id,
      document_id: documentId,
      operacao: 'validacao',
      resultado: 'aviso',
      erro: 'Condições de uso/licença não comprovadas; documento retido em revisão e não enviado ao provedor de embeddings.',
      tentativas: 0,
      tempo_processamento_ms: Date.now() - t0,
      metadados: { chunks: chunks.length, condicoesUso: source.licenca ?? null },
    });
  } else if (!apiKey) {
    await recordProcessingHistory({
      execution_id: executionId,
      source_id: source.id,
      document_id: documentId,
      operacao: 'embedding',
      resultado: 'aviso',
      erro: 'KNOWLEDGE_ENABLE_EMBEDDINGS está desativado ou NVIDIA_API_KEY não configurada; documento ficará disponível apenas para busca lexical até a geração dos vetores.',
      tentativas: 0,
      tempo_processamento_ms: Date.now() - t0,
      metadados: { chunks: chunks.length, motivo: 'embedding_desativado_ou_chave_ausente' },
    });
  }

  // Não destrói uma versão semântica válida se a nova chamada NVIDIA falhar.
  // Para primeira ingestão ou acervo ainda sem vetores, a busca lexical continua possível.
  if (!licenseApproved) {
    const previousChunks = await listKnowledgeChunksByDocument(documentId);
    if (previousChunks.length > 0) {
      await updateDocumentProcessing(documentId, { status_processamento: 'revisao_licenca' });
      return { chunksIndexed: 0, skippedDuplicate: true };
    }
  }

  if (!vectors) {
    const previousChunks = await listKnowledgeChunksByDocument(documentId);
    const previousHasEmbeddings = previousChunks.some(
      (chunk) => Array.isArray(chunk.embedding) && chunk.embedding.length > 0,
    );
    if (previousHasEmbeddings) {
      await recordProcessingHistory({
        execution_id: executionId,
        source_id: source.id,
        document_id: documentId,
        operacao: 'reprocessamento',
        resultado: 'falha',
        erro: 'Reprocessamento interrompido para preservar os fragmentos e embeddings válidos existentes.',
        tentativas: 1,
        tempo_processamento_ms: Date.now() - t0,
        metadados: { chunksPreservados: previousChunks.length, motivo: 'embedding_novo_indisponivel' },
      });
      throw new Error('Embeddings indisponíveis. A versão anterior da indexação foi preservada.');
    }
  }

  // 6. Grava trechos (substitui versão anterior em caso de reprocessamento)
  const chunkInputs = chunks.map((chunk, idx) => ({
    document_id: documentId,
    pagina: chunk.pagina,
    secao: chunk.secao,
    subsecao: chunk.subsecao,
    ordem: chunk.ordem,
    conteudo: chunk.conteudo,
    conteudo_estruturado: chunk.conteudo_estruturado,
    metadados: chunk.metadados,
    embedding: vectors?.[idx] ?? null,
    embedding_vector: vectors?.[idx] ? `[${vectors[idx].join(',')}]` : null,
    embedding_model: embeddingModel,
  }));
  await replaceDocumentChunks(documentId, chunkInputs);

  await updateDocumentProcessing(documentId, {
    status_processamento: licenseStatus,
    paginas: extracted.paginas,
    indexado_em: new Date().toISOString(),
  });

  await recordProcessingHistory({
    execution_id: executionId,
    source_id: source.id,
    document_id: documentId,
    operacao: 'indexacao',
    resultado: 'sucesso',
    tentativas: 1,
    tempo_processamento_ms: Date.now() - t0,
    metadados: {
      url: file.url,
      chunks: chunkInputs.length,
      embeddings: vectors ? chunkInputs.length : 0,
      modelo: embeddingModel,
    },
  });

  return { chunksIndexed: chunkInputs.length };
}

/**
 * Detecção heurística de métodos de avaliação mencionados no texto.
 */
function detectMetodos(text: string): string[] {
  const lower = text.toLowerCase();
  const found: string[] = [];
  const probes: Array<[string, RegExp]> = [
    ['comparativo_direto', /comparativo direto/],
    ['tratamento_por_fatores', /tratamento por fatores/],
    ['inferencia_estatistica', /infer[eê]ncia estat[íi]stica/],
    ['evolutivo', /m[ée]todo evolutivo/],
    ['involutivo', /m[ée]todo involutivo/],
    ['renda', /m[ée]todo da renda|capitalização da renda/],
    ['custo', /m[ée]todo de custo|custo de reprodução/],
  ];
  for (const [name, re] of probes) {
    if (re.test(lower)) found.push(name);
  }
  return found;
}

function detectTipoDocumental(fileName: string, text: string): 'laudo_completo' | 'laudo_simplificado' | 'parecer' | 'relatorio' | 'manual' | 'modelo' | 'estudo' | 'artigo' | 'norma' | 'cartilha' | 'apresentacao' | 'dissertacao' | 'tese' | 'outro' {
  const lower = `${fileName} ${text}`.toLowerCase();
  if (/manual/.test(lower)) return 'manual';
  if (/modelo de laudo|laudo completo/.test(lower)) return 'laudo_completo';
  if (/dissertação|dissertacao/.test(lower)) return 'dissertacao';
  if (/tese|tes(e|s)/.test(lower)) return 'tese';
  if (/cartilha/.test(lower)) return 'cartilha';
  if (/norma|nbr [0-9]/.test(lower)) return 'norma';
  if (/parecer/.test(lower)) return 'parecer';
  if (/estudo|tcc|trabalho de conclusão/.test(lower)) return 'estudo';
  if (/relat[óo]rio/.test(lower)) return 'relatorio';
  if (/laudo/.test(lower)) return 'laudo_simplificado';
  return 'outro';
}

/**
 * Embeddings em lotes para respeitar limites da API de embeddings.
 */
async function embedTextsInBatches(
  texts: string[],
  inputType: 'query' | 'passage',
  nvidiaApiKey: string,
): Promise<{ model: string; vectors: number[][] }> {
  const model = getKnowledgeEmbeddingModel();
  const allVectors: number[][] = [];
  for (let i = 0; i < texts.length; i += EMBED_BATCH) {
    const batch = texts.slice(i, i + EMBED_BATCH);
    const result = await embedTextsWithNvidia({
      texts: batch.map((t) => t.slice(0, 2000)),
      inputType,
      apiKey: nvidiaApiKey,
      model,
      endpointUrl: DEFAULT_NVIDIA_EMBED_URL,
      timeoutMs: EMBED_TIMEOUT_MS,
    });
    allVectors.push(...result.vectors);
  }
  const dimensions = allVectors[0]?.length ?? 0;
  if (
    allVectors.length !== texts.length ||
    dimensions !== DEFAULT_NVIDIA_EMBED_DIMENSIONS ||
    allVectors.some((vector) =>
      vector.length !== dimensions ||
      vector.some((value) => !Number.isFinite(value)),
    )
  ) {
    throw new Error(`Lotes de embeddings retornaram quantidade inconsistente ou dimensão diferente de ${DEFAULT_NVIDIA_EMBED_DIMENSIONS}.`);
  }
  return { model, vectors: allVectors };
}
