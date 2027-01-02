import { isCompatiblePropertyCategory, normalizeText } from '../engine/marketResearchEngine.ts';
import type {
  RagEvidenceChunk,
  RagQueryResult,
  ReferenceDataNature,
} from '../types/domain.ts';
import { validateSafeOutboundHttpsUrl } from './marketResearch.ts';

export const DEFAULT_NVIDIA_EMBED_MODEL = 'intfloat/multilingual-e5-small';
export const DEFAULT_LOCAL_EMBED_MODEL = 'intfloat/multilingual-e5-small';
export const DEFAULT_NVIDIA_RERANK_MODEL = 'nvidia/nemotron-3.5-rerank-8b';
export const DEFAULT_NVIDIA_EMBED_URL = 'https://integrate.api.nvidia.com/v1/embeddings';
export const DEFAULT_NVIDIA_RERANK_URL =
  'https://ai.api.nvidia.com/v1/retrieval/nvidia/nemotron-3.5-rerank-8b/reranking';

export interface RagInputRecord {
  id: string;
  sourceType: RagEvidenceChunk['sourceType'];
  sourceName: string;
  title: string;
  content: string;
  dataNature?: ReferenceDataNature;
  propertyCategory?: 'urbano' | 'rural';
  propertyType?: string;
  city?: string;
  state?: string;
  neighborhood?: string;
  totalPrice?: number;
  area?: number;
  unitPrice?: number;
  distanceKm?: number;
  listingUrl?: string;
  collectedAt?: string;
  comparabilityScore?: number;
  isDemo?: boolean;
  /** Vetor previamente persistido (evita re-geração quando modelo coincide). */
  embeddingVector?: number[];
  embeddingModel?: string;
  /** Similaridade calculada no PostgreSQL/PGVector para esta consulta. */
  vectorSimilarity?: number;
}

export interface RagRetrieveOptions {
  query: string;
  subjectCategory?: 'urbano' | 'rural';
  subjectType?: string;
  subjectCity?: string;
  subjectState?: string;
  subjectNeighborhood?: string;
  maxDistanceKm?: number;
  /** Quando true, restringe estritamente a comparáveis com preço e área (anúncio ou transação). */
  pricedComparablesOnly?: boolean;
  /** Quando true, descarta amostras marcadas como [DEMO]. */
  excludeDemo?: boolean;
  /** Desativa chamadas vetoriais nos fluxos que usam busca lexical nativa. */
  disableEmbeddings?: boolean;
  topK?: number;
  embedFn?: (texts: string[], inputType: 'query' | 'passage') => Promise<{ model: string; vectors: number[][] }>;
  rerankFn?: (query: string, passages: string[]) => Promise<{ model: string; scores: number[] }>;
  nvidiaApiKey?: string;
  nvidiaEmbedModel?: string;
  nvidiaRerankModel?: string;
  nvidiaEmbedUrl?: string;
  nvidiaRerankUrl?: string;
}

export function computeCosineSimilarity(a: number[], b: number[]): number {
  if (!Array.isArray(a) || !Array.isArray(b) || a.length === 0 || a.length !== b.length) {
    return 0;
  }
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    const va = a[i];
    const vb = b[i];
    if (!Number.isFinite(va) || !Number.isFinite(vb)) return 0;
    dot += va * vb;
    normA += va * va;
    normB += vb * vb;
  }
  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

function tokenizePortuguese(text: string): string[] {
  const stopWords = new Set([
    'de', 'do', 'da', 'dos', 'das', 'em', 'no', 'na', 'nos', 'nas',
    'para', 'por', 'com', 'sem', 'uma', 'uns', 'umas', 'que', 'como',
    'sobre', 'entre', 'este', 'esta', 'isso', 'esse', 'essa', 'mais',
    'menos', 'muito', 'muita', 'tambem', 'qual', 'quais', 'sao',
  ]);
  return normalizeText(text)
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((tok) => tok.length >= 2 && !stopWords.has(tok));
}

