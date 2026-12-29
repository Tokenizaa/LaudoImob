import dotenv from 'dotenv';
import { createHash } from 'node:crypto';
import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  handleAgentsCatalog,
  handleAgentsChat,
  handleAgentsExecuteTask,
  handleAgentsPlan,
  handleOnboardingGuide,
  handleOperationalChatInterpret,
} from './src/server/agentApiHandlers.ts';
import {
  handleListAgentDocuments,
  handleGetAgentDocument,
  handleListDocumentVersions,
  handleSaveDocumentVersion,
  handleRestoreDocumentVersion,
  handleDocumentAdminStatus,
} from './src/server/agentDocumentHandlers.ts';
import {
  handleListKnowledgeSources,
  handleCreateKnowledgeSource,
  handleUpdateKnowledgeSource,
  handleListKnowledgeDocuments,
  handleGetKnowledgeDocument,
  handleDocumentSignedUrl,
  handleKnowledgeSearch,
  handleKnowledgeCrawlRun,
  handleKnowledgeCrawlStatus,
  handleReindexDocument,
  handleKnowledgeReindexStatus,
  handleDeleteKnowledgeDocument,
} from './src/server/knowledgeApiHandlers.ts';
import {
  handleListKnowledgeLegalSources,
  handleCreateKnowledgeLegalSource,
  handleUpdateKnowledgeLegalSource,
  handleListKnowledgeLegalDocuments,
  handleGetKnowledgeLegalDocument,
  handleListLegalDocumentVersions,
  handleLegalDocumentSignedUrl,
  handleLegalSearch,
  handleLegalCrossSearch,
  handleLegalCrawlRun,
  handleLegalCrawlStatus,
  handleReindexLegalDocument,
  handleKnowledgeLegalReindexStatus,
  handleDeleteKnowledgeLegalDocument,
} from './src/server/knowledgeLegalApiHandlers.ts';
import {
  listAiProviderStatuses,
  runAiModelRouter,
  type AiRouterConfig,
  type AiModelExecutor,
} from './src/server/aiRouter.ts';
import {
  createAiAuthMiddleware,
  createSlidingWindowRateLimiter,
  createSupabaseUserAuthMiddleware,
  extractBearerToken,
  type AiAuthContext,
  type MemberLookupResult,
  type VerifiedCaller,
  type VerifiedUserAuthContext,
} from './src/server/aiSecurity.ts';
import { lookupAndGeocodeBrazilianAddress } from './src/server/geocodeService.ts';
import { createSupabaseUserClient, getSupabaseAdminClient, verifySupabaseAccessToken } from './src/server/supabaseAdmin.ts';
import {
  executeNationalMarketSearch as executeMarketSearch,
  listNationalMarketProviderStatuses as listMarketProviderStatuses,
} from './src/server/nationalMarketResearch.ts';
import { collectPublicDemoPropertyListings } from './src/server/nationalMarketCollectors.ts';
import { extractPropertyDocument } from './src/server/documentExtraction.ts';
import {
  deduplicateCandidates,
  normalizeAndScoreCandidate,
  summarizeCandidatesCounts,
  type RawMarketListing,
} from './src/engine/marketResearchEngine.ts';
import {
  retrieveGroundedEvidence,
  type RagInputRecord,
} from './src/server/ragEngine.ts';
import type {
  AiProviderId,
  MarketSearchCriteria,
  ReferenceDataNature,
} from './src/types/domain.ts';
import {
  integrationsHealth,
  livenessHealth,
  readinessHealth,
} from './src/lib/healthChecks.ts';
import { getSupabasePublicRuntimeConfig } from './src/server/supabaseAdmin.ts';
import { handleKnowledgeEmbeddingWorker } from './src/server/knowledgeEmbeddingWorker.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

// Non-Gemini provider chain for legacy /api/ai/* endpoints (NVIDIA NIM primary -> fast -> optional custom OpenAI-compatible).
const LEGACY_AI_PROVIDER_ORDER: AiProviderId[] = [
  'nvidia_nim_primary',
  'nvidia_nim_fast',
  'custom_openai_compatible',
];

// Loja em memória de execuções de pesquisa automática (request-scoped no Vercel).
// Mantém o último resultado por runId para que o endpoint /api/market/auto-search/status
// possa ser consultado pelo cliente. Não é fonte de verdade persistente: o frontend
// grava o resultado definitivo no Supabase PostgreSQL.
const autoSearchRunStore = new Map<string, { runId: string; status: string; startedAtIso: string; finishedAtIso?: string; result?: unknown; errorMessage?: string }>();
const MAX_STORED_RUNS = 200;
function storeAutoSearchRun(entry: { runId: string; status: string; startedAtIso: string; finishedAtIso?: string; result?: unknown; errorMessage?: string }): void {
  if (autoSearchRunStore.size >= MAX_STORED_RUNS) {
    const firstKey = autoSearchRunStore.keys().next().value;
    if (firstKey !== undefined) autoSearchRunStore.delete(firstKey);
  }
  autoSearchRunStore.set(entry.runId, entry);
}
function getAutoSearchRun(runId: string): { runId: string; status: string; startedAtIso: string; finishedAtIso?: string; result?: unknown; errorMessage?: string } | undefined {
  return autoSearchRunStore.get(runId);
}

const NVIDIA_CHAT_COMPLETIONS_URL = 'https://integrate.api.nvidia.com/v1/chat/completions';
const NVIDIA_PRIMARY_MODEL = 'nvidia/nemotron-3.5-super-vl-120b-a12b';

async function callNvidiaChatCompletion(params: {
  systemInstruction: string;
  input: string;
  jsonMode?: boolean;
}): Promise<string> {
  const apiKey = process.env.NVIDIA_API_KEY;
  if (!apiKey) throw new Error('NVIDIA_API_KEY não configurada no ambiente do servidor.');

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 55_000);
  try {
    const response = await fetch(NVIDIA_CHAT_COMPLETIONS_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        model: NVIDIA_PRIMARY_MODEL,
        messages: [
          { role: 'system', content: params.systemInstruction },
          { role: 'user', content: params.input },
        ],
        temperature: 0.2,
        top_p: 0.95,
        max_tokens: 8192,
        stream: false,
        ...(params.jsonMode ? { response_format: { type: 'json_object' } } : {}),
        chat_template_kwargs: { enable_thinking: false },
      }),
      signal: controller.signal,
    });
    if (!response.ok) {
      const detail = (await response.text()).slice(0, 1000);
      throw new Error(`NVIDIA NIM HTTP ${response.status}: ${detail}`);
    }
    const payload = (await response.json()) as {
      choices?: Array<{ message?: { content?: string | Array<{ type?: string; text?: string }> } }>;
    };
    const content = payload.choices?.[0]?.message?.content;
    const output = typeof content === 'string'
      ? content.trim()
      : Array.isArray(content)
        ? content.map((part) => part.text || '').join('').trim()
        : '';
    if (!output) throw new Error('NVIDIA NIM retornou resposta vazia.');
    return output;
  } finally {
    clearTimeout(timeout);
  }
}
const ENGINEERING_SYSTEM_INSTRUCTION = `
Você é o Assistente Técnico da plataforma BaseTécnica, especializado em apoio à organização documental e redação técnica para engenharia de avaliações (ABNT NBR 14653-1, 14653-2, 14653-3) e vistorias/perícias de engenharia (ABNT NBR 13752).


REGRAS INEGOCIÁVEIS:
1. Trabalhe EXCLUSIVAMENTE com os dados fornecidos pelo usuário nesta requisição.
2. NUNCA invente amostras de mercado, preços, coordenadas, áreas, medições, idades aparentes, datas ou resultados estatísticos.
3. NUNCA fabrique referências normativas, números de itens ou textos literais de normas ABNT. Se precisar citar norma, indique que o profissional deve conferir a edição vigente diretamente na fonte oficial.
4. NUNCA transforme hipóteses em constatações ou conclusões definitivas. Separe explicitamente "Constatação (fato informado)" de "Hipótese técnica (a verificar)".
5. NUNCA aprove laudos, declare conformidade normativa integral ou assuma responsabilidade técnica.
6. Responda sempre em português brasileiro técnico, objetivo, claro e revisável pelo profissional habilitado (CREA/CAU).
7. Ao final de qualquer sugestão de redação ou análise, lembre brevemente em uma linha que o texto requer revisão e validação do responsável técnico.
`.trim();

const VALID_DATA_NATURES = new Set<ReferenceDataNature>([
  'anuncio',
  'transacao',
  'cadastro_imobiliario',
  'estatistica_agregada',
  'outra_referencia',
]);

const VALID_RAG_SOURCE_TYPES = new Set<RagInputRecord['sourceType']>([
  'property_document',
  'property_evidence',
  'research_candidate',
  'market_sample',
  'finding',
  'knowledge_document',
]);

