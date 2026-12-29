import { describe, expect, it } from 'vitest';
import { canonicalizeCalculationInput, fingerprintCalculationInput, fingerprintCalculationOutput, sha256Hex } from '../engine/calculationCore';
import { runComparativeFactorEngine } from '../engine/comparativeFactorEngine';
import { runStatisticalRegressionEngine } from '../engine/statisticalRegressionEngine';

const factor = (value: number) => ({ value, justification: 'Estudo técnico de referência revisado.', sourceReferenceId: 'src-1', applicability: 'Tipologia e região compatíveis.' });

describe('Fase 3.0 — contratos e fingerprint', () => {
  it('canonicalizes object keys independently of insertion order', () => {
    expect(canonicalizeCalculationInput({ b: 2, a: 1 })).toBe(canonicalizeCalculationInput({ a: 1, b: 2 }));
    expect(fingerprintCalculationInput({ b: 2, a: 1 })).toBe(fingerprintCalculationInput({ a: 1, b: 2 }));
  });
  it('fingerprints the complete output payload and changes when a persisted result changes', () => {
    const baseline = fingerprintCalculationOutput({ estimate: 100, steps: [{ sequence: 1, result: 100 }] });
    expect(baseline).toMatch(/^sha256:[0-9a-f]{64}$/);
    expect(fingerprintCalculationOutput({ estimate: 101, steps: [{ sequence: 1, result: 101 }] })).not.toBe(baseline);
  });
  it('matches the published SHA-256 test vector', () => {
    expect(sha256Hex('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  });
  it('rejects non-finite and cyclic values rather than hashing ambiguous snapshots', () => {
    expect(() => canonicalizeCalculationInput({ amount: Number.NaN })).toThrow();
    const cyclic: Record<string, unknown> = {}; cyclic.self = cyclic;
    expect(() => canonicalizeCalculationInput(cyclic)).toThrow();
  });
});

describe('Fase 3.1 — comparativo por fatores', () => {
  const sample = (id: string, price: number) => ({
    id, code: id, totalPrice: price, area: 100, transactionType: 'transacao' as const,
    factors: { location: factor(1), conservation: factor(1), area: factor(1) },
    sourceReferenceIds: ['market-' + id],
  });
  it('calculates an explicit, fully traceable factor treatment', () => {
    const result = runComparativeFactorEngine({ subjectArea: 100, samples: [sample('A', 100000), sample('B', 110000), sample('C', 120000)] });
    expect(result.status).toBe('calculated');
    expect(result.estimateUnitValue).toBe(1100);
    expect(result.estimateTotalValue).toBe(110000);
    expect(result.sampleLedger).toHaveLength(3);
  });
  it('blocks missing factors instead of silently assuming 1.00', () => {
    const missing = sample('A', 100000);
    missing.factors.location = undefined as never;
    const result = runComparativeFactorEngine({ subjectArea: 100, samples: [missing, sample('B', 110000), sample('C', 120000)] });
    expect(result.status).toBe('blocked');
    expect(result.warnings.some((warning) => warning.code === 'INVALID_SAMPLE_INPUT')).toBe(true);
  });
  it('does not apply offer adjustment to confirmed transactions', () => {
    const transaction = { ...sample('A', 100000), factors: { ...sample('A', 100000).factors, offer: factor(0.9) } };
    const result = runComparativeFactorEngine({ subjectArea: 100, samples: [transaction, sample('B', 110000), sample('C', 120000)] });
    expect(result.status).toBe('blocked');
  });
  it('does not silently remove outliers and requires reason for manual exclusion', () => {
    const samples = [sample('A', 100000), sample('B', 100000), sample('C', 500000)];
    const baseline = runComparativeFactorEngine({ subjectArea: 100, samples });
    expect(baseline.status).toBe('calculated');
    const excluded = runComparativeFactorEngine({ subjectArea: 100, samples: samples.map((entry, i) => i === 2 ? { ...entry, excluded: true } : entry) });
    expect(excluded.status).toBe('blocked');
  });
});

describe('Fase 3.2 — regressão estatística', () => {
  const observations = [
    [80, 10000], [90, 9900], [100, 9600], [110, 9300], [120, 9000], [130, 8800],
  ].map(([area, value], index) => ({
    id: 'id-' + index, code: 'R' + index, unitValue: value,
    predictors: { area }, sourceReferenceIds: ['source-' + index],
  }));
  it('fits a stable OLS model and reports residual diagnostics', () => {
    const result = runStatisticalRegressionEngine({ observations, subjectPredictors: { area: 105 }, confidenceLevel: 0.8 });
    expect(result.status).toBe('calculated');
    expect(result.estimate).toBeCloseTo(9433.333333, 4);
    expect(result.diagnostics?.rSquared).toBeGreaterThan(0.95);
    expect(result.residuals).toHaveLength(6);
    expect(result.diagnostics?.vif.area).toBe(1);
  });
  it('blocks perfect collinearity and insufficient residual degrees of freedom', () => {
    const duplicate = observations.map((row) => ({ ...row, predictors: { area: row.predictors.area, areaCopy: row.predictors.area } }));
    const collinear = runStatisticalRegressionEngine({ observations: duplicate, subjectPredictors: { area: 100, areaCopy: 100 }, confidenceLevel: 0.8 });
    expect(collinear.status).toBe('blocked');
    const tooSmall = runStatisticalRegressionEngine({ observations: observations.slice(0, 2), subjectPredictors: { area: 100 }, confidenceLevel: 0.8 });
    expect(tooSmall.status).toBe('blocked');
  });
  it('flags extrapolation without deleting observations', () => {
    const result = runStatisticalRegressionEngine({ observations, subjectPredictors: { area: 200 }, confidenceLevel: 0.9 });
    expect(result.warnings.some((warning) => warning.code === 'EXTRAPOLATION')).toBe(true);
    expect(result.residuals).toHaveLength(6);
  });
});
