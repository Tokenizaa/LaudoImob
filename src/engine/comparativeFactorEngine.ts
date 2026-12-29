import { fingerprintCalculationInput } from './calculationCore';

export const FACTOR_ENGINE_VERSION = 'comparative-factors/1.0.0';

export interface ExplicitFactor {
  value: number;
  justification: string;
  sourceReferenceId: string;
  applicability: string;
}

export interface FactorSampleInput {
  id: string;
  code: string;
  totalPrice: number;
  area: number;
  transactionType: 'oferta' | 'transacao';
  factors: {
    offer?: ExplicitFactor;
    location: ExplicitFactor;
    conservation: ExplicitFactor;
    area: ExplicitFactor;
  };
  excluded?: boolean;
  exclusionReason?: string;
  sourceReferenceIds: string[];
}

export interface FactorEngineInput {
  subjectArea: number;
  samples: FactorSampleInput[];
  approvedExclusions?: Array<{ sampleId: string; reason: string; actorId: string }>;
}

export interface FactorEngineResult {
  engineVersion: typeof FACTOR_ENGINE_VERSION;
  status: 'calculated' | 'blocked';
  inputFingerprint: string;
  estimateUnitValue: number | null;
  estimateTotalValue: number | null;
  sampleLedger: Array<{
    id: string;
    code: string;
    rawUnitValue: number;
    appliedFactors: Record<string, number>;
    totalFactor: number;
    homogenizedUnitValue: number;
    included: boolean;
    exclusionReason?: string;
    sourceReferenceIds: string[];
  }>;
  estimateStatistics: { count: number; mean: number; standardDeviation: number; coefficientOfVariationPct: number } | null;
  warnings: Array<{ code: string; severity: 'info' | 'review' | 'blocking'; message: string; sampleId?: string }>;
  formulaTrace: Array<{ sequence: number; expression: string; result: number; unit: string }>;
}

function validFactor(name: string, factor: ExplicitFactor | undefined, sampleId: string): string | null {
  if (!factor) return `Amostra ${sampleId}: fator ${name} ausente; não será presumido como 1,00.`;
  if (!Number.isFinite(factor.value) || factor.value <= 0) return `Amostra ${sampleId}: fator ${name} deve ser positivo e finito.`;
  if (!factor.justification.trim()) return `Amostra ${sampleId}: justificativa do fator ${name} ausente.`;
  if (!factor.sourceReferenceId.trim()) return `Amostra ${sampleId}: fonte do fator ${name} ausente.`;
  if (!factor.applicability.trim()) return `Amostra ${sampleId}: campo de aplicação do fator ${name} ausente.`;
  return null;
}