function computeLexicalScore(queryTokens: string[], recordText: string): number {
  if (queryTokens.length === 0) return 0;
  const docNorm = normalizeText(recordText);
  const docTokens = tokenizePortuguese(recordText);
  if (docTokens.length === 0) return 0;

  const freq = new Map<string, number>();
  for (const tok of docTokens) {
    freq.set(tok, (freq.get(tok) ?? 0) + 1);
  }

  let matched = 0;
  let weighted = 0;
  for (const qt of queryTokens) {
    const count = freq.get(qt) ?? 0;
    if (count > 0) {
      matched++;
      // Sub-linear term frequency saturation
      weighted += 1 + Math.log(count);
    } else if (docNorm.includes(qt)) {
      matched += 0.5;
      weighted += 0.5;
    }
  }
  const coverage = matched / queryTokens.length;
  const density = weighted / (queryTokens.length * 1.5);
  return Math.min(1, Number((coverage * 0.7 + density * 0.3).toFixed(4)));
}

export function buildRagTextForRecord(rec: RagInputRecord): string {
  const parts = [
    rec.title,
    rec.sourceName,
    rec.propertyType ? `tipo ${rec.propertyType}` : '',
    rec.propertyCategory ? `categoria ${rec.propertyCategory}` : '',
    rec.neighborhood ? `bairro ${rec.neighborhood}` : '',
    rec.city ? `${rec.city}${rec.state ? `/${rec.state}` : ''}` : '',
    rec.area ? `area ${rec.area} m2` : '',
    rec.totalPrice ? `preco ${rec.totalPrice}` : '',
    rec.content,
  ].filter(Boolean);
  return parts.join(' | ').slice(0, 1800);
}

/**
 * Geração real de embeddings via NVIDIA NeMo Retriever (`llama-3.2-nemoretriever-300m-embed-v2`).
 */
