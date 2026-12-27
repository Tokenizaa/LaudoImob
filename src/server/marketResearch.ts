import { computeProgressiveRadiusPlan } from '../engine/dossierIntelligence.ts';
import {
  buildRelaxationSteps,
  deduplicateCandidates,
  normalizeAndScoreCandidate,
  normalizeText,
  summarizeCandidatesCounts,
  type RawMarketListing,
} from '../engine/marketResearchEngine.ts';
import type {
  MarketListingCandidate,
  MarketProviderExecutionResult,
  MarketProviderStatus,
  MarketResearchLifecycleStatus,
  MarketSearchCriteria,
} from '../types/domain.ts';
import { findIbgeMunicipality } from './geocodeService.ts';
import { collectNationalMarketEvidence } from './nationalMarketCollectors.ts';
import { validateSafeOutboundHttpsUrl } from './marketResearchSafety.ts';
export { validateSafeOutboundHttpsUrl } from './marketResearchSafety.ts';

const DEFAULT_TIMEOUT_MS = 9_000;
const USER_AGENT = 'BaseTecnica/1.0 (pesquisa-publica-gratuita)';

/** Catálogo nacional genérico para descoberta de conjuntos públicos. */
const PUBLIC_CKAN_CATALOGS = [
  {
    providerId: 'dados_gov_br_ckan',
    name: 'Portal Brasileiro de Dados Abertos',
    host: 'dados.gov.br',
    portalBase: 'https://dados.gov.br/dataset',
    packageSearchUrl: 'https://dados.gov.br/api/3/action/package_search',
    scope: 'nacional',
  },
] as const;

/**
 * Bloqueia SSRF: exige HTTPS, rejeita IPs privados/loopback/metadata
 * e verifica allowlist de hosts quando informada.
 */