function normalizeCriteriaFromBody(
  rawCrit: Record<string, unknown>,
  defaultPropertyType = '',
): MarketSearchCriteria {
  const numOpt = (v: unknown): number | undefined =>
    typeof v === 'number' && Number.isFinite(v) ? v : undefined;

  const propertyType =
    typeof rawCrit.propertyType === 'string' && rawCrit.propertyType.trim()
      ? rawCrit.propertyType.trim().slice(0, 80)
      : defaultPropertyType;

  return {
    propertyCategory: rawCrit.propertyCategory === 'rural' ? 'rural' : 'urbano',
    propertyType,
    city: typeof rawCrit.city === 'string' ? rawCrit.city.trim().slice(0, 100) : '',
    state: typeof rawCrit.state === 'string' ? rawCrit.state.trim().toUpperCase().slice(0, 10) : '',
    neighborhood:
      typeof rawCrit.neighborhood === 'string' ? rawCrit.neighborhood.trim().slice(0, 120) : undefined,
    latitude: numOpt(rawCrit.latitude),
    longitude: numOpt(rawCrit.longitude),
    radiusKm: Math.max(0.5, Math.min(200, numOpt(rawCrit.radiusKm) ?? 2)),
    targetArea: numOpt(rawCrit.targetArea),
    minArea: numOpt(rawCrit.minArea),
    maxArea: numOpt(rawCrit.maxArea),
    bedrooms: numOpt(rawCrit.bedrooms),
    bathrooms: numOpt(rawCrit.bathrooms),
    parkingSpaces: numOpt(rawCrit.parkingSpaces),
    constructiveStandard:
      typeof rawCrit.constructiveStandard === 'string' ? rawCrit.constructiveStandard.slice(0, 60) : undefined,
    maxAgeMonths: Math.max(1, Math.min(60, Math.round(numOpt(rawCrit.maxAgeMonths) ?? 12))),
    minSamples: Math.max(3, Math.min(50, Math.round(numOpt(rawCrit.minSamples) ?? 6))),
    transactionFilter:
      rawCrit.transactionFilter === 'oferta' || rawCrit.transactionFilter === 'transacao'
        ? rawCrit.transactionFilter
        : 'todos',
    allowControlledRelaxation: rawCrit.allowControlledRelaxation !== false,
  };
}

async function loadDemoRealPropertyListings(
  token: string,
  criteria: MarketSearchCriteria,
): Promise<RawMarketListing[]> {
  try {
    const db = createSupabaseUserClient(token);
    const { data, error } = await db
      .from('demo_real_property_catalog')
      .select('*')
      .eq('is_active', true)
      .eq('is_demo', true)
      .eq('city', criteria.city)
      .eq('state', criteria.state)
      .ilike('property_type', criteria.propertyType)
      .gte('published_at', new Date(Date.now() - (criteria.maxAgeMonths ?? 12) * 30.4375 * 86_400_000).toISOString())
      .limit(100);

    if (error || !Array.isArray(data)) {
      if (error) console.warn('Catálogo de anúncios reais de demonstração indisponível:', error.message);
      return [];
    }

    return data.map((row: Record<string, unknown>) => ({
      providerId: String(row.provider_id || 'quintoandar'),
      sourceName: String(row.source_name || 'Fonte imobiliária'),
      externalId: typeof row.external_id === 'string' ? row.external_id : undefined,
      listingUrl: typeof row.listing_url === 'string' ? row.listing_url : undefined,
      title: typeof row.title === 'string' ? row.title : undefined,
      description: [
        typeof row.description === 'string' ? row.description : '',
        row.condo_price != null ? `Condomínio anunciado: R$ ${Number(row.condo_price).toLocaleString('pt-BR')}.` : '',
        row.iptu != null ? `IPTU anunciado: R$ ${Number(row.iptu).toLocaleString('pt-BR')}.` : '',
        Array.isArray(row.amenities) && row.amenities.length ? `Características anunciadas: ${(row.amenities as string[]).join(', ')}.` : '',
        Array.isArray(row.installations) && row.installations.length ? `Instalações anunciadas: ${(row.installations as string[]).join(', ')}.` : '',
        row.remarks ? `Observações da fonte: ${String(row.remarks)}` : '',
      ].filter(Boolean).join(' ').slice(0, 4000),
      propertyCategory: row.property_category === 'rural' ? 'rural' : 'urbano',
      propertyType: typeof row.property_type === 'string' ? row.property_type : criteria.propertyType,
      transactionType: 'oferta',
      dataNature: 'anuncio',
      usageTerms: typeof row.usage_terms === 'string' ? row.usage_terms : undefined,
      confidenceLevel: 'media',
      limitations: typeof row.limitations === 'string' ? row.limitations : undefined,
      totalPrice: typeof row.total_price === 'number' ? row.total_price : Number(row.total_price),
      area: typeof row.area === 'number' ? row.area : Number(row.area),
      address: typeof row.address === 'string' ? row.address : undefined,
      neighborhood: typeof row.neighborhood === 'string' ? row.neighborhood : undefined,
      zipCode: typeof row.postal_code === 'string' ? row.postal_code : undefined,
      latitude: typeof row.latitude === 'number' ? row.latitude : Number.isFinite(Number(row.latitude)) ? Number(row.latitude) : undefined,
      longitude: typeof row.longitude === 'number' ? row.longitude : Number.isFinite(Number(row.longitude)) ? Number(row.longitude) : undefined,
      city: typeof row.city === 'string' ? row.city : criteria.city,
      state: typeof row.state === 'string' ? row.state : criteria.state,
      bedrooms: typeof row.bedrooms === 'number' ? row.bedrooms : undefined,
      bathrooms: typeof row.bathrooms === 'number' ? row.bathrooms : undefined,
      parkingSpaces: typeof row.parking_spaces === 'number' ? row.parking_spaces : undefined,
      publishedAt: typeof row.published_at === 'string' ? row.published_at : undefined,
      isDemo: true,
      images: Array.isArray(row.images) ? row.images as RawMarketListing['images'] : [],
    }));
  } catch (error) {
    console.warn('Falha ao consultar catálogo de anúncios reais de demonstração:', error);
    return [];
  }
}

function sanitizeRagRecords(raw: unknown): RagInputRecord[] {
  if (!Array.isArray(raw)) return [];
  const results: RagInputRecord[] = [];
  for (const item of raw.slice(0, 300)) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const rec = item as Record<string, unknown>;
    const id = typeof rec.id === 'string' ? rec.id.trim().slice(0, 128) : '';
    const sourceType =
      typeof rec.sourceType === 'string' && VALID_RAG_SOURCE_TYPES.has(rec.sourceType as RagInputRecord['sourceType'])
        ? (rec.sourceType as RagInputRecord['sourceType'])
        : null;
    if (!id || !sourceType) continue;

    const numOpt = (v: unknown): number | undefined =>
      typeof v === 'number' && Number.isFinite(v) ? v : undefined;

    results.push({
      id,
      sourceType,
      sourceName: typeof rec.sourceName === 'string' ? rec.sourceName.slice(0, 180) : 'Registro persistido',
      title: typeof rec.title === 'string' ? rec.title.slice(0, 240) : id,
      content: typeof rec.content === 'string' ? rec.content.slice(0, 2000) : '',
      dataNature:
        typeof rec.dataNature === 'string' && VALID_DATA_NATURES.has(rec.dataNature as ReferenceDataNature)
          ? (rec.dataNature as ReferenceDataNature)
          : undefined,
      propertyCategory:
        rec.propertyCategory === 'rural' || rec.propertyCategory === 'urbano'
          ? rec.propertyCategory
          : undefined,
      propertyType: typeof rec.propertyType === 'string' ? rec.propertyType.slice(0, 80) : undefined,
      city: typeof rec.city === 'string' ? rec.city.slice(0, 100) : undefined,
      state: typeof rec.state === 'string' ? rec.state.slice(0, 10) : undefined,
      neighborhood: typeof rec.neighborhood === 'string' ? rec.neighborhood.slice(0, 120) : undefined,
      totalPrice: numOpt(rec.totalPrice),
      area: numOpt(rawNumber(rec.area)),
      unitPrice: numOpt(rec.unitPrice),
      distanceKm: numOpt(rec.distanceKm),
      listingUrl: typeof rec.listingUrl === 'string' ? rec.listingUrl.slice(0, 600) : undefined,
      collectedAt: typeof rec.collectedAt === 'string' ? rec.collectedAt.slice(0, 40) : undefined,
      comparabilityScore: numOpt(rec.comparabilityScore),
      isDemo: rec.isDemo === true,
      embeddingVector:
        Array.isArray(rec.embeddingVector) &&
        rec.embeddingVector.length > 0 &&
        rec.embeddingVector.length <= 2048 &&
        rec.embeddingVector.every((n) => typeof n === 'number' && Number.isFinite(n))
          ? (rec.embeddingVector as number[])
          : undefined,
      embeddingModel: typeof rec.embeddingModel === 'string' ? rec.embeddingModel.slice(0, 160) : undefined,
    });
  }
  return results;
}