export async function embedTextsWithNvidia(params: {
  texts: string[];
  inputType: 'query' | 'passage';
  apiKey: string;
  model?: string;
  endpointUrl?: string;
  timeoutMs?: number;
}): Promise<{ model: string; vectors: number[][] }> {
  const model = params.model || DEFAULT_NVIDIA_EMBED_MODEL;
  const url = validateSafeOutboundHttpsUrl(params.endpointUrl || DEFAULT_NVIDIA_EMBED_URL);
  if (!url) throw new Error('Endpoint de embeddings NVIDIA bloqueado por validação SSRF.');

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), params.timeoutMs ?? 35_000);
  try {
    const headers = {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      Authorization: `Bearer ${params.apiKey}`,
    };
    let response = await fetch(url.toString(), {
      method: 'POST',
      headers,
      body: JSON.stringify({
        model,
        input: params.texts.map((text) => text.slice(0, 2000)),
        ...(model === 'baai/bge-m3' ? {} : { input_type: params.inputType }),
        encoding_format: 'float',
        truncate: 'END',
      }),
      redirect: 'error',
      signal: controller.signal,
    });

    let payload: unknown;
    if (response.status === 202) {
      const pending = (await response.json().catch(() => ({}))) as {
        requestId?: string;
        request_id?: string;
        id?: string;
      };
      // NVIDIA's NVCF-REQID response header is the authoritative polling ID.
      // The JSON requestId field can identify the model function rather than this invocation.
      const headerRequestId =
        response.headers.get('nvcf-reqid') ||
        response.headers.get('x-nvcf-reqid') ||
        response.headers.get('request-id') ||
        response.headers.get('x-request-id');
      const requestId =
        headerRequestId ||
        pending.requestId ||
        pending.request_id ||
        pending.id;
      if (!requestId || !/^[0-9a-f-]{36}$/i.test(requestId)) {
        throw new Error('NVIDIA retornou processamento assíncrono sem requestId válido.');
      }
      const statusUrl = validateSafeOutboundHttpsUrl(`https://integrate.api.nvidia.com/v1/status/${requestId}`);
      if (!statusUrl) throw new Error('URL de consulta assíncrona NVIDIA bloqueada por validação SSRF.');

      let completed = false;
      for (let attempt = 0; attempt < 80; attempt += 1) {
        const retryAfter = Number(response.headers.get('nvcf-poll-seconds') || response.headers.get('retry-after') || '1');
        const waitMs = Math.max(500, Math.min(3000, Number.isFinite(retryAfter) ? retryAfter * 1000 : 1000));
        await new Promise((resolve) => setTimeout(resolve, waitMs));
        response = await fetch(statusUrl.toString(), {
          method: 'GET',
          headers: { Accept: 'application/json', Authorization: `Bearer ${params.apiKey}` },
          redirect: 'error',
          signal: controller.signal,
        });
        if (response.status === 202) continue;
        if (!response.ok) {
          const detail = (await response.text()).slice(0, 1200);
          const responseHeaders = Object.fromEntries(
            [...response.headers.entries()].filter(([key]) => /req|status|poll/i.test(key)),
          );
          throw new Error(`NVIDIA status HTTP ${response.status} (requestIdSource=${headerRequestId ? 'header' : 'body'}, requestId=${requestId}, headers=${JSON.stringify(responseHeaders)}): ${detail}`);
        }
        payload = await response.json();
        completed = true;
        break;
      }
      if (!completed) throw new Error('Tempo limite aguardando conclusão do embedding assíncrono NVIDIA.');
    } else {
      if (!response.ok) {
        const detail = (await response.text()).slice(0, 1200);
        throw new Error(`HTTP ${response.status}: ${detail}`);
      }
      payload = await response.json();
    }

    const data = payload as { data?: Array<{ index?: number; embedding?: number[] }> };
    const items = Array.isArray(data?.data) ? data.data : [];
    const sorted = [...items].sort((a, b) => (a.index ?? 0) - (b.index ?? 0));
    const vectors = sorted.map((item) => (Array.isArray(item.embedding) ? item.embedding : []));
    if (vectors.length !== params.texts.length) {
      throw new Error('Quantidade de embeddings divergente da entrada.');
    }
    const dimensions = vectors[0]?.length ?? 0;
    if (
      dimensions === 0 ||
      vectors.some((vector) =>
        vector.length !== dimensions ||
        vector.some((value) => !Number.isFinite(value)),
      )
    ) {
      throw new Error('A resposta NVIDIA contém vetores vazios, dimensões inconsistentes ou valores não finitos.');
    }
    return { model, vectors };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Embeddings locais multilíngues via serviço FastEmbed (E5-small, 384 dimensões).
 * O serviço aplica os prefixos query:/passage: exigidos pelo modelo.
 */
export async function embedTextsWithLocalService(params: {
  texts: string[];
  inputType: 'query' | 'passage';
  endpointUrl?: string;
  apiKey?: string;
  timeoutMs?: number;
}): Promise<{ model: string; vectors: number[][] }> {
  const endpoint = (params.endpointUrl || process.env.EMBEDDING_SERVICE_URL || '').trim();
  const apiKey = (params.apiKey || process.env.EMBEDDING_SERVICE_SECRET || '').trim();
  if (!endpoint || !apiKey) throw new Error('Serviço local de embeddings não configurado.');
  const base = validateSafeOutboundHttpsUrl(endpoint);
  if (!base) throw new Error('URL do serviço local de embeddings bloqueada por validação SSRF.');
  const url = new URL('/v1/embeddings', base);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), params.timeoutMs ?? 60_000);
  try {
    const response = await fetch(url.toString(), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: DEFAULT_LOCAL_EMBED_MODEL,
        input: params.texts.map((value) => value.slice(0, 24_000)),
        input_type: params.inputType,
      }),
      redirect: 'error',
      signal: controller.signal,
    });
    if (!response.ok) {
      const detail = (await response.text()).slice(0, 800);
      throw new Error(`Serviço local de embeddings HTTP ${response.status}: ${detail}`);
    }
    const payload = await response.json() as {
      model?: string;
      data?: Array<{ index?: number; embedding?: number[] }>;
    };
    const data = Array.isArray(payload.data) ? [...payload.data].sort((a, b) => (a.index ?? 0) - (b.index ?? 0)) : [];
    const vectors = data.map((item) => Array.isArray(item.embedding) ? item.embedding : []);
    if (payload.model !== DEFAULT_LOCAL_EMBED_MODEL || vectors.length !== params.texts.length ||
        vectors.some((vector) => vector.length !== 384 || vector.some((value) => !Number.isFinite(value)))) {
      throw new Error('Resposta do serviço local inválida: modelo, quantidade ou dimensão divergente.');
    }
    return { model: DEFAULT_LOCAL_EMBED_MODEL, vectors };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Reclassificação cross-encoder via NVIDIA NIM (`nvidia/nemotron-3.5-rerank-8b`).
 */
