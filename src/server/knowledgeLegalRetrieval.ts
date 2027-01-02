/**
 * Recuperação (RAG) sobre a Biblioteca Jurídica e Judicial.
 *
 * Reutiliza retrieveGroundedEvidence de ragEngine.ts (busca léxica +
 * vetorial NVIDIA + rerank neural) sobre os trechos indexados do acervo
 * jurídico, enriquecendo cada resultado com documento de origem, artigo,
 * parágrafo, inciso, alínea e metadados de citação exigidos pelos agentes.
 *
 * Implementa Cross-RAG: busca cruzada entre acervo jurídico e acervo
 * técnico-científico existente.
 */

import {
  DEFAULT_NVIDIA_EMBED_MODEL,
  embedTextsWithNvidia,
  retrieveGroundedEvidence,
  type RagInputRecord,
} from './ragEngine.ts';
import {
  searchKnowledgeLegalChunks,
  searchKnowledgeLegalChunksByVector,
} from './knowledgeLegalStore.ts';
import {
  searchKnowledgeChunks,
} from './knowledgeStore.ts';
import type {
  KnowledgeLegalSearchOptions,
  KnowledgeLegalSearchResult,
} from '../types/knowledgeLegal.ts';
import type { KnowledgeSearchResult } from '../types/knowledge.ts';

/**
 * Constrói o registro de evidência a partir de um trecho jurídico indexado,
 * preservando documento de origem, artigo, parágrafo, inciso, alínea e
 * metadados de citação exigidos pelos agentes.
 */
function recordFromLegalChunk(chunk: {
  id: string;
  conteudo: string;
  artigo?: string | null;
  paragrafo?: string | null;
  inciso?: string | null;
  alinea?: string | null;
  pagina?: number | null;
  ordem: number;
  embedding?: number[] | null;
  embeddingModel?: string | null;
  vectorSimilarity?: number;
  document: {
    id: string;
    titulo: string;
    tipo_ato: string;
    numero_ato?: string | null;
    ano_ato?: number | null;
    ementa?: string | null;
    autor_orgao?: string | null;
    juriscao: string;
    uf?: string | null;
    data_publicacao?: string | null;
    data_vigencia?: string | null;
    versao?: string | null;
    situacao: string;
    url_original: string;
    condicoes_uso?: string | null;
  };
}): RagInputRecord {
  const dispositivo = [
    chunk.artigo ? `Art. ${chunk.artigo}` : null,
    chunk.paragrafo ? `§${chunk.paragrafo}` : null,
    chunk.inciso ? `Inciso ${chunk.inciso}` : null,
    chunk.alinea ? `Alínea ${chunk.alinea}` : null,
  ].filter(Boolean).join(' - ');
  const pagina = chunk.pagina ? ` | Página: ${chunk.pagina}` : '';
  return {
    id: `legal:${chunk.id}`,
    sourceType: 'knowledge_document' as RagInputRecord['sourceType'],
    sourceName: chunk.document.autor_orgao || 'Acervo jurídico LaudoImob',
    title: [
      chunk.document.titulo,
      chunk.document.numero_ato ? ` (${chunk.document.numero_ato}/${chunk.document.ano_ato ?? ''})` : '',
    ].filter(Boolean).join(''),
    content: [
      chunk.document.titulo,
      dispositivo,
      pagina,
      chunk.conteudo.slice(0, 1800),
    ].filter(Boolean).join(' | '),
    dataNature: undefined,
    propertyCategory: undefined,
    propertyType: undefined,
    isDemo: false,
    embeddingVector: Array.isArray(chunk.embedding) ? chunk.embedding : undefined,
    embeddingModel: chunk.embeddingModel ?? undefined,
    vectorSimilarity: chunk.vectorSimilarity,
  };
}

export interface SearchLegalKnowledgeInput {
  query: string;
  categoria?: string;
  tipoAto?: string;
  juriscao?: string;
  uf?: string;
  tribunal?: string;
  assuntoJuridico?: string;
  ramoDireito?: string;
  situacao?: string;
  textoConsolidado?: boolean;
  sourceId?: string;
  topK?: number;
}

