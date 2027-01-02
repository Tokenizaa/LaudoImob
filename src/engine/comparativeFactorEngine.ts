import { fingerprintCalculationInput } from './calculationCore.js';

export const FACTOR_ENGINE_VERSION = 'comparative-factors/2.1.0';

export type FactorAggregationRule = 'multiplicative' | 'sum_of_deviations';
export type CentralTendencyRule = 'arithmetic_mean' | 'median';

export interface FactorStudyDefinition {
  id: string;
  version: string;
  sourceReferenceId: string;
  sourceLabel: string;
  policyReferenceId: string;
  propertyCategory: 'urbano' | 'rural';
  propertyType: string;
  regionCodes: string[];
  validFrom: string;
  validUntil: string;
  aggregationRule: FactorAggregationRule;
  offerAdjustmentOrder: 'before_factor_aggregation';
  centralTendency: CentralTendencyRule;
  minimumIncludedSamples: number;
  /** Optional, explicitly sourced similarity band; outside-band cases require professional review, never silent deletion. */
  similarityRange?: { minimum: number; maximum: number; sourceReferenceId: string };
  factors: Array<{
    id: string;
    label: string;
    unit: string;
    required: boolean;
    applicability: string;
    applicationDirection: 'sample_to_subject' | 'subject_to_sample';
  }>;
}

export type FactorApplication =
  | { status: 'applied'; value: number; justification: string; sourceReferenceId: string }
  | { status: 'not_applicable'; reason: string };

export interface FactorSampleInput {
  id: string;
  code: string;
  totalPrice: number;
  area: number;
  transactionType: 'oferta' | 'transacao';
  collectionDate: string;
  propertyCategory: 'urbano' | 'rural';
  propertyType: string;
  regionCode: string;
  factors: Record<string, FactorApplication>;
  offerAdjustment?: {
    direction: 'offer_to_transaction';
    value: number;
    justification: string;
    sourceReferenceId: string;
  };
  excluded?: boolean;
  sourceReferenceIds: string[];
}

export interface FactorEngineInput {
  study: FactorStudyDefinition;
  subject: {
    area: number;
    propertyCategory: 'urbano' | 'rural';
    propertyType: string;
    regionCode: string;
    referenceDate: string;
  };
  samples: FactorSampleInput[];
  outlierCriterion?: { method: 'chauvenet'; version: '1.0.0'; distribution: 'approximately_normal'; acceptedNormality: boolean; sourceReferenceId: string; justification: string; actorId: string };
  approvedExclusions?: Array<{ sampleId: string; reason: string; actorId: string }>;
  homogenizationReview?: { accepted: boolean; reason: string; actorId: string };
}

export interface FactorEngineResult {
  engineVersion: typeof FACTOR_ENGINE_VERSION;
  status: 'calculated' | 'pending_review' | 'blocked';
  inputFingerprint: string;
  estimateUnitValue: number | null;
  estimateTotalValue: number | null;
  sampleLedger: Array<{
    id: string;
    code: string;
    rawUnitValue: number;
    offerAdjustedUnitValue: number;
    appliedFactors: Record<string, number>;
    factorApplications: Record<string, FactorApplication>;
    offerAdjustment?: { value: number; justification: string; sourceReferenceId: string };
    aggregateFactor: number;
    homogenizedUnitValue: number;
    included: boolean;
    exclusionReason?: string;
    sourceReferenceIds: string[];
  }>;
  factorDiagnostics: Array<{ factorId: string; label: string; coefficientOfVariationPct: number; dispersionReductionPct: number; status: 'homogenizing' | 'heterogenizing' | 'neutral' }>;
  estimateStatistics: {
    count: number;
    mean: number;
    median: number;
    standardDeviation: number;
    coefficientOfVariationPct: number;
    originalCoefficientOfVariationPct: number;
    homogenizationCoefficientOfVariationPct: number;
    dispersionReductionPct: number;
    centralTendency: CentralTendencyRule;
  } | null;
  warnings: Array<{ code: string; severity: 'info' | 'review' | 'blocking'; message: string; sampleId?: string }>;
  outlierReview: { method: 'chauvenet' | 'not_selected'; version: string | null; sourceReferenceId: string | null; justification: string | null; actorId: string | null; acceptedNormality: boolean; orderedExclusionIds: string[]; candidateDistances: Array<{ iteration: number; sampleId: string; absoluteDistanceFromMean: number; rank: number; standardizedDistance: number | null; criticalValue: number | null; statisticallyFlagged: boolean | null; sampleCount: number; mean: number; sampleStandardDeviation: number | null }> };
  formulaTrace: Array<{ sequence: number; expression: string; result: number; unit: string; sourceReferenceIds: string[] }>;
}

