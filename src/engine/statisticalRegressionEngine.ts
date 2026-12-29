import { fingerprintCalculationInput } from './calculationCore';

export const STATISTICAL_ENGINE_VERSION = 'comparative-ols/1.0.0';

export interface RegressionObservation {
  id: string;
  code: string;
  unitValue: number;
  predictors: Record<string, number>;
  sourceReferenceIds: string[];
}

export interface RegressionEngineInput {
  observations: RegressionObservation[];
  subjectPredictors: Record<string, number>;
  confidenceLevel: 0.8 | 0.9 | 0.95;
}

export interface RegressionEngineResult {
  engineVersion: typeof STATISTICAL_ENGINE_VERSION;
  status: 'calculated' | 'blocked';
  inputFingerprint: string;
  estimate: number | null;
  confidenceInterval: { level: number; min: number; max: number } | null;
  coefficients: Array<{ name: string; estimate: number; standardError: number; tStatistic: number }>;
  diagnostics: {
    observations: number;
    predictors: number;
    residualDegreesOfFreedom: number;
    rSquared: number;
    adjustedRSquared: number;
    residualStandardError: number;
    rmse: number;
    meanAbsoluteError: number;
    maxAbsoluteStandardizedResidual: number;
    maxLeverage: number;
    maxCooksDistance: number;
    vif: Record<string, number>;
    predictorRanges: Record<string, { min: number; max: number; subjectValue: number; extrapolated: boolean }>;
  } | null;
  residuals: Array<{ id: string; code: string; observed: number; predicted: number; residual: number; standardizedResidual: number; leverage: number; cooksDistance: number }>;
  warnings: Array<{ code: string; severity: 'info' | 'review' | 'blocking'; message: string }>;
}

type Matrix = number[][];

function dot(a: number[], b: number[]): number { return a.reduce((sum, value, index) => sum + value * b[index], 0); }
function transpose(a: Matrix): Matrix { return a[0].map((_, j) => a.map((row) => row[j])); }
function matVec(a: Matrix, x: number[]): number[] { return a.map((row) => dot(row, x)); }

/** Householder QR least squares; avoids forming/inverting X'X for coefficient estimation. */
function solveLeastSquares(input: Matrix, target: number[]): { beta: number[]; q: Matrix; r: Matrix } | null {
  const m = input.length, n = input[0]?.length ?? 0;
  if (m < n || n === 0) return null;
  const a = input.map((row) => [...row]);
  const q = Array.from({ length: m }, (_, i) => Array.from({ length: m }, (_, j) => i === j ? 1 : 0));
  for (let k = 0; k < n; k++) {
    const norm = Math.sqrt(a.slice(k).reduce((sum, row) => sum + row[k] ** 2, 0));
    if (norm < 1e-10) return null;
    const sign = a[k][k] >= 0 ? 1 : -1;
    const v = a.slice(k).map((row) => row[k]);
    v[0] += sign * norm;
    const vNorm = Math.sqrt(dot(v, v));
    if (vNorm < 1e-12) return null;
    for (let i = 0; i < v.length; i++) v[i] /= vNorm;
    for (let j = k; j < n; j++) {
      let projection = 0;
      for (let i = k; i < m; i++) projection += v[i - k] * a[i][j];
      for (let i = k; i < m; i++) a[i][j] -= 2 * v[i - k] * projection;
    }
    for (let j = 0; j < m; j++) {
      let projection = 0;
      for (let i = k; i < m; i++) projection += v[i - k] * q[i][j];
      for (let i = k; i < m; i++) q[i][j] -= 2 * v[i - k] * projection;
    }
  }
  const r = a.slice(0, n).map((row) => row.slice(0, n));
  const qty = matVec(transpose(q), target).slice(0, n);
  const beta = Array(n).fill(0);
  for (let i = n - 1; i >= 0; i--) {
    let value = qty[i];
    for (let j = i + 1; j < n; j++) value -= r[i][j] * beta[j];
    if (Math.abs(r[i][i]) < 1e-10) return null;
    beta[i] = value / r[i][i];
  }
  return { beta, q, r };
}

function invert(a: Matrix): Matrix | null {
  const n = a.length;
  const m = a.map((row, i) => [...row, ...Array.from({ length: n }, (_, j) => i === j ? 1 : 0)]);
  for (let c = 0; c < n; c++) {
    let pivot = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(m[r][c]) > Math.abs(m[pivot][c])) pivot = r;
    if (Math.abs(m[pivot][c]) < 1e-10) return null;
    [m[c], m[pivot]] = [m[pivot], m[c]];
    const divisor = m[c][c];
    for (let j = 0; j < 2 * n; j++) m[c][j] /= divisor;
    for (let r = 0; r < n; r++) if (r !== c) {
      const factor = m[r][c];
      for (let j = 0; j < 2 * n; j++) m[r][j] -= factor * m[c][j];
    }
  }
  return m.map((row) => row.slice(n));
}

