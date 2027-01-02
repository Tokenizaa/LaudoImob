import {
  classifyPropertyFamily,
  normalizeText,
  type PropertyFamily,
} from './marketResearchEngine.ts';
import { fingerprintCalculationInput } from './calculationCore.ts';
import type {
  CalculationRecord,
  JobModality,
  DossierSectionStatus,
  DossierSectionSummary,
  MarketListingCandidate,
  MarketResearchLifecycleStatus,
  MarketSample,
  Property,
  PropertyDocument,
  PropertyEvidence,
  PropertyResearchRun,
  TechnicalJob,
  TechnicalReport,
} from '../types/domain.ts';

export interface AdaptiveFieldSpec {
  family: PropertyFamily;
  showLandArea: boolean;
  showBuiltArea: boolean;
  showPrivateArea: boolean;
  showUsefulArea: boolean;
  showRuralAreaHa: boolean;
  showBedrooms: boolean;
  showBathrooms: boolean;
  showParkingSpaces: boolean;
  showFloors: boolean;
  showConstructiveStandard: boolean;
  showConservationState: boolean;
  showApparentAge: boolean;
  showTopography: boolean;
  showInfrastructure: boolean;
  suggestedTypes: string[];
}

export function getAdaptiveFieldsForType(
  category: 'urbano' | 'rural',
  propertyType?: string,
): AdaptiveFieldSpec {
  const family = classifyPropertyFamily(category, propertyType);
  if (family === 'rural') {
    return {
      family,
      showLandArea: true,
      showBuiltArea: true,
      showPrivateArea: false,
      showUsefulArea: false,
      showRuralAreaHa: true,
      showBedrooms: false,
      showBathrooms: false,
      showParkingSpaces: false,
      showFloors: false,
      showConstructiveStandard: false,
      showConservationState: true,
      showApparentAge: true,
      showTopography: true,
      showInfrastructure: true,
      suggestedTypes: ['Fazenda', 'Sítio', 'Chácara', 'Gleba rural', 'Haras'],
    };
  }
  if (family === 'terreno') {
    return {
      family,
      showLandArea: true,
      showBuiltArea: false,
      showPrivateArea: false,
      showUsefulArea: false,
      showRuralAreaHa: false,
      showBedrooms: false,
      showBathrooms: false,
      showParkingSpaces: false,
      showFloors: false,
      showConstructiveStandard: false,
      showConservationState: false,
      showApparentAge: false,
      showTopography: true,
      showInfrastructure: true,
      suggestedTypes: ['Terreno urbano', 'Lote', 'Gleba urbana'],
    };
  }
  if (family === 'industrial') {
    return {
      family,
      showLandArea: true,
      showBuiltArea: true,
      showPrivateArea: false,
      showUsefulArea: true,
      showRuralAreaHa: false,
      showBedrooms: false,
      showBathrooms: true,
      showParkingSpaces: true,
      showFloors: true,
      showConstructiveStandard: true,
      showConservationState: true,
      showApparentAge: true,
      showTopography: true,
      showInfrastructure: true,
      suggestedTypes: ['Galpão industrial', 'Armazém', 'Depósito', 'Fábrica'],
    };
  }
  if (family === 'comercial') {
    return {
      family,
      showLandArea: true,
      showBuiltArea: true,
      showPrivateArea: true,
      showUsefulArea: true,
      showRuralAreaHa: false,
      showBedrooms: false,
      showBathrooms: true,
      showParkingSpaces: true,
      showFloors: true,
      showConstructiveStandard: true,
      showConservationState: true,
      showApparentAge: true,
      showTopography: false,
      showInfrastructure: true,
      suggestedTypes: ['Sala comercial', 'Loja', 'Prédio comercial', 'Conjunto comercial'],
    };
  }
  // Residencial ou outro urbano
  const isApartmentLike = /(apartamento|apto|cobertura|kitnet|studio|flat|duplex|triplex)/.test(
    normalizeText(propertyType),
  );
  return {
    family,
    showLandArea: !isApartmentLike,
    showBuiltArea: true,
    showPrivateArea: true,
    showUsefulArea: true,
    showRuralAreaHa: false,
    showBedrooms: true,
    showBathrooms: true,
    showParkingSpaces: true,
    showFloors: !isApartmentLike,
    showConstructiveStandard: true,
    showConservationState: true,
    showApparentAge: true,
    showTopography: !isApartmentLike,
    showInfrastructure: true,
    suggestedTypes: ['Apartamento', 'Casa', 'Sobrado', 'Cobertura', 'Studio', 'Condomínio'],
  };
}