function isIsoDate(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00.000Z`));
}

function coefficientOfVariation(values: number[]): { mean: number; standardDeviation: number; cv: number } | null {
  if (values.length < 2) return null;
  const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
  if (!Number.isFinite(mean) || mean <= 0) return null;
  const variance = values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / (values.length - 1);
  const standardDeviation = Math.sqrt(variance);
  return { mean, standardDeviation, cv: standardDeviation / mean * 100 };
}


/** Acklam inverse-normal approximation; used only to compute the Chauvenet normal-tail threshold. */
function inverseNormalCdf(p: number): number {
  if (!(p > 0 && p < 1)) throw new Error('Probability must be between zero and one.');
  const a = [-3.969683028665376e+1, 2.209460984245205e+2, -2.759285104469687e+2, 1.383577518672690e+2, -3.066479806614716e+1, 2.506628277459239];
  const b = [-5.447609879822406e+1, 1.615858368580409e+2, -1.556989798598866e+2, 6.680131188771972e+1, -1.328068155288572e+1];
  const c = [-7.784894002430293e-3, -3.223964580411365e-1, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783];
  const d = [7.784695709041462e-3, 3.224671290700398e-1, 2.445134137142996, 3.754408661907416];
  const low = 0.02425;
  const high = 1 - low;
  if (p < low) {
    const q = Math.sqrt(-2 * Math.log(p));
    return (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) /
      ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
  }
  if (p > high) {
    const q = Math.sqrt(-2 * Math.log(1 - p));
    return -(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) /
      ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
  }
  const q = p - 0.5;
  const r = q * q;
  return (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q /
    (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? (sorted[middle - 1] + sorted[middle]) / 2
    : sorted[middle];
}

function blockResult(
  inputFingerprint: string,
  ledger: FactorEngineResult['sampleLedger'],
  warnings: FactorEngineResult['warnings'],
): FactorEngineResult {
  return {
    engineVersion: FACTOR_ENGINE_VERSION,
    status: 'blocked',
    inputFingerprint,
    estimateUnitValue: null,
    estimateTotalValue: null,
    sampleLedger: ledger,
    factorDiagnostics: [],
    estimateStatistics: null,
    warnings,
    outlierReview: { method: 'not_selected', version: null, sourceReferenceId: null, justification: null, actorId: null, acceptedNormality: false, orderedExclusionIds: [], candidateDistances: [] },
    formulaTrace: [],
  };
}

function validateApplication(
  application: FactorApplication | undefined,
  factor: FactorStudyDefinition['factors'][number],
  sampleId: string,
  warnings: FactorEngineResult['warnings'],
): number | null {
  if (!application) {
    warnings.push({ code: 'FACTOR_APPLICATION_MISSING', severity: 'blocking', message: `Amostra ${sampleId}: aplicação do fator "${factor.id}" não foi informada.`, sampleId });
    return null;
  }
  if (application.status === 'not_applicable') {
    if (factor.required || !application.reason.trim()) {
      warnings.push({ code: 'FACTOR_NOT_APPLICABLE_INVALID', severity: 'blocking', message: `Amostra ${sampleId}: fator "${factor.id}" não pode ser marcado como não aplicável sem justificativa ou quando o estudo o define como obrigatório.`, sampleId });
    }
    return null;
  }
  if (!Number.isFinite(application.value) || application.value <= 0 || !application.justification.trim() || !application.sourceReferenceId.trim()) {
    warnings.push({ code: 'FACTOR_APPLICATION_INVALID', severity: 'blocking', message: `Amostra ${sampleId}: fator "${factor.id}" exige valor positivo, justificativa e referência.`, sampleId });
    return null;
  }
  return application.value;
}

export function runComparativeFactorEngine(input: FactorEngineInput): FactorEngineResult {
  const inputFingerprint = fingerprintCalculationInput({ engineVersion: FACTOR_ENGINE_VERSION, input });
  const warnings: FactorEngineResult['warnings'] = [];
  const ledger: FactorEngineResult['sampleLedger'] = [];
  const { study, subject } = input;

  if (!study?.id?.trim() || !study.version?.trim() || !study.sourceReferenceId?.trim() || !study.policyReferenceId?.trim()) {
    warnings.push({ code: 'FACTOR_STUDY_PROVENANCE_MISSING', severity: 'blocking', message: 'O estudo de fatores e sua referência metodológica são obrigatórios.' });
  }
  if (!study?.sourceLabel?.trim() || !study?.propertyType?.trim() || !Array.isArray(study.regionCodes) || study.regionCodes.length === 0) {
    warnings.push({ code: 'FACTOR_STUDY_SCOPE_INCOMPLETE', severity: 'blocking', message: 'O estudo precisa identificar fonte, tipologia e abrangência regional.' });
  }
  if (!isIsoDate(study.validFrom) || !isIsoDate(study.validUntil) || study.validFrom > study.validUntil) {
    warnings.push({ code: 'FACTOR_STUDY_VALIDITY_INVALID', severity: 'blocking', message: 'O período de validade do estudo de fatores é inválido.' });
  }
  if (!isIsoDate(subject.referenceDate) || !isIsoDate(study.validFrom) || !isIsoDate(study.validUntil)
    || subject.referenceDate < study.validFrom || subject.referenceDate > study.validUntil) {
    warnings.push({ code: 'FACTOR_STUDY_OUT_OF_DATE', severity: 'blocking', message: 'O estudo de fatores não está válido na data de referência da avaliação.' });
  }
  if (!Number.isFinite(subject.area) || subject.area <= 0) {
    warnings.push({ code: 'INVALID_SUBJECT_AREA', severity: 'blocking', message: 'Área do imóvel avaliando deve ser positiva e finita.' });
  }
  if (subject.propertyCategory !== study.propertyCategory || subject.propertyType !== study.propertyType || !study.regionCodes.includes(subject.regionCode)) {
    warnings.push({ code: 'SUBJECT_OUTSIDE_FACTOR_STUDY_SCOPE', severity: 'blocking', message: 'O imóvel avaliando está fora da tipologia ou abrangência regional do estudo de fatores.' });
  }
  if (!Number.isInteger(study.minimumIncludedSamples) || study.minimumIncludedSamples < 3) {
    warnings.push({ code: 'SAMPLE_POLICY_INVALID', severity: 'blocking', message: 'O estudo deve declarar um mínimo operacional de amostras de pelo menos três observações. Esse mínimo operacional não equivale a grau de fundamentação.' });
  }
  if (!['multiplicative', 'sum_of_deviations'].includes(study.aggregationRule)) {
    warnings.push({ code: 'FACTOR_AGGREGATION_RULE_INVALID', severity: 'blocking', message: 'A regra de agregação precisa ser explicitamente definida pelo estudo.' });
  }
  if (study.offerAdjustmentOrder !== 'before_factor_aggregation') {
    warnings.push({ code: 'OFFER_ADJUSTMENT_ORDER_INVALID', severity: 'blocking', message: 'A ordem de ajuste da oferta precisa ser explicitamente declarada como anterior à agregação dos demais fatores.' });
  }
  if (study.similarityRange && (!Number.isFinite(study.similarityRange.minimum) || !Number.isFinite(study.similarityRange.maximum)
    || study.similarityRange.minimum <= 0 || study.similarityRange.maximum <= study.similarityRange.minimum || !study.similarityRange.sourceReferenceId.trim())) {
    warnings.push({ code: 'SIMILARITY_RANGE_INVALID', severity: 'blocking', message: 'A faixa de semelhança exige limites positivos ordenados e referência documental explícita.' });
  }
  if (!['arithmetic_mean', 'median'].includes(study.centralTendency)) {
    warnings.push({ code: 'CENTRAL_TENDENCY_INVALID', severity: 'blocking', message: 'A medida de tendência central precisa ser explicitamente definida pelo estudo.' });
  }
  if (!Array.isArray(study.factors) || study.factors.length === 0 || new Set(study.factors.map((factor) => factor.id)).size !== study.factors.length
    || study.factors.some((factor) => !factor.id.trim() || !factor.label.trim() || !factor.unit.trim() || !factor.applicability.trim()
      || !['sample_to_subject', 'subject_to_sample'].includes(factor.applicationDirection))) {
    warnings.push({ code: 'FACTOR_DEFINITIONS_INVALID', severity: 'blocking', message: 'O estudo deve definir ao menos um fator, com identificadores únicos.' });
  }
  if (input.homogenizationReview?.accepted && (!input.homogenizationReview.reason.trim() || !input.homogenizationReview.actorId.trim())) {
    warnings.push({ code: 'HOMOGENIZATION_REVIEW_INVALID', severity: 'blocking', message: 'Aceite profissional da homogeneização exige responsável e justificativa.' });
  }
  if (!Array.isArray(input.samples) || input.samples.length === 0) {
    warnings.push({ code: 'EMPTY_SAMPLE', severity: 'blocking', message: 'Nenhuma amostra foi fornecida.' });
  }
  if (warnings.some((warning) => warning.severity === 'blocking')) return blockResult(inputFingerprint, ledger, warnings);

  const approved = new Map((input.approvedExclusions ?? []).map((entry) => [entry.sampleId, entry]));
  const factorIds = new Set(study.factors.map((factor) => factor.id));
  const rawUnitValues: number[] = [];
  const originalValues: number[] = [];
  const homogenizedValues: number[] = [];
  const aggregateFactors: number[] = [];

  for (const sample of input.samples) {
    const blockingWarningsBefore = warnings.filter((warning) => warning.severity === 'blocking').length;
    const sampleRefs = new Set(sample.sourceReferenceIds ?? []);
    if (!sample.id?.trim() || !sample.code?.trim()) {
      warnings.push({ code: 'SAMPLE_IDENTITY_INVALID', severity: 'blocking', message: 'Toda amostra precisa de identificador e código únicos.', sampleId: sample.id });
    }
    if (!Number.isFinite(sample.totalPrice) || sample.totalPrice <= 0 || !Number.isFinite(sample.area) || sample.area <= 0) {
      warnings.push({ code: 'SAMPLE_PRICE_OR_AREA_INVALID', severity: 'blocking', message: `Amostra ${sample.id}: preço total e área devem ser positivos e finitos.`, sampleId: sample.id });
    }
    if (!isIsoDate(sample.collectionDate) || sample.collectionDate > subject.referenceDate) {
      warnings.push({ code: 'SAMPLE_DATE_INVALID', severity: 'blocking', message: `Amostra ${sample.id}: data de coleta inválida ou posterior à data de referência.`, sampleId: sample.id });
    }
    if (sample.propertyCategory !== study.propertyCategory || sample.propertyType !== study.propertyType || !study.regionCodes.includes(sample.regionCode)) {
      warnings.push({ code: 'SAMPLE_OUTSIDE_FACTOR_STUDY_SCOPE', severity: 'blocking', message: `Amostra ${sample.id}: tipologia ou região fora do campo de aplicação do estudo.`, sampleId: sample.id });
    }
    if (sampleRefs.size === 0 || !sampleRefs.has(study.sourceReferenceId) || !sampleRefs.has(study.policyReferenceId)) {
      warnings.push({ code: 'SAMPLE_PROVENANCE_INCOMPLETE', severity: 'blocking', message: `Amostra ${sample.id}: faltam referências da amostra, do estudo ou da política de amostragem.`, sampleId: sample.id });
    }
    if (Object.keys(sample.factors ?? {}).some((factorId) => !factorIds.has(factorId))) {
      warnings.push({ code: 'UNDECLARED_FACTOR', severity: 'blocking', message: `Amostra ${sample.id}: há aplicação de fator não definido no estudo.`, sampleId: sample.id });
    }

    const appliedFactors: Record<string, number> = {};
    for (const definition of study.factors) {
      const value = validateApplication(sample.factors?.[definition.id], definition, sample.id, warnings);
      if (value !== null) {
        const application = sample.factors[definition.id] as Extract<FactorApplication, { status: 'applied' }>;
        const normalizedValue = definition.applicationDirection === 'subject_to_sample' ? 1 / value : value;
        if (!Number.isFinite(normalizedValue) || normalizedValue <= 0) {
          warnings.push({ code: 'FACTOR_DIRECTION_NORMALIZATION_INVALID', severity: 'blocking', message: `Amostra ${sample.id}: inversão do fator "${definition.id}" produziu valor inválido.`, sampleId: sample.id });
        } else {
          appliedFactors[definition.id] = normalizedValue;
          if (study.similarityRange && (normalizedValue < study.similarityRange.minimum || normalizedValue > study.similarityRange.maximum)) {
            warnings.push({ code: 'FACTOR_OUTSIDE_SIMILARITY_RANGE', severity: 'review', message: `Amostra ${sample.id}: fator "${definition.id}" (${normalizedValue}) está fora da faixa de semelhança declarada (${study.similarityRange.minimum}–${study.similarityRange.maximum}); requer análise profissional, sem exclusão automática.`, sampleId: sample.id });
          }
        }
        if (!sampleRefs.has(application.sourceReferenceId)) {
          warnings.push({ code: 'FACTOR_SOURCE_NOT_LINKED', severity: 'blocking', message: `Amostra ${sample.id}: a fonte do fator "${definition.id}" não está vinculada às referências da amostra.`, sampleId: sample.id });
        }
      }
    }

    if (sample.transactionType === 'oferta') {
      const offer = sample.offerAdjustment;
      if (!offer || offer.direction !== 'offer_to_transaction' || !Number.isFinite(offer.value) || offer.value <= 0 || !offer.justification.trim() || !offer.sourceReferenceId.trim()) {
        warnings.push({ code: 'OFFER_ADJUSTMENT_REQUIRED', severity: 'blocking', message: `Oferta ${sample.id}: fator de oferta positivo, justificativa e fonte são obrigatórios.`, sampleId: sample.id });
      } else if (!sampleRefs.has(offer.sourceReferenceId)) {
        warnings.push({ code: 'OFFER_SOURCE_NOT_LINKED', severity: 'blocking', message: `Oferta ${sample.id}: a fonte do fator de oferta não está vinculada às referências.`, sampleId: sample.id });
      }
    } else if (sample.transactionType === 'transacao') {
      if (sample.offerAdjustment) {
        warnings.push({ code: 'TRANSACTION_HAS_OFFER_ADJUSTMENT', severity: 'blocking', message: `Transação ${sample.id}: transação confirmada não recebe fator de oferta.`, sampleId: sample.id });
      }
    } else {
      warnings.push({ code: 'TRANSACTION_TYPE_INVALID', severity: 'blocking', message: `Amostra ${sample.id}: natureza deve ser oferta ou transação confirmada.`, sampleId: sample.id });
    }

    const exclusion = approved.get(sample.id);
    if (exclusion && !sample.excluded) {
      warnings.push({ code: 'EXCLUSION_FLAG_MISMATCH', severity: 'blocking', message: `Amostra ${sample.id}: decisão de exclusão existe, mas a amostra não está marcada para exclusão.`, sampleId: sample.id });
    }
    if (sample.excluded && (!exclusion || !exclusion.reason.trim() || !exclusion.actorId.trim())) {
      warnings.push({ code: 'EXCLUSION_NOT_APPROVED', severity: 'blocking', message: `Amostra ${sample.id}: exclusão exige decisão profissional identificada e justificada.`, sampleId: sample.id });
    }
    if (exclusion && (!exclusion.reason.trim() || !exclusion.actorId.trim())) {
      warnings.push({ code: 'EXCLUSION_NOT_APPROVED', severity: 'blocking', message: `Amostra ${sample.id}: decisão de exclusão incompleta.`, sampleId: sample.id });
    }
    if (warnings.filter((warning) => warning.severity === 'blocking').length > blockingWarningsBefore) continue;

    const rawUnitValue = sample.totalPrice / sample.area;
    const offerAdjustedUnitValue = sample.transactionType === 'oferta'
      ? rawUnitValue * sample.offerAdjustment!.value
      : rawUnitValue;
    const factorValues = Object.values(appliedFactors);
    const aggregateFactor = study.aggregationRule === 'multiplicative'
      ? factorValues.reduce((product, value) => product * value, 1)
      : 1 + factorValues.reduce((sum, value) => sum + value - 1, 0);
    if (!Number.isFinite(aggregateFactor) || aggregateFactor <= 0) {
      warnings.push({ code: 'AGGREGATE_FACTOR_INVALID', severity: 'blocking', message: `Amostra ${sample.id}: o conjunto de fatores produziu ajuste não positivo.`, sampleId: sample.id });
      continue;
    }
    const homogenizedUnitValue = offerAdjustedUnitValue * aggregateFactor;
    const isExcluded = Boolean(exclusion);
    ledger.push({
      id: sample.id,
      code: sample.code,
      rawUnitValue,
      offerAdjustedUnitValue,
      appliedFactors,
      factorApplications: Object.fromEntries(Object.entries(sample.factors).map(([key, application]) => [key, { ...application }])),
      offerAdjustment: sample.offerAdjustment ? { ...sample.offerAdjustment } : undefined,
      aggregateFactor,
      homogenizedUnitValue,
      included: !isExcluded,
      exclusionReason: exclusion?.reason,
      sourceReferenceIds: [...sampleRefs].sort(),
    });
    if (!isExcluded) {
      rawUnitValues.push(rawUnitValue);
      originalValues.push(offerAdjustedUnitValue);
      homogenizedValues.push(homogenizedUnitValue);
      aggregateFactors.push(aggregateFactor);
    }
  }

  if (warnings.some((warning) => warning.severity === 'blocking')) return blockResult(inputFingerprint, ledger, warnings);
  if (new Set(input.samples.map((sample) => sample.id)).size !== input.samples.length) {
    warnings.push({ code: 'DUPLICATE_SAMPLE_ID', severity: 'blocking', message: 'A lista contém identificadores de amostra duplicados.' });
    return blockResult(inputFingerprint, ledger, warnings);
  }
  // B.3 ordering is separate from the statistical identification criterion:
  // Chauvenet is optional, explicitly selected and professionally accepted; it is never implicit.
  const criterion = input.outlierCriterion;
  const approvedOrder = input.approvedExclusions ?? [];
  if (approvedOrder.length > 0 && (!criterion || criterion.method !== 'chauvenet' || criterion.version !== '1.0.0'
    || criterion.distribution !== 'approximately_normal' || criterion.acceptedNormality !== true
    || !criterion.sourceReferenceId?.trim() || !criterion.justification?.trim() || !criterion.actorId?.trim())) {
    warnings.push({ code: 'OUTLIER_CRITERION_REQUIRED', severity: 'blocking', message: 'Exclusões exigem critério estatístico identificado, versão, referência, justificativa, responsável e aceitação expressa da hipótese de normalidade.' });
  }
  if (criterion && (criterion.method !== 'chauvenet' || criterion.version !== '1.0.0'
    || criterion.distribution !== 'approximately_normal' || criterion.acceptedNormality !== true
    || !criterion.sourceReferenceId?.trim() || !criterion.justification?.trim() || !criterion.actorId?.trim())) {
    warnings.push({ code: 'OUTLIER_CRITERION_INVALID', severity: 'blocking', message: 'O critério de Chauvenet exige versão 1.0.0, hipótese de normalidade aceita, referência, justificativa e responsável.' });
  }
  const remainingForReview = ledger.map((row) => ({ id: row.id, value: row.homogenizedUnitValue }));
  const candidateDistances: FactorEngineResult['outlierReview']['candidateDistances'] = [];
  const orderedExclusionIds: string[] = [];
  const reviewIterations = criterion ? Math.max(1, approvedOrder.length + 1) : approvedOrder.length + 1;
  for (let iteration = 0; iteration < reviewIterations; iteration += 1) {
    if (remainingForReview.length < 3) {
      if (iteration < approvedOrder.length) warnings.push({ code: 'OUTLIER_SAMPLE_COUNT_INVALID', severity: 'blocking', message: 'O critério de Chauvenet requer ao menos três observações em cada iteração.', sampleId: approvedOrder[iteration].sampleId });
      break;
    }
    const values = remainingForReview.map((row) => row.value);
    const stats = coefficientOfVariation(values);
    if (!stats) {
      warnings.push({ code: 'OUTLIER_STATISTICS_UNAVAILABLE', severity: 'blocking', message: 'Não foi possível calcular o desvio-padrão amostral para o saneamento.' });
      break;
    }
    const ranked = remainingForReview
      .map((row) => ({ sampleId: row.id, absoluteDistanceFromMean: Math.abs(row.value - stats.mean) }))
      .sort((a, b) => b.absoluteDistanceFromMean - a.absoluteDistanceFromMean || a.sampleId.localeCompare(b.sampleId));
    const mostDistant = ranked[0];
    const standardizedDistance = stats.standardDeviation > 0 ? mostDistant.absoluteDistanceFromMean / stats.standardDeviation : 0;
    const criticalValue = criterion ? inverseNormalCdf(1 - 1 / (4 * remainingForReview.length)) : null;
    const statisticallyFlagged = criterion ? standardizedDistance > (criticalValue as number) : null;
    ranked.forEach((row, index) => candidateDistances.push({
      ...row, rank: index + 1, iteration: iteration + 1,
      standardizedDistance: row.sampleId === mostDistant.sampleId ? standardizedDistance : null,
      criticalValue: row.sampleId === mostDistant.sampleId ? criticalValue : null,
      statisticallyFlagged: row.sampleId === mostDistant.sampleId ? statisticallyFlagged : null,
      sampleCount: remainingForReview.length, mean: stats.mean, sampleStandardDeviation: stats.standardDeviation,
    }));
    if (iteration >= approvedOrder.length) {
      if (criterion && statisticallyFlagged) warnings.push({
        code: 'OUTLIER_CANDIDATE_REQUIRES_REVIEW', severity: 'review',
        message: `Chauvenet sinalizou a amostra ${mostDistant.sampleId}; a exclusão depende de decisão profissional documentada.`,
        sampleId: mostDistant.sampleId,
      });
      break;
    }
    const decision = approvedOrder[iteration];
    if (!mostDistant || mostDistant.sampleId !== decision.sampleId) {
      warnings.push({ code: 'EXCLUSION_ORDER_INVALID', severity: 'blocking', message: `A exclusão de ${decision.sampleId} não segue a ordem sequencial da observação mais distante da média atual.`, sampleId: decision.sampleId });
      break;
    }
    if (!statisticallyFlagged) {
      warnings.push({ code: 'EXCLUSION_NOT_STATISTICALLY_SUPPORTED', severity: 'blocking', message: `A amostra ${decision.sampleId} não ultrapassa o valor crítico de Chauvenet nesta iteração.`, sampleId: decision.sampleId });
      break;
    }
    const approval = approvedOrder[iteration];
    if (!approval.reason?.trim() || !approval.actorId?.trim()) {
      warnings.push({ code: 'EXCLUSION_DECISION_INCOMPLETE', severity: 'blocking', message: 'Cada exclusão exige justificativa e responsável.', sampleId: decision.sampleId });
      break;
    }
    orderedExclusionIds.push(decision.sampleId);
    const index = remainingForReview.findIndex((row) => row.id === decision.sampleId);
    if (index >= 0) remainingForReview.splice(index, 1);
  }
  const outlierReview: FactorEngineResult['outlierReview'] = {
    method: criterion ? 'chauvenet' : 'not_selected',
    version: criterion?.version ?? null,
    sourceReferenceId: criterion?.sourceReferenceId ?? null,
    justification: criterion?.justification ?? null,
    actorId: criterion?.actorId ?? null,
    acceptedNormality: criterion?.acceptedNormality ?? false,
    orderedExclusionIds,
    candidateDistances,
  };

  if (warnings.some((warning) => warning.severity === 'blocking')) return blockResult(inputFingerprint, ledger, warnings);
  if (homogenizedValues.length < study.minimumIncludedSamples) {
    warnings.push({ code: 'SAMPLE_COUNT_BELOW_DECLARED_POLICY', severity: 'blocking', message: `Amostras incluídas (${homogenizedValues.length}) abaixo do mínimo operacional declarado (${study.minimumIncludedSamples}); isso não determina, por si só, grau normativo.` });
    return blockResult(inputFingerprint, ledger, warnings);
  }

  const original = coefficientOfVariation(originalValues);
  const adjusted = coefficientOfVariation(homogenizedValues);
  if (!original || !adjusted) {
    warnings.push({ code: 'SAMPLE_STATISTICS_UNAVAILABLE', severity: 'blocking', message: 'Não foi possível calcular estatísticas amostrais estáveis.' });
    return blockResult(inputFingerprint, ledger, warnings);
  }
  const mean = adjusted.mean;
  const medianValue = median(homogenizedValues);
  const estimateUnitValue = study.centralTendency === 'arithmetic_mean' ? mean : medianValue;
  const dispersionReductionPct = original.cv === 0 ? 0 : (original.cv - adjusted.cv) / original.cv * 100;
  const factorDiagnostics = study.factors.map((definition) => {
    const individuallyAdjusted = ledger.filter((sample) => sample.included).map((sample) => {
      const application = sample.factorApplications[definition.id];
      const factorValue = application?.status === 'applied' ? sample.appliedFactors[definition.id] : 1;
      return sample.offerAdjustedUnitValue * factorValue;
    });
    const individualStats = coefficientOfVariation(individuallyAdjusted);
    const individualCv = individualStats?.cv ?? original.cv;
    const status = individualCv < original.cv - 1e-10
      ? 'homogenizing' as const
      : individualCv > original.cv + 1e-10
        ? 'heterogenizing' as const
        : 'neutral' as const;
    return {
      factorId: definition.id,
      label: definition.label,
      coefficientOfVariationPct: individualCv,
      dispersionReductionPct: original.cv === 0 ? 0 : (original.cv - individualCv) / original.cv * 100,
      status,
    };
  });
  let status: FactorEngineResult['status'] = 'calculated';
  const outlierNeedsReview = warnings.some((warning) => warning.code === 'OUTLIER_CANDIDATE_REQUIRES_REVIEW');
  if (outlierNeedsReview) status = 'pending_review';
  const combinedNeedsReview = adjusted.cv > original.cv + 1e-10 || (original.cv > 1e-10 && adjusted.cv >= original.cv - 1e-10)
    || warnings.some((warning) => warning.code === 'FACTOR_OUTSIDE_SIMILARITY_RANGE');
  const individualNeedsReview = factorDiagnostics.some((diagnostic) => diagnostic.status === 'heterogenizing');
  if (combinedNeedsReview || individualNeedsReview) {
    if (!input.homogenizationReview?.accepted) {
      status = 'pending_review';
      warnings.push({
        code: warnings.some((warning) => warning.code === 'FACTOR_OUTSIDE_SIMILARITY_RANGE') ? 'FACTOR_SIMILARITY_RANGE_REVIEW' : combinedNeedsReview ? 'HOMOGENIZATION_NOT_DEMONSTRATED' : 'INDIVIDUAL_FACTOR_REQUIRES_REVIEW',
        severity: 'review',
        message: warnings.some((warning) => warning.code === 'FACTOR_OUTSIDE_SIMILARITY_RANGE')
          ? 'Há fator fora da faixa de semelhança declarada pelo estudo; a aplicação exige análise profissional documentada.'
          : combinedNeedsReview
          ? 'O conjunto de fatores não demonstrou redução do coeficiente de variação. A execução exige análise e decisão profissional; o motor não escolhe outro conjunto automaticamente.'
          : 'Ao menos um fator isolado aumenta a dispersão. A decisão deve considerar a aplicação conjunta, sem exclusão automática do fator.',
      });
    }
  }

  const sourceReferenceIds = [...new Set([
    study.sourceReferenceId,
    study.policyReferenceId,
    ...(criterion?.sourceReferenceId ? [criterion.sourceReferenceId] : []),
    ...input.samples.flatMap((sample) => sample.sourceReferenceIds),
  ])].sort();
  const formulaTrace = [
    { sequence: 1, expression: 'PUᵢ = preço totalᵢ / áreaᵢ', result: rawUnitValues.reduce((sum, value) => sum + value, 0) / rawUnitValues.length, unit: 'R$/m² (média dos preços unitários originais)', sourceReferenceIds },
    { sequence: 2, expression: 'PUofertaᵢ = PUᵢ × fator de oferta; transação confirmada permanece sem ajuste de oferta', result: original.mean, unit: 'R$/m² (média após ajuste de oferta)', sourceReferenceIds },
    { sequence: 3, expression: study.aggregationRule === 'multiplicative' ? 'Fconjuntoᵢ = produto dos fatores aplicáveis' : 'Fconjuntoᵢ = 1 + soma(Fⱼ − 1) dos fatores aplicáveis', result: aggregateFactors.reduce((sum, value) => sum + value, 0) / aggregateFactors.length, unit: 'média dos fatores conjuntos aplicados', sourceReferenceIds },
    { sequence: 4, expression: 'PUhomᵢ = PUofertaᵢ × Fconjuntoᵢ; avaliar CV antes/depois do conjunto', result: adjusted.cv, unit: '% de coeficiente de variação homogeneizado', sourceReferenceIds },
    { sequence: 5, expression: study.centralTendency === 'arithmetic_mean' ? 'Valor unitário = média aritmética dos PU homogeneizados' : 'Valor unitário = mediana dos PU homogeneizados', result: estimateUnitValue, unit: 'R$/m²', sourceReferenceIds },
    { sequence: 6, expression: 'Valor total = valor unitário × área do imóvel avaliando', result: estimateUnitValue * subject.area, unit: 'BRL', sourceReferenceIds },
  ];

  return {
    engineVersion: FACTOR_ENGINE_VERSION,
    status,
    inputFingerprint,
    estimateUnitValue: status === 'calculated' ? estimateUnitValue : null,
    estimateTotalValue: status === 'calculated' ? estimateUnitValue * subject.area : null,
    sampleLedger: ledger,
    factorDiagnostics,
    estimateStatistics: {
      count: homogenizedValues.length,
      mean,
      median: medianValue,
      standardDeviation: adjusted.standardDeviation,
      coefficientOfVariationPct: adjusted.cv,
      originalCoefficientOfVariationPct: original.cv,
      homogenizationCoefficientOfVariationPct: adjusted.cv,
      dispersionReductionPct,
      centralTendency: study.centralTendency,
    },
    warnings,
    outlierReview,
    formulaTrace,
  };
}

// Phase 3.1: versioned study scope, provenance and professional review gates are explicit by design.

// Factor direction and offer sequence are explicit inputs, never inferred defaults.
