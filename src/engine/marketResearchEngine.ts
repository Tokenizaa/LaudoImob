import type {
  MarketAreaType,
  MarketImage,
  MarketFieldEvidence,
  MarketListingCandidate,
  MarketSample,
  MarketSearchCriteria,
  Property,
  ReferenceDataNature,
} from '../types/domain.ts';

export interface RawMarketListing {
  providerId: string;
  sourceName: string;
  externalId?: string;
  listingUrl?: string;
  title?: string;
  description?: string;
  propertyCategory?: 'urbano' | 'rural';
  propertyType?: string;
  transactionType: 'oferta' | 'transacao' | 'referencia';
  dataNature?: ReferenceDataNature;
  usageTerms?: string;
  confidenceLevel?: 'alta' | 'media' | 'baixa' | 'informativa';
  limitations?: string;
  totalPrice?: number;
  area?: number;
  areaType?: MarketAreaType;
  address?: string;
  neighborhood?: string;
  zipCode?: string;
  city?: string;
  state?: string;
  latitude?: number;
  longitude?: number;
  bedrooms?: number;
  bathrooms?: number;
  parkingSpaces?: number;
  ageYears?: number;
  standard?: string;
  conservation?: string;
  publishedAt?: string;
  isDemo?: boolean;
  images?: MarketImage[];
  fieldEvidence?: Record<string, MarketFieldEvidence>;
  amenities?: string[];
  // Campos expandidos para compatibilidade com adaptadores de portais
  postalCode?: string;
  garageSpaces?: number;
  floor?: string | number;
  furnished?: boolean;
  advertiserReference?: string;
  advertiserId?: string;
  condominiumFee?: number;
  propertyTax?: number;
  propertyTaxPeriod?: string;
  publishedAtOriginal?: string;
  street?: string;
  streetNumber?: string;
}

export interface SearchCriteriaBuildResult {
  criteria: MarketSearchCriteria;
  missingAttributes: string[];
}