export function runComparativeFactorEngine(input: FactorEngineInput): FactorEngineResult {
  const warnings: FactorEngineResult['warnings'] = [];
  const fingerprint = fingerprintCalculationInput({ engineVersion: FACTOR_ENGINE_VERSION, input });
  if (!Number.isFinite(input.subjectArea) || input.subjectArea <= 0) {
    warnings.push({ code: 'INVALID_SUBJECT_AREA', severity: 'blocking', message: 'Área do imóvel avaliando deve ser positiva e finita.' });
  }
  if (!Array.isArray(input.samples) || input.samples.length === 0) {
    warnings.push({ code: 'EMPTY_SAMPLE', severity: 'blocking', message: 'Nenhuma amostra foi fornecida.' });
  }
  const approved = new Map((input.approvedExclusions ?? []).map((entry) => [entry.sampleId, entry]));
  const ledger: FactorEngineResult['sampleLedger'] = [];
  for (const sample of input.samples ?? []) {
    const errors: string[] = [];
    if (!Number.isFinite(sample.totalPrice) || sample.totalPrice <= 0) errors.push('preço total deve ser positivo e finito');
    if (!Number.isFinite(sample.area) || sample.area <= 0) errors.push('área deve ser positiva e finita');
    if (!sample.sourceReferenceIds.length) errors.push('fonte da amostra ausente');
    const factorNames: Array<keyof FactorSampleInput['factors']> = ['location', 'conservation', 'area'];
    for (const name of factorNames) {
      const error = validFactor(name, sample.factors[name], sample.id);
      if (error) errors.push(error);
    }
    if (sample.transactionType === 'oferta') {
      const error = validFactor('offer', sample.factors.offer, sample.id);
      if (error) errors.push(error);
    } else if (sample.factors.offer && Math.abs(sample.factors.offer.value - 1) > 1e-10) {
      errors.push(`Amostra ${sample.id}: transação confirmada não pode receber fator de oferta diferente de 1,00.`);
    }
    if (errors.length) {
      for (const message of errors) warnings.push({ code: 'INVALID_SAMPLE_INPUT', severity: 'blocking', message, sampleId: sample.id });
      continue;
    }
    const appliedFactors: Record<string, number> = {
      location: sample.factors.location.value,
      conservation: sample.factors.conservation.value,
      area: sample.factors.area.value,
    };
    if (sample.transactionType === 'oferta') appliedFactors.offer = sample.factors.offer!.value;
    const rawUnitValue = sample.totalPrice / sample.area;
    const totalFactor = Object.values(appliedFactors).reduce((product, value) => product * value, 1);
    const homogenizedUnitValue = rawUnitValue * totalFactor;
    const approvedExclusion = approved.get(sample.id);
    const manuallyExcluded = Boolean(sample.excluded || approvedExclusion);
    const exclusionReason = approvedExclusion?.reason ?? sample.exclusionReason;
    if (manuallyExcluded && !exclusionReason?.trim()) {
      warnings.push({ code: 'EXCLUSION_WITHOUT_REASON', severity: 'blocking', message: `Amostra ${sample.id}: exclusão sem justificativa registrada.`, sampleId: sample.id });
    }
    ledger.push({
      id: sample.id, code: sample.code, rawUnitValue, appliedFactors, totalFactor, homogenizedUnitValue,
      included: !manuallyExcluded, exclusionReason, sourceReferenceIds: [...sample.sourceReferenceIds],
    });
  }
  const included = ledger.filter((entry) => entry.included);
  const invalidIncluded = warnings.some((warning) => warning.severity === 'blocking');
  if (included.length < 3) warnings.push({ code: 'INSUFFICIENT_SAMPLE', severity: 'blocking', message: 'Menos de três amostras válidas incluídas. O motor não produz estimativa central; o enquadramento normativo depende dos requisitos aplicáveis e não é inferido por este mínimo operacional.' });
  if (invalidIncluded || included.length < 3) {
    return { engineVersion: FACTOR_ENGINE_VERSION, status: 'blocked', inputFingerprint: fingerprint, estimateUnitValue: null, estimateTotalValue: null, sampleLedger: ledger, estimateStatistics: null, warnings, formulaTrace: [] };
  }
  const values = included.map((entry) => entry.homogenizedUnitValue);
  const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
  const variance = values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / (values.length - 1);
  const sd = Math.sqrt(variance);
  const cv = mean === 0 ? 0 : (sd / mean) * 100;
  return {
    engineVersion: FACTOR_ENGINE_VERSION, status: 'calculated', inputFingerprint: fingerprint,
    estimateUnitValue: mean, estimateTotalValue: mean * input.subjectArea, sampleLedger: ledger,
    estimateStatistics: { count: values.length, mean, standardDeviation: sd, coefficientOfVariationPct: cv },
    warnings,
    formulaTrace: [
      { sequence: 1, expression: 'PUᵢ = preço totalᵢ / áreaᵢ', result: included.reduce((sum, entry) => sum + entry.rawUnitValue, 0), unit: 'R$/m² (soma dos PU originais)' },
      { sequence: 2, expression: 'Ftotalᵢ = produto dos fatores explicitamente informados', result: included.reduce((sum, entry) => sum + entry.totalFactor, 0), unit: 'soma dos fatores totais' },
      { sequence: 3, expression: 'PUhomᵢ = PUᵢ × Ftotalᵢ', result: mean, unit: 'R$/m² (média homogeneizada)' },
      { sequence: 4, expression: 'Valor estimado = média dos PU homogeneizados × área do avaliando', result: mean * input.subjectArea, unit: 'BRL' },
    ],
  };
}