function rawNumber(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

function countContextEvidence(context?: Record<string, unknown>): number {
  if (!context) return 0;
  let count = 0;
  if (context.imovel && typeof context.imovel === 'object') count += 1;
  if (context.trabalho && typeof context.trabalho === 'object') count += 1;
  if (context.ultimoCalculo && typeof context.ultimoCalculo === 'object') count += 1;
  if (Array.isArray(context.amostrasResumo)) count += context.amostrasResumo.length;
  if (Array.isArray(context.ocorrencias)) count += context.ocorrencias.length;
  return count;
}

export interface CreateAppOptions {
  /** Optional real-listing collector injection for deterministic HTTP tests. */
  demoPropertyCollector?: (criteria: MarketSearchCriteria) => Promise<RawMarketListing[]>;
  /** Optional dependency injection strictly for automated HTTP tests. */
  verifyToken?: (idToken: string) => Promise<VerifiedCaller>;
  lookupMember?: (params: {
    orgId: string;
    uid: string;
    idToken: string;
  }) => Promise<MemberLookupResult>;
  aiRouterConfig?: AiRouterConfig;
  aiExecutor?: AiModelExecutor;
}

/** Allowed HTTP methods per known API route to emit explicit 405 JSON responses. */
const KNOWN_API_METHODS: Readonly<Record<string, ReadonlyArray<string>>> = {
  '/api/health': ['GET'],
  '/api/internal/knowledge-embeddings/process': ['POST'],
  '/api/ai/assist': ['POST'],
  '/api/ai/analyze-template': ['POST'],
  '/api/ai/providers': ['GET', 'POST'],
  '/api/rag/retrieve': ['POST'],
  '/api/market/providers': ['GET', 'POST'],
  '/api/demo/random-property': ['POST'],
  '/api/demo/catalog-property': ['POST'],
  '/api/market/search': ['POST'],
  '/api/market/auto-search': ['POST'],
  '/api/market/auto-search/status': ['POST'],
  '/api/geocode/lookup': ['POST'],
  '/api/agents/catalog': ['GET'],
  '/api/agents/plan': ['POST'],
  '/api/agents/execute-task': ['POST'],
  '/api/agents/chat': ['POST'],
  '/api/platform/chat': ['POST'],
  '/api/agents/onboarding-guide': ['POST'],
  '/api/onboarding/clear-demo-data': ['POST'],
  '/api/agents/operate': ['POST'],
  '/api/agent-documents': ['GET', 'POST'],
  '/api/agent-documents/:documentId': ['GET'],
  '/api/agent-documents/:documentId/versions': ['GET'],
  '/api/agent-documents/:documentId/restore': ['POST'],
  '/api/agent-documents/admin/status': ['GET'],
  '/api/knowledge/sources': ['GET', 'POST'],
  '/api/knowledge/sources/:sourceId': ['PATCH'],
  '/api/knowledge/documents': ['GET'],
  '/api/knowledge/reindex-status': ['GET'],
  '/api/knowledge/documents/:documentId': ['GET', 'DELETE'],
  '/api/knowledge/documents/:documentId/signed-url': ['GET'],
  '/api/knowledge/search': ['POST'],
  '/api/knowledge/crawl/run': ['POST'],
  '/api/knowledge/crawl/status': ['GET'],
  '/api/knowledge/documents/:documentId/reindex': ['POST'],
  '/api/legal/sources': ['GET', 'POST'],
  '/api/legal/sources/:sourceId': ['PATCH'],
  '/api/legal/documents': ['GET'],
  '/api/legal/reindex-status': ['GET'],
  '/api/legal/documents/:documentId': ['GET', 'DELETE'],
  '/api/legal/documents/:documentId/versions': ['GET'],
  '/api/legal/documents/:documentId/signed-url': ['GET'],
  '/api/legal/search': ['POST'],
  '/api/legal/cross-search': ['POST'],
  '/api/legal/crawl/run': ['POST'],
  '/api/legal/crawl/status': ['GET'],
  '/api/legal/documents/:documentId/reindex': ['POST'],
};

export async function createApp(options: CreateAppOptions = {}) {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '2mb' }));

  const aiAssistAuth = createAiAuthMiddleware({
    allowedRoles: ['owner', 'admin', 'gestor', 'revisor', 'profissional', 'avaliador', 'perito'],
    limiter: createSlidingWindowRateLimiter({ maxRequests: 20, windowMs: 60_000 }),
    verifyToken: options.verifyToken,
    lookupMember: options.lookupMember,
  });

  const aiTemplateAuth = createAiAuthMiddleware({
    allowedRoles: ['owner', 'admin'],
    limiter: createSlidingWindowRateLimiter({ maxRequests: 10, windowMs: 60_000 }),
    verifyToken: options.verifyToken,
    lookupMember: options.lookupMember,
  });

  const marketSearchAuth = createAiAuthMiddleware({
    allowedRoles: ['owner', 'admin', 'gestor', 'revisor', 'profissional', 'avaliador'],
    limiter: createSlidingWindowRateLimiter({ maxRequests: 15, windowMs: 60_000 }),
    verifyToken: options.verifyToken,
    lookupMember: options.lookupMember,
  });

  const agentApiAuth = createAiAuthMiddleware({
    allowedRoles: ['owner', 'admin', 'gestor', 'revisor', 'profissional', 'avaliador', 'perito'],
    limiter: createSlidingWindowRateLimiter({ maxRequests: 40, windowMs: 60_000 }),
    verifyToken: options.verifyToken,
    lookupMember: options.lookupMember,
  });

  const documentExtractionAuth = createAiAuthMiddleware({
    allowedRoles: ['owner', 'admin', 'gestor', 'revisor', 'profissional', 'avaliador', 'perito'],
    limiter: createSlidingWindowRateLimiter({ maxRequests: 10, windowMs: 60_000 }),
    verifyToken: options.verifyToken,
    lookupMember: options.lookupMember,
  });

  const platformChatLimiter = createSlidingWindowRateLimiter({ maxRequests: 30, windowMs: 60_000 });

  app.post('/api/platform/chat', async (req: Request, res: Response) => {
    try {
      const token = extractBearerToken(req.headers.authorization);
      if (!token) {
        res.status(401).json({ error: 'Autenticação obrigatória.' });
        return;
      }
      const caller = await verifySupabaseAccessToken(token);
      if (!caller.emailVerified) {
        res.status(403).json({ error: 'Confirme seu e-mail antes de usar a Central de Inteligência.' });
        return;
      }
      const rate = platformChatLimiter.check(caller.uid || req.ip || 'anonymous');
      if (!rate.allowed) {
        res.setHeader('Retry-After', String(rate.retryAfterSeconds));
        res.status(429).json({ error: `Limite de mensagens excedido. Tente novamente em ${rate.retryAfterSeconds}s.` });
        return;
      }
      const userDb = createSupabaseUserClient(token);
      const { data: profile, error: profileError } = await userDb
        .from('user_profiles')
        .select('is_superadmin, status')
        .eq('id', caller.uid)
        .maybeSingle();
      if (profileError) {
        console.error('Falha ao validar perfil do Super Admin no chat:', profileError);
        res.status(403).json({ error: 'Não foi possível validar a autorização administrativa.' });
        return;
      }
      if (!profile?.is_superadmin || profile.status !== 'ativo') {
        res.status(403).json({ error: 'A Central de Inteligência global é exclusiva para Super Admin ativo.' });
        return;
      }

      const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
      const message = typeof body.message === 'string' ? body.message.trim().slice(0, 3000) : '';
      const organizationId = typeof body.organizationId === 'string' ? body.organizationId.trim().slice(0, 128) : '';
      if (!message) {
        res.status(400).json({ error: 'Escreva uma mensagem para o Coordenador Executivo.' });
        return;
      }

      let organizationName = 'Plataforma LaudoImob — visão global';
      if (organizationId) {
        const { data: organization, error: organizationError } = await userDb
          .from('organizations')
          .select('id, name')
          .eq('id', organizationId)
          .maybeSingle();
        if (organizationError || !organization) {
          res.status(403).json({ error: 'A empresa selecionada não está disponível no seu escopo administrativo.' });
          return;
        }
        organizationName = organization.name;
      }

      const countFor = async (table: string): Promise<number> => {
        let query = userDb.from(table).select('id', { count: 'exact', head: true });
        if (organizationId) query = query.eq('organization_id', organizationId);
        const { count, error } = await query;
        if (error) throw error;
        return count ?? 0;
      };

      const countPendingApprovals = async (): Promise<number> => {
        let query = userDb.from('agent_approvals').select('approval_id', { count: 'exact', head: true }).eq('status', 'pending');
        if (organizationId) query = query.eq('organization_id', organizationId);
        const { count, error } = await query;
        if (error) throw error;
        return count ?? 0;
      };

      const [organizations, projects, jobs, properties, clients, agentProjects, agentTasks, pendingApprovalsCount] =
        await Promise.all([
          organizationId ? Promise.resolve(1) : countFor('organizations'),
          countFor('business_projects'),
          countFor('jobs'),
          countFor('properties'),
          countFor('clients'),
          countFor('agent_projects'),
          countFor('agent_tasks'),
          countPendingApprovals(),
        ]);

      let recentQuery = userDb.from('business_projects').select('name,status').order('updated_at', { ascending: false }).limit(5);
      let approvalsQuery = userDb.from('agent_approvals').select('title,status').eq('status', 'pending').order('created_at', { ascending: false }).limit(5);
      if (organizationId) {
        recentQuery = recentQuery.eq('organization_id', organizationId);
        approvalsQuery = approvalsQuery.eq('organization_id', organizationId);
      }
      const [recentResult, approvalResult] = await Promise.all([recentQuery, approvalsQuery]);
      if (recentResult.error) throw recentResult.error;
      if (approvalResult.error) throw approvalResult.error;

      const result = await handleAgentsChat({
        message: `Canal: chat administrativo global do Super Admin. Este canal é consultivo e não possui um botão de execução de planos. Não oriente o usuário a clicar em botões inexistentes e não afirme que executou operações. Organize respostas e próximos passos com base nos dados informados.\n\nSolicitação: ${message}`,
        propertyTitle: organizationName,
        summaryCounts: { organizations, projects, jobs, properties, clients, agentProjects, agentTasks, pendingApprovals: pendingApprovalsCount },
        recentProjects: (recentResult.data ?? []).map((project) => `${project.name} (${project.status})`),
        pendingApprovals: (approvalResult.data ?? []).map((approval) => approval.title),
      });
      if ('reply' in result.payload && result.payload.modelVersion === 'deterministic-chief-of-staff-v1') {
        result.payload.reply = result.payload.reply.replace(
          'Se quiser avançar, use "Criar e executar plano" para conferir as etapas e iniciar o trabalho. Nenhuma tarefa foi executada ainda.',
          'Posso organizar as próximas etapas, mas nenhuma operação foi executada nesta conversa.'
        );
      }
      res.status(result.status).json(result.payload);
    } catch (error: unknown) {
      console.error('Erro em /api/platform/chat:', error);
      res.status(500).json({ error: 'Não foi possível consultar o Coordenador Executivo agora.' });
    }
  });

  const onboardingGuideAuth = createSupabaseUserAuthMiddleware({
    limiter: createSlidingWindowRateLimiter({ maxRequests: 30, windowMs: 60_000 }),
    verifyToken: options.verifyToken,
    lookupMember: options.lookupMember,
  });

  // Remove apenas uma organização de demonstração incompleta pertencente ao usuário autenticado.
  // A conta Supabase e o perfil permanecem intactos para que o usuário possa reiniciar o onboarding.
  app.post('/api/onboarding/clear-demo-data', aiTemplateAuth, async (_req: Request, res: Response) => {
    const auth = res.locals.aiAuth as AiAuthContext | undefined;
    if (!auth?.uid || !auth.orgId) {
      res.status(401).json({ error: 'Não foi possível identificar a sessão e a organização ativa.' });
      return;
    }

    try {
      const admin = getSupabaseAdminClient();
      const organizationResult = await admin
        .from('organizations')
        .select('id, owner_uid, is_demo, onboarding_completed')
        .eq('id', auth.orgId)
        .maybeSingle();

      if (organizationResult.error) throw organizationResult.error;
      const organization = organizationResult.data;
      if (
        !organization ||
        organization.owner_uid !== auth.uid ||
        organization.is_demo !== true ||
        organization.onboarding_completed === true
      ) {
        res.status(403).json({
          error: 'A limpeza está disponível somente para uma organização de demonstração incompleta criada por esta conta.',
        });
        return;
      }

      const protectedTables = [
        'jobs',
        'properties',
        'documents',
        'reports',
        'report_files',
        'dossier_snapshots',
        'business_projects',
        'platform_payment_records',
        'platform_subscriptions',
        'inspections',
        'calculations',
        'market_samples',
      ] as const;
      const protectedCounts = await Promise.all(
        protectedTables.map(async (table) => {
          const result = await admin
            .from(table)
            .select('id', { count: 'exact', head: true })
            .eq('organization_id', auth.orgId);
          if (result.error) throw result.error;
          return { table, count: result.count ?? 0 };
        }),
      );
      const populatedTables = protectedCounts.filter((item) => item.count > 0);
      if (populatedTables.length > 0) {
        res.status(409).json({
          error: 'Esta organização já possui trabalhos, imóveis ou documentos. A limpeza automática foi bloqueada para proteger esses dados.',
          protectedRecords: populatedTables,
        });
        return;
      }

      const deletion = await admin
        .from('organizations')
        .delete()
        .eq('id', auth.orgId)
        .eq('owner_uid', auth.uid)
        .eq('is_demo', true)
        .eq('onboarding_completed', false)
        .select('id')
        .maybeSingle();

      if (deletion.error) throw deletion.error;
      if (!deletion.data) {
        res.status(409).json({ error: 'A organização mudou durante a operação. Atualize a página e tente novamente.' });
        return;
      }

      const draftDeletion = await admin
        .from('onboarding_drafts')
        .delete()
        .eq('user_id', auth.uid);
      if (draftDeletion.error) throw draftDeletion.error;

      res.setHeader('Cache-Control', 'no-store');
      res.json({
        success: true,
        message: 'Dados de demonstração removidos. Sua conta e seu perfil foram preservados.',
      });
    } catch (error: unknown) {
      console.error('Erro ao limpar dados de demonstração do onboarding:', error);
      res.status(500).json({ error: 'Não foi possível limpar os dados de demonstração agora.' });
    }
  });

  // Public runtime config: only URL + publishable/anon key are exposed.
  // Service-role credentials are never returned by this endpoint.
  app.get('/api/config', (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store, max-age=0');
    const config = getSupabasePublicRuntimeConfig();
    if (!config) {
      res.status(503).json({
        error: 'Configuração pública do Supabase ausente no ambiente do servidor.',
        code: 'SUPABASE_PUBLIC_CONFIG_MISSING',
      });
      return;
    }
    res.json({ supabase: config });
  });

  // Health endpoints (public liveness/readiness). Registrados ANTES de qualquer
  // outra rota para que respondam mesmo se parte da inicializacao falhar.
  // Nao dependem de Supabase nem NVIDIA e nao expõem credenciais.
  app.get('/api/health', (_req: Request, res: Response) => {
    res.json(livenessHealth());
  });

  app.get('/api/health/ready', async (_req: Request, res: Response) => {
    try {
      const ready = await readinessHealth();
      res.status(ready.status === 'ok' ? 200 : 503).json(ready);
    } catch (error: unknown) {
      res.status(503).json({
        status: 'degraded',
        code: 'READINESS_CHECK_FAILED',
        dependencies: [],
        timestamp: new Date().toISOString(),
      });
    }
  });

  app.get('/api/health/integrations', async (_req: Request, res: Response) => {
    try {
      const integrations = await integrationsHealth();
      res.json({
        supabase: integrations.supabase,
        nvidia: integrations.nvidia,
        timestamp: new Date().toISOString(),
      });
    } catch (error: unknown) {
      res.status(503).json({
        code: 'INTEGRATIONS_CHECK_FAILED',
        timestamp: new Date().toISOString(),
      });
    }
  });

  // AI provider status (authenticated, sanitized — never exposes API keys)
  const handleAiProviders = (_req: Request, res: Response) => {
    const providers = listAiProviderStatuses(options.aiRouterConfig);
    res.json({
      providers,
      legacyRouterOrder: LEGACY_AI_PROVIDER_ORDER,
      multiAgentProvider: 'nvidia_nim',
      geminiFallbackEnabled: false,
    });
  };
  app.get('/api/ai/providers', aiAssistAuth, handleAiProviders);
  app.post('/api/ai/providers', aiAssistAuth, handleAiProviders);

  // Hybrid RAG retrieval over persisted records (authenticated, RBAC-checked)
  app.post('/api/rag/retrieve', aiAssistAuth, async (req: Request, res: Response) => {
    try {
      const authCtx = res.locals.aiAuth as AiAuthContext | undefined;
      if (!authCtx) {
        res.status(401).json({ error: 'Contexto de autenticação ausente.' });
        return;
      }

      const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
      const queryText = typeof body.query === 'string' ? body.query.trim() : '';
      if (!queryText) {
        res.status(400).json({ error: 'Informe o texto de consulta (query) para recuperação RAG.' });
        return;
      }
      if (queryText.length > 1000) {
        res.status(400).json({ error: 'A consulta RAG excede o limite de 1.000 caracteres.' });
        return;
      }

      const records = sanitizeRagRecords(body.records);
      const rawOpts =
        body.options && typeof body.options === 'object' && !Array.isArray(body.options)
          ? (body.options as Record<string, unknown>)
          : body;

      const ragResult = await retrieveGroundedEvidence(records, {
        query: queryText,
        subjectCategory:
          rawOpts.subjectCategory === 'rural' || rawOpts.subjectCategory === 'urbano'
            ? rawOpts.subjectCategory
            : undefined,
        subjectType: typeof rawOpts.subjectType === 'string' ? rawOpts.subjectType.slice(0, 80) : undefined,
        subjectCity: typeof rawOpts.subjectCity === 'string' ? rawOpts.subjectCity.slice(0, 100) : undefined,
        subjectState: typeof rawOpts.subjectState === 'string' ? rawOpts.subjectState.slice(0, 10) : undefined,
        subjectNeighborhood:
          typeof rawOpts.subjectNeighborhood === 'string' ? rawOpts.subjectNeighborhood.slice(0, 120) : undefined,
        maxDistanceKm: rawNumber(rawOpts.maxDistanceKm),
        pricedComparablesOnly: rawOpts.pricedComparablesOnly === true,
        excludeDemo: rawOpts.excludeDemo === true,
        topK: rawNumber(rawOpts.topK),
      });

      res.json(ragResult);
    } catch (error: unknown) {
      console.error('Erro em /api/rag/retrieve:', error);
      res.status(500).json({ error: 'Falha ao executar recuperação de evidências (RAG).' });
    }
  });

  // Technical AI assistant (strictly server-side, authenticated, org/RBAC-checked & rate-limited)
  app.post('/api/ai/assist', aiAssistAuth, async (req: Request, res: Response) => {
    try {
      const authCtx = res.locals.aiAuth as AiAuthContext | undefined;
      if (!authCtx) {
        res.status(401).json({ error: 'Contexto de autenticação ausente.' });
        return;
      }

      const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
      const task = typeof body.task === 'string' ? body.task : undefined;
      const context =
        body.context && typeof body.context === 'object' && !Array.isArray(body.context)
          ? (body.context as Record<string, unknown>)
          : undefined;
      const prompt = typeof body.prompt === 'string' ? body.prompt : undefined;

      if (!prompt || prompt.trim().length === 0) {
        res.status(400).json({ error: 'Informe uma solicitação para o assistente.' });
        return;
      }

      if (prompt.length > 6000) {
        res.status(400).json({ error: 'A solicitação excede o limite de 6.000 caracteres.' });
        return;
      }

      const allowedTasks: Record<string, string> = {
        redigir_descricao: 'Apoio à redação técnica da descrição do imóvel com base apenas nos dados informados.',
        organizar_amostras: 'Organização e verificação de inconsistências nos dados de mercado fornecidos (sem inventar amostras).',
        classificar_ocorrencia: 'Sugestão revisável de classificação de ocorrência/patologia mantendo distinção entre constatação e hipótese.',
        verificar_lacunas: 'Auditoria de informações ausentes e potenciais inconsistências documentais no trabalho informado.',
        rascunhar_conclusao: 'Apoio à estruturação de minuta de conclusão técnica sem emitir veredito definitivo.',
        livre: 'Apoio técnico contextualizado exclusivamente nos dados enviados.',
      };

      const taskKey = task && task in allowedTasks ? task : 'livre';
      const taskLabel = allowedTasks[taskKey];
      const safeContext = context ? JSON.stringify(context).slice(0, 12000) : '{}';
      const evidenceCount = countContextEvidence(context);
      const retrievedEvidence = Array.isArray(context?.retrievedEvidence) ? context.retrievedEvidence.slice(0, 30) : [];
      const retrievedEvidenceIds = retrievedEvidence.flatMap((item) =>
        item && typeof item === 'object' && typeof (item as Record<string, unknown>).id === 'string'
          ? [String((item as Record<string, unknown>).id).slice(0, 128)]
          : [],
      );
      const ragMode = typeof context?.ragMode === 'string' ? context.ragMode.slice(0, 64) : 'none';

      const routerResult = await runAiModelRouter(
        {
          task: taskKey,
          systemInstruction: ENGINEERING_SYSTEM_INSTRUCTION,
          userPrompt: [
            `Tarefa solicitada: ${taskLabel}`,
            `Dados fornecidos pelo profissional (fonte exclusiva):\n${safeContext}`,
            `Instrução do profissional:\n${prompt.trim()}`,
          ].join('\n\n'),
          evidenceCount,
          providerOrder: LEGACY_AI_PROVIDER_ORDER,
        },
        {
          config: options.aiRouterConfig,
          executor: options.aiExecutor,
        },
      );

      const execution = {
        task: taskKey,
        status: routerResult.status,
        selectedProviderId: routerResult.selectedProviderId,
        selectedModel: routerResult.selectedModel,
        usedFallback: routerResult.usedFallback,
        attempts: routerResult.attempts,
        evidenceCount,
        evidenceIds: retrievedEvidenceIds,
        validationIssues: routerResult.validationIssues,
        ragMode,
      };

      if (routerResult.status !== 'success' || !routerResult.text) {
        res.status(502).json({
          error:
            routerResult.errorMessage ||
            'Serviço de assistência indisponível. Verifique a configuração de credenciais NVIDIA NIM no servidor.',
          execution,
        });
        return;
      }

      res.json({
        text: routerResult.text,
        disclaimer:
          'Sugestão gerada exclusivamente a partir dos dados informados. Revisão obrigatória do responsável técnico (CREA/CAU).',
        execution,
      });
    } catch (error: unknown) {
      console.error('Erro em /api/ai/assist:', error);
      res.status(500).json({ error: 'Não foi possível concluir a assistência técnica no momento.' });
    }
  });

  // Custom Template Blueprint Analyzer (admin-only, authenticated, org/RBAC-checked & rate-limited)
  app.post('/api/ai/analyze-template', aiTemplateAuth, async (req: Request, res: Response) => {
    try {
      const authCtx = res.locals.aiAuth as AiAuthContext | undefined;
      if (!authCtx) {
        res.status(401).json({ error: 'Contexto de autenticação ausente.' });
        return;
      }

      const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
      const rawText = typeof body.rawText === 'string' ? body.rawText : undefined;
      const documentName = typeof body.documentName === 'string' ? body.documentName : undefined;
      const targetModality = typeof body.targetModality === 'string' ? body.targetModality : undefined;

      if (!rawText || rawText.trim().length < 20) {
        res.status(400).json({
          error: 'Cole ao menos 20 caracteres de texto extraído do documento para análise estrutural.',
        });
        return;
      }

      if (rawText.length > 24000) {
        res.status(400).json({ error: 'O texto enviado excede o limite de 24.000 caracteres.' });
        return;
      }

      const routerResult = await runAiModelRouter(
        {
          task: 'analyze_template',
          systemInstruction:
            'Extraia a estrutura de capítulos e campos de um documento técnico enviado pelo usuário. NÃO invente cláusulas normativas nem altere o conteúdo técnico. Retorne somente um objeto JSON com suggestedName (string), sections (array de objetos com number, title, content e required opcional) e notes (string).',
          userPrompt: `Documento: ${String(documentName || 'Sem nome').slice(0, 120)}\nModalidade alvo: ${String(targetModality || 'avaliacao_urbana').slice(0, 60)}\n\nTexto extraído:\n${rawText.slice(0, 12000)}`,
          expectJson: true,
          requiredJsonFields: ['sections'],
          evidenceCount: 1,
          providerOrder: LEGACY_AI_PROVIDER_ORDER,
        },
        {
          config: options.aiRouterConfig,
          executor: options.aiExecutor,
        },
      );

      if (
        routerResult.status !== 'success' ||
        !routerResult.parsedJson ||
        !Array.isArray(routerResult.parsedJson.sections)
      ) {
        res.status(502).json({
          error:
            routerResult.errorMessage ||
            'O serviço de IA retornou uma estrutura inválida ou está indisponível. Verifique as credenciais no servidor.',
        });
        return;
      }
      res.json({ proposal: routerResult.parsedJson });
    } catch (error: unknown) {
      console.error('Erro em /api/ai/analyze-template:', error);
      res.status(500).json({ error: 'Falha ao analisar estrutura do documento.' });
    }
  });

  // Automated Market Research — provider status (authenticated, never exposes API keys)
  const handleMarketProviders = (req: Request, res: Response) => {
    const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
    const city =
      typeof body.city === 'string'
        ? body.city.slice(0, 100)
        : typeof req.query.city === 'string'
          ? req.query.city.slice(0, 100)
          : undefined;
    const state =
      typeof body.state === 'string'
        ? body.state.slice(0, 10)
        : typeof req.query.state === 'string'
          ? req.query.state.slice(0, 10)
          : undefined;
    res.json({ providers: listMarketProviderStatuses(city, state) });
  };
  app.get('/api/market/providers', marketSearchAuth, handleMarketProviders);
  app.post('/api/market/providers', marketSearchAuth, handleMarketProviders);

  // Random real listing for platform testing. Public HTML/JSON-LD only; no browser automation.
  app.post('/api/demo/random-property', marketSearchAuth, async (req: Request, res: Response) => {
    try {
      const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
      const criteriaRaw =
        body.criteria && typeof body.criteria === 'object' && !Array.isArray(body.criteria)
          ? (body.criteria as Record<string, unknown>)
          : body;
      const criteria = normalizeCriteriaFromBody(criteriaRaw, 'Apartamento');
      if (!criteria.city || !criteria.state || !criteria.propertyType) {
        res.status(400).json({ error: 'Informe cidade, UF e tipologia para selecionar um imóvel real de teste.' });
        return;
      }

      const collector = options.demoPropertyCollector ?? collectPublicDemoPropertyListings;
      const token = extractBearerToken(req.headers.authorization);
      const storedListings = token ? await loadDemoRealPropertyListings(token, criteria) : [];
      const liveListings = storedListings.length > 0 ? [] : await collector(criteria);
      const listingsByUrl = new Map<string, RawMarketListing>();
      for (const item of [...storedListings, ...liveListings]) {
        if (item.listingUrl) listingsByUrl.set(item.listingUrl, item);
      }
      const listings = Array.from(listingsByUrl.values());
      const eligible = listings.filter((item) =>
        item.dataNature === 'anuncio' && item.transactionType === 'oferta' &&
        Boolean(item.listingUrl && item.sourceName && item.city && item.state && item.totalPrice && item.area),
      );
      if (eligible.length === 0) {
        res.status(404).json({
          code: 'DEMO_PROPERTY_NOT_FOUND',
          error: 'Nenhum anúncio público com preço, área e origem verificáveis foi encontrado para essa localização e tipologia. Nenhum dado fictício foi usado como substituto.',
        });
        return;
      }

      const selected = eligible[Math.floor(Math.random() * eligible.length)];
      res.json({
        property: {
          title: selected.title || `Imóvel anunciado em ${selected.city}/${selected.state}`,
          propertyType: selected.propertyType || criteria.propertyType,
          category: selected.propertyCategory || criteria.propertyCategory,
          address: selected.address,
          neighborhood: selected.neighborhood,
          city: selected.city,
          state: selected.state,
          zipCode: selected.zipCode,
          area: selected.area,
          totalPrice: selected.totalPrice,
          bedrooms: selected.bedrooms,
          bathrooms: selected.bathrooms,
          parkingSpaces: selected.parkingSpaces,
          latitude: selected.latitude,
          longitude: selected.longitude,
          images: selected.images || [],
        },
        source: {
          providerId: selected.providerId,
          name: selected.sourceName,
          url: selected.listingUrl,
          dataNature: 'anuncio',
          transactionType: 'oferta',
          publishedAt: selected.publishedAt,
          collectedAt: new Date().toISOString(),
          limitations: selected.limitations || 'Preço anunciado, não preço de transação. Conferir os dados diretamente na página de origem.',
        },
        selection: { candidateCount: eligible.length, strategy: 'random' },
        isDemo: true,
        demoPurpose: 'afericao_da_plataforma',
      });
    } catch (error: unknown) {
      console.error('Erro em /api/demo/random-property:', error);
      res.status(502).json({ error: 'Não foi possível localizar anúncios reais para preencher os dados de teste. Tente novamente mais tarde.' });
    }
  });

  // Internal synthetic property catalog for reliable onboarding/demo form filling.
  // These fixtures are never returned as public listings or market comparables.
  app.post('/api/demo/catalog-property', marketSearchAuth, async (req: Request, res: Response) => {
    try {
      const token = extractBearerToken(req.headers.authorization);
      if (!token) {
        res.status(401).json({ error: 'Autenticação obrigatória.' });
        return;
      }
      const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
      const criteriaRaw =
        body.criteria && typeof body.criteria === 'object' && !Array.isArray(body.criteria)
          ? (body.criteria as Record<string, unknown>)
          : body;
      const criteria = normalizeCriteriaFromBody(criteriaRaw, 'Apartamento');
      if (!criteria.propertyType) {
        res.status(400).json({ error: 'Selecione a tipologia do imóvel para carregar os dados de demonstração.' });
        return;
      }

      const db = createSupabaseUserClient(token);
      const category = criteria.propertyCategory === 'rural' ? 'rural' : 'urbano';
      const propertyType = criteria.propertyType.trim();
      const city = criteria.city.trim();
      const state = criteria.state.trim().toUpperCase();

      const queryCatalog = async (scope: 'exact' | 'type' | 'category') => {
        let query = db
          .from('demo_property_catalog')
          .select('id,title,property_category,property_type,city,state,neighborhood,address,zip_code,land_area,built_area,useful_area,area,illustrative_price,bedrooms,bathrooms,parking_spaces,floors,constructive_standard,conservation_state,apparent_age,images,notes,dataset_version')
          .eq('is_active', true)
          .eq('is_demo', true)
          .eq('property_category', category);
        if (scope === 'exact') query = query.eq('property_type', propertyType).eq('city', city).eq('state', state);
        if (scope === 'type') query = query.eq('property_type', propertyType);
        return query.limit(50);
      };

      let result = await queryCatalog('exact');
      let strategy: 'random' | 'location_then_type' = 'random';
      if (result.error) throw result.error;
      if (!result.data?.length) {
        result = await queryCatalog('type');
        strategy = 'location_then_type';
        if (result.error) throw result.error;
      }
      if (!result.data?.length) {
        result = await queryCatalog('category');
        strategy = 'location_then_type';
        if (result.error) throw result.error;
      }
      const candidates = result.data || [];
      if (!candidates.length) {
        res.status(404).json({
          code: 'DEMO_PROPERTY_CATALOG_EMPTY',
          error: 'Ainda não há imóveis de demonstração cadastrados para essa categoria. O catálogo precisa ser abastecido antes de usar este preenchimento.',
        });
        return;
      }

      const selected = candidates[Math.floor(Math.random() * candidates.length)];
      res.json({
        property: {
          id: selected.id,
          title: selected.title,
          propertyType: selected.property_type,
          category: selected.property_category,
          address: selected.address,
          neighborhood: selected.neighborhood,
          city: selected.city,
          state: selected.state,
          zipCode: selected.zip_code,
          landArea: selected.land_area == null ? undefined : Number(selected.land_area),
          builtArea: selected.built_area == null ? undefined : Number(selected.built_area),
          usefulArea: selected.useful_area == null ? undefined : Number(selected.useful_area),
          area: Number(selected.area),
          totalPrice: Number(selected.illustrative_price),
          bedrooms: selected.bedrooms,
          bathrooms: selected.bathrooms,
          parkingSpaces: selected.parking_spaces,
          images: Array.isArray(selected.images) ? selected.images : [],
        },
        catalog: {
          name: 'Catálogo interno de imóveis de demonstração',
          datasetVersion: selected.dataset_version,
          notes: selected.notes,
        },
        selection: { candidateCount: candidates.length, strategy },
        isDemo: true,
        demoPurpose: 'afericao_da_plataforma',
      });
    } catch (error: unknown) {
      console.error('Erro em /api/demo/catalog-property:', error);
      res.status(502).json({ error: 'Não foi possível carregar um imóvel do catálogo interno de demonstração.' });
    }
  });

  // Automated Market Research — real provider execution (no fake data, no unauthorized scraping)
  app.post('/api/market/search', marketSearchAuth, async (req: Request, res: Response) => {
    try {
      const authCtx = res.locals.aiAuth as AiAuthContext | undefined;
      if (!authCtx) {
        res.status(401).json({ error: 'Contexto de autenticação ausente.' });
        return;
      }

      const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
      const rawCrit =
        body.criteria && typeof body.criteria === 'object' && !Array.isArray(body.criteria)
          ? (body.criteria as Record<string, unknown>)
          : null;

      if (!rawCrit) {
        res.status(400).json({ error: 'Informe os critérios de pesquisa (criteria).' });
        return;
      }

      const criteria = normalizeCriteriaFromBody(rawCrit);
      if (!criteria.city || !criteria.propertyType) {
        res.status(400).json({
          error: 'Município e tipologia do imóvel são obrigatórios para pesquisa de mercado.',
        });
        return;
      }

      const result = await executeMarketSearch(criteria);
      res.json(result);
    } catch (error: unknown) {
      console.error('Erro em /api/market/search:', error);
      res.status(500).json({ error: 'Não foi possível executar a pesquisa automatizada de mercado.' });
    }
  });

  // Free Brazilian address normalization & geocoding (ViaCEP, BrasilAPI, IBGE, Nominatim)
  app.post('/api/geocode/lookup', marketSearchAuth, async (req: Request, res: Response) => {
    try {
      const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
      const result = await lookupAndGeocodeBrazilianAddress({
        zipCode: typeof body.zipCode === 'string' ? body.zipCode.slice(0, 20) : undefined,
        street: typeof body.street === 'string' ? body.street.slice(0, 180) : undefined,
        streetNumber: typeof body.streetNumber === 'string' ? body.streetNumber.slice(0, 30) : undefined,
        neighborhood: typeof body.neighborhood === 'string' ? body.neighborhood.slice(0, 120) : undefined,
        city: typeof body.city === 'string' ? body.city.slice(0, 100) : undefined,
        state: typeof body.state === 'string' ? body.state.slice(0, 10) : undefined,
      });
      res.json(result);
    } catch (error: unknown) {
      console.error('Erro em /api/geocode/lookup:', error);
      res.status(500).json({ error: 'Não foi possível normalizar ou localizar o endereço neste momento.' });
    }
  });

  // Bounded synchronous market research: Vercel Functions cannot rely on in-memory background jobs.
  app.post('/api/documents/extract', documentExtractionAuth, async (req: Request, res: Response) => {
    const authCtx = res.locals.aiAuth as AiAuthContext | undefined;
    const documentId = typeof req.body?.documentId === 'string' ? req.body.documentId.trim() : '';
    const orgId = typeof req.body?.orgId === 'string' ? req.body.orgId.trim() : '';
    const force = req.body?.force === true;

    if (!authCtx || !documentId || !orgId || orgId !== authCtx.orgId) {
      return res.status(400).json({ success: false, error: 'Documento ou organização inválidos.' });
    }

    const accessToken = extractBearerToken(req.headers.authorization);
    if (!accessToken) return res.status(401).json({ success: false, error: 'Sessão não autenticada.' });

    try {
      const supabase = createSupabaseUserClient(accessToken);
      const { data: canWriteDocuments, error: permissionError } = await supabase.rpc('has_org_permission', {
        p_org_id: orgId,
        p_permission: 'documents.write',
      });
      if (permissionError || canWriteDocuments !== true) {
        return res.status(403).json({ success: false, error: 'Sua conta não possui permissão para processar documentos.' });
      }
      const { data: document, error: documentError } = await supabase
        .from('documents')
        .select('id, organization_id, property_id, storage_backend, storage_bucket, storage_path, sha256, mime_type, original_file_name, file_size_bytes')
        .eq('id', documentId)
        .eq('organization_id', orgId)
        .is('deleted_at', null)
        .maybeSingle();

      if (documentError || !document) {
        return res.status(404).json({ success: false, error: 'Documento não encontrado nesta organização.' });
      }
      if (!document.property_id) {
        return res.status(409).json({ success: false, error: 'O documento não está vinculado a um imóvel.' });
      }
      if (document.storage_backend !== 'supabase_storage' || !document.storage_bucket || !document.storage_path) {
        return res.status(409).json({ success: false, error: 'O original ainda não está armazenado na nuvem. Envie novamente o arquivo para permitir a extração.' });
      }
      if (!document.sha256 || !/^[a-f0-9]{64}$/.test(document.sha256)) {
        return res.status(409).json({ success: false, error: 'O documento não possui hash de integridade válido. Reenvie o original.' });
      }
      if (Number(document.file_size_bytes || 0) > 50 * 1024 * 1024) {
        return res.status(413).json({ success: false, error: 'O arquivo excede o limite de 50 MB para processamento documental.' });
      }

      if (!force) {
        const { data: existing } = await supabase
          .from('property_document_extractions')
          .select('*')
          .eq('organization_id', orgId)
          .eq('document_id', documentId)
          .eq('source_sha256', document.sha256)
          .maybeSingle();
        if (existing && ['concluido', 'revisao_necessaria', 'nao_suportado'].includes(existing.status)) {
          return res.json({ success: true, existing: true, extraction: existing });
        }
      }

      const { data: fileBlob, error: downloadError } = await supabase.storage
        .from(document.storage_bucket)
        .download(document.storage_path);
      if (downloadError || !fileBlob) {
        return res.status(404).json({ success: false, error: 'Não foi possível recuperar o arquivo original no armazenamento privado.' });
      }

      const buffer = Buffer.from(await fileBlob.arrayBuffer());
      const actualHash = createHash('sha256').update(buffer).digest('hex');
      if (actualHash !== document.sha256) {
        return res.status(409).json({ success: false, error: 'O arquivo armazenado não corresponde ao SHA-256 registrado. A extração foi interrompida.' });
      }

      let extraction;
      try {
        extraction = await extractPropertyDocument({
          buffer,
          mimeType: document.mime_type || 'application/octet-stream',
          fileName: document.original_file_name || 'documento',
        });
      } catch (error) {
        extraction = {
          status: 'falha' as const,
          extractedText: '',
          structuredData: {},
          fieldEvidence: [],
          warnings: [error instanceof Error ? error.message.slice(0, 300) : 'Falha inesperada ao ler o documento.'],
          pageCount: null,
          extractorVersion: '1.0.0',
        };
      }

      const adminSupabase = getSupabaseAdminClient();
      const { data: extractionId, error: saveError } = await adminSupabase.rpc('upsert_property_document_extraction_system', {
        p_org_id: orgId,
        p_document_id: documentId,
        p_property_id: document.property_id,
        p_source_sha256: document.sha256,
        p_status: extraction.status,
        p_extracted_text: extraction.extractedText,
        p_structured_data: extraction.structuredData,
        p_field_evidence: extraction.fieldEvidence,
        p_warnings: extraction.warnings,
        p_page_count: extraction.pageCount,
        p_extractor_version: extraction.extractorVersion,
        p_model_name: extraction.modelName || null,
        p_created_by: authCtx.uid,
      });
      if (saveError || !extractionId) throw saveError || new Error('Não foi possível salvar a extração documental.');

      const { data: savedExtraction, error: readError } = await supabase
        .from('property_document_extractions')
        .select('*')
        .eq('id', extractionId)
        .eq('organization_id', orgId)
        .single();
      if (readError || !savedExtraction) throw readError || new Error('Extração salva, mas não pôde ser recuperada.');

      return res.json({ success: true, existing: false, extraction: savedExtraction });
    } catch (error) {
      console.error('[documents/extract] Falha no processamento documental:', error instanceof Error ? error.message : 'unknown');
      return res.status(500).json({ success: false, error: error instanceof Error ? error.message : 'Falha ao processar documento.' });
    }
  });

  app.post('/api/market/auto-search', marketSearchAuth, async (req: Request, res: Response) => {
    try {
      const authCtx = res.locals.aiAuth as AiAuthContext | undefined;
      if (!authCtx) {
        res.status(401).json({ error: 'Contexto de autenticação ausente.' });
        return;
      }
      const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
      const propertyId = typeof body.propertyId === 'string' ? body.propertyId.trim().slice(0, 128) : '';
      const rawCrit =
        body.criteria && typeof body.criteria === 'object' && !Array.isArray(body.criteria)
          ? (body.criteria as Record<string, unknown>)
          : null;
      if (!propertyId || !rawCrit) {
        res.status(400).json({ error: 'propertyId e criteria são obrigatórios.' });
        return;
      }
      const criteria = normalizeCriteriaFromBody(rawCrit, 'Apartamento');
      if (!criteria.city) {
        res.status(400).json({ error: 'Município é obrigatório para iniciar a pesquisa automática.' });
        return;
      }

      const startedAtIso = new Date().toISOString();
      // Production research must contain only live public-source results.
      // Demo catalog records are available through the explicit demo catalog flow, never merged into a real market search.
      const result = await executeMarketSearch(criteria);
      const finishedAtIso = new Date().toISOString();
      const runRecord = {
        runId: `prun_${result.searchId}`,
        propertyId,
        status: result.lifecycleStatus,
        startedAtIso,
        finishedAtIso,
        result,
      };
      storeAutoSearchRun(runRecord);
      res.status(200).json(runRecord);
    } catch (error: unknown) {
      console.error('Erro em /api/market/auto-search:', error);
      res.status(500).json({ error: 'Falha ao executar pesquisa automática de mercado.' });
    }
  });

  // Status da execução de pesquisa automática (polling do cliente).
  // A pesquisa roda síncrona dentro da requisição, então o run costuma já estar concluído;
  // o endpoint existe para evitar 404 no polling e permitir retomada após reinicialização.
  app.post('/api/market/auto-search/status', marketSearchAuth, async (req: Request, res: Response) => {
    try {
      const authCtx = res.locals.aiAuth as AiAuthContext | undefined;
      if (!authCtx) {
        res.status(401).json({ error: 'Contexto de autenticação ausente.' });
        return;
      }
      const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
      const runId = typeof body.runId === 'string' ? body.runId.trim().slice(0, 128) : '';
      if (!runId) {
        res.status(400).json({ error: 'runId é obrigatório.' });
        return;
      }
      const run = getAutoSearchRun(runId);
      if (!run) {
        res.status(404).json({
          code: 'AUTO_SEARCH_RUN_NOT_FOUND',
          status: 'falha_temporaria',
          runId,
        });
        return;
      }
      res.json(run);
    } catch (error: unknown) {
      console.error('Erro em /api/market/auto-search/status:', error);
      res.status(500).json({ error: 'Não foi possível consultar o status da pesquisa.' });
    }
  });

  // Multi-Agent OS endpoints (NVIDIA NIM/Nemotron only — zero Gemini fallback, zero in-memory queues)
  app.get('/api/agents/catalog', agentApiAuth, async (_req: Request, res: Response) => {
    try {
      const authCtx = res.locals.aiAuth as { orgId?: string; uid?: string; role?: string } | undefined;
      const payload = await handleAgentsCatalog(authCtx?.orgId || '');
      res.json(payload);
    } catch (error: unknown) {
      console.error('Erro em /api/agents/catalog:', error);
      res.status(500).json({ error: 'Falha ao consultar catálogo de agentes.' });
    }
  });

  app.post('/api/agents/plan', agentApiAuth, async (req: Request, res: Response) => {
    try {
      const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
      const result = await handleAgentsPlan(body);
      res.status(result.status).json(result.payload);
    } catch (error: unknown) {
      console.error('Erro em /api/agents/plan:', error);
      res.status(500).json({ error: 'Falha ao planejar execução multiagente.' });
    }
  });

  app.post('/api/agents/execute-task', agentApiAuth, async (req: Request, res: Response) => {
    try {
      const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
      const authCtx = res.locals.aiAuth as { orgId?: string; uid?: string; role?: string } | undefined;
      const result = await handleAgentsExecuteTask(body, {
        orgId: authCtx?.orgId || '',
        uid: authCtx?.uid || '',
        role: authCtx?.role || '',
      });
      res.status(result.status).json(result.payload);
    } catch (error: unknown) {
      console.error('Erro em /api/agents/execute-task:', error);
      res.status(500).json({ error: 'Falha ao executar tarefa multiagente.' });
    }
  });

  app.post('/api/agents/chat', agentApiAuth, async (req: Request, res: Response) => {
    try {
      const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
      const result = await handleAgentsChat(body);
      res.status(result.status).json(result.payload);
    } catch (error: unknown) {
      console.error('Erro em /api/agents/chat:', error);
      res.status(500).json({ error: 'Falha ao consultar Chief of Staff.' });
    }
  });

  // Agente especialista onboarding_guide — aceita modo pré-org (token Supabase verificado sem acesso a org)
  // e modo pós-org (vínculo ativo verificado estritamente).
  app.post('/api/agents/onboarding-guide', onboardingGuideAuth, async (req: Request, res: Response) => {
    try {
      const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
      const verified = res.locals.verifiedUser as VerifiedUserAuthContext | undefined;
      if (!verified) {
        res.status(401).json({ error: 'Autenticação obrigatória.' });
        return;
      }
      const result = await handleOnboardingGuide(body, {
        uid: verified.uid,
        orgId: verified.orgId,
        mode: verified.mode,
      });
      res.status(result.status).json(result.payload);
    } catch (error: unknown) {
      console.error('Erro em /api/agents/onboarding-guide:', error);
      res.status(500).json({ error: 'Não foi possível consultar o assistente de cadastro agora.' });
    }
  });

  // Interpretação estruturada de comandos operacionais para execução pela camada central no cliente autenticado.
  app.post('/api/agents/operate', agentApiAuth, async (req: Request, res: Response) => {
    try {
      const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
      const result = await handleOperationalChatInterpret(body);
      res.status(result.status).json(result.payload);
    } catch (error: unknown) {
      console.error('Erro em /api/agents/operate:', error);
      res.status(500).json({ error: 'Falha ao interpretar solicitação operacional.' });
    }
  });

  // Administração documental dos agentes (apenas administradores da organização).
  // Leitura é aberta a membros da organização; gravação/restauração exigem role admin.
  app.get('/api/agent-documents', agentApiAuth, async (req: Request, res: Response) => {
    await handleListAgentDocuments(req, res);
  });
  app.get('/api/agent-documents/:documentId', agentApiAuth, async (req: Request, res: Response) => {
    await handleGetAgentDocument(req, res);
  });
  app.get('/api/agent-documents/:documentId/versions', agentApiAuth, async (req: Request, res: Response) => {
    await handleListDocumentVersions(req, res);
  });
  app.post('/api/agent-documents', agentApiAuth, async (req: Request, res: Response) => {
    await handleSaveDocumentVersion(req, res);
  });
  app.post('/api/agent-documents/:documentId/restore', agentApiAuth, async (req: Request, res: Response) => {
    await handleRestoreDocumentVersion(req, res);
  });
  app.get('/api/agent-documents/admin/status', agentApiAuth, async (_req: Request, res: Response) => {
    await handleDocumentAdminStatus(_req, res);
  });

  // Worker interno global: autenticado por segredo de serviço, sem dependência de sessão/organização.
  app.post('/api/internal/knowledge-embeddings/process', handleKnowledgeEmbeddingWorker);

  // Biblioteca Documental Técnica (acervo global de conhecimento institucional)
  app.get('/api/knowledge/sources', aiAssistAuth, async (req: Request, res: Response) => {
    await handleListKnowledgeSources(req, res);
  });
  app.post('/api/knowledge/sources', aiAssistAuth, async (req: Request, res: Response) => {
    await handleCreateKnowledgeSource(req, res);
  });
  app.patch('/api/knowledge/sources/:sourceId', aiAssistAuth, async (req: Request, res: Response) => {
    await handleUpdateKnowledgeSource(req, res);
  });
  app.get('/api/knowledge/documents', aiAssistAuth, async (req: Request, res: Response) => {
    await handleListKnowledgeDocuments(req, res);
  });
  app.get('/api/knowledge/reindex-status', aiAssistAuth, async (req: Request, res: Response) => {
    await handleKnowledgeReindexStatus(req, res);
  });
  app.get('/api/knowledge/documents/:documentId', aiAssistAuth, async (req: Request, res: Response) => {
    await handleGetKnowledgeDocument(req, res);
  });
  app.get('/api/knowledge/documents/:documentId/signed-url', aiAssistAuth, async (req: Request, res: Response) => {
    await handleDocumentSignedUrl(req, res);
  });
  app.post('/api/knowledge/search', aiAssistAuth, async (req: Request, res: Response) => {
    await handleKnowledgeSearch(req, res);
  });
  app.post('/api/knowledge/crawl/run', aiAssistAuth, async (req: Request, res: Response) => {
    await handleKnowledgeCrawlRun(req, res);
  });
  app.get('/api/knowledge/crawl/status', aiAssistAuth, async (req: Request, res: Response) => {
    await handleKnowledgeCrawlStatus(req, res);
  });
  app.post('/api/knowledge/documents/:documentId/reindex', aiAssistAuth, async (req: Request, res: Response) => {
    await handleReindexDocument(req, res);
  });
  app.delete('/api/knowledge/documents/:documentId', aiAssistAuth, async (req: Request, res: Response) => {
    await handleDeleteKnowledgeDocument(req, res);
  });

  // Biblioteca Jurídica e Judicial (acervo global de conhecimento jurídico)
  app.get('/api/legal/sources', aiAssistAuth, async (req: Request, res: Response) => {
    await handleListKnowledgeLegalSources(req, res);
  });
  app.post('/api/legal/sources', aiAssistAuth, async (req: Request, res: Response) => {
    await handleCreateKnowledgeLegalSource(req, res);
  });
  app.patch('/api/legal/sources/:sourceId', aiAssistAuth, async (req: Request, res: Response) => {
    await handleUpdateKnowledgeLegalSource(req, res);
  });
  app.get('/api/legal/documents', aiAssistAuth, async (req: Request, res: Response) => {
    await handleListKnowledgeLegalDocuments(req, res);
  });
  app.get('/api/legal/reindex-status', aiAssistAuth, async (req: Request, res: Response) => {
    await handleKnowledgeLegalReindexStatus(req, res);
  });
  app.get('/api/legal/documents/:documentId', aiAssistAuth, async (req: Request, res: Response) => {
    await handleGetKnowledgeLegalDocument(req, res);
  });
  app.get('/api/legal/documents/:documentId/versions', aiAssistAuth, async (req: Request, res: Response) => {
    await handleListLegalDocumentVersions(req, res);
  });
  app.get('/api/legal/documents/:documentId/signed-url', aiAssistAuth, async (req: Request, res: Response) => {
    await handleLegalDocumentSignedUrl(req, res);
  });
  app.post('/api/legal/search', aiAssistAuth, async (req: Request, res: Response) => {
    await handleLegalSearch(req, res);
  });
  app.post('/api/legal/cross-search', aiAssistAuth, async (req: Request, res: Response) => {
    await handleLegalCrossSearch(req, res);
  });
  app.post('/api/legal/crawl/run', aiAssistAuth, async (req: Request, res: Response) => {
    await handleLegalCrawlRun(req, res);
  });
  app.get('/api/legal/crawl/status', aiAssistAuth, async (req: Request, res: Response) => {
    await handleLegalCrawlStatus(req, res);
  });
  app.post('/api/legal/documents/:documentId/reindex', aiAssistAuth, async (req: Request, res: Response) => {
    await handleReindexLegalDocument(req, res);
  });
  app.delete('/api/legal/documents/:documentId', aiAssistAuth, async (req: Request, res: Response) => {
    await handleDeleteKnowledgeLegalDocument(req, res);
  });

  // Structured 405 (wrong HTTP method on known route) & 404 (unknown route) for all /api/* requests
  app.all('/api/*', (req: Request, res: Response) => {
    const normalizedPath = req.path.length > 1 ? req.path.replace(/\/+$/, '') : req.path;
    const allowedMethods = KNOWN_API_METHODS[normalizedPath];
    if (allowedMethods && !allowedMethods.includes(req.method.toUpperCase())) {
      res.setHeader('Allow', allowedMethods.join(', '));
      res.status(405).json({
        error: `Método ${req.method.toUpperCase()} não permitido para ${normalizedPath}.`,
        code: 'METHOD_NOT_ALLOWED',
        allowedMethods,
        path: normalizedPath,
      });
      return;
    }
    res.status(404).json({
      error: `Rota da API não encontrada: ${req.method.toUpperCase()} ${normalizedPath}`,
      code: 'API_ROUTE_NOT_FOUND',
      method: req.method.toUpperCase(),
      path: normalizedPath,
    });
  });

  // Global JSON error handler (handles malformed JSON, payload-too-large 413, and unexpected errors)
  app.use((err: unknown, req: Request, res: Response, _next: NextFunction) => {
    if (res.headersSent) return;
    const statusCandidate =
      err && typeof err === 'object' && 'status' in err && typeof (err as { status: unknown }).status === 'number'
        ? (err as { status: number }).status
        : 500;
    const errType =
      err && typeof err === 'object' && 'type' in err && typeof (err as { type: unknown }).type === 'string'
        ? (err as { type: string }).type
        : '';

    if (err instanceof SyntaxError && statusCandidate === 400) {
      res.status(400).json({
        error: 'Corpo JSON inválido na requisição.',
        code: 'INVALID_JSON',
      });
      return;
    }
    if (errType === 'entity.too.large' || statusCandidate === 413) {
      res.status(413).json({
        error: 'O corpo da requisição excede o limite permitido de 2 MB.',
        code: 'PAYLOAD_TOO_LARGE',
      });
      return;
    }
    console.error(`Erro não tratado em ${req.method} ${req.path}:`, err);
    res.status(statusCandidate >= 400 && statusCandidate < 600 ? statusCandidate : 500).json({
      error: 'Erro interno ao processar a requisição.',
      code: 'INTERNAL_SERVER_ERROR',
    });
  });

  return app;
}

