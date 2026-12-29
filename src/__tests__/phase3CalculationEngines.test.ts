import { describe, expect, it } from 'vitest';
import { canonicalizeCalculationInput, fingerprintCalculationInput, fingerprintCalculationOutput, sha256Hex } from '../engine/calculationCore';
import { runComparativeFactorEngine, type FactorEngineInput, type FactorSampleInput } from '../engine/comparativeFactorEngine';
import { runStatisticalRegressionEngine } from '../engine/statisticalRegressionEngine';

const sourceRefs = ['study-1', 'policy-1', 'factor-location', 'factor-condition', 'factor-standard'];
const factor = (value: number, sourceReferenceId: string) => ({
  status: 'applied' as const,
  value,
  justification: 'Ajuste sustentado por estudo e características observadas.',
  sourceReferenceId,
});
const study: FactorEngineInput['study'] = {
  id: 'study-urban-houses',
  version: '1.0.0',
  sourceReferenceId: 'study-1',
  sourceLabel: 'Estudo técnico regional documentado',
  policyReferenceId: 'policy-1',
  propertyCategory: 'urbano',
  propertyType: 'casa_residencial',
  regionCodes: ['RS-PORTO-ALEGRE'],
  validFrom: '2026-01-01',
  validUntil: '2027-12-31',
  aggregationRule: 'multiplicative',
  offerAdjustmentOrder: 'before_factor_aggregation',
  centralTendency: 'arithmetic_mean',
  minimumIncludedSamples: 3,
  factors: [
    { id: 'location', label: 'Localização', unit: 'coeficiente', required: true, applicability: 'Diferenças locacionais relevantes entre comparável e avaliando.', applicationDirection: 'sample_to_subject' },
    { id: 'condition', label: 'Conservação', unit: 'coeficiente', required: true, applicability: 'Diferenças de conservação observadas e documentadas.', applicationDirection: 'sample_to_subject' },
    { id: 'standard', label: 'Padrão construtivo', unit: 'coeficiente', required: false, applicability: 'Aplicável quando houver diferença de padrão construtivo.', applicationDirection: 'sample_to_subject' },
  ],
};
const sample = (id: string, price: number, factors = { location: factor(1, 'factor-location'), condition: factor(1, 'factor-condition'), standard: { status: 'not_applicable' as const, reason: 'Padrão equivalente ao paradigma.' } }): FactorSampleInput => ({
  id,
  code: id,
  totalPrice: price,
  area: 100,
  transactionType: 'transacao',
  collectionDate: '2026-10-01',
  propertyCategory: 'urbano',
  propertyType: 'casa_residencial',
  regionCode: 'RS-PORTO-ALEGRE',
  factors,
  sourceReferenceIds: [...sourceRefs],
});
const input = (samples: FactorSampleInput[]): FactorEngineInput => ({
  study,
  subject: { area: 100, propertyCategory: 'urbano', propertyType: 'casa_residencial', regionCode: 'RS-PORTO-ALEGRE', referenceDate: '2026-12-01' },
  samples,
});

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
  it('rejects non-finite and cyclic snapshot values', () => {
    expect(() => canonicalizeCalculationInput({ amount: Number.NaN })).toThrow();
    const cyclic: Record<string, unknown> = {}; cyclic.self = cyclic;
    expect(() => canonicalizeCalculationInput(cyclic)).toThrow();
  });
});

describe('Fase 3.2 — regressão estatística (baseline preservado)', () => {
  const observations = [[80, 10000], [90, 9900], [100, 9600], [110, 9300], [120, 9000], [130, 8800]].map(([area, value], index) => ({ id: 'id-' + index, code: 'R' + index, unitValue: value, predictors: { area }, sourceReferenceIds: ['source-' + index] }));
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
    expect(runStatisticalRegressionEngine({ observations: duplicate, subjectPredictors: { area: 100, areaCopy: 100 }, confidenceLevel: 0.8 }).status).toBe('blocked');
    expect(runStatisticalRegressionEngine({ observations: observations.slice(0, 2), subjectPredictors: { area: 100 }, confidenceLevel: 0.8 }).status).toBe('blocked');
  });
  it('flags extrapolation without deleting observations', () => {
    const result = runStatisticalRegressionEngine({ observations, subjectPredictors: { area: 200 }, confidenceLevel: 0.9 });
    expect(result.warnings.some((warning) => warning.code === 'EXTRAPOLATION')).toBe(true);
    expect(result.residuals).toHaveLength(6);
  });
});