export function normalizeText(value?: string): string {
  return (value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
    .replace(/\s+/g, ' ');
}

export type PropertyFamily = 'residencial' | 'comercial' | 'terreno' | 'industrial' | 'rural' | 'outro';

export function classifyPropertyFamily(category: 'urbano' | 'rural' | undefined, propertyType?: string): PropertyFamily {
  if (category === 'rural') return 'rural';
  const t = normalizeText(propertyType);
  if (/(fazenda|sitio|chacara|gleba rural|haras|pastagem|lavoura|rural)/.test(t)) return 'rural';
  if (/(terreno|lote|gleba|area urbana)/.test(t)) return 'terreno';
  if (/(galpao|industrial|armazem|fabrica|deposito)/.test(t)) return 'industrial';
  if (/(sala|loja|comercial|escritorio|conjunto|ponto|predio comercial|hotel|pousada)/.test(t)) return 'comercial';
  if (/(apartamento|apto|casa|residencial|sobrado|cobertura|kitnet|studio|flat|duplex|triplex|condominio)/.test(t)) {
    return 'residencial';
  }
  return 'outro';
}

/** Garante que nunca se misturem imóveis residenciais, comerciais, terrenos, industriais ou rurais. */
export function isCompatiblePropertyCategory(
  subjectCategory: 'urbano' | 'rural',
  subjectType: string,
  candidateCategory?: 'urbano' | 'rural',
  candidateType?: string,
): { compatible: boolean; reason?: string } {
  const sFam = classifyPropertyFamily(subjectCategory, subjectType);
  const cFam = classifyPropertyFamily(candidateCategory ?? subjectCategory, candidateType);

  if (sFam === 'rural' && cFam !== 'rural') {
    return { compatible: false, reason: `Incompatível: avaliando rural e candidato "${candidateType || 'urbano'}".` };
  }
  if (sFam !== 'rural' && cFam === 'rural') {
    return { compatible: false, reason: 'Incompatível: avaliando urbano e candidato rural.' };
  }
  if (sFam !== 'outro' && cFam !== 'outro' && sFam !== cFam) {
    return {
      compatible: false,
      reason: `Incompatível: família ${sFam} (${subjectType}) não deve ser misturada com ${cFam} (${candidateType || 'não informado'}).`,
    };
  }
  return { compatible: true };
}

export function buildSearchCriteriaFromProperty(
  property?: Property,
  overrides?: Partial<MarketSearchCriteria>,
): SearchCriteriaBuildResult {
  const missingAttributes: string[] = [];
  const targetArea = property?.privateArea || property?.usefulArea || property?.builtArea || property?.landArea;

  if (!property?.city) missingAttributes.push('Município');
  if (!property?.state) missingAttributes.push('UF');
  if (!property?.neighborhood) missingAttributes.push('Bairro');
  if (typeof property?.latitude !== 'number' || typeof property?.longitude !== 'number') {
    missingAttributes.push('Coordenadas geográficas');
  }
  if (!targetArea || targetArea <= 0) missingAttributes.push('Área de referência');

  const computedMinArea =
    typeof targetArea === 'number' && targetArea > 0 ? Math.max(10, Math.round(targetArea * 0.75)) : undefined;
  const computedMaxArea =
    typeof targetArea === 'number' && targetArea > 0 ? Math.round(targetArea * 1.25) : undefined;

  const base: MarketSearchCriteria = {
    propertyCategory: property?.category ?? 'urbano',
    propertyType: property?.propertyType || 'Apartamento',
    city: property?.city || '',
    state: (property?.state || '').toUpperCase(),
    neighborhood: property?.neighborhood || undefined,
    latitude: property?.latitude,
    longitude: property?.longitude,
    radiusKm: property?.category === 'rural' ? 25 : 2,
    targetArea: targetArea && targetArea > 0 ? targetArea : undefined,
    minArea: computedMinArea,
    maxArea: computedMaxArea,
    bedrooms: property?.bedrooms,
    bathrooms: property?.bathrooms,
    parkingSpaces: property?.parkingSpaces,
    constructiveStandard: property?.constructiveStandard,
    maxAgeMonths: 12,
    minSamples: 6,
    transactionFilter: 'todos',
    allowControlledRelaxation: true,
  };

  return {
    criteria: {
      ...base,
      ...overrides,
      state: (overrides?.state ?? base.state).toUpperCase(),
      radiusKm: Math.max(0.5, Math.min(200, Number(overrides?.radiusKm ?? base.radiusKm) || base.radiusKm)),
      minSamples: Math.max(3, Math.min(50, Math.round(Number(overrides?.minSamples ?? base.minSamples) || 6))),
    },
    missingAttributes,
  };
}

export function haversineDistanceKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Number((R * c).toFixed(2));
}

const TRACKING_PARAMS = new Set([
  'utm_source',
  'utm_medium',
  'utm_campaign',
  'utm_term',
  'utm_content',
  'fbclid',
  'gclid',
  'ref',
  'source',
]);

/** Aceita exclusivamente URLs http/https e remove parâmetros de rastreamento. */
export function canonicalizeUrl(rawUrl?: string): string | undefined {
  if (!rawUrl || typeof rawUrl !== 'string') return undefined;
  const trimmed = rawUrl.trim();
  if (!trimmed) return undefined;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return undefined;
    }
    for (const key of Array.from(parsed.searchParams.keys())) {
      if (TRACKING_PARAMS.has(key.toLowerCase())) {
        parsed.searchParams.delete(key);
      }
    }
    parsed.hash = '';
    const pathname = parsed.pathname.replace(/\/+$/, '') || '/';
    const sorted = new URLSearchParams(
      Array.from(parsed.searchParams.entries()).sort(([a], [b]) => a.localeCompare(b)),
    );
    const qs = sorted.toString();
    return `${parsed.protocol}//${parsed.host.toLowerCase()}${pathname}${qs ? `?${qs}` : ''}`;
  } catch {
    return undefined;
  }
}

export function computeSafeId(seed: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < seed.length; i++) {
    const c = seed.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= c + i;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `mc_${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(6, '0')}`;
}