export async function rerankWithNvidia(params: {
  query: string;
  passages: string[];
  apiKey: string;
  model?: string;
  endpointUrl?: string;
  timeoutMs?: number;
}): Promise<{ model: string; scores: number[] }> {
  const model = params.model || DEFAULT_NVIDIA_RERANK_MODEL;
  const url = validateSafeOutboundHttpsUrl(params.endpointUrl || DEFAULT_NVIDIA_RERANK_URL);
  if (!url) throw new Error('Endpoint de rerank NVIDIA bloqueado por validação SSRF.');

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), params.timeoutMs ?? 12_000);
  try {
    const res = await fetch(url.toString(), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${params.apiKey}`,
      },
      body: JSON.stringify({
        model,
        query: { text: params.query.slice(0, 1000) },
        passages: params.passages.map((p) => ({ text: p.slice(0, 1800) })),
      }),
      redirect: 'error',
      signal: controller.signal,
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = (await res.json()) as {
      rankings?: Array<{ index?: number; logit?: number }>;
    };
    const scores = new Array<number>(params.passages.length).fill(0);
    for (const item of data?.rankings ?? []) {
      if (typeof item.index === 'number' && item.index >= 0 && item.index < scores.length) {
        const logit = typeof item.logit === 'number' ? item.logit : 0;
        // Normaliza logit via sigmoide para [0, 1]
        scores[item.index] = Number((1 / (1 + Math.exp(-logit))).toFixed(4));
      }
    }
    return { model, scores };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Recuperação híbrida de evidências persistidas para RAG:
 * 1. Filtros técnicos de comparabilidade (categoria, família, natureza de preço, raio e exclusão DEMO).
 * 2. Busca lexical + geográfica/comparabilidade + similaridade vetorial (NVIDIA Nemotron Embed quando disponível).
 * 3. Reclassificação opcional (NVIDIA Nemotron Rerank).
 */
export async function retrieveGroundedEvidence(
  records: RagInputRecord[],
  options: RagRetrieveOptions,
): Promise<RagQueryResult> {
  const warnings: string[] = [];
  const topK = Math.max(1, Math.min(30, options.topK ?? 10));
  const totalConsidered = records.length;

  let filteredOutByComparability = 0;
  const eligible: RagInputRecord[] = [];

  for (const rec of records) {
    if (options.excludeDemo && rec.isDemo) {
      filteredOutByComparability++;
      continue;
    }

    // Regra inegociável: documento sem preço/área ou de natureza não transacional nunca vira comparável precificado.
    if (options.pricedComparablesOnly) {
      const validNature =
        rec.sourceType === 'market_sample' ||
        rec.dataNature === 'anuncio' ||
        rec.dataNature === 'transacao';
      const hasPriceAndArea =
        typeof rec.totalPrice === 'number' &&
        rec.totalPrice > 0 &&
        typeof rec.area === 'number' &&
        rec.area > 0;
      if (!validNature || !hasPriceAndArea) {
        filteredOutByComparability++;
        continue;
      }
    }

    // Filtro técnico obrigatório de família/categoria quando o registro informa tipo
    if (
      options.subjectCategory &&
      options.subjectType &&
      (rec.propertyCategory || rec.propertyType) &&
      (rec.sourceType === 'market_sample' || rec.sourceType === 'research_candidate')
    ) {
      const compat = isCompatiblePropertyCategory(
        options.subjectCategory,
        options.subjectType,
        rec.propertyCategory,
        rec.propertyType,
      );
      if (!compat.compatible) {
        filteredOutByComparability++;
        continue;
      }
    }

    if (
      typeof options.maxDistanceKm === 'number' &&
      options.maxDistanceKm > 0 &&
      typeof rec.distanceKm === 'number' &&
      rec.distanceKm > options.maxDistanceKm
    ) {
      filteredOutByComparability++;
      continue;
    }

    eligible.push(rec);
  }

  if (eligible.length === 0) {
    return {
      mode: 'lexical_spatial_fallback',
      totalConsidered,
      filteredOutByComparability,
      chunks: [],
      warnings:
        totalConsidered === 0
          ? ['Nenhuma evidência persistida disponível para esta consulta.']
          : ['Todos os registros foram descartados pelos filtros técnicos de comparabilidade.'],
    };
  }

  const queryTokens = tokenizePortuguese(
    [options.query, options.subjectNeighborhood, options.subjectCity, options.subjectType]
      .filter(Boolean)
      .join(' '),
  );
  const subjectCityNorm = normalizeText(options.subjectCity);
  const subjectNeighborhoodNorm = normalizeText(options.subjectNeighborhood);

  const chunkTexts = eligible.map((r) => buildRagTextForRecord(r));

  // Camada vetorial opcional (NVIDIA Nemotron Embed 1B ou função injetada)
  const apiKey = options.nvidiaApiKey ?? process.env.NVIDIA_API_KEY?.trim();
  const localEmbeddingConfigured =
    (process.env.EMBEDDING_PROVIDER?.trim() === 'local' || Boolean(process.env.EMBEDDING_SERVICE_URL?.trim())) &&
    Boolean(process.env.EMBEDDING_SERVICE_SECRET?.trim());
  const embedModelName = options.nvidiaEmbedModel ?? process.env.NVIDIA_EMBED_MODEL?.trim() ?? DEFAULT_LOCAL_EMBED_MODEL;
  const hasPrecomputedVectorScores = eligible.some((rec) => typeof rec.vectorSimilarity === 'number');
  let vectorScores: Array<number | undefined> | null = hasPrecomputedVectorScores
    ? eligible.map((rec) => typeof rec.vectorSimilarity === 'number' ? rec.vectorSimilarity : undefined)
    : null;
  let usedEmbeddingModel: string | undefined = hasPrecomputedVectorScores
    ? eligible.find((rec) => typeof rec.vectorSimilarity === 'number')?.embeddingModel ?? 'supabase-pgvector'
    : undefined;

  const canTryEmbed = !hasPrecomputedVectorScores && !options.disableEmbeddings && Boolean(options.embedFn || localEmbeddingConfigured || apiKey);
  if (canTryEmbed) {
    try {
      const embedder =
        options.embedFn ??
        (localEmbeddingConfigured
          ? ((texts: string[], inputType: 'query' | 'passage') =>
              embedTextsWithLocalService({ texts, inputType }))
          : ((texts: string[], inputType: 'query' | 'passage') =>
              embedTextsWithNvidia({
                texts,
                inputType,
                apiKey: apiKey!,
                model: embedModelName,
                endpointUrl: options.nvidiaEmbedUrl ?? process.env.NVIDIA_EMBED_URL?.trim(),
              })));

      const qRes = await embedder([options.query], 'query');
      const queryVec = qRes.vectors[0];

      // Reaproveita embeddings já persistidos com o mesmo modelo
      const missingIndices: number[] = [];
      const docVectors: Array<number[] | undefined> = eligible.map((rec, idx) => {
        if (
          Array.isArray(rec.embeddingVector) &&
          rec.embeddingVector.length > 0 &&
          (!rec.embeddingModel || rec.embeddingModel === qRes.model)
        ) {
          return rec.embeddingVector;
        }
        missingIndices.push(idx);
        return undefined;
      });

      if (missingIndices.length > 0) {
        const missingTexts = missingIndices.map((idx) => chunkTexts[idx]);
        const dRes = await embedder(missingTexts, 'passage');
        missingIndices.forEach((docIdx, k) => {
          docVectors[docIdx] = dRes.vectors[k];
        });
      }

      if (queryVec && queryVec.length > 0) {
        vectorScores = docVectors.map((dv) =>
          dv ? Math.max(0, Number(computeCosineSimilarity(queryVec, dv).toFixed(4))) : 0,
        );
        usedEmbeddingModel = qRes.model;
      }
    } catch {
      warnings.push(
        'Serviço de embeddings vetoriais indisponível; busca executada em modo híbrido lexical + espacial.',
      );
    }
  }

  // Pontuação híbrida preliminar
  const scored: RagEvidenceChunk[] = eligible.map((rec, idx) => {
    const lexicalScore = computeLexicalScore(queryTokens, chunkTexts[idx]);
    const vectorScore = vectorScores ? vectorScores[idx] : undefined;

    let geoBonus = 0;
    if (subjectCityNorm && normalizeText(rec.city) === subjectCityNorm) geoBonus += 0.1;
    if (subjectNeighborhoodNorm && normalizeText(rec.neighborhood) === subjectNeighborhoodNorm) {
      geoBonus += 0.08;
    }
    const compBonus =
      typeof rec.comparabilityScore === 'number'
        ? Math.min(0.15, Math.max(0, (rec.comparabilityScore / 100) * 0.15))
        : 0;
    const priceBonus =
      typeof rec.totalPrice === 'number' && rec.totalPrice > 0 && typeof rec.area === 'number' && rec.area > 0
        ? 0.05
        : 0;

    const baseScore =
      vectorScore !== undefined
        ? lexicalScore * 0.35 + vectorScore * 0.45 + geoBonus + compBonus + priceBonus
        : lexicalScore * 0.65 + geoBonus + compBonus + priceBonus;

    return {
      id: `${rec.sourceType}:${rec.id}`,
      sourceType: rec.sourceType,
      sourceId: rec.id,
      sourceName: rec.sourceName,
      title: rec.title,
      content: rec.content,
      dataNature: rec.dataNature,
      propertyCategory: rec.propertyCategory,
      propertyType: rec.propertyType,
      city: rec.city,
      state: rec.state,
      neighborhood: rec.neighborhood,
      totalPrice: rec.totalPrice,
      area: rec.area,
      unitPrice: rec.unitPrice ?? (rec.totalPrice && rec.area ? rec.totalPrice / rec.area : undefined),
      distanceKm: rec.distanceKm,
      listingUrl: rec.listingUrl,
      collectedAt: rec.collectedAt,
      isDemo: rec.isDemo,
      score: Number(Math.min(1, baseScore).toFixed(4)),
      lexicalScore,
      vectorScore,
      comparabilityScore: rec.comparabilityScore,
    };
  });

  scored.sort((a, b) => b.score - a.score);

  // Pool para reranking opcional (NVIDIA Nemotron Rerank 8B)
  const rerankPoolSize = Math.min(scored.length, Math.max(topK * 2, 12));
  const pool = scored.slice(0, rerankPoolSize);
  let usedRerankModel: string | undefined;

  const canTryRerank = Boolean(options.rerankFn || (apiKey && usedEmbeddingModel));
  if (canTryRerank && pool.length > 1) {
    try {
      const reranker =
        options.rerankFn ??
        ((query: string, passages: string[]) =>
          rerankWithNvidia({
            query,
            passages,
            apiKey: apiKey!,
            model: options.nvidiaRerankModel ?? process.env.NVIDIA_RERANK_MODEL?.trim() ?? DEFAULT_NVIDIA_RERANK_MODEL,
            endpointUrl: options.nvidiaRerankUrl ?? process.env.NVIDIA_RERANK_URL?.trim(),
          }));
      const passages = pool.map((p) => `${p.title} | ${p.sourceName} | ${p.content}`);
      const rr = await reranker(options.query, passages);
      pool.forEach((item, idx) => {
        const rs = rr.scores[idx];
        if (typeof rs === 'number' && Number.isFinite(rs)) {
          item.rerankScore = rs;
          item.score = Number((item.score * 0.4 + rs * 0.6).toFixed(4));
        }
      });
      pool.sort((a, b) => b.score - a.score);
      usedRerankModel = rr.model;
    } catch {
      warnings.push('Reranker neural indisponível; mantendo ordenação híbrida.');
    }
  }

  return {
    mode: usedEmbeddingModel
      ? (usedEmbeddingModel.toLowerCase().includes('nvidia') ? 'nvidia_hybrid' : 'semantic_hybrid')
      : 'lexical_spatial_fallback',
    embeddingModel: usedEmbeddingModel,
    rerankModel: usedRerankModel,
    totalConsidered,
    filteredOutByComparability,
    chunks: pool.slice(0, topK),
    warnings,
  };
}