/** Calcula raio inicial e etapas progressivas de expansão conforme tipologia e contexto. */
export function computeProgressiveRadiusPlan(
  category: 'urbano' | 'rural',
  propertyType?: string,
): { initialKm: number; expansionStepsKm: number[]; maxKm: number; rationale: string } {
  const family = classifyPropertyFamily(category, propertyType);
  if (family === 'rural') {
    return {
      initialKm: 15,
      expansionStepsKm: [15, 40, 100],
      maxKm: 100,
      rationale: 'Imóveis rurais demandam raios regionais maiores mantendo compatibilidade de uso e solo.',
    };
  }
  if (family === 'industrial') {
    return {
      initialKm: 3,
      expansionStepsKm: [3, 8, 20],
      maxKm: 20,
      rationale: 'Ativos industriais/logísticos competem em eixos viários regionais mais amplos.',
    };
  }
  if (family === 'comercial') {
    return {
      initialKm: 1.5,
      expansionStepsKm: [1.5, 4, 10],
      maxKm: 10,
      rationale: 'Ativos comerciais priorizam vizinhança imediata antes de expandir para polos semelhantes.',
    };
  }
  if (family === 'terreno') {
    return {
      initialKm: 2,
      expansionStepsKm: [2, 5, 12],
      maxKm: 12,
      rationale: 'Terrenos urbanos iniciam no bairro/região imediata e expandem gradualmente se necessário.',
    };
  }
  return {
    initialKm: 1,
    expansionStepsKm: [1, 3, 8],
    maxKm: 8,
    rationale: 'Residenciais urbanos priorizam entorno imediato para preservar homogeneidade locacional.',
  };
}

export function hasSufficientLocationForSearch(property: Partial<Property>): {
  sufficient: boolean;
  precisionLevel: 'completa' | 'parcial' | 'insuficiente';
  missing: string[];
} {
  const hasCity = Boolean(property.city && property.city.trim().length >= 2);
  const hasState = Boolean(property.state && property.state.trim().length === 2);
  const hasStreet = Boolean((property.street || property.address || '').trim().length >= 3);
  const hasZip = Boolean((property.zipCode || '').replace(/\D/g, '').length === 8);
  const hasCoords =
    typeof property.latitude === 'number' &&
    Number.isFinite(property.latitude) &&
    typeof property.longitude === 'number' &&
    Number.isFinite(property.longitude);

  const missing: string[] = [];
  if (!hasCity) missing.push('Município');
  if (!hasState) missing.push('UF');
  if (!hasStreet && !hasZip) missing.push('Logradouro ou CEP');

  if (hasCity && hasState && (hasCoords || hasStreet || hasZip)) {
    return { sufficient: true, precisionLevel: hasCoords ? 'completa' : 'parcial', missing };
  }
  if (hasCity && hasState) {
    return { sufficient: true, precisionLevel: 'parcial', missing };
  }
  return { sufficient: false, precisionLevel: 'insuficiente', missing };
}

/**
 * Gera assinatura determinística dos campos do imóvel que impactam a pesquisa de mercado.
 * Evita disparos duplicados quando apenas notas internas ou documentos não-relacionados mudam.
 */
export function computePropertyResearchFingerprint(property: Partial<Property>): string {
  const payload = {
    category: property.category || 'urbano',
    propertyType: normalizeText(property.propertyType),
    purpose: normalizeText(property.purpose),
    street: normalizeText(property.street || property.address),
    streetNumber: normalizeText(property.streetNumber),
    neighborhood: normalizeText(property.neighborhood),
    city: normalizeText(property.city),
    state: (property.state || '').trim().toUpperCase(),
    zipCode: (property.zipCode || '').replace(/\D/g, ''),
    lat: typeof property.latitude === 'number' ? Number(property.latitude.toFixed(4)) : null,
    lng: typeof property.longitude === 'number' ? Number(property.longitude.toFixed(4)) : null,
    area: property.privateArea || property.usefulArea || property.builtArea || property.landArea || null,
    ruralAreaHa: property.ruralAreaHa || null,
    bedrooms: property.bedrooms ?? null,
    bathrooms: property.bathrooms ?? null,
    parkingSpaces: property.parkingSpaces ?? null,
    constructiveStandard: normalizeText(property.constructiveStandard),
    conservationState: normalizeText(property.conservationState),
  };
  return fingerprintCalculationInput(payload);
}