/**
 * Busca híbrida no acervo jurídico.
 *
 * Retorna trechos ordenados por relevância (híbrida léxica + vetorial +
 * rerank quando a NVIDIA estiver configurada), cada qual com referência de
 * origem: documento, tipo de ato, número/ano, artigo, parágrafo, inciso,
 * alínea, página, tribunal, jurisdição, URL original e condições de uso.
 */
export async function searchLegalKnowledge(
  input: SearchLegalKnowledgeInput,
): Promise<{
  chunks: KnowledgeLegalSearchResult[];
  mode: string;
  totalConsidered: number;
  embeddingModel?: string;
  rerankModel?: string;
  warnings: string[];
}> {
  const topK = Math.max(1, Math.min(30, input.topK ?? 10));

  const lexicalChunks = await searchKnowledgeLegalChunks({
    query: input.query,
    categoria: input.categoria,
    tipoAto: input.tipoAto,
    juriscao: input.juriscao,
    uf: input.uf,
    tribunal: input.tribunal,
    assuntoJuridico: input.assuntoJuridico,
    ramoDireito: input.ramoDireito,
    situacao: input.situacao,
    textoConsolidado: input.textoConsolidado,
    sourceId: input.sourceId,
    limit: 2000,
  });

  const vectorWarnings: string[] = [];
  let vectorChunks: Awaited<ReturnType<typeof searchKnowledgeLegalChunksByVector>> = [];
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
        throw new Error('O provedor retornou embedding jurídico incompatível com PGVector (384 dimensões).');
      }
      vectorChunks = await searchKnowledgeLegalChunksByVector({
        queryEmbedding: queryEmbedding.vectors[0],
        limit: Math.max(50, topK * 10),
        tipoAto: input.tipoAto,
        juriscao: input.juriscao,
        uf: input.uf,
        tribunal: input.tribunal,
        assuntoJuridico: input.assuntoJuridico,
        ramoDireito: input.ramoDireito,
        situacao: input.situacao,
        textoConsolidado: input.textoConsolidado,
        sourceId: input.sourceId,
      });
    } catch (error) {
      vectorWarnings.push('Busca semântica PGVector jurídica indisponível nesta consulta; resultados lexicais foram preservados.');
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
      warnings: ['Nenhum trecho jurídico indexado encontrado para os filtros informados.'],
    };
  }

  const byId = new Map<string, (typeof chunks)[number]>();
  const records: RagInputRecord[] = [];
  for (const chunk of chunks) {
    byId.set(`legal:${chunk.id}`, chunk);
    records.push(recordFromLegalChunk(chunk));
  }

  const rag = await retrieveGroundedEvidence(records, {
    query: input.query,
    topK,
    excludeDemo: true,
    disableEmbeddings: true,
  });

  const results: KnowledgeLegalSearchResult[] = [];
  for (const chunk of rag.chunks) {
    const base = byId.get(chunk.id);
    if (!base) continue;
    const doc = base.document as Record<string, unknown>;
    const dispositivo = [
      base.artigo ? `Art. ${base.artigo}` : null,
      base.paragrafo ? `§${base.paragrafo}` : null,
      base.inciso ? `Inciso ${base.inciso}` : null,
      base.alinea ? `Alínea ${base.alinea}` : null,
    ].filter(Boolean).join(' - ');
    results.push({
      id: base.id,
      documentId: String(doc.id ?? ''),
      documentTitulo: String(doc.titulo ?? ''),
      tipoAto: (doc.tipo_ato as KnowledgeLegalSearchResult['tipoAto']) ?? 'outro',
      numeroAto: (doc.numero_ato ?? undefined) as string | undefined,
      anoAto: (doc.ano_ato ?? undefined) as number | undefined,
      ementa: (doc.ementa ?? undefined) as string | undefined,
      autorOrgao: (doc.autor_orgao ?? undefined) as string | undefined,
      juriscao: (doc.juriscao as KnowledgeLegalSearchResult['juriscao']) ?? 'federal',
      uf: (doc.uf ?? undefined) as string | undefined,
      dataPublicacao: (doc.data_publicacao ?? undefined) as string | undefined,
      dataVigencia: (doc.data_vigencia ?? undefined) as string | undefined,
      versao: (doc.versao ?? undefined) as string | undefined,
      situacao: (doc.situacao as KnowledgeLegalSearchResult['situacao']) ?? 'vigente',
      artigo: base.artigo ?? undefined,
      paragrafo: base.paragrafo ?? undefined,
      inciso: base.inciso ?? undefined,
      alinea: base.alinea ?? undefined,
      pagina: base.pagina ?? undefined,
      conteudo: chunk.content,
      score: chunk.score,
      lexicalScore: chunk.lexicalScore,
      vectorScore: chunk.vectorScore,
      fonte: chunk.sourceName,
      urlOriginal: String(doc.url_original ?? ''),
      metadados: {
        sha256: (doc.sha256 ?? undefined) as string | undefined,
        condicoesUso: (doc.condicoes_uso ?? undefined) as string | undefined,
        ordem: base.ordem,
        dispositivo,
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

/**
 * Cross-RAG: busca cruzada entre acervo jurídico e acervo técnico-científico.
 *
 * Executa buscas independentes em ambas as bibliotecas e combina os
 * resultados, permitindo responder perguntas que exigem tanto fundamento
 * jurídico (legislação, jurisprudência) quanto técnico (normas, manuais,
 * laudos referenciais).
 */
export async function crossLegalTechnicalSearch(
  input: {
    query: string;
    topK?: number;
    legalTopK?: number;
    technicalTopK?: number;
  },
): Promise<{
  legal: {
    chunks: KnowledgeLegalSearchResult[];
    mode: string;
    totalConsidered: number;
    warnings: string[];
  };
  technical: {
    chunks: KnowledgeSearchResult[];
    mode: string;
    totalConsidered: number;
    warnings: string[];
  };
  combined: Array<{
    origem: 'juridico' | 'tecnico';
    titulo: string;
    fonte: string;
    conteudo: string;
    score: number;
    pagina?: number | null;
    secao?: string | null;
    artigo?: string | null;
    urlOriginal: string;
  }>;
}> {
  const topK = Math.max(1, Math.min(30, input.topK ?? 10));
  const legalTopK = Math.max(1, Math.min(30, input.legalTopK ?? topK));
  const technicalTopK = Math.max(1, Math.min(30, input.technicalTopK ?? topK));

  // Busca jurídica
  const legalResult = await searchLegalKnowledge({
    query: input.query,
    topK: legalTopK,
  });

  // Busca técnica (reutiliza searchKnowledge do retrieval existente)
  const { searchKnowledge } = await import('./knowledgeRetrieval.ts');
  const technicalResult = await searchKnowledge({
    query: input.query,
    topK: technicalTopK,
  });

  // Combina resultados ordenados por score
  const legalCombined = legalResult.chunks.map((c) => ({
    origem: 'juridico' as const,
    titulo: c.documentTitulo,
    fonte: c.fonte ?? c.autorOrgao ?? '',
    conteudo: c.conteudo,
    score: c.score,
    pagina: c.pagina ?? null,
    secao: c.artigo ? `Art. ${c.artigo}` : null,
    artigo: c.artigo ?? null,
    urlOriginal: c.urlOriginal,
  }));

  const technicalCombined = technicalResult.chunks.map((c) => ({
    origem: 'tecnico' as const,
    titulo: c.documentTitulo,
    fonte: c.fonte ?? '',
    conteudo: c.conteudo,
    score: c.score,
    pagina: c.pagina ?? null,
    secao: c.secao ?? null,
    artigo: null,
    urlOriginal: c.urlOriginal,
  }));

  const combined = [...legalCombined, ...technicalCombined]
    .sort((a, b) => b.score - a.score)
    .slice(0, topK * 2);

  return {
    legal: {
      chunks: legalResult.chunks,
      mode: legalResult.mode,
      totalConsidered: legalResult.totalConsidered,
      warnings: legalResult.warnings,
    },
    technical: {
      chunks: technicalResult.chunks,
      mode: technicalResult.mode,
      totalConsidered: technicalResult.totalConsidered,
      warnings: technicalResult.warnings,
    },
    combined,
  };
}

export type { KnowledgeLegalSearchOptions };