function studentCritical(confidence: number, df: number): number {
  const z = confidence === 0.8 ? 1.2815515655 : confidence === 0.9 ? 1.644853627 : 1.959963985;
  if (df <= 0) return Number.NaN;
  if (df > 120) return z + (z ** 3 + z) / (4 * df);
  // Cornish-Fisher expansion, used for interval display only; not a normative grade classifier.
  return z + (z ** 3 + z) / (4 * df) + (5 * z ** 5 + 16 * z ** 3 + 3 * z) / (96 * df ** 2);
}

function fit(input: Matrix, y: number[]): { beta: number[]; fitted: number[]; residuals: number[]; xtxInverse: Matrix } | null {
  const solved = solveLeastSquares(input, y);
  if (!solved) return null;
  const fitted = matVec(input, solved.beta);
  const residuals = y.map((value, i) => value - fitted[i]);
  const xtxInverse = invert(input[0].map((_, i) => input[0].map((_, j) => input.reduce((sum, row) => sum + row[i] * row[j], 0))));
  if (!xtxInverse) return null;
  return { beta: solved.beta, fitted, residuals, xtxInverse };
}

export function runStatisticalRegressionEngine(input: RegressionEngineInput): RegressionEngineResult {
  const warnings: RegressionEngineResult['warnings'] = [];
  const names = Object.keys(input.subjectPredictors).sort();
  const fingerprint = fingerprintCalculationInput({ engineVersion: STATISTICAL_ENGINE_VERSION, input });
  const blocked = (code: string, message: string): RegressionEngineResult => {
    warnings.push({ code, severity: 'blocking', message });
    return { engineVersion: STATISTICAL_ENGINE_VERSION, status: 'blocked', inputFingerprint: fingerprint, estimate: null, confidenceInterval: null, coefficients: [], diagnostics: null, residuals: [], warnings };
  };
  if (!names.length) return blocked('NO_PREDICTORS', 'Informe ao menos uma variável independente.');
  if (!input.observations.length) return blocked('NO_OBSERVATIONS', 'A amostra estatística está vazia.');
  if (![0.8, 0.9, 0.95].includes(input.confidenceLevel)) return blocked('INVALID_CONFIDENCE_LEVEL', 'Nível de confiança não suportado.');
  for (const observation of input.observations) {
    if (!Number.isFinite(observation.unitValue) || observation.unitValue <= 0) return blocked('INVALID_DEPENDENT_VALUE', `Valor unitário inválido na amostra ${observation.code}.`);
    if (!observation.sourceReferenceIds.length) return blocked('MISSING_SOURCE', `Amostra ${observation.code} sem referência de origem.`);
    for (const name of names) if (!Number.isFinite(observation.predictors[name])) return blocked('MISSING_PREDICTOR', `Variável ${name} ausente ou inválida na amostra ${observation.code}.`);
  }
  for (const name of names) if (!Number.isFinite(input.subjectPredictors[name])) return blocked('INVALID_SUBJECT_PREDICTOR', `Variável ${name} ausente ou inválida no imóvel avaliando.`);
  const n = input.observations.length, p = names.length + 1, df = n - p;
  if (df <= 0) return blocked('INSUFFICIENT_DEGREES_OF_FREEDOM', `Graus de liberdade insuficientes: n=${n}, parâmetros=${p}; são necessárias mais observações que parâmetros.`);
  const x: Matrix = input.observations.map((observation) => [1, ...names.map((name) => observation.predictors[name])]);
  const y = input.observations.map((observation) => observation.unitValue);
  const model = fit(x, y);
  if (!model) return blocked('RANK_DEFICIENT_MODEL', 'Modelo singular ou com colinearidade perfeita; coeficientes não são identificáveis.');
  const meanY = y.reduce((sum, value) => sum + value, 0) / n;
  const sst = y.reduce((sum, value) => sum + (value - meanY) ** 2, 0);
  const sse = model.residuals.reduce((sum, value) => sum + value ** 2, 0);
  if (sst <= 0) return blocked('ZERO_DEPENDENT_VARIANCE', 'A variável dependente não apresenta variância observada.');
  const r2 = Math.max(0, Math.min(1, 1 - sse / sst));
  const adjusted = 1 - (1 - r2) * (n - 1) / df;
  const mse = sse / df;
  const residualSe = Math.sqrt(mse);
  const estimate = [1, ...names.map((name) => input.subjectPredictors[name])].reduce((sum, value, i) => sum + value * model.beta[i], 0);
  const x0 = [1, ...names.map((name) => input.subjectPredictors[name])];
  const h0 = x0.reduce((sum, value, i) => sum + x0.reduce((inner, other, j) => inner + value * model.xtxInverse[i][j] * other, 0), 0);
  const meanSe = residualSe * Math.sqrt(Math.max(0, h0));
  const critical = studentCritical(input.confidenceLevel, df);
  const meanInterval = { min: estimate - critical * meanSe, max: estimate + critical * meanSe };
  const ranges: Record<string, { min: number; max: number; subjectValue: number; extrapolated: boolean }> = {};
  for (const name of names) {
    const values = input.observations.map((observation) => observation.predictors[name]);
    const min = Math.min(...values), max = Math.max(...values), subjectValue = input.subjectPredictors[name];
    const extrapolated = subjectValue < min || subjectValue > max;
    ranges[name] = { min, max, subjectValue, extrapolated };
    if (extrapolated) warnings.push({ code: 'EXTRAPOLATION', severity: 'review', message: `O imóvel avaliando está fora da faixa observada da variável ${name}; revisar enquadramento e limites aplicáveis.` });
  }
  const residuals = input.observations.map((observation, i) => {
    const leverage = x[i].reduce((sum, value, a) => sum + x[i].reduce((inner, other, b) => inner + value * model.xtxInverse[a][b] * other, 0), 0);
    const standardizedResidual = residualSe > 0 && leverage < 1 ? model.residuals[i] / (residualSe * Math.sqrt(1 - leverage)) : 0;
    const cooksDistance = mse > 0 && p * (1 - leverage) > 0 ? (model.residuals[i] ** 2 / (p * mse)) * (leverage / ((1 - leverage) ** 2)) : 0;
    return { id: observation.id, code: observation.code, observed: y[i], predicted: model.fitted[i], residual: model.residuals[i], standardizedResidual, leverage, cooksDistance };
  });
  const maxAbsStandardized = Math.max(...residuals.map((row) => Math.abs(row.standardizedResidual)));
  const maxLeverage = Math.max(...residuals.map((row) => row.leverage));
  const maxCook = Math.max(...residuals.map((row) => row.cooksDistance));
  if (maxAbsStandardized > 3) warnings.push({ code: 'LARGE_STANDARDIZED_RESIDUAL', severity: 'review', message: 'Há resíduo padronizado em módulo superior a 3; investigar a observação sem exclusão automática.' });
  if (maxCook > 4 / n) warnings.push({ code: 'INFLUENTIAL_OBSERVATION', severity: 'review', message: 'Há observação potencialmente influente pelo diagnóstico de distância de Cook; investigar sem exclusão automática.' });
  const vif: Record<string, number> = {};
  for (let index = 0; index < names.length; index++) {
    const target = input.observations.map((observation) => observation.predictors[names[index]]);
    const otherNames = names.filter((_, i) => i !== index);
    if (!otherNames.length) { vif[names[index]] = 1; continue; }
    const auxiliaryX = input.observations.map((observation) => [1, ...otherNames.map((name) => observation.predictors[name])]);
    const auxiliary = fit(auxiliaryX, target);
    if (!auxiliary) { vif[names[index]] = Number.POSITIVE_INFINITY; continue; }
    const avg = target.reduce((sum, value) => sum + value, 0) / n;
    const total = target.reduce((sum, value) => sum + (value - avg) ** 2, 0);
    const error = auxiliary.residuals.reduce((sum, value) => sum + value ** 2, 0);
    const auxR2 = total > 0 ? 1 - error / total : 1;
    vif[names[index]] = auxR2 >= 1 ? Number.POSITIVE_INFINITY : 1 / (1 - auxR2);
  }
  for (const [name, value] of Object.entries(vif)) if (!Number.isFinite(value) || value > 10) warnings.push({ code: 'MULTICOLLINEARITY', severity: 'review', message: `VIF elevado na variável ${name}; avaliar multicolinearidade.` });
  const coefficients = model.beta.map((value, i) => ({
    name: i === 0 ? 'Intercepto' : names[i - 1],
    estimate: value,
    standardError: Math.sqrt(Math.max(0, mse * model.xtxInverse[i][i])),
    tStatistic: Math.sqrt(Math.max(0, mse * model.xtxInverse[i][i])) > 0 ? value / Math.sqrt(Math.max(0, mse * model.xtxInverse[i][i])) : 0,
  }));
  const rmse = Math.sqrt(sse / n);
  const mae = model.residuals.reduce((sum, value) => sum + Math.abs(value), 0) / n;
  return {
    engineVersion: STATISTICAL_ENGINE_VERSION, status: 'calculated', inputFingerprint: fingerprint, estimate,
    confidenceInterval: { level: input.confidenceLevel, min: meanInterval.min, max: meanInterval.max },
    coefficients,
    diagnostics: { observations: n, predictors: names.length, residualDegreesOfFreedom: df, rSquared: r2, adjustedRSquared: adjusted, residualStandardError: residualSe, rmse, meanAbsoluteError: mae, maxAbsoluteStandardizedResidual: maxAbsStandardized, maxLeverage, maxCooksDistance: maxCook, vif, predictorRanges: ranges },
    residuals,
    warnings,
  };
}
