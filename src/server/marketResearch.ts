import { computeProgressiveRadiusPlan } from '../engine/dossierIntelligence.ts';
import {
  buildRelaxationSteps,
  deduplicateCandidates,
  normalizeAndScoreCandidate,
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
import { isDadosGovApiConfigured } from './dadosGovApi.ts';
import { discoverDadosGovDatasets } from './dadosGovCatalog.ts';
import { persistKnownItbiDictionaries } from './itbiDictionaryAdapters.ts';
export { validateSafeOutboundHttpsUrl } from './marketResearchSafety.ts';

async function queryCkanCatalogDiscovery(
  criteria: MarketSearchCriteria,
): Promise<{ status: MarketProviderExecutionResult['status']; count: number; message: string; warnings: string[] }> {
  const result = await discoverDadosGovDatasets([
    'ITBI',
    criteria.city,
  ]);
  const dictionaryCatalog = await persistKnownItbiDictionaries();
  const count = result.datasets.length;
  const failures = result.providers.filter((provider) => provider.status === 'erro').length;
  const status: MarketProviderExecutionResult['status'] =
    count > 0 ? 'sucesso' : failures === result.providers.length ? 'erro' : 'vazio';
  const warnings = [...result.warnings];
  if (!dictionaryCatalog.available) warnings.push('Dicionários municipais ITBI identificados, mas não persistidos: Supabase service role indisponível.');
  if (dictionaryCatalog.error) warnings.push('Falha ao persistir dicionários ITBI: ' + dictionaryCatalog.error.slice(0, 180));
  return {
    status,
    count,
    message: `${result.datasets.length} dataset(s) descoberto(s) via REST/CKAN, ${result.persisted.resources} recurso(s) de catálogo persistidos e ${dictionaryCatalog.dictionaries} dicionário(s) municipal(is) versionado(s). Metadados/dicionários não são candidatos nem amostras.`,
    warnings,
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
      kind: 'dados_abertos_publicos',
      dataNature: 'outra_referencia',
      transactionType: 'misto',
      configured: true,
      coverageNote: 'Referência territorial oficial para validar código, nome e hierarquia político-administrativa do município; não fornece preços individuais nem estatísticas de mercado.',
      accessStatus: 'public_api',
      reuseStatus: 'dataset_license_review',
      requiresContract: false,
      envVarsRequired: [],
      limitations: 'Fornece identificação territorial; não fornece preços individuais de imóveis.',
      usageTerms: 'API pública oficial do IBGE.',
    },
    {
      providerId: 'ibge_sidra_agregados',
      name: 'IBGE/SIDRA — estatísticas oficiais agregadas',
      kind: 'estatistica_oficial',
      dataNature: 'estatistica_agregada',
      transactionType: 'misto',
      configured: true,
      coverageNote: 'Indicadores agregados por período e geografia para contextualização; não são observações de imóveis individuais.',
      accessStatus: 'public_api',
      reuseStatus: 'dataset_license_review',
      requiresContract: false,
      envVarsRequired: [],
      limitations: 'Cada tabela, variável, unidade, período e nível geográfico deve ser identificado. Nenhum resultado SIDRA pode ser promovido a candidato ou amostra individual.',
      usageTerms: 'API pública oficial do IBGE; manter período, variável, unidade, agregado e geografia associados a cada observação.',
    },
    {
      providerId: 'dados_gov_br_ckan',
      name: 'Portal Brasileiro de Dados Abertos',
      kind: 'catalogo_descoberta',
      dataNature: 'outra_referencia',
      transactionType: 'misto',
      configured: true,
      coverageNote: 'Catálogo consultado por API REST autenticada quando a chave está configurada e por endpoint CKAN público; datasets e recursos são armazenados separadamente de observações imobiliárias.',
      accessStatus: isDadosGovApiConfigured() ? 'authenticated_api' : 'partial',
      reuseStatus: 'dataset_license_review',
      requiresContract: false,
      envVarsRequired: [],
      limitations: 'A API REST exige DADOS_GOV_API_KEY (perfil Consumidor ou Gestor); CKAN público é consultado separadamente. Descoberta de metadados não equivale à leitura do recurso, e dataset/resource nunca é comparável individual.',
      usageTerms: 'Portal oficial do Governo Federal; verificar licença e termos de cada conjunto e recurso antes de baixar ou reutilizar conteúdo.',
    },
    {
      providerId: 'itbi_nacional_aberto',
      name: 'ITBI — datasets e dicionários municipais (contextual)',
      kind: 'dados_abertos_publicos',
      dataNature: 'outra_referencia',
      transactionType: 'misto',
      configured: false,
      coverageNote: 'Datasets e recursos são descobertos no catálogo, mas nenhuma extração individual é habilitada sem dicionário versionado aprovado e semântica compatível de preço e área integral.',
      accessStatus: 'partial',
      reuseStatus: 'dataset_license_review',
      requiresContract: false,
      envVarsRequired: [],
      limitations: 'Bases municipais variam. Valor venal/base de cálculo não é preço declarado; área proporcionalmente adquirida ou agregada entre unidades não comprova área integral. Adaptadores existentes permanecem em modo contextual, sem promoção a comparáveis.',
      usageTerms: 'Verificar licença, dicionário e termos do recurso municipal antes de qualquer download ou reutilização.',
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
        kind: 'dados_abertos_publicos',
        dataNature: 'outra_referencia',
        status: 'sucesso',
        returnedCount: 1,
        message: `Referência territorial validada oficialmente: ${mun.nome}/${mun.uf} (código IBGE ${mun.id}).`,
        elapsedMs: Date.now() - tIbge,
      });
    } else {
      providersQueried.push({
        providerId: 'ibge_localidades',
        name: 'IBGE Localidades (Território Oficial)',
        kind: 'dados_abertos_publicos',
        dataNature: 'outra_referencia',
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
      kind: 'dados_abertos_publicos',
      dataNature: 'outra_referencia',
      status: 'erro',
      returnedCount: 0,
      message: err instanceof Error ? `Falha IBGE Localidades: ${err.message}` : 'IBGE indisponível.',
      elapsedMs: Date.now() - tIbge,
    });
  }

  // 3. Catálogo Dados.gov unificado: dataset/resource permanecem em seu próprio domínio.
  // Metadados de catálogo jamais entram na lista de candidatos individuais.
  const catalogStarted = Date.now();
  try {
    const catalog = await queryCkanCatalogDiscovery(startingCriteria);
    providersQueried.push({
      providerId: 'dados_gov_br_ckan',
      name: 'Portal Brasileiro de Dados Abertos (REST + CKAN)',
      kind: 'catalogo_descoberta',
      dataNature: 'outra_referencia',
      status: catalog.status,
      returnedCount: catalog.count,
      message: catalog.message,
      elapsedMs: Date.now() - catalogStarted,
    });
    warnings.push(...catalog.warnings);
  } catch (err) {
    providersQueried.push({
      providerId: 'dados_gov_br_ckan',
      name: 'Portal Brasileiro de Dados Abertos (REST + CKAN)',
      kind: 'catalogo_descoberta',
      dataNature: 'outra_referencia',
      status: 'erro',
      returnedCount: 0,
      message: err instanceof Error ? `Catálogo indisponível: ${err.message.slice(0, 220)}` : 'Falha temporária no catálogo.',
      elapsedMs: Date.now() - catalogStarted,
    });
  }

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

  // Ampliação progressiva controlada com acumulação de resultados.
  // Repete coleta com raio alargado até alcançar minSamples ou esgotar etapas.
  // Cada rodada acumula candidatos (rawCollected), que são normalizados e
  // deduplicados conjuntamente no final. Não há aprovação automática de amostras.
  let expansionRounds = 0;
  const maxExpansionRounds = 5; // limite determinístico contra loops infinitos

  while (
    counts.valid < startingCriteria.minSamples &&
    expansionRounds < maxExpansionRounds &&
    startingCriteria.allowControlledRelaxation
  ) {
    const steps = buildRelaxationSteps(startingCriteria);
    if (steps.length === 0) {
      // Nenhuma etapa disponível; registra esgotamento e interrompe
      warnings.push(
        'Ampliação controlada esgotada: nenhuma etapa adicional planejada para este contexto de pesquisa.',
      );
      break;
    }

    const firstStep = steps[0];
    expansionRounds++;

    // Aplica apenas o ajuste de raio (primeira etapa da sequência planejada)
    // conforme definido por computeProgressiveRadiusPlan.
    if (firstStep.adjustmentLabel.includes('Raio ampliado')) {
      const currentRadius = startingCriteria.radiusKm ?? 0;
      const nextRadius =
        startingCriteria.propertyCategory === 'rural'
          ? Math.max(currentRadius, 50)
          : Math.max(currentRadius, 5);
      startingCriteria.radiusKm = nextRadius;
    } else if (
      firstStep.adjustmentLabel.includes('Raio ampliado para') &&
      firstStep.adjustmentLabel.includes('faixa de área')
    ) {
      // Segunda etapa: faixa de área flexibilizada + janela temporal
      const target = startingCriteria.targetArea;
      if (target && target > 0) {
        startingCriteria.radiusKm = Math.max(
          startingCriteria.radiusKm ?? 0,
          startingCriteria.propertyCategory === 'rural' ? 80 : 10,
        );
        startingCriteria.minArea = Math.max(10, Math.round(target * 0.6));
        startingCriteria.maxArea = Math.round(target * 1.4);
        startingCriteria.maxAgeMonths = Math.max(
          startingCriteria.maxAgeMonths ?? 12,
          24,
        );
      }
    } else if (firstStep.adjustmentLabel.includes('janela temporal')) {
      // Terceira etapa: janela temporal ampliada
      startingCriteria.maxAgeMonths = Math.max(
        startingCriteria.maxAgeMonths ?? 12,
        24,
      );
    }

    // Re-colhe fontes nacionais/portais com o novo raio/critérios.
    // Os resultados são acumulados em rawCollected (já existente acima), preservando
    // candidatos de rodadas anteriores. Não re-colhe IBGE/CKAN que já foram
    // contabilizados; foca nas fontes de portais/ITBI que podem variar com o raio.
    try {
      const publicEvidence = await collectNationalMarketEvidence(startingCriteria);
      rawCollected.push(...publicEvidence.listings);
      // providersQueried já inclui resultados anteriores; evita re-contar idênticos.
      warnings.push(
        `Rodada de ampliação #${expansionRounds}: ${publicEvidence.providers.length} provedor(es) consultados, ${publicEvidence.listings.length} novo(s) anúncio(s)/transaçãO(ões) coletados.`,
      );
    } catch (err) {
      warnings.push(
        `Falha na coleta da rodada #${expansionRounds}: ${err instanceof Error ? err.message.slice(0, 200) : 'erro desconhecido'}`,
      );
    }

    // Re-normaliza o conjunto completo após esta rodada, preservando deduplicação
    // entre todos os candidatos coletados (rodadas anteriores + esta).
    normalized = deduplicateCandidates(
      rawCollected.map((r) => normalizeAndScoreCandidate(r, startingCriteria, searchId, executedAtIso)),
    );
    counts = summarizeCandidatesCounts(normalized);

    // Se já atingiu a meta, interrompe o loop
    if (counts.valid >= startingCriteria.minSamples) {
      break;
    }
  }

  // Registra o número de rodadas de ampliação no campo de ajustes, se aplicável
  if (expansionRounds > 0) {
    if (counts.valid >= startingCriteria.minSamples) {
      adjustmentsApplied.push(
        `Ampliação progressiva completada em ${expansionRounds} rodada(ens) — meta de ${startingCriteria.minSamples} amostra(s) válida(s) atingida.`,
      );
    } else {
      adjustmentsApplied.push(
        `Ampliação progressiva encerrada após ${expansionRounds} rodada(ens) — fontes esgotadas ou limite máximo atingido. Validas: ${counts.valid} de ${startingCriteria.minSamples}.`,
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