describe('Fase 3.1 — tratamento por fatores com estudo explícito', () => {
  it('uses the declared aggregation rule and retains each sample calculation', () => {
    const rows = [
      sample('A', 100000, { location: factor(1.1, 'factor-location'), condition: factor(1.05, 'factor-condition'), standard: { status: 'not_applicable', reason: 'Padrão equivalente.' } }),
      sample('B', 110000),
      sample('C', 120000, { location: factor(0.95, 'factor-location'), condition: factor(0.95, 'factor-condition'), standard: { status: 'not_applicable', reason: 'Padrão equivalente.' } }),
    ];
    const result = runComparativeFactorEngine(input(rows));
    expect(result.status).toBe('calculated');
    expect(result.sampleLedger[0].aggregateFactor).toBeCloseTo(1.155);
    expect(result.sampleLedger[0].homogenizedUnitValue).toBeCloseTo(1155);
    expect(result.estimateTotalValue).toBeGreaterThan(0);
    expect(result.estimateStatistics?.count).toBe(3);
    expect(result.factorDiagnostics).toHaveLength(3);
    expect(result.formulaTrace).toHaveLength(6);
  });

  it('uses the median only when the confirmed factor study selects it', () => {
    const rows = [
      sample('A', 100000, { location: factor(1.1, 'factor-location'), condition: factor(1.05, 'factor-condition'), standard: { status: 'not_applicable', reason: 'Padrão equivalente.' } }),
      sample('B', 110000),
      sample('C', 120000, { location: factor(0.95, 'factor-location'), condition: factor(0.95, 'factor-condition'), standard: { status: 'not_applicable', reason: 'Padrão equivalente.' } }),
    ];
    const result = runComparativeFactorEngine({ ...input(rows), study: { ...study, centralTendency: 'median' } });
    expect(result.status).toBe('calculated');
    expect(result.estimateUnitValue).toBeCloseTo(1100);
    expect(result.estimateTotalValue).toBeCloseTo(110000);
    expect(result.estimateStatistics?.centralTendency).toBe('median');
  });

  it('matches the source-specific sum-of-deviations formula after the explicit offer adjustment', () => {
    const rows = [
      sample('A', 100000, { location: factor(1.1, 'factor-location'), condition: factor(0.95, 'factor-condition'), standard: { status: 'not_applicable', reason: 'Equivalente.' } }),
      sample('B', 110000),
      sample('C', 120000),
    ];
    rows[0] = { ...rows[0], transactionType: 'oferta', offerAdjustment: { direction: 'offer_to_transaction', value: 0.9, justification: 'Ajuste de oferta demonstrado.', sourceReferenceId: 'factor-location' } };
    const result = runComparativeFactorEngine({ ...input(rows), study: { ...study, aggregationRule: 'sum_of_deviations' } });
    expect(result.sampleLedger[0].aggregateFactor).toBeCloseTo(1.05);
    expect(result.sampleLedger[0].homogenizedUnitValue).toBeCloseTo(945);
  });

  it('supports sum of deviations only when the study explicitly selects it', () => {
    const rows = [sample('A', 100000, { location: factor(1.1, 'factor-location'), condition: factor(1.05, 'factor-condition'), standard: { status: 'not_applicable', reason: 'Equivalente.' } }), sample('B', 110000), sample('C', 120000, { location: factor(0.95, 'factor-location'), condition: factor(0.95, 'factor-condition'), standard: { status: 'not_applicable', reason: 'Equivalente.' } })];
    const result = runComparativeFactorEngine({ ...input(rows), study: { ...study, aggregationRule: 'sum_of_deviations' } });
    expect(result.status).toBe('calculated');
    expect(result.sampleLedger[0].aggregateFactor).toBeCloseTo(1.15);
  });

  it('blocks a study that declares fewer than three operational observations', () => {
    const result = runComparativeFactorEngine({ ...input([sample('A', 100000), sample('B', 110000), sample('C', 120000)]), study: { ...study, minimumIncludedSamples: 2 } });
    expect(result.status).toBe('blocked');
    expect(result.estimateUnitValue).toBeNull();
    expect(result.warnings.some((warning) => warning.code === 'SAMPLE_POLICY_INVALID')).toBe(true);
  });

  it('does not require a universal location/conservation/area factor list', () => {
    const customStudy = { ...study, factors: [{ id: 'frontage', label: 'Testada', unit: 'm', required: true, applicability: 'Testada relevante para terrenos.', applicationDirection: 'sample_to_subject' as const }] };
    const rows = [sample('A', 100000), sample('B', 110000), sample('C', 120000)].map((row, index) => ({ ...row, factors: { frontage: factor([1.1, 0.95, 1][index], 'factor-location') } }));
    const result = runComparativeFactorEngine({ ...input(rows), study: customStudy });
    expect(result.status).toBe('calculated');
    expect(result.sampleLedger[0].appliedFactors).toEqual({ frontage: 1.1 });
  });

  it('requires a study validity window and blocks expired or out-of-scope studies', () => {
    const expired = runComparativeFactorEngine({ ...input([sample('A', 100000), sample('B', 110000), sample('C', 120000)]), subject: { ...input([]).subject, referenceDate: '2028-01-01' } });
    expect(expired.status).toBe('blocked');
    expect(expired.warnings.some((warning) => warning.code === 'FACTOR_STUDY_OUT_OF_DATE')).toBe(true);
  });

  it('requires explicit offer evidence and never applies an offer adjustment to a transaction', () => {
    const rows = [sample('A', 100000), sample('B', 110000), sample('C', 120000)];
    rows[0] = { ...rows[0], transactionType: 'oferta' };
    expect(runComparativeFactorEngine(input(rows)).status).toBe('blocked');
    rows[0] = { ...rows[0], offerAdjustment: { direction: 'offer_to_transaction', value: 0.9, justification: 'Pesquisa de negociação local.', sourceReferenceId: 'factor-location' } };
    expect(runComparativeFactorEngine({ ...input(rows), homogenizationReview: { accepted: true, reason: 'Estudo comparativo revisado e justificado.', actorId: 'professional-1' } }).status).toBe('calculated');
    rows[1] = { ...rows[1], offerAdjustment: { direction: 'offer_to_transaction', value: 0.95, justification: 'Não permitido.', sourceReferenceId: 'factor-location' } };
    expect(runComparativeFactorEngine(input(rows)).status).toBe('blocked');
  });

  it('flags factors outside an explicitly sourced similarity range for professional review', () => {
    const rows = [
      sample('A', 100000, { location: factor(2.1, 'factor-location'), condition: factor(1, 'factor-condition'), standard: { status: 'not_applicable', reason: 'Equivalente.' } }),
      sample('B', 110000),
      sample('C', 120000),
    ];
    const result = runComparativeFactorEngine({ ...input(rows), study: { ...study, similarityRange: { minimum: 0.5, maximum: 2, sourceReferenceId: 'study-1' } } });
    expect(result.status).toBe('pending_review');
    expect(result.sampleLedger).toHaveLength(3);
    expect(result.warnings.some((warning) => warning.code === 'FACTOR_OUTSIDE_SIMILARITY_RANGE')).toBe(true);
    expect(result.estimateUnitValue).toBeNull();
  });

  it('flags a Chauvenet candidate for professional review without removing it', () => {
    const rows = [sample('A', 100000), sample('B', 105000), sample('C', 110000), sample('D', 115000), sample('E', 500000)];
    const result = runComparativeFactorEngine({
      ...input(rows),
      outlierCriterion: { method: 'chauvenet', version: '1.0.0', distribution: 'approximately_normal', acceptedNormality: true, sourceReferenceId: 'study-1', justification: 'Distribuição aproximadamente normal revisada.', actorId: 'professional-1' },
      homogenizationReview: { accepted: true, reason: 'Homogeneização revisada.', actorId: 'professional-1' },
    });
    expect(result.status).toBe('pending_review');
    expect(result.sampleLedger).toHaveLength(5);
    expect(result.sampleLedger.every((row) => row.included)).toBe(true);
    expect(result.outlierReview.candidateDistances[0]).toMatchObject({ sampleId: 'E', statisticallyFlagged: true, rank: 1 });
    expect(result.outlierReview.candidateDistances[0].criticalValue).toBeCloseTo(1.6448536, 5);
  });

  it('requires sequential outlier exclusions to follow the greatest current distance from the mean', () => {
    const rows = [sample('A', 100000), sample('B', 105000), sample('C', 110000), sample('D', 115000), sample('E', 500000)];
    const criterion = { method: 'chauvenet' as const, version: '1.0.0' as const, distribution: 'approximately_normal' as const, acceptedNormality: true, sourceReferenceId: 'study-1', justification: 'Distribuição aproximadamente normal avaliada graficamente e pelo profissional.', actorId: 'professional-1' };
    const bad = { ...rows[0], excluded: true };
    const blocked = runComparativeFactorEngine({ ...input([bad, rows[1], rows[2], rows[3], rows[4]]), outlierCriterion: criterion, approvedExclusions: [{ sampleId: 'A', reason: 'Discrepante.', actorId: 'professional-1' }] });
    expect(blocked.status).toBe('blocked');
    expect(blocked.warnings.some((warning) => warning.code === 'EXCLUSION_ORDER_INVALID')).toBe(true);
    const good = { ...rows[4], excluded: true };
    const accepted = runComparativeFactorEngine({ ...input([rows[0], rows[1], rows[2], rows[3], good]), outlierCriterion: criterion, approvedExclusions: [{ sampleId: 'E', reason: 'Discrepante após critério estatístico documentado.', actorId: 'professional-1' }], homogenizationReview: { accepted: true, reason: 'Saneamento sequencial revisado e conjunto residual aceito.', actorId: 'professional-1' } });
    expect(accepted.status).toBe('calculated');
    expect(accepted.outlierReview.orderedExclusionIds).toEqual(['E']);
    expect(accepted.outlierReview.candidateDistances[0]).toMatchObject({ iteration: 1, sampleId: 'E', rank: 1, statisticallyFlagged: true });
  });

  it('does not silently remove outliers and requires a named, justified professional exclusion', () => {
    const rows = [sample('A', 100000), sample('B', 105000), sample('C', 110000), sample('D', 115000), sample('E', 500000)];
    const baseline = runComparativeFactorEngine(input(rows));
    expect(baseline.status).toBe('pending_review');
    expect(baseline.sampleLedger).toHaveLength(5);
    expect(baseline.estimateUnitValue).toBeNull();
    const excluded = { ...rows[4], excluded: true };
    const blocked = runComparativeFactorEngine({ ...input([rows[0], rows[1], rows[2], rows[3], excluded]), approvedExclusions: [{ sampleId: 'E', reason: 'Amostra sinalizada pelo critério estatístico.', actorId: 'professional-1' }] });
    expect(blocked.status).toBe('blocked');
    const approved = runComparativeFactorEngine({ ...input([rows[0], rows[1], rows[2], rows[3], excluded]), outlierCriterion: { method: 'chauvenet', version: '1.0.0', distribution: 'approximately_normal', acceptedNormality: true, sourceReferenceId: 'study-1', justification: 'Distribuição aproximadamente normal avaliada graficamente e pelo profissional.', actorId: 'professional-1' }, approvedExclusions: [{ sampleId: 'E', reason: 'Amostra sinalizada pelo critério estatístico e revisada.', actorId: 'professional-1' }], homogenizationReview: { accepted: true, reason: 'Revisão técnica registrada.', actorId: 'professional-1' } });
    expect(approved.status).toBe('calculated');
    expect(approved.outlierReview.method).toBe('chauvenet');
    expect(approved.outlierReview.orderedExclusionIds).toEqual(['E']);
    expect(approved.outlierReview.candidateDistances[0].statisticallyFlagged).toBe(true);
  });

  it('marks a factor set requiring review when it increases dispersion instead of optimizing it automatically', () => {
    const rows = [
      sample('A', 100000, { location: factor(0.5, 'factor-location'), condition: factor(1, 'factor-condition'), standard: { status: 'not_applicable', reason: 'Equivalente.' } }),
      sample('B', 110000, { location: factor(2, 'factor-location'), condition: factor(1, 'factor-condition'), standard: { status: 'not_applicable', reason: 'Equivalente.' } }),
      sample('C', 120000, { location: factor(1, 'factor-location'), condition: factor(1, 'factor-condition'), standard: { status: 'not_applicable', reason: 'Equivalente.' } }),
    ];
    const result = runComparativeFactorEngine(input(rows));
    expect(result.status).toBe('pending_review');
    expect(result.warnings.some((warning) => warning.code === 'HOMOGENIZATION_NOT_DEMONSTRATED')).toBe(true);
    expect(result.estimateTotalValue).toBeNull(); // pending review cannot expose an issuable estimate.
  });

  it('flags individually heterogenizing factors without automatically removing them', () => {
    const rows = [
      sample('A', 100000, { location: factor(0.5, 'factor-location'), condition: factor(2.2, 'factor-condition'), standard: { status: 'not_applicable', reason: 'Equivalente.' } }),
      sample('B', 110000, { location: factor(1, 'factor-location'), condition: factor(1, 'factor-condition'), standard: { status: 'not_applicable', reason: 'Equivalente.' } }),
      sample('C', 120000, { location: factor(1.5, 'factor-location'), condition: factor(0.611111111111, 'factor-condition'), standard: { status: 'not_applicable', reason: 'Equivalente.' } }),
    ];
    const result = runComparativeFactorEngine(input(rows));
    expect(result.status).toBe('pending_review');
    expect(result.sampleLedger).toHaveLength(3);
    expect(result.factorDiagnostics.find((diagnostic) => diagnostic.factorId === 'location')?.status).toBe('heterogenizing');
    const accepted = runComparativeFactorEngine({ ...input(rows), homogenizationReview: { accepted: true, reason: 'A aplicação conjunta representa melhor o mercado.', actorId: 'professional-1' } });
    expect(accepted.status).toBe('calculated');
    expect(accepted.sampleLedger).toHaveLength(3);
  });

  it('inverts factors only when the study declares the reverse application direction', () => {
    const reverseStudy = {
      ...study,
      factors: [{ id: 'location', label: 'Localização', unit: 'coeficiente', required: true, applicability: 'Fator originalmente expresso do avaliando para o comparável.', applicationDirection: 'subject_to_sample' as const }],
    };
    const rows = [sample('A', 100000), sample('B', 110000), sample('C', 120000)].map((row, index) => ({
      ...row,
      factors: { location: factor([2, 1, 0.5][index], 'factor-location') },
    }));
    const result = runComparativeFactorEngine({ ...input(rows), study: reverseStudy });
    expect(result.sampleLedger[0].appliedFactors.location).toBeCloseTo(0.5);
    expect(result.sampleLedger[1].appliedFactors.location).toBeCloseTo(1);
    expect(result.sampleLedger[2].appliedFactors.location).toBeCloseTo(2);
  });

  it('requires every applied factor source to be part of the sample provenance', () => {
    const rows = [sample('A', 100000), sample('B', 110000), sample('C', 120000)];
    rows[0].sourceReferenceIds = ['study-1', 'policy-1'];
    expect(runComparativeFactorEngine(input(rows)).status).toBe('blocked');
  });
});

// Phase 3.1 regression coverage includes individual-factor and combined homogeneity review.
