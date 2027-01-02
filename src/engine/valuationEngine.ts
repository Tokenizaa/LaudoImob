import type { MarketSample, ValuationMethod } from '../types/domain.ts';

export interface ResidualPoint {
  code: string;
  observed: number;
  predicted: number;
  residual: number;
  standardizedResidual: number;
  isOutlier: boolean;
}

export interface RegressionCoefficient {
  name: string;
  estimate: number;
  stdError: number;
  tStatistic: number;
  significantAt90: boolean;
}

export interface SanitizationExcludedItem {
  code: string;
  unitPrice: number;
  reason: string;
}

export interface ComparativeDirectResult {
  method: 'comparativo_direto';
  mode: 'homogeneizacao_fatores' | 'regressao_linear';
  modelName: string;
  validSamplesCount: number;
  excludedSamplesCount: number;
  offerCount: number;
  transactionCount: number;
  demoSamplesCount: number;
  warnings: string[];
  canReportCentralEstimate: boolean;
  sanitizationRange: { min: number; max: number; mean: number; amplitudePct: number };
  sanitizationDiagnostics?: {
    method: string;
    iqrLower: number;
    iqrUpper: number;
    chauvenetThreshold: number;
    chauvenetFlaggedCodes: string[];
    excludedItems: SanitizationExcludedItem[];
  };
  estimatedUnitValue: number;
  estimatedTotalValue: number;
  /** Intervalo de confiança de 80% usado na classificação da precisão: estimativa central para fatores e média condicional para regressão. */
  interval80: { min: number; max: number; amplitudePct: number };
  /** Intervalo de confiança da média esperada (E[Y|x0]). */
  confidenceInterval80?: { min: number; max: number; amplitudePct: number };
  /** Intervalo de predição para nova observação individual (Y|x0). */
  predictionInterval80?: { min: number; max: number; amplitudePct: number };
  meanSe?: number;
  predictionSe?: number;
  arbitrio15: { min: number; max: number };
  rSquared?: number;
  adjustedRSquared?: number;
  fStatistic?: number;
  stdError?: number;
  extrapolatedVariables?: string[];
  coefficients?: RegressionCoefficient[];
  residuals?: ResidualPoint[];
  homogenizedSamples: Array<{
    code: string;
    rawUnitPrice: number;
    homogenizedUnitPrice: number;
    totalFactor: number;
    excluded: boolean;
    withinSanitization: boolean;
    sanitizationReason?: string;
  }>;
  framingGrade: string;
  precisionGrade: string;
  formulaTrace: string[];
  inputHash: string;
  calculatedAt: string;
}

export interface EvolutivoInput {
  landValue: number;
  builtArea: number;
  unitConstructionCost: number;
  apparentAge: number;
  usefulLife: number;
  heideckeCode: 'A' | 'B' | 'C' | 'D' | 'E' | 'F' | 'G' | 'H';
  commercializationFactor: number;
}

export interface EvolutivoResult {
  method: 'evolutivo';
  modelName: string;
  landValue: number;
  reproductionCostNew: number;
  depreciationCoeff: number;
  depreciatedBuildingValue: number;
  commercializationFactor: number;
  estimatedTotalValue: number;
  estimatedUnitValue: number;
  warnings: string[];
  formulaTrace: string[];
  inputHash: string;
  calculatedAt: string;
}

export interface InvolutivoInput {
  vgvTotal: number;
  landArea?: number;
  builtArea: number;
  constructionCostPerSqm: number;
  bdiPct: number;
  taxesAndSalesPct: number;
  developerMarginPct: number;
  projectMonths: number;
  monthlyDiscountRatePct: number;
}

export interface InvolutivoResult {
  method: 'involutivo';
  modelName: string;
  vgvTotal: number;
  hardCost: number;
  bdiCost: number;
  taxesAndSalesCost: number;
  developerMargin: number;
  nominalResidualLand: number;
  presentResidualLand: number;
  estimatedUnitValue: number;
  warnings: string[];
  formulaTrace: string[];
  inputHash: string;
  calculatedAt: string;
}

export interface CapitalizacaoInput {
  monthlyGrossRent: number;
  vacancyRatePct: number;
  operatingExpensesPct: number;
  monthlyCapRatePct: number;
  projectionMonths: number;
  discountRateMonthlyPct: number;
  residualSaleValue: number;
}

export interface CapitalizacaoResult {
  method: 'capitalizacao_renda';
  modelName: string;
  annualNetOperatingIncome: number;
  monthlyNetOperatingIncome: number;
  annualCapRatePct: number;
  directCapitalizationValue: number;
  dcfPresentValue: number;
  sensitivity: Array<{ annualRatePct: number; value: number }>;
  warnings: string[];
  formulaTrace: string[];
  inputHash: string;
  calculatedAt: string;
}

/** Simple deterministic FNV-1a hex hash for reproducible calculation memory logs. */
export function computeInputHash(payload: unknown): string {
  const str = JSON.stringify(payload);
  let hash = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return `BT-${(hash >>> 0).toString(16).toUpperCase().padStart(8, '0')}`;
}

/** Ross-Heidecke state coefficients (Heidecke c-factor table). */
const HEIDECKE_TABLE: Record<EvolutivoInput['heideckeCode'], number> = {
  A: 0.0,
  B: 0.0032,
  C: 0.0252,
  D: 0.0809,
  E: 0.181,
  F: 0.332,
  G: 0.526,
  H: 0.752,
};

/** Invert a square matrix via Gauss-Jordan elimination with partial pivoting. */
function invertMatrix(matrix: number[][]): number[][] | null {
  const n = matrix.length;
  const aug = matrix.map((row, i) => [
    ...row,
    ...Array.from({ length: n }, (_, j) => (i === j ? 1 : 0)),
  ]);

  for (let col = 0; col < n; col++) {
    let pivotRow = col;
    for (let r = col + 1; r < n; r++) {
      if (Math.abs(aug[r][col]) > Math.abs(aug[pivotRow][col])) {
        pivotRow = r;
      }
    }
    if (Math.abs(aug[pivotRow][col]) < 1e-10) {
      return null; // Singular / collinear matrix
    }
    [aug[col], aug[pivotRow]] = [aug[pivotRow], aug[col]];
    const pivot = aug[col][col];
    for (let j = 0; j < 2 * n; j++) {
      aug[col][j] /= pivot;
    }
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const factor = aug[r][col];
      for (let j = 0; j < 2 * n; j++) {
        aug[r][j] -= factor * aug[col][j];
      }
    }
  }
  return aug.map((row) => row.slice(n));
}

function multiplyMatrixVector(M: number[][], v: number[]): number[] {
  return M.map((row) => row.reduce((sum, val, idx) => sum + val * v[idx], 0));
}

function transpose(M: number[][]): number[][] {
  return M[0].map((_, col) => M.map((row) => row[col]));
}

function multiplyMatrices(A: number[][], B: number[][]): number[][] {
  const rows = A.length;
  const cols = B[0].length;
  const mid = B.length;
  const out = Array.from({ length: rows }, () => Array(cols).fill(0));
  for (let i = 0; i < rows; i++) {
    for (let k = 0; k < mid; k++) {
      for (let j = 0; j < cols; j++) {
        out[i][j] += A[i][k] * B[k][j];
      }
    }
  }
  return out;
}

/** Two-tailed Student-t critical values for 80% confidence (alpha = 0.20), df = 1..30 */
const T80_TABLE = [
  3.0777, 1.8856, 1.6377, 1.5332, 1.4759, 1.4398, 1.4149, 1.3968, 1.383, 1.3722,
  1.3634, 1.3562, 1.3502, 1.345, 1.3406, 1.3368, 1.3334, 1.3304, 1.3277, 1.3253,
  1.3232, 1.3212, 1.3195, 1.3178, 1.3163, 1.315, 1.3137, 1.3125, 1.3114, 1.3104,
];

