/**
 * Recuperação (RAG) sobre a Biblioteca Documental Técnica.
 *
 * Reutiliza retrieveGroundedEvidence de ragEngine.ts (busca léxica +
 * vetorial NVIDIA + rerank neural) sobre os trechos indexados do acervo,
 * enriquecendo cada resultado com documento de origem, página, seção e
 * metadados de citação exigidos pelos agentes.
 */

import {
  DEFAULT_NVIDIA_EMBED_MODEL,
  embedTextsWithNvidia,
  retrieveGroundedEvidence,
  type RagInputRecord,
} from './ragEngine.ts';
import {
  searchKnowledgeChunks,
  searchKnowledgeChunksByVector,
} from './knowledgeStore.ts';
import type {
  KnowledgeProcessingStatus,
  KnowledgeSearchOptions,
  KnowledgeSearchResult,
} from '../types/knowledge.ts';

/**
 * Constrói o registro de evidência a partir de um trecho indexado, preservando
 * o título do documento e a instituição como fonte de citação.
 */
function recordFromChunk(chunk: {
  id: string;
  conteudo: string;
  secao?: string | null;
  subsecao?: string | null;
  pagina?: number | null;
  ordem: number;
  embedding?: number[] | null;
  embeddingModel?: string | null;
  vectorSimilarity?: number;
  document: {
    id: string;
    titulo: string;
    instituicao?: string | null;
    versao?: string | null;
    tipo_documental: string;
    url_original: string;
    condicoes_uso?: string | null;
  };
}): RagInputRecord {
  const secao = chunk.secao ? ` | Seção: ${chunk.secao}` : '';
  const pagina = chunk.pagina ? ` | Página: ${chunk.pagina}` : '';
  return {
    id: chunk.id,
    sourceType: 'knowledge_document' as RagInputRecord['sourceType'],
    sourceName: chunk.document.instituicao || 'Acervo técnico LaudoImob',
    title: chunk.document.titulo,
    content: [
      chunk.document.titulo,
      secao,
      pagina,
      chunk.conteudo.slice(0, 1800),
    ].filter(Boolean).join(' | '),
    dataNature: undefined,
    propertyCategory: undefined,
    propertyType: undefined,
    isDemo: false,
    // Reutiliza o vetor persistido somente quando disponível; o motor RAG
    // regenera apenas os vetores ausentes ou incompatíveis com o modelo.
    embeddingVector: Array.isArray(chunk.embedding) ? chunk.embedding : undefined,
    embeddingModel: chunk.embeddingModel ?? undefined,
    vectorSimilarity: chunk.vectorSimilarity,
  };
}

export interface SearchKnowledgeInput {
  query: string;
  tema?: string;
  metodo?: string;
  tipoDocumental?: string;
  instituicao?: string;
  sourceId?: string;
  topK?: number;
}

/**
 * Busca híbrida no acervo documental técnico.
 *
 * Retorna trechos ordenados por relevância (híbrida léxica + vetorial +
 * rerank quando a NVIDIA estiver configurada), cada qual com referência de
 * origem: documento, instituição, versão, página, seção, URL original e
 * condições de uso.
 */