export function shouldAutoRefreshResearch(
  property: Partial<Property>,
  previousFingerprint?: string,
): { changed: boolean; currentFingerprint: string; reason?: string } {
  const currentFingerprint = computePropertyResearchFingerprint(property);
  if (!previousFingerprint) {
    return { changed: true, currentFingerprint, reason: 'Primeira pesquisa automática do imóvel.' };
  }
  if (currentFingerprint !== previousFingerprint) {
    return {
      changed: true,
      currentFingerprint,
      reason: 'Dados relevantes do imóvel (localização, tipologia, área ou características) foram alterados.',
    };
  }
  return { changed: false, currentFingerprint };
}

export function formatStructuredAddress(property: Partial<Property>): string {
  const streetPart = property.street
    ? `${property.street}${property.streetNumber ? `, ${property.streetNumber}` : ''}${property.complement ? ` — ${property.complement}` : ''}`
    : property.address || '';
  const parts = [
    streetPart.trim(),
    property.neighborhood?.trim(),
    property.city?.trim() && property.state?.trim()
      ? `${property.city.trim()}/${property.state.trim().toUpperCase()}`
      : property.city?.trim(),
    property.zipCode?.trim() ? `CEP ${property.zipCode.trim()}` : '',
  ].filter(Boolean);
  return parts.join(' · ');
}

export interface DossierCompletenessInput {
  property: Property;
  documents: PropertyDocument[];
  evidence: PropertyEvidence[];
  jobs: TechnicalJob[];
  researchRuns: PropertyResearchRun[];
  researchCandidates: MarketListingCandidate[];
  samplesCount?: number;
  hasCalculation?: boolean;
  reports?: TechnicalReport[];
}

export interface DossierCompletenessResult {
  sections: DossierSectionSummary[];
  /** Percentual de preenchimento cadastral/documental (NÃO equivale a aprovação técnica). */
  completionPct: number;
  completedSections: number;
  applicableSections: number;
  pendingItems: string[];
  disclaimer: string;
}