// Local development / standalone Node server. Vercel imports createApp through api/[...path].ts.
const isDirectExecution =
  Boolean(process.argv[1]) && path.resolve(process.argv[1]) === __filename;

if (isDirectExecution && process.env.VERCEL !== '1') {
  createApp()
    .then(async (app) => {
      if (!isProduction) {
        // Lazy dynamic import keeps Vite completely out of Vercel serverless bundles.
        const { createServer: createViteServer } = await import('vite');
        const vite = await createViteServer({
          server: {
            middlewareMode: true,
            hmr: false,
            ws: false,
            watch: null,
          },
          appType: 'spa',
        });
        // Vite 8 still instantiates a WebSocket transport and calls transport.connect() inside
        // /@vite/client even when hmr/ws are false, trying to open a dead WebSocket on port 24678.
        // Swap only the transport implementation for a safe no-op so all client exports (styles,
        // createHotContext, ErrorOverlay) and import.meta.hot.send() callers (such as
        // vite-plugin-pwa registerDevSW) work without WebSocket or SendBeforeConnectError errors.
        app.get('/@vite/client', async (_req: Request, res: Response, next: NextFunction) => {
          try {
            const result = await vite.transformRequest('/@vite/client');
            if (!result?.code) {
              next();
              return;
            }
            const transportStart = result.code.indexOf('const transport = normalizeModuleRunnerTransport(');
            const transportEnd = transportStart >= 0 ? result.code.indexOf('let willUnload = false;', transportStart) : -1;
            const noopTransport =
              'const transport = { async connect() {}, async disconnect() {}, async send() {}, async invoke() { return undefined; } };\n';
            const code =
              transportStart >= 0 && transportEnd > transportStart
                ? result.code.slice(0, transportStart) + noopTransport + result.code.slice(transportEnd)
                : result.code.replace(
                    'else throw new SendBeforeConnectError("send was called before connect");',
                    'else return;'
                  ).replace(
                    'transport.connect(createHMRHandler(handleMessage));',
                    '/* HMR WebSocket disabled in Express middleware mode */'
                  );
            res.type('application/javascript').send(code);
          } catch (err) {
            next(err);
          }
        });
        app.use(vite.middlewares);
      } else {
        const distDir = path.resolve(__dirname, 'dist');
        if (fs.existsSync(distDir)) {
          app.use(express.static(distDir));
          app.get('*', (req: Request, res: Response) => {
            if (req.path.startsWith('/api/')) {
              res.status(404).json({
                error: `Rota da API não encontrada: ${req.method.toUpperCase()} ${req.path}`,
                code: 'API_ROUTE_NOT_FOUND',
              });
              return;
            }
            res.sendFile(path.join(distDir, 'index.html'));
          });
        }
      }

      app.listen(PORT, '0.0.0.0', () => {
        console.log(`BaseTécnica server listening on http://0.0.0.0:${PORT}`);
      });
    })
    .catch((err) => {
      console.error('Failed to start server:', err);
      process.exit(1);
    });
}
