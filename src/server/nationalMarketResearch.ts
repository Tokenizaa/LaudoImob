import { createHash } from 'node:crypto';
import type { MarketListingCandidate, MarketProviderStatus, MarketSearchCriteria } from '../types/domain.ts';
import {
  normalizeAndScoreCandidate,
  summarizeCandidatesCounts,
} from '../engine/marketResearchEngine.ts';
import { executeMarketSearch, listMarketProviderStatuses } from './marketResearch.ts';

function canonicalSnapshotValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonicalSnapshotValue);
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .filter(([, entry]) => entry !== undefined)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([key, entry]) => [key, canonicalSnapshotValue(entry)]),
    );
  }
  return value;
}

function attachNormalizedSnapshotHash(candidate: MarketListingCandidate): MarketListingCandidate {
  const snapshot = { ...candidate };
  delete snapshot.snapshotSha256;
  const canonical = JSON.stringify(canonicalSnapshotValue(snapshot));
  const snapshotSha256 = createHash('sha256').update(canonical).digest('hex');
  return { ...candidate, snapshotSha256 };
}

/**
 * Produces an auditable evidence snapshot from the single collection pass executed
 * by executeMarketSearch. Raw HTML is deliberately not retained: source terms and
 * copyright conditions vary. We retain the structured fields extracted from the
 * public page, its canonical source URL, collection timestamp and content hash.
 */
export function attachMarketEvidenceSnapshot(candidate: MarketListingCandidate): MarketListingCandidate {
  const sourceSnapshot = canonicalSnapshotValue({
    schemaVersion: 'laudoimob.market-evidence/1.0.0',
    source: {
      providerId: candidate.providerId,
      sourceName: candidate.sourceName,
      externalId: candidate.externalId,
      canonicalUrl: candidate.canonicalUrl,
      listingUrl: candidate.listingUrl,
      usageTerms: candidate.usageTerms,
    },
    classification: {
      dataNature: candidate.dataNature,
      transactionType: candidate.transactionType,
      propertyCategory: candidate.propertyCategory,
      propertyType: candidate.propertyType,
      areaType: candidate.areaType,
    },
    extracted: {
      title: candidate.title,
      description: candidate.description,
      totalPrice: candidate.totalPrice,
      area: candidate.area,
      address: candidate.address,
      neighborhood: candidate.neighborhood,
      city: candidate.city,
      state: candidate.state,
      latitude: candidate.latitude,
      longitude: candidate.longitude,
      bedrooms: candidate.bedrooms,
      bathrooms: candidate.bathrooms,
      parkingSpaces: candidate.parkingSpaces,
      ageYears: candidate.ageYears,
      standard: candidate.standard,
      conservation: candidate.conservation,
      publishedAt: candidate.publishedAt,
      images: candidate.images ?? [],
      fieldEvidence: candidate.fieldEvidence ?? {},
    },
    collection: {
      collectedAt: candidate.collectedAt,
      searchId: candidate.searchId,
    },
    quality: {
      confidenceLevel: candidate.confidenceLevel,
      limitations: candidate.limitations,
      validationIssues: candidate.validationIssues ?? [],
      reviewStatus: candidate.reviewStatus,
      isDuplicate: candidate.isDuplicate ?? false,
      duplicateGroupId: candidate.duplicateGroupId,
    },
  }) as Record<string, unknown>;
  const snapshotSha256 = createHash('sha256').update(JSON.stringify(sourceSnapshot)).digest('hex');
  return { ...candidate, sourceSnapshot, snapshotSha256 };
}

export async function executeNationalMarketSearch(criteria: MarketSearchCriteria) {
  // executeMarketSearch already performs the complete IBGE + CKAN + public listing/ITBI
  // orchestration. Calling collectNationalMarketEvidence again here caused every
  // source to be queried twice and could create inconsistent candidate sets.
  const base = await executeMarketSearch(criteria);
  const candidates = base.candidates.map(attachMarketEvidenceSnapshot);
  const counts = summarizeCandidatesCounts(candidates);
  const catalogCount = candidates.filter(
    candidate => candidate.transactionType === 'referencia' || candidate.dataNature === 'outra_referencia',
  ).length;
  const transactionCount = candidates.filter(
    candidate => candidate.dataNature === 'transacao' && candidate.totalPrice && candidate.area,
  ).length;
  const listingCount = candidates.filter(
    candidate => candidate.dataNature === 'anuncio' && candidate.totalPrice && candidate.area,
  ).length;
  const typedAreaCount = candidates.filter(
    candidate => (candidate.dataNature === 'anuncio' || candidate.dataNature === 'transacao') &&
      candidate.totalPrice && candidate.area && candidate.areaType && candidate.areaType !== 'nao_identificada',
  ).length;
  const evidenceProviders = base.providersQueried.filter(
    provider => provider.providerId !== 'ibge_localidades' && provider.kind !== 'catalogo_descoberta',
  );
  const errors = evidenceProviders.filter(provider => provider.status === 'erro').length;
  const hasIndividualEvidence = transactionCount + listingCount > 0;
  const lifecycleStatus = !hasIndividualEvidence && evidenceProviders.length > 0 && errors === evidenceProviders.length
    ? 'falha_temporaria'
    : !hasIndividualEvidence
      ? 'sem_referencias'
      : errors > 0
        ? 'parcial'
        : 'concluida';

  const warnings = [...base.warnings];
  warnings.push(
    'Preço anunciado permanece classificado como oferta; somente registros com evidência compatível são classificados como transação. A classificação não substitui a conferência do dicionário e da fonte original.',
  );
  if (transactionCount === 0) {
    warnings.push('Nenhuma transação individual com preço e área foi extraída nesta execução; bases cadastrais, valor venal e estatísticas agregadas não foram promovidos a transações.');
  }
  if (listingCount === 0) {
    warnings.push('Nenhum anúncio individual com preço e área foi extraído nesta execução.');
  }
  if (typedAreaCount < transactionCount + listingCount) {
    warnings.push(`${transactionCount + listingCount - typedAreaCount} candidato(s) têm preço e metragem, mas não informam claramente o tipo de área; permanecem incompletos até confirmação profissional.`);
  }

  const coverageNote = [
    `${transactionCount} transação(ões) individual(is)`,
    `${listingCount} anúncio(s) com preço e área`,
    `${typedAreaCount} candidato(s) com tipo de área identificado`,
    `${catalogCount} referência(s) de catálogo/contexto (não incorporáveis como comparáveis individuais)`,
  ].join('; ') + '. A cobertura depende dos dados publicados, da estrutura das páginas e dos termos de acesso de cada fonte.';

  return {
    ...base,
    candidates,
    counts,
    warnings: Array.from(new Set(warnings)),
    lifecycleStatus,
    coverageNote,
    hasConfiguredCommercialProvider: false,
  };
}

export function listNationalMarketProviderStatuses(city?: string, state?: string): MarketProviderStatus[] {
  // The canonical provider catalog already contains national connectors. Duplicating
  // these entries here caused the UI/chat to display each source more than once.
  return listMarketProviderStatuses(city, state);
}