export function normalizeAndScoreCandidate(
  raw: RawMarketListing,
  criteria: MarketSearchCriteria,
  searchId: string,
  collectedAtIso: string,
): MarketListingCandidate {
  const issues: string[] = [];
  const canonicalUrl = canonicalizeUrl(raw.listingUrl);
  const safeUrl = canonicalUrl; // only http/https

  const totalPrice =
    typeof raw.totalPrice === 'number' && Number.isFinite(raw.totalPrice) && raw.totalPrice > 0
      ? raw.totalPrice
      : undefined;
  const area =
    typeof raw.area === 'number' && Number.isFinite(raw.area) && raw.area > 0 ? raw.area : undefined;

  const dataNature: ReferenceDataNature =
    raw.dataNature ?? (raw.transactionType === 'transacao' ? 'transacao' : raw.transactionType === 'referencia' ? 'outra_referencia' : 'anuncio');
  const isIndividualComparable = dataNature === 'anuncio' || dataNature === 'transacao';

  if (isIndividualComparable) {
    if (!totalPrice) issues.push('Preço ausente ou inválido (≤ 0)');
    if (!area) issues.push('Área ausente ou inválida (≤ 0)');
    if (!raw.areaType || raw.areaType === 'nao_identificada') issues.push('Tipo de área não identificado — confirmar se é privativa, útil, construída, terreno ou total.');
  }
  if (raw.listingUrl && !canonicalUrl) issues.push('URL original rejeitada por esquema inválido');
  if (!raw.listingUrl && dataNature === 'anuncio') issues.push('Anúncio sem link de origem verificável');

  const unitPrice = totalPrice && area ? Number((totalPrice / area).toFixed(2)) : undefined;

  // Check implausible unit prices (extreme garbage guard without hiding real luxury markets)
  if (unitPrice !== undefined) {
    if (criteria.propertyCategory === 'urbano' && (unitPrice < 200 || unitPrice > 250_000)) {
      issues.push(`Valor unitário atípico (R$ ${unitPrice.toFixed(2)}/m²) — verificar unidade/área`);
    }
  }

  let distanceKm: number | undefined;
  if (
    typeof criteria.latitude === 'number' &&
    typeof criteria.longitude === 'number' &&
    typeof raw.latitude === 'number' &&
    typeof raw.longitude === 'number'
  ) {
    distanceKm = haversineDistanceKm(criteria.latitude, criteria.longitude, raw.latitude, raw.longitude);
  }

  const compat = isIndividualComparable
    ? isCompatiblePropertyCategory(
        criteria.propertyCategory,
        criteria.propertyType,
        raw.propertyCategory,
        raw.propertyType,
      )
    : { compatible: true };
  if (!compat.compatible) {
    issues.push(compat.reason || 'Categoria incompatível');
  }

  // Comparability score (0..100)
  let score = 0;
  if (!isIndividualComparable) {
    score = dataNature === 'estatistica_agregada' ? 40 : 30;
  } else {
    if (compat.compatible) score += 30;

    if (criteria.targetArea && area) {
      const ratioDiff = Math.abs(area - criteria.targetArea) / criteria.targetArea;
      if (ratioDiff <= 0.15) score += 25;
      else if (ratioDiff <= 0.3) score += 18;
      else if (ratioDiff <= 0.5) score += 10;
      else score += 3;
    } else if (area) {
      score += 10;
    }

    if (distanceKm !== undefined) {
      if (distanceKm <= 0.8) score += 25;
      else if (distanceKm <= criteria.radiusKm) score += 18;
      else if (distanceKm <= criteria.radiusKm * 2) score += 8;
    } else if (
      criteria.neighborhood &&
      raw.neighborhood &&
      normalizeText(criteria.neighborhood) === normalizeText(raw.neighborhood)
    ) {
      score += 20;
    } else if (criteria.city && raw.city && normalizeText(criteria.city) === normalizeText(raw.city)) {
      score += 10;
    }

    if (criteria.bedrooms && raw.bedrooms) {
      if (raw.bedrooms === criteria.bedrooms) score += 10;
      else if (Math.abs(raw.bedrooms - criteria.bedrooms) === 1) score += 5;
    }
    if (criteria.parkingSpaces && raw.parkingSpaces) {
      if (raw.parkingSpaces === criteria.parkingSpaces) score += 5;
      else if (Math.abs(raw.parkingSpaces - criteria.parkingSpaces) === 1) score += 2;
    }
    if (raw.publishedAt) {
      const pubMs = Date.parse(raw.publishedAt);
      if (Number.isFinite(pubMs)) {
        const ageMonths = (Date.now() - pubMs) / (30.4375 * 86_400_000);
        if (ageMonths <= 6) score += 5;
        else if (ageMonths <= 12) score += 3;
      }
    }
  }

  score = Math.max(0, Math.min(100, score));

  const evidenceConflicts = Object.entries(raw.fieldEvidence || {})
    .filter(([, evidence]) => evidence.status === 'conflict')
    .map(([field]) => field);
  for (const field of evidenceConflicts) issues.push(`Conflito de proveniência no campo "${field}" entre resultado de busca e página individual.`);

  const isIncompatible = isIndividualComparable && !compat.compatible;
  const isIncomplete = !isIndividualComparable || !totalPrice || !area || !raw.areaType || raw.areaType === 'nao_identificada' || evidenceConflicts.length > 0;
  const reviewStatus: MarketListingCandidate['reviewStatus'] = isIncompatible
    ? 'descartado'
    : isIncomplete
      ? 'incompleto'
      : 'pendente';

  const idSeed = `${searchId}|${raw.providerId}|${dataNature}|${raw.externalId || ''}|${canonicalUrl || ''}|${raw.address || ''}|${area || 0}|${totalPrice || 0}`;

  return {
    id: computeSafeId(idSeed),
    searchId,
    providerId: raw.providerId,
    sourceName: raw.sourceName,
    externalId: raw.externalId,
    canonicalUrl,
    listingUrl: safeUrl,
    title: raw.title,
    description: raw.description,
    propertyCategory: raw.propertyCategory ?? criteria.propertyCategory,
    propertyType: raw.propertyType,
    transactionType: raw.transactionType,
    dataNature,
    usageTerms: raw.usageTerms,
    confidenceLevel:
      raw.confidenceLevel ??
      (isIndividualComparable ? (totalPrice && area ? 'media' : 'baixa') : 'informativa'),
    limitations: raw.limitations,
    totalPrice,
    area,
    areaType: raw.areaType,
    unitPrice,
    address: raw.address || [raw.street, raw.streetNumber].filter(Boolean).join(', ') || undefined,
    street: raw.street,
    streetNumber: raw.streetNumber,
    postalCode: raw.postalCode || raw.zipCode,
    garageSpaces: raw.garageSpaces,
    floor: raw.floor,
    furnished: raw.furnished,
    advertiserReference: raw.advertiserReference,
    advertiserId: raw.advertiserId,
    condominiumFee: raw.condominiumFee,
    propertyTax: raw.propertyTax,
    propertyTaxPeriod: raw.propertyTaxPeriod,
    publishedAtOriginal: raw.publishedAtOriginal,
    amenities: raw.amenities,
    neighborhood: raw.neighborhood,
    city: raw.city,
    state: raw.state,
    latitude: raw.latitude,
    longitude: raw.longitude,
    distanceKm,
    bedrooms: raw.bedrooms,
    bathrooms: raw.bathrooms,
    parkingSpaces: raw.parkingSpaces,
    ageYears: raw.ageYears,
    standard: raw.standard,
    conservation: raw.conservation,
    publishedAt: raw.publishedAt,
    collectedAt: collectedAtIso,
    images: raw.images,
    fieldEvidence: raw.fieldEvidence,
    comparabilityScore: score,
    validationIssues: issues,
    reviewStatus,
    exclusionReason: isIncompatible ? compat.reason : undefined,
    isDemo: raw.isDemo,
  };
}