/** Two-tailed Student-t critical values for 90% confidence (alpha = 0.10), df = 1..30 */
const T90_TABLE = [
  6.3138, 2.92, 2.3534, 2.1318, 2.015, 1.9432, 1.8946, 1.8595, 1.8331, 1.8125,
  1.7959, 1.7823, 1.7709, 1.7613, 1.7531, 1.7459, 1.7396, 1.7341, 1.7291, 1.7247,
  1.7207, 1.7171, 1.7139, 1.7109, 1.7081, 1.7056, 1.7033, 1.7011, 1.6991, 1.6973,
];

/** Cornish-Fisher approximation for df > 30 */
function tCriticalApprox(z: number, df: number): number {
  const z3 = z * z * z;
  const z5 = z3 * z * z;
  return z + (z3 + z) / (4 * df) + (5 * z5 + 16 * z3 + 3 * z) / (96 * df * df);
}

/** Two-tailed Student-t critical value for 80% confidence (alpha = 0.20) */
export function tCritical80(df: number): number {
  const d = Math.max(1, Math.floor(df));
  if (d <= 30) return T80_TABLE[d - 1];
  return tCriticalApprox(1.28155, d);
}

/** Two-tailed Student-t critical value for 90% confidence (alpha = 0.10) */
export function tCritical90(df: number): number {
  const d = Math.max(1, Math.floor(df));
  if (d <= 30) return T90_TABLE[d - 1];
  return tCriticalApprox(1.64485, d);
}

/** Approximate Chauvenet critical |z| threshold for sample size n */
function chauvenetThresholdForN(n: number): number {
  if (n <= 3) return 1.38;
  if (n <= 4) return 1.54;
  if (n <= 5) return 1.65;
  if (n <= 6) return 1.73;
  if (n <= 7) return 1.8;
  if (n <= 8) return 1.86;
  if (n <= 10) return 1.96;
  if (n <= 12) return 2.04;
  if (n <= 15) return 2.13;
  if (n <= 20) return 2.24;
  if (n <= 30) return 2.39;
  if (n <= 50) return 2.58;
  return 2.81;
}

function quantileSorted(sorted: number[], q: number): number {
  if (sorted.length === 0) return 0;
  const pos = (sorted.length - 1) * q;
  const base = Math.floor(pos);
  const rest = pos - base;
  if (sorted[base + 1] !== undefined) {
    return sorted[base] + rest * (sorted[base + 1] - sorted[base]);
  }
  return sorted[base];
}

function countSampleProvenance(active: MarketSample[]): {
  offerCount: number;
  transactionCount: number;
  demoSamplesCount: number;
  warnings: string[];
} {
  let offerCount = 0;
  let transactionCount = 0;
  let demoSamplesCount = 0;
  const warnings: string[] = [];
  for (const s of active) {
    if (s.transactionType === 'transacao') {
      transactionCount++;
      if (s.factorOffer !== undefined && Math.abs(s.factorOffer - 1) > 1e-9) {
        warnings.push(`Amostra ${s.code}: transação realizada não pode receber fator de oferta diferente de 1,00.`);
      }
    } else {
      offerCount++;
      if (!Number.isFinite(s.factorOffer) || (s.factorOffer ?? 0) <= 0) {
        warnings.push(`Amostra ${s.code}: informe um fator de oferta positivo antes de calcular.`);
      }
      if (!s.factorOfferJustification?.trim()) {
        warnings.push(`Amostra ${s.code}: registre a justificativa técnica do fator de oferta antes de salvar a memória de cálculo.`);
      }
    }
    if (s.isDemo || s.source.trim().toUpperCase().startsWith('[DEMO]')) {
      demoSamplesCount++;
    }
  }
  if (demoSamplesCount > 0) {
    warnings.push(
      `ATENÇÃO: ${demoSamplesCount} amostra(s) demonstrativa(s) [DEMO] estão incluídas neste cálculo. Não utilize este resultado como avaliação real.`,
    );
  }
  return { offerCount, transactionCount, demoSamplesCount, warnings };
}

/** Referência NBR 14653-2 — amplitude do intervalo de confiança de 80%. O enquadramento também depende dos demais requisitos normativos. */
export function classifyPrecision(intervalAmplitudePct: number): string {
  if (!Number.isFinite(intervalAmplitudePct) || intervalAmplitudePct <= 0) return 'Não aplicável';
  if (intervalAmplitudePct <= 30) return 'Grau III (referência ≤ 30% — validar requisitos)';
  if (intervalAmplitudePct <= 40) return 'Grau II (referência > 30% e ≤ 40% — validar requisitos)';
  if (intervalAmplitudePct <= 50) return 'Grau I (referência > 40% e ≤ 50% — validar requisitos)';
  return 'Sem grau de precisão (amplitude > 50% — justificar no diagnóstico de mercado)';
}

export function isDemoMarketSample(sample: Pick<MarketSample, 'isDemo' | 'source'>): boolean {
  return sample.isDemo === true || String(sample.source || '').trim().toUpperCase().startsWith('[DEMO]');
}

/**
 * Fail-closed evidence gate: non-demo samples must originate from a reviewed market
 * candidate and retain its immutable source snapshot and explicit area classification.
 * PostgreSQL independently enforces the reviewer decision and snapshot equality.
 */
export function assertApprovedMarketSampleProvenance(samples: MarketSample[]): void {
  const invalid = samples.filter((sample) =>
    !isDemoMarketSample(sample) &&
    !sample.excluded &&
    sample.totalPrice > 0 &&
    sample.area > 0 &&
    (
      !sample.sourceCandidateId ||
      !/^[a-f0-9]{64}$/i.test(String(sample.snapshotSha256 || '')) ||
      !sample.sourceSnapshot ||
      typeof sample.sourceSnapshot !== 'object' ||
      !sample.areaType ||
      sample.areaType === 'nao_identificada'
    ),
  );
  if (invalid.length > 0) {
    const codes = invalid.slice(0, 8).map((sample) => sample.code).join(', ');
    throw new Error(
      `Cálculo bloqueado: ${invalid.length} amostra(s) sem candidato aprovado, tipo de área e snapshot SHA-256 verificável (${codes}). Revise e incorpore as evidências pela pesquisa de mercado.`,
    );
  }
}