export function evaluateDossierCompleteness(
  input: DossierCompletenessInput,
): DossierCompletenessResult {
  const { property, documents, evidence, jobs, researchRuns, researchCandidates } = input;
  const adaptive = getAdaptiveFieldsForType(property.category, property.propertyType);
  const linkedJobs = jobs.filter((j) => j.propertyId === property.id);
  const valuationJobs = linkedJobs.filter((j) => j.modality.startsWith('avaliacao'));
  const latestRun = researchRuns[0];
  const researchStatus: MarketResearchLifecycleStatus =
    property.marketResearchStatus ?? latestRun?.status ?? 'aguardando_pesquisa';

  const countFilled = (vals: Array<unknown>) =>
    vals.filter((v) => v !== undefined && v !== null && String(v).trim() !== '').length;

  const pendingItems: string[] = [];

  // 1. Identificação
  const idVals = [property.title, property.category, property.propertyType, property.purpose, property.requesterName || property.clientId];
  const idFilled = countFilled(idVals);
  const idStatus: DossierSectionStatus =
    idFilled >= 4 ? 'completo' : idFilled >= 2 ? 'pendente' : 'nao_informado';
  if (!property.purpose) pendingItems.push('Finalidade da avaliação');

  // 2. Localização
  const locVals = [
    property.zipCode,
    property.street || property.address,
    property.neighborhood,
    property.city,
    property.state,
    property.latitude,
    property.longitude,
  ];
  const locFilled = countFilled(locVals);
  const locStatus: DossierSectionStatus =
    property.city && property.state && (property.street || property.address) && property.latitude !== undefined
      ? 'completo'
      : property.city && property.state
        ? 'pendente'
        : 'nao_informado';
  if (property.latitude === undefined || property.longitude === undefined) {
    pendingItems.push('Georreferenciamento (coordenadas do imóvel)');
  }
  if (!property.neighborhood) pendingItems.push('Bairro / distrito');

  // 3. Características físicas (adaptativo por tipologia)
  const physVals: Array<unknown> = [];
  if (adaptive.showLandArea) physVals.push(property.landArea);
  if (adaptive.showBuiltArea) physVals.push(property.builtArea);
  if (adaptive.showPrivateArea) physVals.push(property.privateArea);
  if (adaptive.showRuralAreaHa) physVals.push(property.ruralAreaHa);
  if (adaptive.showBedrooms) physVals.push(property.bedrooms);
  if (adaptive.showBathrooms) physVals.push(property.bathrooms);
  if (adaptive.showParkingSpaces) physVals.push(property.parkingSpaces);
  if (adaptive.showConstructiveStandard) physVals.push(property.constructiveStandard);
  if (adaptive.showConservationState) physVals.push(property.conservationState);
  if (adaptive.showApparentAge) physVals.push(property.apparentAge);
  const physFilled = countFilled(physVals);
  const physTotal = Math.max(1, physVals.length);
  const hasArea = Boolean(property.privateArea || property.builtArea || property.landArea || property.ruralAreaHa);
  const physStatus: DossierSectionStatus =
    physFilled >= Math.ceil(physTotal * 0.7) && hasArea
      ? 'completo'
      : physFilled > 0
        ? 'pendente'
        : 'nao_informado';
  if (!hasArea) pendingItems.push('Área de referência do imóvel');

  // 4. Documentação
  const docStatus: DossierSectionStatus =
    documents.some((d) => d.category === 'matricula_registro' || d.category === 'escritura')
      ? 'completo'
      : documents.length > 0
        ? 'pendente'
        : 'nao_informado';
  if (documents.length === 0) pendingItems.push('Documentação registral (matrícula, inscrição ou plantas)');

  // 5. Fotografias e evidências
  const evStatus: DossierSectionStatus =
    evidence.length >= 2 ? 'completo' : evidence.length === 1 ? 'pendente' : 'nao_informado';
  if (evidence.length === 0) pendingItems.push('Fotografias e evidências de vistoria');

  // 6. Pesquisa de mercado
  let mrStatus: DossierSectionStatus;
  let mrNote = '';
  if (researchStatus === 'pesquisando') {
    mrStatus = 'em_processamento';
    mrNote = 'Consulta em segundo plano em andamento.';
  } else if (researchStatus === 'concluida' && researchCandidates.length > 0) {
    mrStatus = 'completo';
    mrNote = `${researchCandidates.length} referência(s) identificada(s).`;
  } else if (researchStatus === 'parcial') {
    mrStatus = 'pendente';
    mrNote = 'Cobertura parcial — algumas fontes falharam ou não têm dados para o município.';
  } else if (researchStatus === 'sem_referencias') {
    mrStatus = 'indisponivel';
    mrNote = 'Nenhuma fonte pública gratuita retornou dados utilizáveis para esta região.';
    pendingItems.push('Pesquisa manual complementar de mercado');
  } else if (researchStatus === 'falha_temporaria') {
    mrStatus = 'pendente';
    mrNote = 'Falha temporária — pronta para retomada.';
    pendingItems.push('Retomar pesquisa de mercado');
  } else if (researchStatus === 'desatualizada') {
    mrStatus = 'pendente';
    mrNote = 'Dados do imóvel alterados após a última pesquisa.';
    pendingItems.push('Atualizar pesquisa de mercado');
  } else {
    mrStatus = 'nao_informado';
    mrNote = 'Aguardando localização suficiente ou disparo inicial.';
  }

  // 7. Amostras comparativas
  const incorporatedCount =
    input.samplesCount ??
    researchCandidates.filter((c) => c.reviewStatus === 'incorporado').length;
  const sampleStatus: DossierSectionStatus =
    incorporatedCount >= 3 ? 'completo' : incorporatedCount > 0 ? 'pendente' : 'nao_informado';
  if (incorporatedCount < 3) pendingItems.push('Amostras comparativas incorporadas (mín. 3 para avaliação comparativa)');

  // 8. Tratamento estatístico
  const hasCalc = Boolean(input.hasCalculation || valuationJobs.some((j) => typeof j.estimatedValue === 'number' && j.estimatedValue > 0));
  const statStatus: DossierSectionStatus = hasCalc ? 'completo' : valuationJobs.length > 0 ? 'pendente' : 'nao_informado';

  // 9. Avaliação
  const evalStatus: DossierSectionStatus =
    valuationJobs.some((j) => j.status === 'aprovado' || j.status === 'emitido' || j.status === 'retificado')
      ? 'completo'
      : valuationJobs.length > 0
        ? 'pendente'
        : 'nao_informado';

  // 10. Metodologia
  const methStatus: DossierSectionStatus = valuationJobs.some((j) => Boolean(j.valuationMethod))
    ? 'completo'
    : 'nao_informado';

  // 11. Conclusões
  const reports = input.reports ?? [];
  const hasConclusions = reports.some((r) => Boolean(r.conclusions && r.conclusions.trim().length >= 10));
  const conclStatus: DossierSectionStatus = hasConclusions ? 'completo' : 'nao_informado';

  // 12. Laudo e documentos emitidos
  const issuedCount = reports.filter((r) => r.status === 'emitido' || r.status === 'retificado').length;
  const reportStatus: DossierSectionStatus =
    issuedCount > 0 ? 'completo' : reports.length > 0 ? 'pendente' : 'nao_informado';

  const sections: DossierSectionSummary[] = [
    { key: 'identificacao', label: 'Identificação', status: idStatus, filledCount: idFilled, totalCount: idVals.length },
    { key: 'localizacao', label: 'Localização', status: locStatus, filledCount: locFilled, totalCount: locVals.length },
    { key: 'caracterizacao', label: 'Características físicas', status: physStatus, filledCount: physFilled, totalCount: physTotal },
    { key: 'documentacao', label: 'Documentação', status: docStatus, filledCount: documents.length, totalCount: Math.max(1, documents.length) },
    { key: 'evidencias', label: 'Fotografias e evidências', status: evStatus, filledCount: evidence.length, totalCount: Math.max(2, evidence.length) },
    { key: 'pesquisa', label: 'Pesquisa de mercado', status: mrStatus, filledCount: researchCandidates.length, totalCount: Math.max(1, researchCandidates.length), note: mrNote },
    { key: 'amostras', label: 'Amostras comparativas', status: sampleStatus, filledCount: incorporatedCount, totalCount: Math.max(3, incorporatedCount) },
    { key: 'estatistica', label: 'Tratamento estatístico', status: statStatus, filledCount: hasCalc ? 1 : 0, totalCount: 1 },
    { key: 'avaliacao', label: 'Avaliação', status: evalStatus, filledCount: valuationJobs.length, totalCount: Math.max(1, valuationJobs.length) },
    { key: 'metodologia', label: 'Metodologia', status: methStatus, filledCount: methStatus === 'completo' ? 1 : 0, totalCount: 1 },
    { key: 'conclusoes', label: 'Conclusões', status: conclStatus, filledCount: hasConclusions ? 1 : 0, totalCount: 1 },
    { key: 'laudo', label: 'Laudo e documentos emitidos', status: reportStatus, filledCount: issuedCount, totalCount: Math.max(1, issuedCount) },
  ];

  const applicable = sections.filter((s) => s.status !== 'nao_aplicavel');
  const completedSections = applicable.filter((s) => s.status === 'completo').length;
  const completionPct =
    applicable.length > 0 ? Math.round((completedSections / applicable.length) * 100) : 0;

  return {
    sections,
    completionPct,
    completedSections,
    applicableSections: applicable.length,
    pendingItems: Array.from(new Set(pendingItems)),
    disclaimer:
      'O percentual de preenchimento mede apenas a completude informacional do dossiê e não representa aprovação técnica nem conformidade normativa automática.',
  };
}