/**
 * Deduplica candidatos por:
 * 1. Mesmo provedor + externalId
 * 2. Mesma URL canônica
 * 3. Mesmos atributos compostos (município + bairro + tipo + área ±3% + preço ±2% + dormitórios)
 *
 * IMPORTANTE: imóveis distintos com preços semelhantes NÃO são descartados!
 */
export function deduplicateCandidates(candidates: MarketListingCandidate[]): MarketListingCandidate[] {
  const seenExternal = new Map<string, string>();
  const seenUrl = new Map<string, string>();
  const seenComposite: Array<{ groupId: string; c: MarketListingCandidate }> = [];

  const result: MarketListingCandidate[] = [];

  for (const cand of candidates) {
    let dupOfGroup: string | undefined;
    let dupReason: string | undefined;

    if (cand.externalId) {
      const extKey = `${cand.providerId}:${normalizeText(cand.externalId)}`;
      const existing = seenExternal.get(extKey);
      if (existing) {
        dupOfGroup = existing;
        dupReason = `Duplicata por identificador externo (${cand.externalId}).`;
      } else {
        seenExternal.set(extKey, cand.id);
      }
    }

    if (!dupOfGroup && cand.canonicalUrl) {
      const existing = seenUrl.get(cand.canonicalUrl);
      if (existing) {
        dupOfGroup = existing;
        dupReason = 'Duplicata por URL canônica idêntica.';
      } else {
        seenUrl.set(cand.canonicalUrl, cand.id);
      }
    }

    if (!dupOfGroup && cand.area && cand.totalPrice) {
      const candArea = cand.area;
      const candPrice = cand.totalPrice;
      const match = seenComposite.find(({ c }) => {
        if (!c.area || !c.totalPrice) return false;
        const sameCity = normalizeText(c.city) === normalizeText(cand.city);
        const sameNeigh =
          Boolean(c.neighborhood && cand.neighborhood) &&
          normalizeText(c.neighborhood) === normalizeText(cand.neighborhood);
        const sameAddress =
          Boolean(c.address && cand.address) &&
          normalizeText(c.address) === normalizeText(cand.address);
        const sameType = normalizeText(c.propertyType) === normalizeText(cand.propertyType);
        const sameBeds =
          c.bedrooms === undefined || cand.bedrooms === undefined || c.bedrooms === cand.bedrooms;
        const areaDiff = Math.abs(c.area - candArea) / Math.max(c.area, candArea);
        const priceDiff = Math.abs(c.totalPrice - candPrice) / Math.max(c.totalPrice, candPrice);
        // Exige coincidência geográfica (bairro ou endereço) + tipologia + dormitórios + área ±3% + preço ±2%
        return sameCity && (sameNeigh || sameAddress) && sameType && sameBeds && areaDiff <= 0.03 && priceDiff <= 0.02;
      });
      if (match) {
        dupOfGroup = match.groupId;
        dupReason = 'Duplicata provável por atributos compostos (endereço/bairro, tipo, área ±3% e preço ±2%).';
      } else {
        seenComposite.push({ groupId: cand.id, c: cand });
      }
    }

    if (dupOfGroup) {
      result.push({
        ...cand,
        duplicateGroupId: dupOfGroup,
        isDuplicate: true,
        reviewStatus: cand.reviewStatus === 'descartado' ? 'descartado' : 'duplicado',
        exclusionReason: cand.exclusionReason || dupReason,
        validationIssues: [...(cand.validationIssues ?? []), dupReason || 'Possível duplicata'],
      });
    } else {
      result.push({
        ...cand,
        duplicateGroupId: cand.id,
        isDuplicate: false,
      });
    }
  }

  return result;
}

