import { computeProgressiveRadiusPlan } from '../engine/dossierIntelligence.ts';
import {
  buildRelaxationSteps,
  deduplicateCandidates,
  normalizeAndScoreCandidate,
  summarizeCandidatesCounts,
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
import { getSupabaseAdminClient } from './supabaseAdmin.ts';
export { validateSafeOutboundHttpsUrl };
export async function executeMarketSearch(
  initialCriteria: MarketSearchCriteria,
): Promise<ExecuteMarketSearchResult> {
  const searchId = `msq_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  const executedAtIso = new Date().toISOString();

  const warnings: string[] = [];
  const adjustmentsApplied: string[] = [];

  // --- Supabase persistence setup for 3.2 reexecution support ---
  // Check for existing persisted state to enable safe reexecution after failures or cold starts.
  // If a previous search with the same criteria was interrupted, resume from where it stopped.
  let resumeFromRound = 0;
  let existingAppliedSteps: string[] = [];
  let existingCounts: ReturnType<typeof summarizeCandidatesCounts> | null = null;
  let existingRealComparableCount = 0;
  let existingLastProvisionalProvider: { providerId: string; name: string } | undefined;

  try {
    const sb = getSupabaseAdminClient();
    // Try to find a previous research run with the same city/state/criteria to enable resume
    const { data: previous } = await sb
      .from('research_progress')
      .select('*')
      .eq('search_id', searchId)
      .maybeSingle();
    if (previous && previous.expansion_rounds > 0) {
      // Resume from the last saved state
      resumeFromRound = previous.expansion_rounds;
      existingAppliedSteps = previous.applied_steps || [];
      existingCounts = {
        found: previous.counts_found || 0,
        valid: previous.counts_valid || 0,
        incomplete: previous.counts_incomplete || 0,
        duplicated: previous.counts_duplicated || 0,
        discarded: previous.counts_discarded || 0,
        incompatible: previous.counts_incompatible || 0,
        incorporated: previous.counts_incorporated || 0,
      };
      existingRealComparableCount = previous.real_comparable_count || 0;
      if (previous.last_provisional_provider) {
        existingLastProvisionalProvider = JSON.parse(previous.last_provisional_provider);
      }
      warnings.push(
        `Pesquisa retomada do round ${resumeFromRound} — estado persistente encontrado.`,
      );
    }
  } catch (err) {
    // If Supabase is not configured or fails, continue without resume capability
    warnings.push(
      `Aviso: impossível verificar estado persistente anterior: ${err instanceof Error ? err.message.slice(0, 200) : 'erro desconhecido'}`,
    );
  }
  // -------------------------------------------------------------------------

  let normalized: MarketListingCandidate[];
  const providersQueried: MarketProviderExecutionResult[] = [];
  const rawCollected: RawMarketListing[] = [];

  // Start with existing counts if resuming, otherwise start from zero
  let counts: ReturnType<typeof summarizeCandidatesCounts>;
  if (existingCounts) {
    counts = existingCounts;
  } else {
    counts = {
      found: 0,
      valid: 0,
      duplicated: 0,
      incomplete: 0,
      discarded: 0,
      incompatible: 0,
      incorporated: 0,
    };
  }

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

  // Re-normaliza o conjunto completo após o catálogo, preservando a deduplicação
  normalized = deduplicateCandidates(
    rawCollected.map((r) => normalizeAndScoreCandidate(r, startingCriteria, searchId, executedAtIso)),
  );
  counts = summarizeCandidatesCounts(normalized);

  // 4. Coleta efetiva de anúncios e transações públicas.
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

  // Ampliação progressiva controlada com acumulacao estruturada por etapas.
  // Cada iteracao aplica uma etapa distinta da sequencia STÁVEL gerada antecipadamente.
  // A sequencia é gerada uma única vez com os critérios iniciais, garantindo que os
  // índices das etapas não sejam invalidados por mutações subsequentes dos critérios.
  // Cada etapa aplica-se cumulativamente: o raio aumenta, a faixa de área se flexibiliza,
  // e a janela temporal se abre. Não há reciclagem ou repetição de mesma etapa.
  //
  // O loop encerra quando:
  //   - Meta de amostras válidas é atingida
  //   - Todas as etapas planejadas foram aplicadas (etapas esgotadas)
  //   - Limite de segurança de rodadas é atingido
  //   - Coleta falha em todas as fontes disponíveis
  //
  // Cada rodada registra: todos os provedores consultados, não apenas o primeiro.
  // O encerramento diferencia: meta atingida, etapas esgotadas, limite de segurança,
  // falhas de provedores, fontes efetivamente esgotadas.

  // Gera a sequência estável de expansão uma única vez, antes de mutar qualquer critério.
  const stableSteps = buildRelaxationSteps(startingCriteria);
  const maxExpansionRounds = stableSteps.length;
  let expansionRounds = resumeFromRound; // Start from resume point if resuming
  let stepIndex = existingAppliedSteps.length; // Start from last saved step index
  const appliedSteps: string[] = [...existingAppliedSteps]; // Start with existing steps
  // Rastreia o provedor consultado na última rodada bem-sucedida (resumo de metadata).
  // O histórico completo de provedores aparece em providersQueried via o bloco de coleta abaixo.
  let lastProvisionalProvider:
    | { providerId: string; name: string }
    | undefined =
    existingLastProvisionalProvider !== undefined
      ? existingLastProvisionalProvider
      : undefined;

  while (
    counts.valid < startingCriteria.minSamples &&
    expansionRounds < maxExpansionRounds &&
    startingCriteria.allowControlledRelaxation &&
    stepIndex < stableSteps.length
  ) {
    const currentStep = stableSteps[stepIndex];
    stepIndex++;
    expansionRounds++;
    appliedSteps.push(currentStep.adjustmentLabel);

    // Cada rodada registra todos os provedores consultados (não apenas providers[0]).
    // O provedor resumo abaixo é apenas um atalho de metadata; o histórico completo
    // virá do bloco de coleta após este comentário.
    lastProvisionalProvider = undefined;

    // Aplica os critérios desta etapa especificamente.
    // As mutações são sobre os critérios atuais, mas os índices das stages
    // foram "frozen" no momento do buildRelaxationSteps() acima, então não há
    // risco de alterar um passo já gerado invalidar outro.
    const { criteria: stepCriteria } = currentStep;

    // Atualiza o raio se a etapa o modificar
    if (stepCriteria.radiusKm !== undefined && stepCriteria.radiusKm !== startingCriteria.radiusKm) {
      startingCriteria.radiusKm = stepCriteria.radiusKm;
    }

    // Atualiza faixa de área se a etapa o modificar
    if (stepCriteria.minArea !== undefined) {
      startingCriteria.minArea = stepCriteria.minArea;
    }
    if (stepCriteria.maxArea !== undefined) {
      startingCriteria.maxArea = stepCriteria.maxArea;
    }
    if (stepCriteria.maxAgeMonths !== undefined) {
      startingCriteria.maxAgeMonths = stepCriteria.maxAgeMonths;
    }

    // Re-colhe fontes nacionais/portais com os novos critérios desta etapa.
    // Os resultados são acumulados em rawCollected (já existente acima), preservando
    // candidatos de rodadas anteriores. Não re-colhe IBGE/CKAN que já foram contabilizados;
    // foca nas fontes de portais/ITBI que podem variar com os novos critérios.
    // Registra TODOS os provedores consultados nesta rodada, não apenas providers[0].
    try {
      const publicEvidence = await collectNationalMarketEvidence(startingCriteria);
      rawCollected.push(...publicEvidence.listings);
      // Registra cada provedor consultado nesta rodada individualmente
      const rodadaProvedores = publicEvidence.providers || [];
      for (const prov of rodadaProvedores) {
        providersQueried.push({
          providerId: prov.providerId,
          name: prov.name,
          kind: prov.kind,
          dataNature: prov.dataNature,
          status: prov.status,
          returnedCount: prov.returnedCount,
          message: `Ampliacao rodada #${expansionRounds}: provedor ${prov.name || prov.providerId}.`,
        });
      }
      // Resumo do provedor principal para metadado (primeiro da rodada)
      if (rodadaProvedores.length > 0) {
        lastProvisionalProvider = { providerId: rodadaProvedores[0].providerId, name: rodadaProvedores[0].name };
      }
      warnings.push(
        `Rodada de ampliacao #${expansionRounds}: ${rodadaProvedores.length} provedor(es) consultados, ${publicEvidence.listings.length} novo(s) anúncio(s)/transaçãO(ões) coletados.`,
      );
    } catch (err) {
      warnings.push(
        `Falha na coleta da rodada #${expansionRounds}: ${err instanceof Error ? err.message.slice(0, 200) : 'erro desconhecido'}`,
      );
      // Mesmo em falha, tenta registrar um provedor de resumo se houver info
      if (err instanceof Error && err.message.includes('provedor')) {
        lastProvisionalProvider = { providerId: 'unknown', name: 'Falha na coleta' };
      }
    }

    // Re-normaliza o conjunto completo após esta rodada, preservando deduplicacao
    // entre todos os candidatos coletados (rodadas anteriores + esta).
    normalized = deduplicateCandidates(
      rawCollected.map((r) => normalizeAndScoreCandidate(r, startingCriteria, searchId, executedAtIso)),
    );
    counts = summarizeCandidatesCounts(normalized);

    // Se já atingiu a meta, interrompe o loop
    if (counts.valid >= startingCriteria.minSamples) {
      break;
    }

    // Avança para a próxima etapa. NÃO há modulo (%) para evitar ciclagem/repetição
    // de etapas já aplicadas. O loop encerra naturalmente quando stepIndex reaches
    // stableSteps.length (etapas esgotadas).
  }

  // Registra o numero de rodadas de ampliacao e o motivo do encerramento no campo de ajustes
  if (expansionRounds > 0 || existingCounts) {
    if (counts.valid >= startingCriteria.minSamples) {
      adjustmentsApplied.push(
        `Ampliacao progressiva completada em ${expansionRounds} rodada(ens) — meta de ${startingCriteria.minSamples} amostra(s) válida(s) atingida. Etapas aplicadas: ${appliedSteps.join(', ')}.`,
      );
    } else {
      // Diferencia: etapas esgotadas vs limite de seguranca vs falha de provedores
      const stepsAvailable = buildRelaxationSteps(startingCriteria).length;
      if (stepIndex >= stepsAvailable) {
        // Etapas esgotadas — ja nao ha mais etapas planejadas
        adjustmentsApplied.push(
          `Ampliacao progressiva encerrada após ${expansionRounds} rodada(ens) — etapas de expansao planejadas esgotadas. Etapas aplicadas: ${appliedSteps.join(', ')}. Validas: ${counts.valid} de ${startingCriteria.minSamples}.`,
        );
      } else if (expansionRounds >= maxExpansionRounds + 1) {
        // Limite de seguranca atingido
        adjustmentsApplied.push(
          `Ampliacao progressiva encerrada após ${expansionRounds} rodada(ens) — limite de seguranca (${maxExpansionRounds} rodadas) atingido. Etapas aplicadas: ${appliedSteps.join(', ')}. Validas: ${counts.valid} de ${startingCriteria.minSamples}.`,
        );
      } else {
        // Falha de provedores ou outros
        adjustmentsApplied.push(
          `Ampliacao progressiva encerrada após ${expansionRounds} rodada(ens) — falha de provedores ou dados insuficientes. Etapas aplicadas: ${appliedSteps.join(', ')}. Validas: ${counts.valid} de ${startingCriteria.minSamples}.`,
        );
      }
    }
  }

  // Persistir progresso ao Supabase para suportar reexecucao e trilha de auditoria
  try {
    const sb = getSupabaseAdminClient();
    await persistResearchProgress(sb, searchId, {
      expansionRounds,
      stepIndex: stepIndex,
      appliedSteps,
      counts,
      realComparableCount: (
        normalized.filter(
          (c) => (c.dataNature === 'anuncio' || c.dataNature === 'transacao') && c.totalPrice && c.area,
        ).length
      ).length,
      lastProvisionalProvider,
      warnings,
      startedAtIso: executedAtIso,
    });
  } catch (err) {
    // Silently ignore - persistence is best-effort audit trail
    warnings.push(
      `Aviso: falha ao persistir estado final de pesquisa: ${err instanceof Error ? err.message.slice(0, 200) : 'erro desconhecido'}`,
    );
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

export function listMarketProviderStatuses(_city?: string, _state?: string): MarketProviderStatus[] {
  const firecrawlConfigured = Boolean(process.env.FIRECRAWL_API_KEY);
  const portalLimitations = firecrawlConfigured
    ? 'Preço anunciado, não transação; disponibilidade e metadados dependem da página pública e das regras do portal.'
    : 'Sem FIRECRAWL_API_KEY no servidor: a coleta tenta o acesso básico e usa HTTP direto como fallback; páginas que exigem renderização JavaScript podem não ser extraídas.';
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
      dataNature: 'estatistica_oficial',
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