export function runFactorHomogenization(
  samples: MarketSample[],
  subjectArea: number,
): ComparativeDirectResult {
  assertApprovedMarketSampleProvenance(samples);
  const warnings: string[] = [];
  const demoSamplesCount = samples.filter(isDemoMarketSample).length;
  const active = samples.filter((s) => !isDemoMarketSample(s) && !s.excluded && s.totalPrice > 0 && s.area > 0);
  const excludedCount = samples.length - active.length;
  const inputHash = computeInputHash({
    mode: 'fatores',
    subjectArea,
    samples: samples.map((sample) => ({
      id: sample.id, code: sample.code, totalPrice: sample.totalPrice, area: sample.area, excluded: sample.excluded, exclusionReason: sample.exclusionReason,
      transactionType: sample.transactionType, factorOffer: sample.factorOffer,
      factorOfferJustification: sample.factorOfferJustification, factorLocation: sample.factorLocation,
      factorConservation: sample.factorConservation, factorArea: sample.factorArea,
      source: sample.source, listingUrl: sample.listingUrl, sourceCandidateId: sample.sourceCandidateId, snapshotSha256: sample.snapshotSha256, isDemo: sample.isDemo,
    })),
  });
  const prov = countSampleProvenance(active);
  prov.demoSamplesCount = demoSamplesCount;
  warnings.push(...prov.warnings);
  if (demoSamplesCount > 0) warnings.push(`${demoSamplesCount} amostra(s) demonstrativa(s) [DEMO] foram excluídas do conjunto de cálculo real.`);
  const subjectAreaValid = Number.isFinite(subjectArea) && subjectArea > 0;
  if (!subjectAreaValid) warnings.push('Informe a área técnica válida do imóvel avaliando antes de calcular.');

  const homogenizedAll: ComparativeDirectResult['homogenizedSamples'] = samples.map((s) => {
    const rawUnitPrice = s.area > 0 ? s.totalPrice / s.area : 0;
    const fOffer = s.transactionType === 'transacao' ? 1 : s.factorOffer && s.factorOffer > 0 ? s.factorOffer : 1;
    const fLoc = s.factorLocation && s.factorLocation > 0 ? s.factorLocation : 1;
    const fCons = s.factorConservation && s.factorConservation > 0 ? s.factorConservation : 1;
    const fArea = s.factorArea && s.factorArea > 0 ? s.factorArea : 1;
    const totalFactor = fOffer * fLoc * fCons * fArea;
    return {
      code: s.code,
      rawUnitPrice,
      homogenizedUnitPrice: rawUnitPrice * totalFactor,
      totalFactor,
      excluded: Boolean(s.excluded) || isDemoMarketSample(s),
      withinSanitization: !isDemoMarketSample(s),
      sanitizationReason: isDemoMarketSample(s) ? 'Amostra demonstrativa [DEMO] excluída de avaliações reais.' : undefined,
    };
  });

  if (active.length < 3 || !subjectAreaValid) {
    warnings.push(
      'Quantidade insuficiente de amostras válidas (mínimo 3 para tratamento por fatores). Não foi produzida estimativa central técnica.',
    );
    return {
      method: 'comparativo_direto',
      mode: 'homogeneizacao_fatores',
      modelName: 'Tratamento por Fatores (Homogeneização)',
      validSamplesCount: active.length,
      excludedSamplesCount: excludedCount,
      offerCount: prov.offerCount,
      transactionCount: prov.transactionCount,
      demoSamplesCount: prov.demoSamplesCount,
      warnings,
      canReportCentralEstimate: false,
      sanitizationRange: { min: 0, max: 0, mean: 0, amplitudePct: 0 },
      estimatedUnitValue: 0,
      estimatedTotalValue: 0,
      interval80: { min: 0, max: 0, amplitudePct: 0 },
      arbitrio15: { min: 0, max: 0 },
      homogenizedSamples: homogenizedAll,
      framingGrade: 'Não enquadrado (amostra insuficiente)',
      precisionGrade: 'Não aplicável',
      formulaTrace: [
        'PU_i = Preço_i / Área_i',
        'PU_hom,i = PU_i × F_oferta × F_localização × F_conservação × F_área',
        'Saneamento: faixa fixa [0,70 × μ ; 1,30 × μ] acompanhada de diagnóstico IQR e Chauvenet.',
      ],
      inputHash,
      calculatedAt: new Date().toISOString(),
    };
  }

  const activeItems = homogenizedAll.filter((h) => !h.excluded);
  const initialMean =
    activeItems.reduce((sum, h) => sum + h.homogenizedUnitPrice, 0) / activeItems.length;
  const initialVariance =
    activeItems.reduce((sum, h) => sum + Math.pow(h.homogenizedUnitPrice - initialMean, 2), 0) /
    (activeItems.length - 1);
  const initialSd = Math.sqrt(Math.max(0, initialVariance));
  const sortedPrices = [...activeItems.map((h) => h.homogenizedUnitPrice)].sort((a, b) => a - b);
  const q1 = quantileSorted(sortedPrices, 0.25);
  const q3 = quantileSorted(sortedPrices, 0.75);
  const iqr = q3 - q1;
  const iqrLower = Math.max(0, q1 - 1.5 * iqr);
  const iqrUpper = q3 + 1.5 * iqr;
  const chauvenetLimit = chauvenetThresholdForN(activeItems.length);
  const chauvenetFlaggedCodes: string[] = [];
  const excludedItems: SanitizationExcludedItem[] = homogenizedAll
    .filter((item) => Boolean(item.sanitizationReason))
    .map((item) => ({ code: item.code, unitPrice: item.homogenizedUnitPrice, reason: item.sanitizationReason! }));

  const sanMin = initialMean * 0.7;
  const sanMax = initialMean * 1.3;

  homogenizedAll.forEach((h) => {
    if (!h.excluded) {
      h.withinSanitization = h.homogenizedUnitPrice >= sanMin && h.homogenizedUnitPrice <= sanMax;
      if (!h.withinSanitization) {
        const reason = `Fora da faixa fixa ±30% [R$ ${sanMin.toFixed(2)} ; R$ ${sanMax.toFixed(2)}]/m²`;
        h.sanitizationReason = reason;
        excludedItems.push({ code: h.code, unitPrice: h.homogenizedUnitPrice, reason });
      }
      if (initialSd > 0 && Math.abs(h.homogenizedUnitPrice - initialMean) / initialSd > chauvenetLimit) {
        chauvenetFlaggedCodes.push(h.code);
      }
      if (h.totalFactor < 0.5 || h.totalFactor > 2.0) {
        warnings.push(`Amostra ${h.code}: fator resultante ${h.totalFactor.toFixed(2)} fora da faixa usual (0,50 a 2,00).`);
      }
    }
  });

  if (chauvenetFlaggedCodes.length > 0) {
    warnings.push(
      `Diagnóstico Chauvenet (|z| > ${chauvenetLimit.toFixed(2)}): ${chauvenetFlaggedCodes.join(', ')} sinalizada(s) como ponto(s) atípico(s) potencial(is).`,
    );
  }

  const sanitized = homogenizedAll.filter((h) => !h.excluded && h.withinSanitization);
  if (sanitized.length < 3) {
    warnings.push(
      'Após saneamento (±30%), restaram menos de 3 amostras coerentes. Nenhuma estimativa central foi produzida.',
    );
    return {
      method: 'comparativo_direto',
      mode: 'homogeneizacao_fatores',
      modelName: 'Tratamento por Fatores (Homogeneização)',
      validSamplesCount: sanitized.length,
      excludedSamplesCount: excludedCount + (activeItems.length - sanitized.length),
      offerCount: prov.offerCount,
      transactionCount: prov.transactionCount,
      demoSamplesCount: prov.demoSamplesCount,
      warnings,
      canReportCentralEstimate: false,
      sanitizationRange: { min: sanMin, max: sanMax, mean: initialMean, amplitudePct: initialMean > 0 ? (initialSd / initialMean) * 100 : 0 },
      sanitizationDiagnostics: {
        method: 'Faixa fixa ±30% sobre média homogeneizada (com diagnósticos complementares IQR e Chauvenet)',
        iqrLower,
        iqrUpper,
        chauvenetThreshold: chauvenetLimit,
        chauvenetFlaggedCodes,
        excludedItems,
      },
      estimatedUnitValue: 0,
      estimatedTotalValue: 0,
      interval80: { min: 0, max: 0, amplitudePct: 0 },
      confidenceInterval80: { min: 0, max: 0, amplitudePct: 0 },
      predictionInterval80: { min: 0, max: 0, amplitudePct: 0 },
      meanSe: 0,
      predictionSe: 0,
      arbitrio15: { min: 0, max: 0 },
      stdError: 0,
      homogenizedSamples: homogenizedAll,
      framingGrade: 'Não enquadrado (amostra insuficiente após saneamento)',
      precisionGrade: 'Não aplicável',
      formulaTrace: [
        'PU_i = Preço_i / Área_i',
        'PU_hom,i = PU_i × F_oferta × F_localização × F_conservação × F_área',
        `Saneamento ±30%: restaram ${sanitized.length} amostras válidas; mínimo de 3 não atingido.`,
      ],
      inputHash,
      calculatedAt: new Date().toISOString(),
    };
  }

  const base = sanitized;
  const n = base.length;
  const mean = base.reduce((sum, h) => sum + h.homogenizedUnitPrice, 0) / n;
  const variance =
    base.reduce((sum, h) => sum + Math.pow(h.homogenizedUnitPrice - mean, 2), 0) / (n - 1);
  const stdDev = Math.sqrt(variance);
  const seMean = stdDev / Math.sqrt(n);
  const sePrediction = stdDev * Math.sqrt(1 + 1 / n);
  const t80 = tCritical80(n - 1);
  const halfWidthMean = t80 * seMean;
  const halfWidthPred = t80 * sePrediction;
  const min80 = Math.max(0, mean - halfWidthMean);
  const max80 = mean + halfWidthMean;
  const predMin80 = Math.max(0, mean - halfWidthPred);
  const predMax80 = mean + halfWidthPred;
  const amplitudePct = mean > 0 ? ((max80 - min80) / mean) * 100 : 0;
  const predAmplitudePct = mean > 0 ? ((predMax80 - predMin80) / mean) * 100 : 0;

  let framingGrade = 'Grau I indicativo (verificar requisitos NBR 14653-2 — sem certificação automática)';
  if (n >= 12 && sanitized.length === activeItems.length && warnings.length === 0) {
    framingGrade = 'Grau III potencial (sujeito à validação integral do avaliador)';
  } else if (n >= 5 && warnings.length === 0) {
    framingGrade = 'Grau II potencial (sujeito à validação integral do avaliador)';
  } else {
    warnings.push('O enquadramento apresentado é indicativo e exige conferência integral dos demais critérios normativos pelo responsável técnico.');
  }

  const estTotal = mean * subjectArea;
  const cv = mean > 0 ? (stdDev / mean) * 100 : 0;
  if (cv > 30) {
    warnings.push(`Coeficiente de variação elevado (${cv.toFixed(1)}%). Amostra heterogênea — recomenda-se tratamento por inferência estatística.`);
  }

  return {
    method: 'comparativo_direto',
    mode: 'homogeneizacao_fatores',
    modelName: 'Tratamento por Fatores (Homogeneização)',
    validSamplesCount: n,
    excludedSamplesCount: excludedCount + (activeItems.length - sanitized.length),
    offerCount: prov.offerCount,
    transactionCount: prov.transactionCount,
    demoSamplesCount: prov.demoSamplesCount,
    warnings,
    canReportCentralEstimate: sanitized.length >= 3,
    sanitizationRange: { min: sanMin, max: sanMax, mean: initialMean, amplitudePct: cv },
    sanitizationDiagnostics: {
      method: 'Faixa fixa ±30% sobre média homogeneizada (com diagnósticos complementares IQR e Chauvenet)',
      iqrLower,
      iqrUpper,
      chauvenetThreshold: chauvenetLimit,
      chauvenetFlaggedCodes,
      excludedItems,
    },
    estimatedUnitValue: mean,
    estimatedTotalValue: estTotal,
    interval80: { min: min80 * subjectArea, max: max80 * subjectArea, amplitudePct },
    confidenceInterval80: { min: min80 * subjectArea, max: max80 * subjectArea, amplitudePct },
    predictionInterval80: { min: predMin80 * subjectArea, max: predMax80 * subjectArea, amplitudePct: predAmplitudePct },
    meanSe: seMean,
    predictionSe: sePrediction,
    arbitrio15: { min: estTotal * 0.85, max: estTotal * 1.15 },
    stdError: stdDev,
    homogenizedSamples: homogenizedAll,
    framingGrade,
    precisionGrade: classifyPrecision(amplitudePct),
    formulaTrace: [
      `n efetivo saneado = ${n} (ofertas = ${prov.offerCount}, transações = ${prov.transactionCount}, excluídas/fora faixa = ${excludedCount + (activeItems.length - sanitized.length)})`,
      `Base: ${prov.offerCount} oferta(s) com fator de oferta justificado; ${prov.transactionCount} transação(ões) com fator 1,00`,
      `PU_hom,i = (Preço_i / Área_i) × F_oferta × F_localização × F_conservação × F_área`,
      `Saneamento ±30%: [R$ ${sanMin.toFixed(2)} ; R$ ${sanMax.toFixed(2)}]/m² | Diagnóstico IQR: [R$ ${iqrLower.toFixed(2)} ; R$ ${iqrUpper.toFixed(2)}]/m²`,
      `Estimativa pontual unitária = R$ ${mean.toFixed(2)}/m² (DP = R$ ${stdDev.toFixed(2)}, CV = ${cv.toFixed(1)}%)`,
      `IC 80% média (t = ${t80.toFixed(3)}, gl = ${n - 1}): amplitude = ${amplitudePct.toFixed(1)}% | IP 80% individual: amplitude = ${predAmplitudePct.toFixed(1)}%`,
      `Valor Total (${subjectArea.toFixed(2)} m²) = R$ ${estTotal.toFixed(2)}`,
    ],
    inputHash,
    calculatedAt: new Date().toISOString(),
  };
}