export function buildRelaxationSteps(base: MarketSearchCriteria): Array<{
  criteria: MarketSearchCriteria;
  adjustmentLabel: string;
}> {
  if (!base.allowControlledRelaxation) return [];
  const steps: Array<{ criteria: MarketSearchCriteria; adjustmentLabel: string }> = [];

  const nextRadius1 = base.propertyCategory === 'rural' ? Math.max(base.radiusKm, 50) : Math.max(base.radiusKm, 5);
  if (nextRadius1 > base.radiusKm) {
    steps.push({
      criteria: { ...base, radiusKm: nextRadius1 },
      adjustmentLabel: `Raio ampliado de ${base.radiusKm} km para ${nextRadius1} km (mantendo categoria e tipologia compatíveis).`,
    });
  }

  const target = base.targetArea;
  const nextRadius2 = base.propertyCategory === 'rural' ? Math.max(nextRadius1, 80) : Math.max(nextRadius1, 10);
  if (target && target > 0) {
    steps.push({
      criteria: {
        ...base,
        radiusKm: nextRadius2,
        minArea: Math.max(10, Math.round(target * 0.6)),
        maxArea: Math.round(target * 1.4),
        maxAgeMonths: Math.max(base.maxAgeMonths ?? 12, 24),
      },
      adjustmentLabel: `Raio ampliado para ${nextRadius2} km, faixa de área flexibilizada para ±40% e janela temporal para 24 meses.`,
    });
  }

  return steps;
}