/** Valida pré-requisitos técnicos objetivos antes da emissão de laudo de avaliação. */
export function validateReportReadinessForEmission(params: {
  property?: Property;
  samples: MarketSample[];
  hasSavedCalculation: boolean;
  calculations?: Array<{ id: string; method: string; estimatedValue?: number; estimatedUnitValue?: number; versionNumber: number; parameters?: Record<string, unknown>; warnings?: string[]; runStatus?: string; professionalReview?: { decision: string; inputFingerprint: string; outputFingerprint: string } }>;
  valuationMethod?: string;
  modality?: JobModality;
  findingsCount?: number;
  photoCount?: number;
  sections?: Array<{ id: string; content: string; title?: string }>;
  templateSections?: Array<{ id: string; content: string; title: string; required?: boolean }>;
  referenceDate?: string;
  clientName?: string;
  objective?: string;
  purpose?: string;
  responsibleName?: string;
  responsibleCouncil?: string;
  artRrtNumber?: string;
}): { ready: boolean; blockers: string[] } {
  const blockers: string[] = [];
  // Demonstration properties may contain real listing photos but fictitious or estimated
  // cadastral fields. They are useful for exercising the workflow, never for issuing a report.
  if (params.property?.isDemo) {
    blockers.push('O imóvel está marcado como demonstrativo. Substitua-o por um cadastro real e verificado antes da emissão.');
  }
  if (!params.clientName?.trim()) blockers.push('Contratante/solicitante não identificado no trabalho técnico.');
  if (!params.objective?.trim()) blockers.push('Objetivo da avaliação ou perícia não definido.');
  if (!params.purpose?.trim()) blockers.push('Finalidade da avaliação ou perícia não definida.');
  if (!params.referenceDate?.trim()) blockers.push('Data de referência do trabalho técnico não definida.');
  if (!params.responsibleName?.trim()) blockers.push('Responsável técnico não identificado no laudo.');
  if (!params.responsibleCouncil?.trim()) blockers.push('Registro profissional do responsável técnico não informado.');
  if (!params.artRrtNumber?.trim()) blockers.push('ART/RRT não informada para o trabalho técnico.');
  if (params.sections && params.templateSections) {
    const generatedById = new Map(params.sections.map((section) => [section.id, section]));
    for (const templateSection of params.templateSections) {
      if (templateSection.required === false) continue;
      const generatedSection = generatedById.get(templateSection.id);
      const generatedText = generatedSection?.content?.trim() ?? '';
      const templateGuidance = templateSection.content?.trim() ?? '';
      if (!generatedText) {
        blockers.push(`A seção obrigatória "${templateSection.title}" está sem conteúdo técnico.`);
      } else if (generatedText === templateGuidance || /^(conteúdo em elaboração|preencher|descrever|informar)\b/i.test(generatedText)) {
        blockers.push(`A seção "${templateSection.title}" ainda contém apenas a orientação do modelo, não um conteúdo técnico elaborado.`);
      }
    }
  }
  if (params.modality && !params.modality.startsWith('avaliacao')) {
    if (!params.property) blockers.push('Imóvel não vinculado ao trabalho técnico.');
    if ((params.findingsCount ?? 0) < 1) blockers.push('Registre ao menos uma constatação técnica antes da emissão.');
    if ((params.photoCount ?? 0) < 1) blockers.push('Anexe ao menos uma fotografia ou evidência visual antes da emissão.');
    return { ready: blockers.length === 0, blockers };
  }
  if (!params.valuationMethod) {
    blockers.push('Método de avaliação não definido no trabalho técnico.');
  }
  if (!params.property) {
    blockers.push('Imóvel não vinculado ao trabalho técnico.');
  } else {
    if (!params.property.city || !params.property.state) {
      blockers.push('Município e UF do imóvel são obrigatórios.');
    }
    const hasArea = Boolean(
      params.property.privateArea ||
        params.property.usefulArea ||
        params.property.builtArea ||
        params.property.landArea ||
        params.property.ruralAreaHa,
    );
    if (!hasArea) {
      blockers.push('Área de referência do imóvel não informada.');
    }
  }
  const pricedSamples = params.samples.filter((s) => !s.excluded && s.totalPrice > 0 && s.area > 0);
  const activeSamples = pricedSamples.filter((s) => Boolean(s.source?.trim()));
  if (activeSamples.length !== pricedSamples.length) {
    blockers.push('Existem amostras sem identificação de origem verificável.');
  }
  const uniqueSampleKeys = new Set(
    activeSamples.map((sample) => {
      const listingUrl = sample.listingUrl?.trim().toLowerCase().replace(/[?#].*$/, '').replace(/\/$/, '');
      if (listingUrl) return `url:${listingUrl}`;
      if (sample.externalId) return `external:${(sample.providerId || sample.source).trim().toLowerCase()}:${sample.externalId.trim()}`;
      return [
        sample.source.trim().toLowerCase(),
        (sample.address || '').trim().toLowerCase(),
        sample.latitude ?? '',
        sample.longitude ?? '',
        sample.totalPrice,
        sample.area,
      ].join('|');
    }),
  );
  if (params.valuationMethod === 'comparativo_direto' && uniqueSampleKeys.size < 3) {
    blockers.push('Método comparativo direto exige ao menos 3 comparáveis independentes, com origem ou identificação distinta.');
  }
  if (params.valuationMethod === 'comparativo_direto') {
    const latest = [...(params.calculations ?? [])].sort((a,b)=>b.versionNumber-a.versionNumber)[0];
    const areaType = latest?.parameters?.subjectAreaType;
    const subjectArea = Number(latest?.parameters?.subjectArea);
    if (!['privativa','util','construida','terreno'].includes(String(areaType))) {
      blockers.push('A memória comparativa não declara um tipo de área único e verificável (privativa, útil, construída ou terreno).');
    } else {
      const propertyArea = areaType === 'privativa' ? params.property?.privateArea
        : areaType === 'util' ? params.property?.usefulArea
        : areaType === 'construida' ? params.property?.builtArea
        : params.property?.landArea;
      if (!Number.isFinite(subjectArea) || !Number.isFinite(propertyArea) || Math.abs(subjectArea - Number(propertyArea)) > 1e-6) {
        blockers.push('A área adotada na memória não corresponde ao campo de área equivalente do imóvel avaliando.');
      }
      if (activeSamples.some((sample) => sample.areaType !== areaType)) {
        blockers.push('As amostras comparativas misturam áreas úteis, privativas, construídas ou de terreno; homogeneíze a tipologia antes de emitir.');
      }
    }
  }
  if (params.valuationMethod === 'comparativo_direto') {
    const offersWithoutJustification = activeSamples.filter((sample) =>
      sample.transactionType !== 'transacao' && !sample.factorOfferJustification?.trim(),
    );
    if (offersWithoutJustification.length > 0) {
      blockers.push(`${offersWithoutJustification.length} oferta(s) ativa(s) não possuem justificativa técnica para o fator de oferta.`);
    }
    const transactionsWithOfferFactor = activeSamples.filter((sample) =>
      sample.transactionType === 'transacao' && sample.factorOffer !== undefined && Math.abs(sample.factorOffer - 1) > 1e-9,
    );
    if (transactionsWithOfferFactor.length > 0) {
      blockers.push('Transações realizadas não podem receber fator de oferta diferente de 1,00.');
    }
  }
  if (!params.hasSavedCalculation) {
    blockers.push('Nenhuma memória de cálculo salva para fundamentar a conclusão.');
  }
  if (params.calculations) {
    const latestCalculation = [...params.calculations].sort((a, b) => b.versionNumber - a.versionNumber)[0];
    if (!latestCalculation) {
      blockers.push('Nenhum registro de cálculo versionado foi fornecido para a emissão.');
    } else {
      if (latestCalculation.runStatus !== 'pending_review' && latestCalculation.runStatus !== 'reviewed') {
        blockers.push('A memória mais recente não possui estado de revisão compatível com o motor determinístico ativo.');
      }
      if (latestCalculation.professionalReview?.decision !== 'approved'
        || latestCalculation.professionalReview.inputFingerprint === ''
        || latestCalculation.professionalReview.outputFingerprint === '') {
        blockers.push('A memória de cálculo mais recente não possui aprovação profissional vinculada aos fingerprints atuais.');
      }
      if (latestCalculation.warnings?.length) {
        blockers.push(`A memória de cálculo mais recente contém ${latestCalculation.warnings.length} alerta(s) não resolvido(s). Revise os dados e gere uma nova memória antes da emissão.`);
      }
      if (params.valuationMethod && latestCalculation.method !== params.valuationMethod) {
        blockers.push('O método da memória de cálculo mais recente não corresponde ao método definido no trabalho técnico.');
      }
      if (!Number.isFinite(latestCalculation.estimatedValue) || (latestCalculation.estimatedValue ?? 0) <= 0) {
        blockers.push('A memória de cálculo mais recente não possui valor estimado numérico válido.');
      }
      if (params.valuationMethod === 'comparativo_direto' && (!Number.isFinite(latestCalculation.estimatedUnitValue) || (latestCalculation.estimatedUnitValue ?? 0) <= 0)) {
        blockers.push('A memória do método comparativo não possui valor unitário calculado válido.');
      }
    }
  }
  const demoCount = activeSamples.filter(
    (s) => s.isDemo || s.source.trim().toUpperCase().startsWith('[DEMO]'),
  ).length;
  if (demoCount > 0) {
    blockers.push(`Existem ${demoCount} amostra(s) demonstrativa(s) [DEMO] ativas — substitua por dados reais antes de emitir.`);
  }
  return { ready: blockers.length === 0, blockers };
}