export interface RegressionSubjectInput {
  area: number;
  locationIndex: number;
  ageYears: number;
}

export function runMultipleLinearRegression(
  samples: MarketSample[],
  subject: RegressionSubjectInput,
): ComparativeDirectResult {
  assertApprovedMarketSampleProvenance(samples);
  const warnings: string[] = [];
  const demoSamplesCount = samples.filter(isDemoMarketSample).length;
  const active = samples.filter((s) => !isDemoMarketSample(s) && !s.excluded && s.totalPrice > 0 && s.area > 0);
  const excludedCount = samples.length - active.length;
  const inputHash = computeInputHash({
    mode: 'ols',
    subject,
    samples: samples.map((sample) => ({
      id: sample.id, code: sample.code, totalPrice: sample.totalPrice, area: sample.area, excluded: sample.excluded, exclusionReason: sample.exclusionReason,
      transactionType: sample.transactionType, factorOffer: sample.factorOffer,
      factorOfferJustification: sample.factorOfferJustification, locationIndex: sample.locationIndex,
      ageYears: sample.ageYears, source: sample.source, listingUrl: sample.listingUrl,
      sourceCandidateId: sample.sourceCandidateId, snapshotSha256: sample.snapshotSha256, isDemo: sample.isDemo,
    })),
  });
  const prov = countSampleProvenance(active);
  prov.demoSamplesCount = demoSamplesCount;
  warnings.push(...prov.warnings);
  if (demoSamplesCount > 0) warnings.push(`${demoSamplesCount} amostra(s) demonstrativa(s) [DEMO] foram excluídas do conjunto de cálculo real.`);

  const baseHom = samples.map((s) => {
    const offerFactor = s.transactionType === 'transacao' ? 1 : (s.factorOffer && s.factorOffer > 0 ? s.factorOffer : 1);
    const rawUnitPrice = s.area > 0 ? s.totalPrice / s.area : 0;
    return {
    code: s.code,
    rawUnitPrice,
    homogenizedUnitPrice: rawUnitPrice * offerFactor,
    totalFactor: offerFactor,
    excluded: Boolean(s.excluded) || isDemoMarketSample(s),
    withinSanitization: !isDemoMarketSample(s),
    sanitizationReason: isDemoMarketSample(s) ? 'Amostra demonstrativa [DEMO] excluída de avaliações reais.' : undefined,
  }; });

  // Active independent variables only if they vary across the sample (prevents constant collinearity)
  const areas = active.map((s) => s.area);
  const hasCompleteLocs = active.every((s) => Number.isFinite(s.locationIndex) && (s.locationIndex ?? 0) > 0);
  const hasCompleteAges = active.every((s) => Number.isFinite(s.ageYears) && (s.ageYears ?? -1) >= 0);
  const locs = active.map((s) => s.locationIndex ?? Number.NaN);
  const ages = active.map((s) => s.ageYears ?? Number.NaN);
  const hasVariance = (arr: number[]) => arr.length > 1 && Math.max(...arr) - Math.min(...arr) > 1e-9;

  const useArea = hasVariance(areas);
  const useLoc = hasCompleteLocs && hasVariance(locs);
  const useAge = hasCompleteAges && hasVariance(ages);
  if (!hasCompleteLocs && active.some((s) => s.locationIndex !== undefined)) {
    warnings.push('Índice de localização preenchido apenas em parte das amostras; complete os dados ou remova a variável para evitar pressupostos implícitos.');
  }
  if (!hasCompleteAges && active.some((s) => s.ageYears !== undefined)) {
    warnings.push('Idade aparente preenchida apenas em parte das amostras; complete os dados ou remova a variável para evitar pressupostos implícitos.');
  }
  const invalidSubjectFields: string[] = [];
  if (!Number.isFinite(subject.area) || subject.area <= 0) invalidSubjectFields.push('área do avaliando');
  if (useLoc && (!Number.isFinite(subject.locationIndex) || subject.locationIndex <= 0)) invalidSubjectFields.push('índice de localização do avaliando');
  if (useAge && (!Number.isFinite(subject.ageYears) || subject.ageYears < 0)) invalidSubjectFields.push('idade aparente do avaliando');
  if (invalidSubjectFields.length > 0) warnings.push(`Informe valores válidos para: ${invalidSubjectFields.join(', ')}.`);
  const varNames = ['Intercepto'];
  if (useArea) varNames.push('Área (m²)');
  if (useLoc) varNames.push('Índice Localização');
  if (useAge) varNames.push('Idade (anos)');

  const p = varNames.length;
  const k = p - 1;
  const n = active.length;

  if (n < p + 2 || invalidSubjectFields.length > 0) {
    warnings.push(
      `Graus de liberdade insuficientes para regressão múltipla (n=${n}, parâmetros=${p}, mínimo exigido n ≥ ${p + 2}). Inclua mais amostras válidas ou reduza variáveis.`,
    );
    return {
      method: 'comparativo_direto',
      mode: 'regressao_linear',
      modelName: 'Inferência Estatística — Regressão Linear Múltipla (OLS)',
      validSamplesCount: n,
      excludedSamplesCount: excludedCount,
      offerCount: prov.offerCount,
      transactionCount: prov.transactionCount,
      demoSamplesCount: prov.demoSamplesCount,
      warnings,
      canReportCentralEstimate: false,
      sanitizationRange: { min: 0, max: 0, mean: 0, amplitudePct: 0 },
      estimatedUnitValue: 0,
      estimatedTotalValue: 0,
      interval80: { min: 0, max: 0, amplitudePct: 0 },
      arbitrio15: { min: 0, max: 0 },
      homogenizedSamples: baseHom,
      framingGrade: 'Não enquadrado (n insuficiente)',
      precisionGrade: 'Não aplicável',
      formulaTrace: ['Modelo OLS: Y = Xβ + ε (mínimo n ≥ p + 2 para cálculo de variância residual)', ...(invalidSubjectFields.length ? [`Entradas inválidas: ${invalidSubjectFields.join(', ')}.`] : [])],
      inputHash,
      calculatedAt: new Date().toISOString(),
    };
  }

  const X: number[][] = active.map((s) => {
    const row = [1];
    if (useArea) row.push(s.area);
    if (useLoc) row.push(s.locationIndex ?? 1);
    if (useAge) row.push(s.ageYears ?? 0);
    return row;
  });
  const Y: number[] = active.map((s) => (s.totalPrice / s.area) * (s.transactionType === 'transacao' ? 1 : (s.factorOffer && s.factorOffer > 0 ? s.factorOffer : 1)));

  const Xt = transpose(X);
  const XtX = multiplyMatrices(Xt, X);
  const XtXInv = invertMatrix(XtX);

  if (!XtXInv) {
    warnings.push(
      'Matriz XᵀX singular (multicolinearidade perfeita entre variáveis explicativas). Ajuste os dados ou utilize o método por fatores.',
    );
    return {
      method: 'comparativo_direto',
      mode: 'regressao_linear',
      modelName: 'Inferência Estatística — Regressão Linear Múltipla (OLS)',
      validSamplesCount: n,
      excludedSamplesCount: excludedCount,
      offerCount: prov.offerCount,
      transactionCount: prov.transactionCount,
      demoSamplesCount: prov.demoSamplesCount,
      warnings,
      canReportCentralEstimate: false,
      sanitizationRange: { min: 0, max: 0, mean: 0, amplitudePct: 0 },
      estimatedUnitValue: 0,
      estimatedTotalValue: 0,
      interval80: { min: 0, max: 0, amplitudePct: 0 },
      arbitrio15: { min: 0, max: 0 },
      homogenizedSamples: baseHom,
      framingGrade: 'Rejeitado (multicolinearidade)',
      precisionGrade: 'Não aplicável',
      formulaTrace: ['β = (XᵀX)⁻¹ XᵀY — falhou por determinância nula'],
      inputHash,
      calculatedAt: new Date().toISOString(),
    };
  }

  const XtY = multiplyMatrixVector(Xt, Y);
  const beta = multiplyMatrixVector(XtXInv, XtY);
  const yMean = Y.reduce((a, b) => a + b, 0) / n;

  const yHat = X.map((row) => row.reduce((sum, xj, j) => sum + xj * beta[j], 0));
  const rawResiduals = Y.map((yi, i) => yi - yHat[i]);
  const sse = rawResiduals.reduce((sum, e) => sum + e * e, 0);
  const sst = Y.reduce((sum, yi) => sum + Math.pow(yi - yMean, 2), 0);
  const ssr = Math.max(0, sst - sse);
  const dfRes = n - p;
  const mse = dfRes > 0 ? sse / dfRes : 0;
  const stdError = Math.sqrt(mse);

  const rSquared = sst > 0 ? Math.max(0, Math.min(1, ssr / sst)) : 0;
  const adjustedRSquared =
    dfRes > 0 && sst > 0 ? 1 - (sse / dfRes) / (sst / (n - 1)) : 0;
  const fStatistic = k > 0 && mse > 0 ? ssr / k / mse : 0;

  const t90 = tCritical90(dfRes);
  const coefficients: RegressionCoefficient[] = varNames.map((name, j) => {
    const se = Math.sqrt(Math.max(0, mse * XtXInv[j][j]));
    const tStat = se > 0 ? beta[j] / se : 0;
    return {
      name,
      estimate: beta[j],
      stdError: se,
      tStatistic: tStat,
      significantAt90: Math.abs(tStat) >= t90,
    };
  });

  const residuals: ResidualPoint[] = active.map((s, i) => {
    const stdRes = stdError > 0 ? rawResiduals[i] / stdError : 0;
    return {
      code: s.code,
      observed: Y[i],
      predicted: yHat[i],
      residual: rawResiduals[i],
      standardizedResidual: stdRes,
      isOutlier: Math.abs(stdRes) > 2.0,
    };
  });

  const outlierCount = residuals.filter((r) => r.isOutlier).length;
  if (outlierCount > 0) {
    warnings.push(`${outlierCount} dado(s) com resíduo padronizado |z| > 2,0 (possível outlier). Avaliar justificativa técnica.`);
  }
  if (rSquared < 0.7) {
    warnings.push(`Coeficiente de determinação R² = ${rSquared.toFixed(3)} abaixo de 0,70. Poder explicativo moderado/baixo.`);
  }
  if (n < 3 * (k + 1)) {
    warnings.push(`Amostra abaixo da referência de 3×(k+1) = ${3 * (k + 1)} dados para maior robustez inferencial.`);
  }

  const x0 = [1];
  if (useArea) x0.push(subject.area);
  if (useLoc) x0.push(subject.locationIndex);
  if (useAge) x0.push(subject.ageYears);

  const estUnit = x0.reduce((sum, xj, j) => sum + xj * beta[j], 0);
  const leverageVec = multiplyMatrixVector(XtXInv, x0);
  const leverage = Math.max(0, x0.reduce((sum, xj, j) => sum + xj * leverageVec[j], 0));

  // CRITICAL OLS distinction:
  // - Confidence Interval for mean response E[Y|x0]: s * sqrt(h0)
  // - Prediction Interval for individual property Y|x0: s * sqrt(1 + h0)
  const meanSe = stdError * Math.sqrt(leverage);
  const predictionSe = stdError * Math.sqrt(1 + leverage);
  const t80 = tCritical80(dfRes);
  const estTotal = estUnit * subject.area;

  const confHalfUnit = t80 * meanSe;
  const confMinTotal = Math.max(0, (estUnit - confHalfUnit) * subject.area);
  const confMaxTotal = (estUnit + confHalfUnit) * subject.area;
  const confAmplitudePct = estTotal > 0 ? ((confMaxTotal - confMinTotal) / estTotal) * 100 : 0;

  const predHalfUnit = t80 * predictionSe;
  const predMinTotal = Math.max(0, (estUnit - predHalfUnit) * subject.area);
  const predMaxTotal = (estUnit + predHalfUnit) * subject.area;
  const predAmplitudePct = estTotal > 0 ? ((predMaxTotal - predMinTotal) / estTotal) * 100 : 0;

  // Check extrapolation across ALL active independent variables
  const extrapolatedVariables: string[] = [];
  if (useArea) {
    const minA = Math.min(...areas);
    const maxA = Math.max(...areas);
    if (subject.area < minA || subject.area > maxA) {
      extrapolatedVariables.push('Área (m²)');
      warnings.push(
        `Extrapolação detectada: área do avaliando (${subject.area} m²) fora da fronteira amostral [${minA} ; ${maxA} m²].`,
      );
    }
  }
  if (useLoc) {
    const minL = Math.min(...locs);
    const maxL = Math.max(...locs);
    if (subject.locationIndex < minL || subject.locationIndex > maxL) {
      extrapolatedVariables.push('Índice Localização');
      warnings.push(
        `Extrapolação detectada: índice de localização do avaliando (${subject.locationIndex.toFixed(2)}) fora da fronteira amostral [${minL.toFixed(2)} ; ${maxL.toFixed(2)}].`,
      );
    }
  }
  if (useAge) {
    const minAge = Math.min(...ages);
    const maxAge = Math.max(...ages);
    if (subject.ageYears < minAge || subject.ageYears > maxAge) {
      extrapolatedVariables.push('Idade (anos)');
      warnings.push(
        `Extrapolação detectada: idade do avaliando (${subject.ageYears} anos) fora da fronteira amostral [${minAge} ; ${maxAge} anos].`,
      );
    }
  }

  // Chauvenet diagnostic over Y for transparency
  const sortedY = [...Y].sort((a, b) => a - b);
  const q1 = quantileSorted(sortedY, 0.25);
  const q3 = quantileSorted(sortedY, 0.75);
  const iqr = q3 - q1;
  const chauvenetLimit = chauvenetThresholdForN(n);
  const chauvenetFlaggedCodes = residuals
    .filter((r) => Math.abs(r.standardizedResidual) > chauvenetLimit)
    .map((r) => r.code);

  let framingGrade = 'Grau I indicativo (inferência básica — sem certificação automática)';
  if (n >= 6 * (k + 1) && rSquared >= 0.75 && outlierCount === 0 && extrapolatedVariables.length === 0 && prov.demoSamplesCount === 0) {
    framingGrade = 'Grau III potencial (sujeito à validação integral de significância F, p-valores e pressupostos)';
  } else if (n >= 4 * (k + 1) && rSquared >= 0.65 && extrapolatedVariables.length === 0) {
    framingGrade = 'Grau II potencial (sujeito à validação integral de pressupostos e resíduos)';
  }

  return {
    method: 'comparativo_direto',
    mode: 'regressao_linear',
    modelName: `Regressão Linear Múltipla (OLS — ${varNames.slice(1).join(', ') || 'Intercepto'})`,
    validSamplesCount: n,
    excludedSamplesCount: excludedCount,
    offerCount: prov.offerCount,
    transactionCount: prov.transactionCount,
    demoSamplesCount: prov.demoSamplesCount,
    warnings,
    canReportCentralEstimate: estUnit > 0 && dfRes >= 2,
    sanitizationRange: {
      min: Math.min(...Y),
      max: Math.max(...Y),
      mean: yMean,
      amplitudePct: yMean > 0 ? ((Math.max(...Y) - Math.min(...Y)) / yMean) * 100 : 0,
    },
    sanitizationDiagnostics: {
      method: 'Resíduos padronizados OLS (|z| > 2,0) + diagnóstico complementar Chauvenet/IQR',
      iqrLower: Math.max(0, q1 - 1.5 * iqr),
      iqrUpper: q3 + 1.5 * iqr,
      chauvenetThreshold: chauvenetLimit,
      chauvenetFlaggedCodes,
      excludedItems: [],
    },
    estimatedUnitValue: Math.max(0, estUnit),
    estimatedTotalValue: Math.max(0, estTotal),
    // A classificação normativa de precisão usa o intervalo de confiança da tendência central; o intervalo de predição permanece disponível separadamente.
    interval80: { min: confMinTotal, max: confMaxTotal, amplitudePct: confAmplitudePct },
    confidenceInterval80: { min: confMinTotal, max: confMaxTotal, amplitudePct: confAmplitudePct },
    predictionInterval80: { min: predMinTotal, max: predMaxTotal, amplitudePct: predAmplitudePct },
    meanSe,
    predictionSe,
    arbitrio15: { min: Math.max(0, estTotal * 0.85), max: Math.max(0, estTotal * 1.15) },
    rSquared,
    adjustedRSquared,
    fStatistic,
    stdError,
    extrapolatedVariables,
    coefficients,
    residuals,
    homogenizedSamples: baseHom,
    framingGrade,
    precisionGrade: classifyPrecision(confAmplitudePct),
    formulaTrace: [
      `Equação estimada: PU = ${coefficients.map((c, idx) => `${idx === 0 ? '' : c.estimate >= 0 ? ' + ' : ' - '}${Math.abs(c.estimate).toFixed(2)}${idx === 0 ? '' : ` × [${c.name}]`}`).join('')}`,
      `n = ${n} (ofertas = ${prov.offerCount}, transações = ${prov.transactionCount}) | gl = ${dfRes} | t80 = ${t80.toFixed(3)} | t90 = ${t90.toFixed(3)}`,
      'Variável dependente: PU ajustado = (preço total / área) × fator de oferta para anúncios; transações realizadas usam fator 1,00.',
      `R² = ${rSquared.toFixed(4)} | R² ajust. = ${adjustedRSquared.toFixed(4)} | F = ${fStatistic.toFixed(2)} | s = R$ ${stdError.toFixed(2)}/m²`,
      `Alavancagem h₀ = ${leverage.toFixed(4)} | SE_média = R$ ${meanSe.toFixed(2)}/m² | SE_predição = R$ ${predictionSe.toFixed(2)}/m²`,
      `IC 80% média (E[Y|x₀]) amplitude = ${confAmplitudePct.toFixed(1)}% | IP 80% individual (Y|x₀) amplitude = ${predAmplitudePct.toFixed(1)}%`,
      `Valor Total estimado = R$ ${estTotal.toFixed(2)}`,
    ],
    inputHash,
    calculatedAt: new Date().toISOString(),
  };
}