export async function searchKnowledge(
  input: SearchKnowledgeInput,
): Promise<{
  chunks: KnowledgeSearchResult[];
  mode: string;
  totalConsidered: number;
  embeddingModel?: string;
  rerankModel?: string;
  warnings: string[];
}> {
  const topK = Math.max(1, Math.min(30, input.topK ?? 10));

  const lexicalChunks = await searchKnowledgeChunks({
    query: input.query,
    tema: input.tema,
    metodo: input.metodo,
    tipoDocumental: input.tipoDocumental,
    instituicao: input.instituicao,
    sourceId: input.sourceId,
    status: 'indexado',
    limit: 2000,
  });

  const vectorWarnings: string[] = [];
  let vectorChunks: Awaited<ReturnType<typeof searchKnowledgeChunksByVector>> = [];
  const embeddingApiKey = process.env.NVIDIA_API_KEY?.trim();
  if (embeddingApiKey && embeddingApiKey.length > 10) {
    try {
      const queryEmbedding = await embedTextsWithNvidia({
        texts: [input.query],
        inputType: 'query',
        apiKey: embeddingApiKey,
        model: process.env.NVIDIA_EMBED_MODEL?.trim() || DEFAULT_NVIDIA_EMBED_MODEL,
      });
      if (queryEmbedding.vectors.length !== 1 || queryEmbedding.vectors[0]?.length !== 384) {
        throw new Error('O provedor retornou embedding de consulta incompatível com PGVector (384 dimensões).');
      }
      vectorChunks = await searchKnowledgeChunksByVector({
        queryEmbedding: queryEmbedding.vectors[0],
        limit: Math.max(50, topK * 10),
        tema: input.tema,
        metodo: input.metodo,
        tipoDocumental: input.tipoDocumental,
        instituicao: input.instituicao,
        sourceId: input.sourceId,
      });
    } catch (error) {
      vectorWarnings.push('Busca semântica PGVector indisponível nesta consulta; resultados lexicais foram preservados.');
    }
  }

  type Candidate = (typeof lexicalChunks)[number] & { vectorSimilarity?: number };
  const candidateMap = new Map<string, Candidate>();
  for (const chunk of lexicalChunks) candidateMap.set(chunk.id, chunk as Candidate);
  for (const chunk of vectorChunks) {
    const existing = candidateMap.get(chunk.id);
    candidateMap.set(chunk.id, {
      ...(existing ?? chunk as unknown as Candidate),
      vectorSimilarity: chunk.vectorSimilarity,
      embeddingModel: chunk.embeddingModel ?? existing?.embeddingModel ?? undefined,
    });
  }
  const chunks = [...candidateMap.values()];

  if (chunks.length === 0) {
    return {
      chunks: [],
      mode: 'vazio',
      totalConsidered: 0,
      warnings: ['Nenhum trecho indexado encontrado para os filtros informados.'],
    };
  }

  const byId = new Map<string, (typeof chunks)[number]>();
  const records: RagInputRecord[] = [];
  for (const chunk of chunks) {
    byId.set('knowledge_document:' + chunk.id, chunk);
    records.push(recordFromChunk(chunk));
  }

  const rag = await retrieveGroundedEvidence(records, {
    query: input.query,
    topK,
    excludeDemo: true,
    disableEmbeddings: true,
  });

  const results: KnowledgeSearchResult[] = [];
  for (const chunk of rag.chunks) {
    const base = byId.get(chunk.id);
    if (!base) continue;
    const doc = base.document as Record<string, unknown>;
    const docStatus = (doc.status_processamento ?? doc.statusProcessamento ?? '') as string;
    if (!['indexado', 'baixado', 'processado'].includes(docStatus)) continue;
    results.push({
      id: base.id,
      documentId: String(doc.id ?? ''),
      documentTitulo: String(doc.titulo ?? ''),
      instituicao: (doc.instituicao ?? undefined) as string | undefined,
      versao: (doc.versao ?? undefined) as string | undefined,
      tipoDocumental: (doc.tipo_documental as KnowledgeSearchResult['tipoDocumental']) ?? 'outro',
      urlOriginal: String(doc.url_original ?? ''),
      pagina: base.pagina ?? undefined,
      secao: base.secao ?? undefined,
      subsecao: base.subsecao ?? undefined,
      conteudo: chunk.content,
      score: chunk.score,
      lexicalScore: chunk.lexicalScore,
      vectorScore: chunk.vectorScore,
      fonte: chunk.sourceName,
      metadados: {
        sha256: (doc.sha256 ?? undefined) as string | undefined,
        condicoesUso: (doc.condicoes_uso ?? undefined) as string | undefined,
        ordem: base.ordem,
        ...(base.metadados as Record<string, unknown>),
      },
    });
  }

  return {
    chunks: results,
    mode: rag.mode === 'lexical_spatial_fallback' ? 'postgres_full_text' : rag.mode,
    totalConsidered: rag.totalConsidered,
    embeddingModel: rag.embeddingModel,
    rerankModel: rag.rerankModel,
    warnings: [...vectorWarnings, ...rag.warnings],
  };
}

export type { KnowledgeProcessingStatus };
