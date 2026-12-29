import { describe, expect, it } from 'vitest';
import { runComparativeFactorEngine, type FactorEngineInput, type FactorSampleInput } from '../engine/comparativeFactorEngine';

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
  centralTendency: 'arithmetic_mean',
  minimumIncludedSamples: 3,
  factors: [
    { id: 'location', label: 'Localização', unit: 'coeficiente', required: true, applicability: 'Diferenças locacionais relevantes entre comparável e avaliando.' },
    { id: 'condition', label: 'Conservação', unit: 'coeficiente', required: true, applicability: 'Diferenças de conservação observadas e documentadas.' },
    { id: 'standard', label: 'Padrão construtivo', unit: 'coeficiente', required: false, applicability: 'Aplicável quando houver diferença de padrão construtivo.' },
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

describe('Fase 3.1 — tratamento por fatores com estudo explícito', () => {
  it('uses the declared aggregation rule and retains each sample calculation', () => {
    const rows = [
      sample('A', 100000, { location: factor(1.1, 'factor-location'), condition: factor(0.95, 'factor-condition'), standard: { status: 'not_applicable', reason: 'Padrão equivalente.' } }),
      sample('B', 110000),
      sample('C', 120000),
    ];
    const result = runComparativeFactorEngine(input(rows));
    expect(result.status).toBe('calculated');
    expect(result.sampleLedger[0].aggregateFactor).toBeCloseTo(1.045);
    expect(result.sampleLedger[0].homogenizedUnitValue).toBeCloseTo(1045);
    expect(result.estimateTotalValue).toBeGreaterThan(0);
    expect(result.estimateStatistics?.count).toBe(3);
    expect(result.formulaTrace).toHaveLength(6);
  });

  it('supports sum of deviations only when the study explicitly selects it', () => {
    const rows = [sample('A', 100000, { location: factor(1.1, 'factor-location'), condition: factor(0.95, 'factor-condition'), standard: { status: 'not_applicable', reason: 'Equivalente.' } }), sample('B', 110000), sample('C', 120000)];
    const result = runComparativeFactorEngine({ ...input(rows), study: { ...study, aggregationRule: 'sum_of_deviations' } });
    expect(result.status).toBe('calculated');
    expect(result.sampleLedger[0].aggregateFactor).toBeCloseTo(1.05);
  });

  it('does not require a universal location/conservation/area factor list', () => {
    const customStudy = { ...study, factors: [{ id: 'frontage', label: 'Testada', unit: 'm', required: true, applicability: 'Testada relevante para terrenos.' }] };
    const rows = [sample('A', 100000), sample('B', 110000), sample('C', 120000)].map((row) => ({ ...row, factors: { frontage: factor(1, 'factor-location') } }));
    const result = runComparativeFactorEngine({ ...input(rows), study: customStudy });
    expect(result.status).toBe('calculated');
    expect(result.sampleLedger[0].appliedFactors).toEqual({ frontage: 1 });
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
    rows[0] = { ...rows[0], offerAdjustment: { value: 0.9, justification: 'Pesquisa de negociação local.', sourceReferenceId: 'factor-location' } };
    expect(runComparativeFactorEngine(input(rows)).status).toBe('calculated');
    rows[1] = { ...rows[1], offerAdjustment: { value: 0.95, justification: 'Não permitido.', sourceReferenceId: 'factor-location' } };
    expect(runComparativeFactorEngine(input(rows)).status).toBe('blocked');
  });

  it('does not silently remove outliers and requires a named, justified professional exclusion', () => {
    const rows = [sample('A', 100000), sample('B', 100000), sample('C', 500000)];
    const baseline = runComparativeFactorEngine(input(rows));
    expect(baseline.status).toBe('calculated');
    const excluded = { ...rows[2], excluded: true };
    const blocked = runComparativeFactorEngine(input([rows[0], rows[1], excluded]));
    expect(blocked.status).toBe('blocked');
    const approved = runComparativeFactorEngine({ ...input([rows[0], rows[1], excluded]), approvedExclusions: [{ sampleId: 'C', reason: 'Imóvel não comparável após revisão técnica.', actorId: 'professional-1' }] });
    expect(approved.status).toBe('blocked'); // two included samples are below the declared operational policy.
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

  it('requires every applied factor source to be part of the sample provenance', () => {
    const rows = [sample('A', 100000), sample('B', 110000), sample('C', 120000)];
    rows[0].sourceReferenceIds = ['study-1', 'policy-1'];
    expect(runComparativeFactorEngine(input(rows)).status).toBe('blocked');
  });
});