export function runEvolutivo(input: EvolutivoInput): EvolutivoResult {
  const warnings: string[] = [];
  const invalid: string[] = [];
  if (!Number.isFinite(input.landValue) || input.landValue <= 0) invalid.push('valor do terreno maior que zero');
  if (!Number.isFinite(input.builtArea) || input.builtArea <= 0) invalid.push('área construída maior que zero');
  if (!Number.isFinite(input.unitConstructionCost) || input.unitConstructionCost <= 0) invalid.push('custo unitário de construção maior que zero');
  if (!Number.isFinite(input.apparentAge) || input.apparentAge < 0) invalid.push('idade aparente válida');
  if (!Number.isFinite(input.usefulLife) || input.usefulLife <= 0) invalid.push('vida útil maior que zero');
  if (!Object.prototype.hasOwnProperty.call(HEIDECKE_TABLE, input.heideckeCode)) invalid.push('estado de conservação pela escala Heidecke');
  if (!Number.isFinite(input.commercializationFactor) || input.commercializationFactor <= 0) invalid.push('fator de comercialização maior que zero');
  if (invalid.length > 0) {
    warnings.push(`Cálculo não executado. Informe: ${invalid.join('; ')}.`);
    return {
      method: 'evolutivo',
      modelName: 'Método Evolutivo (Ross-Heidecke)',
      landValue: input.landValue,
      reproductionCostNew: 0,
      depreciationCoeff: 0,
      depreciatedBuildingValue: 0,
      commercializationFactor: input.commercializationFactor,
      estimatedTotalValue: 0,
      estimatedUnitValue: 0,
      warnings,
      formulaTrace: ['Cálculo não executado por ausência ou invalidade de premissas obrigatórias.'],
      inputHash: computeInputHash(input),
      calculatedAt: new Date().toISOString(),
    };
  }
  const ageRatio = Math.min(1, Math.max(0, input.apparentAge / Math.max(1, input.usefulLife)));
  const rRoss = 0.5 * (ageRatio + ageRatio * ageRatio);
  const cHeidecke = HEIDECKE_TABLE[input.heideckeCode];
  // Ross-Heidecke depreciation factor: D = r + (1 - r) * c
  const depCoeff = Math.min(0.95, Math.max(0, rRoss + (1 - rRoss) * cHeidecke));
  const reproductionCostNew = input.builtArea * input.unitConstructionCost;
  const depreciatedBuildingValue = reproductionCostNew * (1 - depCoeff);
  const estimatedTotalValue = (input.landValue + depreciatedBuildingValue) * input.commercializationFactor;

  if (input.commercializationFactor < 0.7 || input.commercializationFactor > 1.35) {
    warnings.push('Fator de comercialização fora da faixa usual (0,70 a 1,35). Justificar tecnicamente com pesquisa de mercado.');
  }
  if (input.apparentAge > input.usefulLife) {
    warnings.push('Idade aparente superior à vida útil referencial — coeficiente limitado para evitar depreciação total.');
  }

  return {
    method: 'evolutivo',
    modelName: 'Método Evolutivo (Ross-Heidecke)',
    landValue: input.landValue,
    reproductionCostNew,
    depreciationCoeff: depCoeff,
    depreciatedBuildingValue,
    commercializationFactor: input.commercializationFactor,
    estimatedTotalValue,
    estimatedUnitValue: input.builtArea > 0 ? estimatedTotalValue / input.builtArea : 0,
    warnings,
    formulaTrace: [
      `CRN (Custo Reedição Novo) = ${input.builtArea.toFixed(2)} m² × R$ ${input.unitConstructionCost.toFixed(2)} = R$ ${reproductionCostNew.toFixed(2)}`,
      `Razão de idade (x) = ${input.apparentAge}/${input.usefulLife} = ${ageRatio.toFixed(3)} | r(Ross) = ${rRoss.toFixed(4)}`,
      `Heidecke (${input.heideckeCode}) c = ${cHeidecke.toFixed(4)} | D = r + (1 - r)·c = ${(depCoeff * 100).toFixed(2)}%`,
      `VB (Benfeitoria depreciada) = R$ ${depreciatedBuildingValue.toFixed(2)}`,
      `V_total = (V_T + V_B) × F_C = (R$ ${input.landValue.toFixed(2)} + R$ ${depreciatedBuildingValue.toFixed(2)}) × ${input.commercializationFactor.toFixed(2)} = R$ ${estimatedTotalValue.toFixed(2)}`,
    ],
    inputHash: computeInputHash(input),
    calculatedAt: new Date().toISOString(),
  };
}

