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
import {
  getDadosGovDataset,
  isDadosGovApiConfigured,
  listDadosGovDatasets,
} from './dadosGovApi.ts';
export { validateSafeOutboundHttpsUrl } from './marketResearchSafety.ts';

const DEFAULT_TIMEOUT_MS = 9_000;
const USER_AGENT = 'BaseTecnica/1.0 (pesquisa-publica-gratuita)';

/** Catálogo nacional genérico para descoberta de conjuntos públicos. */
const PUBLIC_CKAN_CATALOGS = [
  {
    providerId: 'dados_gov_br_ckan',
    name: 'Portal Brasileiro de Dados Abertos',
    portalBase: 'https://dados.gov.br/dados/api/publico/conjuntos-dados',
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
  // O contrato atual do Portal não é CKAN package_search: usa nomeConjuntoDados e pagina.
  // Consultamos termos separados para ampliar a descoberta sem inventar filtros não documentados.
  const searchTerms = ['ITBI', 'IPTU', 'valor venal', criteria.city].filter(Boolean);
  const searchResults = await Promise.all(
    searchTerms.map((query) => listDadosGovDatasets({ query, page: 1, openDataOnly: true })),
  );
  const unique = new Map<string, (typeof searchResults)[number][number]>();
  for (const results of searchResults) {
    for (const item of results) {
      const id = typeof item.id === 'string' ? item.id.trim() : '';
      if (id && !unique.has(id)) unique.set(id, item);
    }
  }

  const discovered = [...unique.values()].slice(0, 10);
  if (discovered.length === 0) {
    return {
      status: 'vazio',
      listings: [],
      message: `Nenhum conjunto aberto localizado em ${catalog.name} para os termos imobiliários de ${criteria.city}/${criteria.state}.`,
    };
  }

  const details = await Promise.allSettled(
    discovered.map((item) => getDadosGovDataset(String(item.id))),
  );
  const listings: RawMarketListing[] = [];
  details.forEach((detailResult, index) => {
    if (detailResult.status !== 'fulfilled') return;
    const item = discovered[index];
    const detail = detailResult.value;
    const title = String(detail.titulo || item.title || item.nome || 'Conjunto de dados aberto').trim();
    const notes = String(detail.descricao || '').replace(/<[^>]+>/g, '').trim();
    const dataNature = classifyCatalogDatasetNature(title, notes);
    const resources = Array.isArray(detail.recursos) ? detail.recursos : [];
    const resourceSummary = resources.slice(0, 8).map((resource) => {
      const name = String(resource.titulo || resource.title || resource.nomeArquivo || 'Recurso');
      const format = String(resource.formato || resource.format || 'formato não informado');
      const link = String(resource.link || resource.url || '');
      return [name, format, link].filter(Boolean).join(' · ');
    }).join('\n');
    const description = [
      notes,
      resourceSummary ? `Recursos catalogados:\n${resourceSummary}` : '',
    ].filter(Boolean).join('\n\n');

    listings.push({
      providerId: catalog.providerId,
      sourceName: `${catalog.name}${detail.organizacao || item.nomeOrganizacao ? ` · ${detail.organizacao || item.nomeOrganizacao}` : ''}`,
      externalId: String(detail.id || item.id),
      listingUrl: `${catalog.portalBase}/${encodeURIComponent(String(detail.id || item.id))}`,
      title: title.slice(0, 220),
      description: (description || 'Conjunto de dados público descoberto no catálogo oficial.').slice(0, 1800),
      propertyCategory: criteria.propertyCategory,
      transactionType: 'referencia',
      dataNature,
      usageTerms: String(detail.licenca || 'Licença não informada nos metadados; verificar as condições do conjunto original.'),
      confidenceLevel: 'informativa',
      limitations: 'Registro de catálogo e metadados, não é anúncio individual nem transação unitária pronta para regressão. Os recursos precisam ser inspecionados, baixados e validados antes de qualquer uso no cálculo.',
      city: criteria.city,
      state: criteria.state,
      publishedAt: String(item.ultimaAlteracaoMetadados || detail.dataUltimaAtualizacaoMetadados || '').slice(0, 10) || undefined,
    });
  });

  return {
    status: listings.length > 0 ? 'sucesso' : 'vazio',
    listings,
    message: `${listings.length} conjunto(s) oficial(is) detalhado(s) em ${catalog.name}; ${discovered.length} resultado(s) de catálogo selecionado(s). Metadados não são tratados como amostras de mercado.`,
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
      coverageNote: 'Validação de códigos e nomes municipais pela API oficial; não fornece preços individuais de imóveis.',
      accessStatus: 'public_api',
      reuseStatus: 'dataset_license_review',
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
      configured: isDadosGovApiConfigured(),
      coverageNote: 'Consulta à API REST oficial somente quando a chave exigida estiver configurada; metadados não equivalem a registros individualizados.',
      accessStatus: isDadosGovApiConfigured() ? 'authenticated_api' : 'credentials_required',
      reuseStatus: 'dataset_license_review',
      requiresContract: false,
      envVarsRequired: ['DADOS_GOV_API_KEY'],
      limitations: 'A API exige chave de perfil Consumidor ou Gestor. A descoberta retorna metadados e recursos; arquivos e dados precisam ser inspecionados separadamente. Não fornece preços imobiliários individuais por padrão.',
      usageTerms: 'Portal oficial do Governo Federal; verificar a licença de cada conjunto e de cada recurso.',
    },
    {
      providerId: 'itbi_nacional_aberto',
      name: 'ITBI — descoberta e coleta em dados abertos',
      kind: 'dados_abertos_publicos',
      dataNature: 'transacao',
      transactionType: 'transacao',
      configured: true,
      coverageNote: 'Coleta parcial por conjuntos municipais encontrados; exige inspeção do dicionário, do recurso e da licença antes de classificar uma linha como transação.',
      accessStatus: 'partial',
      reuseStatus: 'dataset_license_review',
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
      coverageNote: 'Descoberta genérica de páginas públicas; cobertura e permissão variam por domínio e precisam ser aprovadas individualmente.',
      accessStatus: 'partial',
      reuseStatus: 'source_terms_review',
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
      coverageNote: 'Páginas individuais públicas foram observadas em verificações pontuais; isso não demonstra cobertura nacional nem autorização de reutilização.',
      accessStatus: 'public_page_observed',
      reuseStatus: 'source_terms_review',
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
      coverageNote: 'Endpoint público de busca observado; a resposta não identifica necessariamente o tipo de área e não comprova cobertura nacional uniforme.',
      accessStatus: 'public_endpoint_observed',
      reuseStatus: 'source_terms_review',
      requiresContract: false,
      envVarsRequired: [],
      limitations: 'Preço anunciado, não transação; campos ausentes permanecem ausentes. A licença e os termos de reutilização ainda precisam ser verificados.',
      usageTerms: 'Atribuir a fonte e respeitar os termos de uso do portal. Imagens permanecem como referências externas.',
    },
    {
      providerId: 'imovelweb',
      name: 'Imovelweb',
      kind: 'portais_imobiliarios',
      dataNature: 'anuncio',
      transactionType: 'oferta',
      configured: false,
      coverageNote: 'A listagem pública pode ser descoberta, mas a coleta de páginas individuais deve permanecer bloqueada quando exigir mecanismo anti-bot.',
      accessStatus: 'blocked_without_bypass',
      reuseStatus: 'source_terms_review',
      requiresContract: false,
      envVarsRequired: [],
      limitations: 'Não usar proxy stealth nem contornar Cloudflare. Só reativar após demonstrar acesso básico permitido e revisar os termos de reutilização.',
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
      ? `${realComparableCount} anúncio(s) ou transação(ões) individual(is) com preço e área encontrados; ${counts.found - realComparableCount} registro(s) de catálogo/base pública.`
      : counts.found > 0
        ? `Foram descobertas ${counts.found} referência(s) em catálogos públicos oficiais, porém nenhum anúncio/transação individual pronto para cálculo. Complemente manualmente ou importe CSV/TSV.`
        : `Município aceito nacionalmente (${startingCriteria.city}/${startingCriteria.state}), porém nenhuma fonte pública gratuita retornou registros utilizáveis neste momento.`;

  warnings.push(
    'A pesquisa consultou somente endpoints e páginas públicas acessíveis. A permissão de reutilização e a licença de cada fonte/recurso permanecem sujeitas à verificação registrada no catálogo de fontes.',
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
