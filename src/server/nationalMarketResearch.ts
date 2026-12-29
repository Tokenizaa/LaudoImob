import { createHash } from 'node:crypto';
import type { MarketListingCandidate, MarketProviderStatus, MarketSearchCriteria } from '../types/domain.ts';
import {
  deduplicateCandidates,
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
  const candidates = deduplicateCandidates(base.candidates).map(attachMarketEvidenceSnapshot);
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
  return [
    ...listMarketProviderStatuses(city, state),
    {
      providerId: 'itbi_nacional_aberto',
      name: 'ITBI — descoberta e coleta de dados abertos',
      kind: 'dados_abertos_publicos',
      dataNature: 'transacao',
      transactionType: 'transacao',
      configured: true,
      coverageNote: 'Descoberta nacional de conjuntos públicos e extração de registros individualizados quando os arquivos oferecem preço de transação e área.',
      requiresContract: false,
      envVarsRequired: [],
      limitations: 'Não existe garantia de publicação uniforme por todos os municípios. Valores venais e bases de cálculo são excluídos como preço de venda.',
      usageTerms: 'Respeitar a licença e os termos de cada conjunto público.',
    },
    {
      providerId: 'internet_anuncios',
      name: 'Pesquisa na internet — ofertas imobiliárias',
      kind: 'dados_abertos_publicos',
      dataNature: 'anuncio',
      transactionType: 'oferta',
      configured: true,
      coverageNote: 'Descoberta de páginas públicas de anúncios e extração de metadados estruturados por CEP/região, município e tipologia.',
      requiresContract: false,
      envVarsRequired: [],
      limitations: 'Preço anunciado não equivale a preço transacionado. Somente páginas acessíveis e permitidas por robots.txt e condições de acesso são processadas.',
      usageTerms: 'Coleta limitada, sem autenticação, sem contornar bloqueios e respeitando robots.txt e termos de cada fonte.',
    },
    {
      providerId: 'quintoandar',
      name: 'QuintoAndar — anúncios imobiliários',
      kind: 'dados_abertos_publicos',
      dataNature: 'anuncio',
      transactionType: 'oferta',
      configured: true,
      coverageNote: 'Busca nacional por UF/cidade (venda e aluguel). Páginas individuais acessíveis com JSON-LD (preço, área, quartos, banheiros, endereço, coordenadas, comodidades) e galeria de imagens. Funcionou em São Paulo/SP, Salvador/BA e Curitiba/PR nos testes.',
      requiresContract: false,
      envVarsRequired: [],
      limitations: 'Preço anunciado, não preço efetivamente negociado. Sujeito a bloqueios pontuais e robots.txt do portal.',
      usageTerms: 'Respeitar os termos de uso e robots.txt do QuintoAndar. Sem autenticação, sem contornar bloqueios.',
    },
    {
      providerId: 'chavesnamao',
      name: 'Chaves na Mão — anúncios imobiliários',
      kind: 'dados_abertos_publicos',
      dataNature: 'anuncio',
      transactionType: 'oferta',
      configured: true,
      coverageNote: 'Busca nacional por UF/cidade (venda e aluguel). Páginas individuais com preço, área, quartos, banheiros, vagas, bairro e galeria de imagens (lazy loading). Funcionou em São Paulo/SP, Salvador/BA e Curitiba/PR nos testes.',
      requiresContract: false,
      envVarsRequired: [],
      limitations: 'Preço anunciado, não preço efetivamente negociado. Endereço pode ser aproximado. Sujeito a bloqueios pontuais.',
      usageTerms: 'Respeitar os termos de uso e robots.txt do Chaves na Mão. Sem autenticação, sem contornar bloqueios.',
    },
    {
      providerId: 'imovelweb',
      name: 'Imovelweb — anúncios imobiliários',
      kind: 'dados_abertos_publicos',
      dataNature: 'anuncio',
      transactionType: 'oferta',
      configured: true,
      coverageNote: 'Busca por UF/cidade acessível (venda e aluguel). Páginas individuais bloqueadas por Cloudflare; apenas a listagem de busca é coletada.',
      requiresContract: false,
      envVarsRequired: [],
      limitations: 'Páginas individuais bloqueadas por Cloudflare (verificação de bot). Campos extraídos da busca com confiança baixa. Não há galeria de imagens por anúncio acessível.',
      usageTerms: 'Respeitar os termos de uso e robots.txt do Imovelweb. Sem autenticação, sem contornar bloqueios.',
    },
    {
      providerId: 'zapimoveis',
      name: 'ZAP Imóveis — anúncios imobiliários',
      kind: 'dados_abertos_publicos',
      dataNature: 'anuncio',
      transactionType: 'oferta',
      configured: false,
      coverageNote: 'Portal com abrangência nacional (busca por UF/cidade identificada na homepage).',
      requiresContract: false,
      envVarsRequired: [],
      limitations: 'Acesso bloqueado por Cloudflare (403 Attention Required) nas páginas de busca e anúncio nos testes realizados. Sem autorização não há coleta; conector preparado para operar quando houver autorização/acesso.',
      usageTerms: 'Respeitar os termos de uso e robots.txt do ZAP Imóveis. Não contornar bloqueios.',
    },
    {
      providerId: 'vivareal',
      name: 'Viva Real — anúncios imobiliários',
      kind: 'dados_abertos_publicos',
      dataNature: 'anuncio',
      transactionType: 'oferta',
      configured: false,
      coverageNote: 'Portal com abrangência nacional (busca por UF/cidade identificada na homepage).',
      requiresContract: false,
      envVarsRequired: [],
      limitations: 'Acesso bloqueado por Cloudflare (403/404) nas páginas de busca e anúncio nos testes realizados. Sem autorização não há coleta; conector preparado para operar quando houver autorização/acesso.',
      usageTerms: 'Respeitar os termos de uso e robots.txt do Viva Real. Não contornar bloqueios.',
    },
  ];
}