export function runInvolutivo(input: InvolutivoInput): InvolutivoResult {
  const warnings: string[] = [];
  const invalid: string[] = [];
  if (!Number.isFinite(input.vgvTotal) || input.vgvTotal <= 0) invalid.push('VGV maior que zero');
  if (!Number.isFinite(input.landArea) || (input.landArea ?? 0) <= 0) invalid.push('área do terreno maior que zero');
  if (!Number.isFinite(input.builtArea) || input.builtArea <= 0) invalid.push('área construída maior que zero');
  if (!Number.isFinite(input.constructionCostPerSqm) || input.constructionCostPerSqm <= 0) invalid.push('custo de construção por m² maior que zero');
  if (!Number.isFinite(input.bdiPct) || input.bdiPct < 0 || input.bdiPct > 100) invalid.push('BDI entre 0% e 100%');
  if (!Number.isFinite(input.taxesAndSalesPct) || input.taxesAndSalesPct < 0 || input.taxesAndSalesPct > 100) invalid.push('tributos e comercialização entre 0% e 100%');
  if (!Number.isFinite(input.developerMarginPct) || input.developerMarginPct < 0 || input.developerMarginPct > 100) invalid.push('margem do incorporador entre 0% e 100%');
  if (!Number.isInteger(input.projectMonths) || input.projectMonths <= 0) invalid.push('prazo do empreendimento em meses inteiros maior que zero');
  if (!Number.isFinite(input.monthlyDiscountRatePct) || input.monthlyDiscountRatePct < 0 || input.monthlyDiscountRatePct > 100) invalid.push('taxa mensal de desconto entre 0% e 100%');
  if (invalid.length > 0) {
    warnings.push(`Cálculo não executado. Informe: ${invalid.join('; ')}.`);
    return {
      method: 'involutivo',
      modelName: 'Método Involutivo (Residual Estático / Descontado)',
      vgvTotal: input.vgvTotal,
      hardCost: 0,
      bdiCost: 0,
      taxesAndSalesCost: 0,
      developerMargin: 0,
      nominalResidualLand: 0,
      presentResidualLand: 0,
      estimatedUnitValue: 0,
      warnings,
      formulaTrace: ['Cálculo não executado por ausência ou invalidade de premissas obrigatórias.'],
      inputHash: computeInputHash(input),
      calculatedAt: new Date().toISOString(),
    };
  }
  const hardCost = input.builtArea * input.constructionCostPerSqm;
  const bdiCost = hardCost * (input.bdiPct / 100);
  const taxesAndSalesCost = input.vgvTotal * (input.taxesAndSalesPct / 100);
  const developerMargin = input.vgvTotal * (input.developerMarginPct / 100);
  const nominalResidualLand = input.vgvTotal - hardCost - bdiCost - taxesAndSalesCost - developerMargin;

  const rate = input.monthlyDiscountRatePct / 100;
  const discountFactor = Math.pow(1 + rate, Math.max(0, input.projectMonths));
  const presentResidualLand = nominalResidualLand / discountFactor;

  if (nominalResidualLand <= 0) {
    warnings.push('Valor residual do terreno negativo ou nulo. Empreendimento inviável sob as premissas informadas.');
  }
  if (input.projectMonths <= 0) {
    warnings.push('Prazo do empreendimento deve ser superior a zero meses para desconto adequado do fluxo.');
  }
  if (!Number.isFinite(input.landArea) || (input.landArea ?? 0) <= 0) {
    warnings.push('Informe a área do terreno para calcular o valor residual unitário corretamente.');
  }

  return {
    method: 'involutivo',
    modelName: 'Método Involutivo (Residual Estático / Descontado)',
    vgvTotal: input.vgvTotal,
    hardCost,
    bdiCost,
    taxesAndSalesCost,
    developerMargin,
    nominalResidualLand,
    presentResidualLand,
    estimatedUnitValue: (input.landArea ?? 0) > 0 ? presentResidualLand / (input.landArea ?? 1) : 0,
    warnings,
    formulaTrace: [
      `VGV total = R$ ${input.vgvTotal.toFixed(2)}`,
      `Custo direto de obra = R$ ${hardCost.toFixed(2)} | BDI (${input.bdiPct}%) = R$ ${bdiCost.toFixed(2)}`,
      `Tributos e comercialização (${input.taxesAndSalesPct}%) = R$ ${taxesAndSalesCost.toFixed(2)}`,
      `Lucro/margem do incorporador (${input.developerMarginPct}%) = R$ ${developerMargin.toFixed(2)}`,
      `Residual nominal = R$ ${nominalResidualLand.toFixed(2)} | Desconto (${input.monthlyDiscountRatePct}% a.m., ${input.projectMonths} m) → R$ ${presentResidualLand.toFixed(2)}`,
    ],
    inputHash: computeInputHash(input),
    calculatedAt: new Date().toISOString(),
  };
}