export function summarizeCandidatesCounts(
  candidates: MarketListingCandidate[],
): {
  found: number;
  valid: number;
  duplicated: number;
  incomplete: number;
  incompatible: number;
  discarded: number;
  incorporated: number;
} {
  let valid = 0;
  let duplicated = 0;
  let incomplete = 0;
  let incompatible = 0;
  let discarded = 0;
  let incorporated = 0;

  for (const c of candidates) {
    if (c.reviewStatus === 'incorporado') incorporated++;
    else if (c.reviewStatus === 'duplicado') duplicated++;
    else if (c.reviewStatus === 'incompleto') incomplete++;
    else if (c.reviewStatus === 'descartado') {
      discarded++;
      if (c.validationIssues?.some((i) => i.startsWith('Incompatível:'))) {
        incompatible++;
      }
    } else if (c.reviewStatus === 'pendente') valid++;
  }

  return {
    found: candidates.length,
    valid,
    duplicated,
    incomplete,
    incompatible,
    discarded,
    incorporated,
  };
}

export function candidateToMarketSampleInput(
  candidate: MarketListingCandidate,
  sampleCode: string,
  offerAdjustment?: { factorOffer: number; justification: string },
): Omit<MarketSample, 'id' | 'createdBy' | 'createdAt' | 'updatedAt'> {
  if (candidate.transactionType === 'referencia') {
    throw new Error('Referência de catálogo não representa oferta ou transação imobiliária individual.');
  }
  if (
    candidate.dataNature === 'estatistica_agregada' ||
    candidate.dataNature === 'cadastro_imobiliario' ||
    candidate.dataNature === 'outra_referencia'
  ) {
    throw new Error(
      'Referências agregadas ou cadastrais não devem ser incorporadas diretamente como amostra individual de mercado.',
    );
  }
  if (!candidate.totalPrice || !candidate.area || candidate.totalPrice <= 0 || candidate.area <= 0) {
    throw new Error('Candidato sem preço ou área válidos não pode ser incorporado como amostra.');
  }
  if (!candidate.areaType || candidate.areaType === 'nao_identificada') {
    throw new Error('Confirme o tipo de área da referência antes de incorporá-la à amostra de mercado.');
  }
  const fieldConflicts = Object.entries(candidate.fieldEvidence || {}).filter(([, evidence]) => evidence.status === 'conflict');
  if (fieldConflicts.length) {
    throw new Error(`Resolva os conflitos de proveniência antes da incorporação: ${fieldConflicts.map(([field]) => field).join(', ')}.`);
  }
  const safeUrl = canonicalizeUrl(candidate.listingUrl);
  const collectedDate = (candidate.collectedAt || new Date().toISOString()).slice(0, 10);
  const transactionType: 'oferta' | 'transacao' = candidate.transactionType === 'transacao' ? 'transacao' : 'oferta';
  if (transactionType === 'oferta' && (!offerAdjustment || !Number.isFinite(offerAdjustment.factorOffer) || offerAdjustment.factorOffer <= 0 || !offerAdjustment.justification.trim())) {
    throw new Error('Informe um fator de oferta positivo e a justificativa técnica para cada anúncio antes de incorporá-lo.');
  }
  if (transactionType === 'transacao' && offerAdjustment && Math.abs(offerAdjustment.factorOffer - 1) > 1e-9) {
    throw new Error('Transações realizadas não podem receber fator de oferta diferente de 1,00.');
  }

  return {
    code: sampleCode.slice(0, 40),
    source: candidate.sourceName,
    collectionDate: collectedDate,
    address: candidate.address,
    latitude: candidate.latitude,
    longitude: candidate.longitude,
    transactionType,
    totalPrice: candidate.totalPrice,
    area: candidate.area,
    areaType: candidate.areaType,
    unitPrice: candidate.unitPrice ?? candidate.totalPrice / candidate.area,
    standard: candidate.standard,
    conservation: candidate.conservation,
    locationIndex: undefined,
    ageYears: candidate.ageYears,
    factorOffer: transactionType === 'transacao' ? 1.0 : offerAdjustment!.factorOffer,
    factorOfferJustification: transactionType === 'transacao' ? undefined : offerAdjustment!.justification.trim(),
    factorLocation: 1.0,
    factorConservation: 1.0,
    factorArea: 1.0,
    notes: candidate.title ? candidate.title.slice(0, 750) : undefined,
    excluded: false,
    isDemo: candidate.isDemo,
    externalId: candidate.externalId,
    listingUrl: safeUrl,
    publishedAt: candidate.publishedAt,
    collectedAt: candidate.collectedAt,
    snapshotSha256: candidate.snapshotSha256,
    sourceCandidateId: candidate.id,
    images: candidate.images ?? [],
    // Preserve the exact immutable snapshot whose SHA-256 is stored on the candidate.
    // Keep the immutable source payload byte-for-byte aligned with its persisted SHA-256.
    sourceSnapshot: candidate.sourceSnapshot ?? {
      candidateId: candidate.id,
      searchId: candidate.searchId,
      providerId: candidate.providerId,
      sourceName: candidate.sourceName,
      externalId: candidate.externalId,
      listingUrl: candidate.listingUrl,
      canonicalUrl: candidate.canonicalUrl,
      title: candidate.title,
      description: candidate.description,
      dataNature: candidate.dataNature,
      transactionType: candidate.transactionType,
      totalPrice: candidate.totalPrice,
      area: candidate.area,
      areaType: candidate.areaType,
      address: candidate.address,
      neighborhood: candidate.neighborhood,
      city: candidate.city,
      state: candidate.state,
      publishedAt: candidate.publishedAt,
      collectedAt: candidate.collectedAt,
      images: candidate.images ?? [],
      fieldEvidence: candidate.fieldEvidence ?? {},
      validationIssues: candidate.validationIssues ?? [],
      snapshotSha256: candidate.snapshotSha256,
    },
    searchId: candidate.searchId,
    providerId: candidate.providerId,
    propertyCategory: candidate.propertyCategory,
    propertyType: candidate.propertyType,
    neighborhood: candidate.neighborhood,
    city: candidate.city,
    state: candidate.state,
    bedrooms: candidate.bedrooms,
    bathrooms: candidate.bathrooms,
    parkingSpaces: candidate.parkingSpaces,
    distanceKm: candidate.distanceKm,
    comparabilityScore: candidate.comparabilityScore,
  };
}


/** Reuses a previously persisted candidate identity and its human review decision across research runs. */
export function reconcilePersistedResearchCandidate(
  candidate: MarketListingCandidate,
  existing?: Pick<MarketListingCandidate, 'id' | 'reviewStatus' | 'exclusionReason' | 'incorporatedSampleId'>,
): MarketListingCandidate {
  if (!existing) return candidate;
  return {
    ...candidate,
    id: existing.id,
    reviewStatus: existing.reviewStatus,
    exclusionReason: existing.reviewStatus === 'descartado'
      ? existing.exclusionReason || candidate.exclusionReason
      : candidate.exclusionReason,
    incorporatedSampleId: existing.incorporatedSampleId || candidate.incorporatedSampleId,
  };
}