async function fetchJsonWithTimeout(
  url: URL,
  init: RequestInit = {},
  timeoutMs = DEFAULT_TIMEOUT_MS,
): Promise<unknown> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url.toString(), {
      ...init,
      headers: {
        Accept: 'application/json',
        'User-Agent': USER_AGENT,
        ...(init.headers || {}),
      },
      redirect: 'error',
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

function classifyCatalogDatasetNature(title: string, notes: string): RawMarketListing['dataNature'] {
  const txt = normalizeText(`${title} ${notes}`);
  // A catalog entry describing ITBI is metadata, not an individual recorded transaction.
  if (/(itbi|transacao|transmissao imobiliaria|escritura)/.test(txt)) return 'outra_referencia';
  if (/(iptu|valor venal|planta generica|cadastro imobiliario|cadastro tecnico)/.test(txt)) {
    return 'cadastro_imobiliario';
  }
  if (/(indice|estatistica|censo|ibge|media|historico de precos|fipezap|sidra)/.test(txt)) {
    return 'estatistica_agregada';
  }
  return 'outra_referencia';
}

async function queryCkanCatalogDiscovery(
  catalog: (typeof PUBLIC_CKAN_CATALOGS)[number],
  criteria: MarketSearchCriteria,
): Promise<{ status: MarketProviderExecutionResult['status']; listings: RawMarketListing[]; message?: string }> {
  const url = validateSafeOutboundHttpsUrl(catalog.packageSearchUrl, [catalog.host]);
  if (!url) {
    return { status: 'erro', listings: [], message: 'URL do catálogo CKAN bloqueada por segurança SSRF.' };
  }

  const query =
    catalog.scope === 'nacional'
      ? `ITBI OR IPTU OR "valor venal" OR imobiliario ${criteria.city}`
      : 'ITBI OR IPTU OR "valor venal" OR imoveis';
  url.searchParams.set('q', query);
  url.searchParams.set('rows', '8');

  const data = (await fetchJsonWithTimeout(url, {}, 7_500)) as {
    success?: boolean;
    result?: {
      results?: Array<{
        id?: string;
        name?: string;
        title?: string;
        notes?: string;
        license_title?: string;
        metadata_modified?: string;
        organization?: { title?: string };
      }>;
    };
  };

  const datasets = Array.isArray(data?.result?.results) ? data.result.results : [];
  if (!data?.success || datasets.length === 0) {
    return {
      status: 'vazio',
      listings: [],
      message: `Nenhum conjunto público imobiliário localizado em ${catalog.name} para ${criteria.city}/${criteria.state}.`,
    };
  }

  const listings: RawMarketListing[] = datasets
    .filter((d) => Boolean(d?.title || d?.name))
    .map((d) => {
      const title = String(d.title || d.name || 'Conjunto de dados aberto').trim();
      const notes = String(d.notes || '').replace(/<[^>]+>/g, '').trim();
      const dataNature = classifyCatalogDatasetNature(title, notes);
      const slug = d.name || d.id || '';
      return {
        providerId: catalog.providerId,
        sourceName: `${catalog.name}${d.organization?.title ? ` · ${d.organization.title}` : ''}`,
        externalId: d.id || slug || undefined,
        listingUrl: slug ? `${catalog.portalBase}/${encodeURIComponent(slug)}` : catalog.portalBase,
        title: title.slice(0, 220),
        description: notes.slice(0, 600) || 'Conjunto de dados público descoberto em catálogo oficial aberto.',
        propertyCategory: criteria.propertyCategory,
        transactionType: 'referencia',
        dataNature,
        usageTerms: d.license_title || 'Licença pública do portal oficial (verificar termos na fonte).',
        confidenceLevel: 'informativa',
        limitations:
          'Referência de catálogo/base pública — NÃO é anúncio individual nem transação unitária pronta para regressão. Requer inspeção e extração do conjunto oficial.',
        city: criteria.city,
        state: criteria.state,
        publishedAt: d.metadata_modified ? d.metadata_modified.slice(0, 10) : undefined,
      };
    });

  return {
    status: listings.length > 0 ? 'sucesso' : 'vazio',
    listings,
    message: `${listings.length} fonte(s)/conjunto(s) público(s) descoberto(s) em ${catalog.name}.`,
  };
}

export function listMarketProviderStatuses(_city?: string, _state?: string): MarketProviderStatus[] {
  const firecrawlConfigured = Boolean(process.env.FIRECRAWL_API_KEY);
  const portalLimitations = firecrawlConfigured
    ? 'Preço anunciado, não transação; disponibilidade e metadados dependem da página pública e das regras do portal.'
    : 'Sem FIRECRAWL_API_KEY no servidor: a coleta tenta o acesso básico e usa HTTP direto como fallback; páginas que exigem renderização JavaScript podem não ser extraídas.';
  // A lista é nacional e não funciona como whitelist de municípios.
  // Adaptadores municipais específicos são acionados internamente apenas
  // quando a fonte corresponde ao município pesquisado; nunca bloqueiam a pesquisa.
  return [
    {
      providerId: 'ibge_localidades',
      name: 'IBGE Localidades',
      kind: 'estatistica_oficial',
      dataNature: 'estatistica_agregada',
      transactionType: 'misto',
      configured: true,
      coverageNote: 'Identificação territorial oficial para os municípios brasileiros.',
      requiresContract: false,
      envVarsRequired: [],
      limitations: 'Fornece identificação territorial; não fornece preços individuais de imóveis.',
      usageTerms: 'API pública oficial do IBGE.',
    },
    {
      providerId: 'dados_gov_br_ckan',
      name: 'Portal Brasileiro de Dados Abertos',
      kind: 'catalogo_descoberta',
      dataNature: 'outra_referencia',
      transactionType: 'misto',
      configured: true,
      coverageNote: 'Pesquisa nacional de conjuntos públicos conforme o município informado.',
      requiresContract: false,
      envVarsRequired: [],
      limitations: 'A disponibilidade depende dos dados efetivamente publicados pelos órgãos responsáveis.',
      usageTerms: 'Portal oficial do Governo Federal; verificar a licença de cada conjunto.',
    },
    {
      providerId: 'itbi_nacional_aberto',
      name: 'ITBI — descoberta e coleta em dados abertos',
      kind: 'dados_abertos_publicos',
      dataNature: 'transacao',
      transactionType: 'transacao',
      configured: true,
      coverageNote: 'Descoberta nacional de conjuntos públicos e extração de registros individualizados quando preço e área são identificáveis.',
      requiresContract: false,
      envVarsRequired: [],
      limitations: 'A publicação varia por município. Bases de valor venal ou base de cálculo não são tratadas como preço de transação; conferir dicionário e natureza dos campos na fonte original.',
      usageTerms: 'Licença e condições do conjunto de dados original devem ser conferidas antes do uso.',
    },
    {
      providerId: 'internet_anuncios',
      name: 'Pesquisa na internet — anúncios imobiliários públicos',
      kind: 'dados_abertos_publicos',
      dataNature: 'anuncio',
      transactionType: 'oferta',
      configured: true,
      coverageNote: 'Busca de páginas públicas de anúncios por município e tipologia, respeitando robots.txt e limites de acesso.',
      requiresContract: false,
      envVarsRequired: [],
      limitations: 'Preço anunciado não comprova transação. Páginas podem bloquear coleta ou não expor preço, área e imagens em formato estruturado.',
      usageTerms: 'Somente páginas acessíveis e permitidas pelas regras de acesso da fonte.',
    },
    {
      providerId: 'quintoandar',
      name: 'QuintoAndar',
      kind: 'portais_imobiliarios',
      dataNature: 'anuncio',
      transactionType: 'oferta',
      configured: true,
      coverageNote: 'Busca nacional de anúncios públicos por município, tipologia e características do imóvel.',
      requiresContract: false,
      envVarsRequired: [],
      limitations: portalLimitations,
      usageTerms: 'Atribuir a fonte e respeitar os termos de uso do portal. Imagens permanecem como referências externas.',
    },
    {
      providerId: 'chavesnamao',
      name: 'Chaves na Mão',
      kind: 'portais_imobiliarios',
      dataNature: 'anuncio',
      transactionType: 'oferta',
      configured: true,
      coverageNote: 'Busca nacional de anúncios públicos por município, tipologia e características do imóvel.',
      requiresContract: false,
      envVarsRequired: [],
      limitations: 'Preço anunciado, não transação; disponibilidade e metadados dependem da página pública e das regras do portal.',
      usageTerms: 'Atribuir a fonte e respeitar os termos de uso do portal. Imagens permanecem como referências externas.',
    },
    {
      providerId: 'imovelweb',
      name: 'Imovelweb',
      kind: 'portais_imobiliarios',
      dataNature: 'anuncio',
      transactionType: 'oferta',
      configured: true,
      coverageNote: 'Busca nacional de anúncios públicos por município, tipologia e características do imóvel.',
      requiresContract: false,
      envVarsRequired: [],
      limitations: 'Preço anunciado, não transação; disponibilidade e metadados dependem da página pública e das regras do portal.',
      usageTerms: 'Atribuir a fonte e respeitar os termos de uso do portal. Imagens permanecem como referências externas.',
    },
  ];
}

export interface ExecuteMarketSearchResult {
  searchId: string;
  executedAtIso: string;
  criteriaUsed: MarketSearchCriteria;
  adjustmentsApplied: string[];
  providersQueried: MarketProviderExecutionResult[];
  candidates: MarketListingCandidate[];
  counts: ReturnType<typeof summarizeCandidatesCounts>;
  warnings: string[];
  lifecycleStatus: MarketResearchLifecycleStatus;
  coverageNote: string;
  hasConfiguredCommercialProvider: boolean;
}

export async function executeMarketSearch(
  initialCriteria: MarketSearchCriteria,
): Promise<ExecuteMarketSearchResult> {
  const searchId = `msq_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  const executedAtIso = new Date().toISOString();
  const warnings: string[] = [];
  const adjustmentsApplied: string[] = [];
  const providersQueried: MarketProviderExecutionResult[] = [];
  const rawCollected: RawMarketListing[] = [];

  const radiusPlan = computeProgressiveRadiusPlan(
    initialCriteria.propertyCategory,
    initialCriteria.propertyType,
  );
  const startingCriteria: MarketSearchCriteria = {
    ...initialCriteria,
    radiusKm: initialCriteria.radiusKm || radiusPlan.initialKm,
  };

  // 1. Confirmação territorial nacional oficial via IBGE (aceita qualquer um dos 5.570 municípios)
  const tIbge = Date.now();
  try {
    const mun = await findIbgeMunicipality(startingCriteria.city, startingCriteria.state);
    if (mun) {
      providersQueried.push({
        providerId: 'ibge_localidades',
        name: 'IBGE Localidades (Território Oficial)',
        kind: 'estatistica_oficial',
        dataNature: 'estatistica_agregada',
        status: 'sucesso',
        returnedCount: 1,
        message: `Município validado oficialmente: ${mun.nome}/${mun.uf} (código IBGE ${mun.id}).`,
        elapsedMs: Date.now() - tIbge,
      });
    } else {
      providersQueried.push({
        providerId: 'ibge_localidades',
        name: 'IBGE Localidades (Território Oficial)',
        kind: 'estatistica_oficial',
        dataNature: 'estatistica_agregada',
        status: 'vazio',
        returnedCount: 0,
        message: `Não foi possível confirmar "${startingCriteria.city}/${startingCriteria.state}" na base IBGE neste momento.`,
        elapsedMs: Date.now() - tIbge,
      });
    }
  } catch (err) {
    providersQueried.push({
      providerId: 'ibge_localidades',
      name: 'IBGE Localidades (Território Oficial)',
      kind: 'estatistica_oficial',
      dataNature: 'estatistica_agregada',
      status: 'erro',
      returnedCount: 0,
      message: err instanceof Error ? `Falha IBGE: ${err.message}` : 'IBGE indisponível.',
      elapsedMs: Date.now() - tIbge,
    });
  }

  // 3. Descoberta dinâmica gratuita em catálogos públicos nacionais e municipais (CKAN package_search)
  const catalogsToQuery = PUBLIC_CKAN_CATALOGS;

  await Promise.all(
    catalogsToQuery.map(async (cat) => {
      const t0 = Date.now();
      try {
        const res = await queryCkanCatalogDiscovery(cat, startingCriteria);
        providersQueried.push({
          providerId: cat.providerId,
          name: cat.name,
          kind: 'catalogo_descoberta',
          dataNature: 'outra_referencia',
          status: res.status,
          returnedCount: res.listings.length,
          message: res.message,
          elapsedMs: Date.now() - t0,
        });
        rawCollected.push(...res.listings);
      } catch (err) {
        providersQueried.push({
          providerId: cat.providerId,
          name: cat.name,
          kind: 'catalogo_descoberta',
          dataNature: 'outra_referencia',
          status: 'erro',
          returnedCount: 0,
          message: err instanceof Error ? `Catálogo indisponível: ${err.message}` : 'Falha temporária no catálogo.',
          elapsedMs: Date.now() - t0,
        });
      }
    }),
  );

  let normalized = deduplicateCandidates(
    rawCollected.map((r) => normalizeAndScoreCandidate(r, startingCriteria, searchId, executedAtIso)),
  );
  let counts = summarizeCandidatesCounts(normalized);

  // 4. Coleta efetiva de anúncios e transações públicas. Estes conectores já eram
  // exibidos como configurados na interface, mas não estavam ligados ao motor principal.
  try {
    const publicEvidence = await collectNationalMarketEvidence(startingCriteria);
    rawCollected.push(...publicEvidence.listings);
    providersQueried.push(...publicEvidence.providers);
    warnings.push(...publicEvidence.warnings);
  } catch (err) {
    warnings.push(err instanceof Error ? `Falha na coleta de portais/ITBI: ${err.message.slice(0, 240)}` : 'Falha temporária na coleta de portais/ITBI.');
  }

  // Re-normaliza o conjunto completo após a coleta nacional, preservando a deduplicação
  // entre catálogo, ITBI, páginas públicas e portais imobiliários.
  normalized = deduplicateCandidates(
    rawCollected.map((r) => normalizeAndScoreCandidate(r, startingCriteria, searchId, executedAtIso)),
  );
  counts = summarizeCandidatesCounts(normalized);

  // A ampliação é apenas sugerida aqui; não é apresentada como executada sem uma nova coleta.
  if (startingCriteria.allowControlledRelaxation && counts.valid < startingCriteria.minSamples) {
    const steps = buildRelaxationSteps(startingCriteria);
    if (steps.length > 0) {
      adjustmentsApplied.push(
        `Próxima ampliação sugerida (${radiusPlan.rationale}): ${steps[0].adjustmentLabel}`,
      );
    }
  }

  const errorCount = providersQueried.filter((p) => p.status === 'erro').length;
  const successDataCount = providersQueried.filter(
    (p) => p.status === 'sucesso' && p.providerId !== 'ibge_localidades',
  ).length;
  const realComparableCount = normalized.filter(
    (c) => (c.dataNature === 'anuncio' || c.dataNature === 'transacao') && c.totalPrice && c.area,
  ).length;

  let lifecycleStatus: MarketResearchLifecycleStatus;
  if (errorCount > 0 && successDataCount === 0 && counts.found === 0) {
    lifecycleStatus = 'falha_temporaria';
  } else if (counts.found === 0) {
    lifecycleStatus = 'sem_referencias';
  } else if (errorCount > 0 || realComparableCount === 0) {
    lifecycleStatus = 'parcial';
  } else {
    lifecycleStatus = 'concluida';
  }

  const coverageNote =
    realComparableCount > 0
      ? `${realComparableCount} referência(s) transacional(is) individual(is) encontrada(s) e ${counts.found - realComparableCount} registro(s) de catálogo/base pública.`
      : counts.found > 0
        ? `Foram descobertas ${counts.found} referência(s) em catálogos públicos oficiais, porém nenhum anúncio/transação individual pronto para cálculo. Complemente manualmente ou importe CSV/TSV.`
        : `Município aceito nacionalmente (${startingCriteria.city}/${startingCriteria.state}), porém nenhuma fonte pública gratuita retornou registros utilizáveis neste momento.`;

  warnings.push(
    'Pesquisa executada exclusivamente em fontes públicas e gratuitas (zero APIs comerciais, zero scraping não autorizado e zero dados fictícios).',
  );
  if (realComparableCount === 0) {
    warnings.push(
      'Nenhuma transação/anúncio individual gratuito foi obtido automaticamente para este município. Registre amostras manuais ou importe CSV/TSV para fundamentar a avaliação.',
    );
  }

  normalized.sort((a, b) => {
    const natureRank = (n?: MarketListingCandidate['dataNature']) =>
      n === 'transacao' ? 0 : n === 'anuncio' ? 1 : n === 'estatistica_agregada' ? 2 : 3;
    const nDiff = natureRank(a.dataNature) - natureRank(b.dataNature);
    if (nDiff !== 0) return nDiff;
    return (b.comparabilityScore ?? 0) - (a.comparabilityScore ?? 0);
  });

  return {
    searchId,
    executedAtIso,
    criteriaUsed: startingCriteria,
    adjustmentsApplied,
    providersQueried,
    candidates: normalized,
    counts,
    warnings,
    lifecycleStatus,
    coverageNote,
    hasConfiguredCommercialProvider: false,
  };
}