export function runCapitalizacaoRenda(input: CapitalizacaoInput): CapitalizacaoResult {
  const warnings: string[] = [];
  const invalid: string[] = [];
  if (!Number.isFinite(input.monthlyGrossRent) || input.monthlyGrossRent <= 0) invalid.push('aluguel bruto mensal maior que zero');
  if (!Number.isFinite(input.vacancyRatePct) || input.vacancyRatePct < 0 || input.vacancyRatePct > 100) invalid.push('vacância entre 0% e 100%');
  if (!Number.isFinite(input.operatingExpensesPct) || input.operatingExpensesPct < 0 || input.operatingExpensesPct > 100) invalid.push('despesas operacionais entre 0% e 100%');
  if (!Number.isFinite(input.monthlyCapRatePct) || input.monthlyCapRatePct <= 0 || input.monthlyCapRatePct > 100) invalid.push('taxa de capitalização mensal maior que zero e até 100%');
  if (!Number.isInteger(input.projectionMonths) || input.projectionMonths <= 0) invalid.push('prazo de projeção em meses inteiros maior que zero');
  if (!Number.isFinite(input.discountRateMonthlyPct) || input.discountRateMonthlyPct < 0 || input.discountRateMonthlyPct > 100) invalid.push('taxa mensal de desconto entre 0% e 100%');
  if (!Number.isFinite(input.residualSaleValue) || input.residualSaleValue < 0) invalid.push('valor residual de venda igual ou maior que zero');
  if (invalid.length > 0) {
    warnings.push(`Cálculo não executado. Informe: ${invalid.join('; ')}.`);
    return {
      method: 'capitalizacao_renda',
      modelName: 'Método da Capitalização da Renda (Direta + FCD)',
      annualNetOperatingIncome: 0,
      monthlyNetOperatingIncome: 0,
      annualCapRatePct: 0,
      directCapitalizationValue: 0,
      dcfPresentValue: 0,
      sensitivity: [],
      warnings,
      formulaTrace: ['Cálculo não executado por ausência ou invalidade de premissas obrigatórias.'],
      inputHash: computeInputHash(input),
      calculatedAt: new Date().toISOString(),
    };
  }
  const monthlyEffective = input.monthlyGrossRent * (1 - input.vacancyRatePct / 100);
  const monthlyNOI = monthlyEffective * (1 - input.operatingExpensesPct / 100);
  const annualNOI = monthlyNOI * 12;

  const monthlyCap = input.monthlyCapRatePct / 100;
  const annualCapRatePct = (Math.pow(1 + monthlyCap, 12) - 1) * 100;
  const directCapitalizationValue = monthlyNOI / monthlyCap;

  const disc = input.discountRateMonthlyPct / 100;
  let pvCashflows = 0;
  for (let m = 1; m <= input.projectionMonths; m++) {
    pvCashflows += monthlyNOI / Math.pow(1 + disc, m);
  }
  const pvResidual =
    input.residualSaleValue / Math.pow(1 + disc, Math.max(0, input.projectionMonths));
  const dcfPresentValue = pvCashflows + pvResidual;

  if (monthlyNOI <= 0) {
    warnings.push('Renda operacional líquida nula ou negativa. Verificar vacância e despesas operacionais.');
  }

  const sensitivity = [-1.5, -0.75, 0, 0.75, 1.5].map((delta) => {
    const rateAnnual = Math.max(2, annualCapRatePct + delta);
    return {
      annualRatePct: rateAnnual,
      value: annualNOI / (rateAnnual / 100),
    };
  });

  return {
    method: 'capitalizacao_renda',
    modelName: 'Método da Capitalização da Renda (Direta + FCD)',
    annualNetOperatingIncome: annualNOI,
    monthlyNetOperatingIncome: monthlyNOI,
    annualCapRatePct,
    directCapitalizationValue,
    dcfPresentValue,
    sensitivity,
    warnings,
    formulaTrace: [
      `Aluguel bruto mensal = R$ ${input.monthlyGrossRent.toFixed(2)} | Vacância = ${input.vacancyRatePct}% | Despesas = ${input.operatingExpensesPct}%`,
      `NOI mensal = R$ ${monthlyNOI.toFixed(2)} | NOI anual = R$ ${annualNOI.toFixed(2)}`,
      `Capitalização direta (i = ${input.monthlyCapRatePct}% a.m. ≈ ${annualCapRatePct.toFixed(2)}% a.a.) = R$ ${directCapitalizationValue.toFixed(2)}`,
      `FCD (${input.projectionMonths} meses a ${input.discountRateMonthlyPct}% a.m. + residual) = R$ ${dcfPresentValue.toFixed(2)}`,
    ],
    inputHash: computeInputHash(input),
    calculatedAt: new Date().toISOString(),
  };
}

export function getValuationMethodSummary(method: ValuationMethod): string {
  switch (method) {
    case 'comparativo_direto':
      return 'Indicado quando há dados de mercado contemporâneos e semelhantes suficientes.';
    case 'evolutivo':
      return 'Indicado quando o imóvel possui benfeitorias singulares sem comparáveis diretos completos.';
    case 'involutivo':
      return 'Indicado para glebas e terrenos com potencial de aproveitamento/incorporação eficiente.';
    case 'capitalizacao_renda':
      return 'Indicado para ativos geradores de renda (comerciais, industriais, locação estruturada).';
  }
}

export function formatBRL(value: number | undefined | null): string {
  if (typeof value !== 'number' || Number.isNaN(value)) return '—';
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(value);
}

export function formatNumber(value: number | undefined | null, decimals = 2): string {
  if (typeof value !== 'number' || Number.isNaN(value)) return '—';
  return new Intl.NumberFormat('pt-BR', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(value);
}
