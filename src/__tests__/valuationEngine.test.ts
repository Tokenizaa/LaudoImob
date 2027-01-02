import { describe, expect, it } from 'vitest';
import {
  classifyPrecision,
  computeInputHash,
  runCapitalizacaoRenda,
  runEvolutivo,
  runFactorHomogenization,
  runInvolutivo,
  runMultipleLinearRegression,
  tCritical80,
  tCritical90,
} from '../engine/valuationEngine';
import type { MarketSample } from '../types/domain';

const sampleSet: MarketSample[] = ([
  { id: '1', code: 'A1', source: 'S1', transactionType: 'oferta', totalPrice: 1000000, area: 100, locationIndex: 1.0, ageYears: 10, factorOffer: 0.9, factorOfferJustification: 'Ajuste sustentado por pesquisa local documentada.', factorLocation: 1, factorConservation: 1, factorArea: 1, createdBy: 'u1' },
  { id: '2', code: 'A2', source: 'S2', transactionType: 'oferta', totalPrice: 1188000, area: 120, locationIndex: 1.05, ageYears: 8, factorOffer: 0.9, factorOfferJustification: 'Ajuste sustentado por pesquisa local documentada.', factorLocation: 1, factorConservation: 1, factorArea: 1, createdBy: 'u1' },
  { id: '3', code: 'A3', source: 'S3', transactionType: 'oferta', totalPrice: 891000, area: 90, locationIndex: 0.98, ageYears: 12, factorOffer: 0.9, factorOfferJustification: 'Ajuste sustentado por pesquisa local documentada.', factorLocation: 1, factorConservation: 1, factorArea: 1, createdBy: 'u1' },
  { id: '4', code: 'A4', source: 'S4', transactionType: 'oferta', totalPrice: 1320000, area: 130, locationIndex: 1.06, ageYears: 6, factorOffer: 0.92, factorOfferJustification: 'Ajuste sustentado por pesquisa local documentada.', factorLocation: 1, factorConservation: 1, factorArea: 1, createdBy: 'u1' },
  { id: '5', code: 'A5', source: 'S5', transactionType: 'oferta', totalPrice: 1080000, area: 108, locationIndex: 1.01, ageYears: 9, factorOffer: 0.9, factorOfferJustification: 'Ajuste sustentado por pesquisa local documentada.', factorLocation: 1, factorConservation: 1, factorArea: 1, createdBy: 'u1' },
  { id: '6', code: 'A6', source: 'S6', transactionType: 'transacao', totalPrice: 1250000, area: 125, locationIndex: 1.04, ageYears: 7, factorOffer: 1.0, factorLocation: 1, factorConservation: 1, factorArea: 1, createdBy: 'u1' },
] satisfies MarketSample[]).map((sample, index) => ({
  ...sample,
  sourceCandidateId: `candidate_${index + 1}`,
  snapshotSha256: 'a'.repeat(64),
  sourceSnapshot: {
    schemaVersion: 'laudoimob.market-evidence/1.0.0',
    source: { providerId: 'fixture', canonicalUrl: `https://fixture.example/listing/${index + 1}` },
    classification: { dataNature: sample.transactionType === 'transacao' ? 'transacao' : 'anuncio', areaType: 'privativa' },
  },
  areaType: 'privativa',
}));

describe('valuationEngine (ABNT NBR 14653)', () => {
  it('hard-blocks factor and OLS calculations when active samples lack approved evidence provenance', () => {
    const legacySample = { ...sampleSet[0], sourceCandidateId: undefined, snapshotSha256: undefined, sourceSnapshot: undefined };
    expect(() => runFactorHomogenization([legacySample, ...sampleSet.slice(1)], 110)).toThrow(/Cálculo bloqueado/);
    expect(() => runMultipleLinearRegression([legacySample, ...sampleSet.slice(1)], { area: 110, locationIndex: 1.02, ageYears: 9 })).toThrow(/Cálculo bloqueado/);
  });

  it('blocks factor estimation when fewer than 3 valid samples exist', () => {
    const res = runFactorHomogenization(sampleSet.slice(0, 2), 110);
    expect(res.canReportCentralEstimate).toBe(false);
    expect(res.warnings.length).toBeGreaterThan(0);
  });

  it('computes Student-t critical values accurately across exact table and Cornish-Fisher range', () => {
    expect(tCritical80(1)).toBeCloseTo(3.0777, 4);
    expect(tCritical80(5)).toBeCloseTo(1.4759, 4);
    expect(tCritical80(10)).toBeCloseTo(1.3722, 4);
    expect(tCritical80(30)).toBeCloseTo(1.3104, 4);
    expect(tCritical80(60)).toBeGreaterThan(1.2815);
    expect(tCritical80(60)).toBeLessThan(1.3104);

    expect(tCritical90(1)).toBeCloseTo(6.3138, 4);
    expect(tCritical90(5)).toBeCloseTo(2.015, 4);
    expect(tCritical90(10)).toBeCloseTo(1.8125, 4);
    expect(tCritical90(30)).toBeCloseTo(1.6973, 4);
    expect(tCritical90(120)).toBeGreaterThan(1.6448);
    expect(tCritical90(120)).toBeLessThan(1.6973);
  });

  it('classifies NBR 14653-2 precision thresholds without automatic certification', () => {
    expect(classifyPrecision(0)).toBe('Não aplicável');
    expect(classifyPrecision(25)).toContain('Grau III');
    expect(classifyPrecision(30)).toContain('Grau III');
    expect(classifyPrecision(30.1)).toContain('Grau II');
    expect(classifyPrecision(40)).toContain('Grau II');
    expect(classifyPrecision(40.1)).toContain('Grau I');
    expect(classifyPrecision(50)).toContain('Grau I');
    expect(classifyPrecision(50.1)).toContain('Sem grau de precisão');
    expect(classifyPrecision(28)).toContain('validar requisitos');
  });

  it('computes factor homogenization, sanitization diagnostics, offer/transaction breakdown, and IC/IP 80%', () => {
    const withOutlier: MarketSample[] = [
      ...sampleSet,
      { id: '7', code: 'A7', source: '[DEMO] Base local', isDemo: true, transactionType: 'oferta', totalPrice: 2400000, area: 100, locationIndex: 1.0, ageYears: 5, factorOffer: 1, factorLocation: 1, factorConservation: 1, factorArea: 1, createdBy: 'u1' },
    ];
    const res = runFactorHomogenization(withOutlier, 110);
    expect(res.canReportCentralEstimate).toBe(true);
    expect(res.offerCount).toBe(5);
    expect(res.transactionCount).toBe(1);
    expect(res.demoSamplesCount).toBe(1);
    expect(res.warnings.some((w) => w.includes('[DEMO]'))).toBe(true);
    expect(res.warnings.some((w) => w.includes('Base mista'))).toBe(false);
    expect(res.sanitizationDiagnostics).toBeDefined();
    expect(res.sanitizationDiagnostics!.excludedItems.some((e) => e.code === 'A7')).toBe(true);
    expect(res.estimatedTotalValue).toBeCloseTo(res.estimatedUnitValue * 110, 2);
    expect(res.predictionInterval80!.max).toBeGreaterThan(res.confidenceInterval80!.max);
    expect(res.inputHash.startsWith('BT-')).toBe(true);
  });

  it('excludes demo samples from factor and OLS calculations while preserving their provenance', () => {
    const demoSample: MarketSample = {
      ...sampleSet[0],
      id: 'demo-1',
      code: 'DEMO-1',
      source: '[DEMO] Catálogo demonstrativo',
      isDemo: true,
      totalPrice: 999999999,
    };
    const factorBaseline = runFactorHomogenization(sampleSet, 110);
    const factorWithDemo = runFactorHomogenization([...sampleSet, demoSample], 110);
    expect(factorWithDemo.validSamplesCount).toBe(factorBaseline.validSamplesCount);
    expect(factorWithDemo.demoSamplesCount).toBe(1);
    expect(factorWithDemo.estimatedUnitValue).toBeCloseTo(factorBaseline.estimatedUnitValue, 6);
    expect(factorWithDemo.homogenizedSamples.find((sample) => sample.code === 'DEMO-1')?.excluded).toBe(true);
    const subject = { area: 110, locationIndex: 1.02, ageYears: 9 };
    const olsBaseline = runMultipleLinearRegression(sampleSet, subject);
    const olsWithDemo = runMultipleLinearRegression([...sampleSet, demoSample], subject);
    expect(olsWithDemo.validSamplesCount).toBe(olsBaseline.validSamplesCount);
    expect(olsWithDemo.demoSamplesCount).toBe(1);
    expect(olsWithDemo.estimatedUnitValue).toBeCloseTo(olsBaseline.estimatedUnitValue, 6);
    expect(olsWithDemo.homogenizedSamples.find((sample) => sample.code === 'DEMO-1')?.excluded).toBe(true);
  });

  it('changes the calculation fingerprint when the reviewed sample set changes, including excluded samples', () => {
    const baseline = runFactorHomogenization(sampleSet, 110);
    const withExcludedRecord = runFactorHomogenization([
      ...sampleSet,
      {
        ...sampleSet[0],
        id: 'excluded_7',
        code: 'A7',
        excluded: true,
        exclusionReason: 'Referência sem comparabilidade suficiente.',
      },
    ], 110);
    expect(withExcludedRecord.inputHash).not.toBe(baseline.inputHash);
  });

  it('applies offer factors to OLS dependent values and permits justified mixed offer/transaction bases', () => {
    const res = runMultipleLinearRegression(sampleSet, { area: 110, locationIndex: 1.02, ageYears: 9 });
    const offer = res.homogenizedSamples.find((sample) => sample.code === 'A1');
    const transaction = res.homogenizedSamples.find((sample) => sample.code === 'A6');
    expect(offer?.rawUnitPrice).toBe(10000);
    expect(offer?.homogenizedUnitPrice).toBe(9000);
    expect(offer?.totalFactor).toBe(0.9);
    expect(transaction?.rawUnitPrice).toBe(10000);
    expect(transaction?.homogenizedUnitPrice).toBe(10000);
    expect(transaction?.totalFactor).toBe(1);
    expect(res.warnings.some((warning) => warning.includes('Base mista'))).toBe(false);
    expect(res.formulaTrace.some((line) => line.includes('fator de oferta'))).toBe(true);
  });

  it('matches an independent simple linear regression reference and guarantees prediction interval > confidence interval', () => {
    // Independent dataset with constant locationIndex and ageYears so OLS reduces to Y = beta0 + beta1 * area
    // Y (unitPrice) = [10000, 9900, 9600, 9300, 9000, 8800], X (area) = [80, 90, 100, 110, 120, 130]
    const areas = [80, 90, 100, 110, 120, 130];
    const unitPrices = [10000, 9900, 9600, 9300, 9000, 8800];
    const refSamples: MarketSample[] = areas.map((area, idx) => ({
      id: `r${idx + 1}`,
      code: `R${idx + 1}`,
      source: 'Referência de cálculo',
      transactionType: 'transacao',
      totalPrice: area * unitPrices[idx],
      area,
      locationIndex: 1.0,
      ageYears: 10,
      sourceCandidateId: `ref_candidate_${idx + 1}`,
      snapshotSha256: 'b'.repeat(64),
      sourceSnapshot: {
        schemaVersion: 'laudoimob.market-evidence/1.0.0',
        source: { providerId: 'fixture', canonicalUrl: `https://fixture.example/reference/${idx + 1}` },
        classification: { dataNature: 'transacao', areaType: 'privativa' },
      },
      areaType: 'privativa',
      factorOffer: 1,
      factorLocation: 1,
      factorConservation: 1,
      factorArea: 1,
      createdBy: 'u1',
    }));

    const xMean = areas.reduce((a, b) => a + b, 0) / areas.length;
    const yMean = unitPrices.reduce((a, b) => a + b, 0) / unitPrices.length;
    const sxx = areas.reduce((s, x) => s + (x - xMean) ** 2, 0);
    const sxy = areas.reduce((s, x, i) => s + (x - xMean) * (unitPrices[i] - yMean), 0);
    const beta1 = sxy / sxx;
    const beta0 = yMean - beta1 * xMean;
    const sse = areas.reduce((s, x, i) => s + (unitPrices[i] - (beta0 + beta1 * x)) ** 2, 0);
    const sst = unitPrices.reduce((s, y) => s + (y - yMean) ** 2, 0);
    const r2 = 1 - sse / sst;
    const df = areas.length - 2;
    const s = Math.sqrt(sse / df);
    const x0 = 105;
    const h0 = 1 / areas.length + (x0 - xMean) ** 2 / sxx;
    const expectedMeanSe = s * Math.sqrt(h0);
    const expectedPredSe = s * Math.sqrt(1 + h0);

    const res = runMultipleLinearRegression(refSamples, { area: x0, locationIndex: 1.0, ageYears: 10 });
    expect(res.canReportCentralEstimate).toBe(true);
    expect(res.coefficients).toHaveLength(2);
    expect(res.coefficients![0].estimate).toBeCloseTo(beta0, 4);
    expect(res.coefficients![1].estimate).toBeCloseTo(beta1, 4);
    expect(res.rSquared!).toBeCloseTo(r2, 5);
    expect(res.adjustedRSquared!).toBeCloseTo(1 - (sse / df) / (sst / (areas.length - 1)), 5);
    expect(res.meanSe!).toBeCloseTo(expectedMeanSe, 4);
    expect(res.predictionSe!).toBeCloseTo(expectedPredSe, 4);
    expect(res.predictionSe!).toBeGreaterThan(res.meanSe!);
    // Precision classification uses the confidence interval around the central estimate.
    expect(res.interval80.min).toBeCloseTo(res.confidenceInterval80!.min, 4);
    expect(res.interval80.max).toBeCloseTo(res.confidenceInterval80!.max, 4);
    expect(res.predictionInterval80!.amplitudePct).toBeGreaterThan(res.confidenceInterval80!.amplitudePct);
    expect(res.extrapolatedVariables).toEqual([]);
  });

  it('detects extrapolation across area, locationIndex, and ageYears', () => {
    const res = runMultipleLinearRegression(sampleSet, { area: 180, locationIndex: 1.25, ageYears: 25 });
    expect(res.extrapolatedVariables).toEqual(
      expect.arrayContaining(['Área (m²)', 'Índice Localização', 'Idade (anos)']),
    );
    expect(res.warnings.some((w) => w.includes('Extrapolação detectada'))).toBe(true);
    expect(computeInputHash({ a: 1 })).toBe(computeInputHash({ a: 1 }));
  });

  it('rejects OLS cleanly when degrees of freedom are insufficient', () => {
    const res = runMultipleLinearRegression(sampleSet.slice(0, 4), { area: 110, locationIndex: 1.0, ageYears: 9 });
    expect(res.canReportCentralEstimate).toBe(false);
    expect(res.warnings.some((w) => w.includes('Graus de liberdade insuficientes'))).toBe(true);
  });

  it('computes Ross-Heidecke Evolutivo method accurately', () => {
    const res = runEvolutivo({
      landValue: 400000,
      builtArea: 200,
      unitConstructionCost: 3000,
      apparentAge: 15,
      usefulLife: 60,
      heideckeCode: 'C',
      commercializationFactor: 1.05,
    });
    expect(res.reproductionCostNew).toBe(600000);
    expect(res.depreciationCoeff).toBeGreaterThan(0);
    expect(res.depreciationCoeff).toBeLessThan(0.5);
    expect(res.estimatedTotalValue).toBeGreaterThan(400000);
  });

  it('computes Involutivo residual value and warns on unfeasible scenarios', () => {
    const feasible = runInvolutivo({
      vgvTotal: 5000000,
      landArea: 1000,
      builtArea: 1000,
      constructionCostPerSqm: 2500,
      bdiPct: 15,
      taxesAndSalesPct: 8,
      developerMarginPct: 15,
      projectMonths: 24,
      monthlyDiscountRatePct: 0.8,
    });
    expect(feasible.presentResidualLand).toBeGreaterThan(0);

    const unfeasible = runInvolutivo({
      vgvTotal: 1000000,
      landArea: 1000,
      builtArea: 1000,
      constructionCostPerSqm: 3000,
      bdiPct: 15,
      taxesAndSalesPct: 8,
      developerMarginPct: 15,
      projectMonths: 12,
      monthlyDiscountRatePct: 0.8,
    });
    expect(unfeasible.warnings.length).toBeGreaterThan(0);
  });

  it('computes Income Capitalization and DCF sensitivity curve', () => {
    const res = runCapitalizacaoRenda({
      monthlyGrossRent: 20000,
      vacancyRatePct: 10,
      operatingExpensesPct: 10,
      monthlyCapRatePct: 0.6,
      projectionMonths: 60,
      discountRateMonthlyPct: 0.8,
      residualSaleValue: 2500000,
    });
    expect(res.monthlyNetOperatingIncome).toBeCloseTo(16200, 2);
    expect(res.directCapitalizationValue).toBeCloseTo(2700000, 2);
    expect(res.sensitivity.length).toBe(5);
  });

  it('requires a technical justification for each offer adjustment', () => {
    const offersWithoutJustification = sampleSet.map((sample) => ({
      ...sample,
      factorOfferJustification: undefined,
    }));
    const res = runFactorHomogenization(offersWithoutJustification, 110);
    expect(res.warnings.some((warning) => warning.includes('justificativa técnica do fator de oferta'))).toBe(true);
  });

  it('forces offer factor to 1.00 for completed transactions and flags inconsistent inputs', () => {
    const transactions: MarketSample[] = ([
      { id: 't1', code: 'T1', source: 'Registro público', transactionType: 'transacao', totalPrice: 100000, area: 100, factorOffer: 0.9, factorOfferJustification: 'Ajuste sustentado por pesquisa local documentada.', factorLocation: 1, factorConservation: 1, factorArea: 1, createdBy: 'u1' },
      { id: 't2', code: 'T2', source: 'Registro público', transactionType: 'transacao', totalPrice: 110000, area: 100, factorOffer: 0.9, factorOfferJustification: 'Ajuste sustentado por pesquisa local documentada.', factorLocation: 1, factorConservation: 1, factorArea: 1, createdBy: 'u1' },
      { id: 't3', code: 'T3', source: 'Registro público', transactionType: 'transacao', totalPrice: 120000, area: 100, factorOffer: 0.9, factorOfferJustification: 'Ajuste sustentado por pesquisa local documentada.', factorLocation: 1, factorConservation: 1, factorArea: 1, createdBy: 'u1' },
    ] satisfies MarketSample[]).map((sample, index) => ({
      ...sample,
      sourceCandidateId: `transaction_candidate_${index + 1}`,
      snapshotSha256: 'd'.repeat(64),
      sourceSnapshot: { schemaVersion: 'laudoimob.market-evidence/1.0.0', source: { providerId: 'fixture', externalId: `T${index + 1}` } },
      areaType: 'privativa' as const,
    }));
    const res = runFactorHomogenization(transactions, 100);
    expect(res.homogenizedSamples.every((sample) => sample.totalFactor === 1)).toBe(true);
    expect(res.warnings.some((warning) => warning.includes('transação realizada não pode receber fator de oferta'))).toBe(true);
  });

  it('does not produce a comparative estimate without a valid subject area', () => {
    const res = runFactorHomogenization(sampleSet, 0);
    expect(res.canReportCentralEstimate).toBe(false);
    expect(res.estimatedTotalValue).toBe(0);
    expect(res.warnings.some((warning) => warning.includes('área técnica válida'))).toBe(true);
  });

  it('does not reuse unsanitized samples to produce a central estimate when fewer than three remain', () => {
    const outlierSet: MarketSample[] = ([
      { id: 's1', code: 'S1', source: 'Fonte A', totalPrice: 100000, area: 100, factorOffer: 1, factorLocation: 1, factorConservation: 1, factorArea: 1, createdBy: 'u1' },
      { id: 's2', code: 'S2', source: 'Fonte B', totalPrice: 100000, area: 100, factorOffer: 1, factorLocation: 1, factorConservation: 1, factorArea: 1, createdBy: 'u1' },
      { id: 's3', code: 'S3', source: 'Fonte C', totalPrice: 200000, area: 100, factorOffer: 1, factorLocation: 1, factorConservation: 1, factorArea: 1, createdBy: 'u1' },
    ] satisfies MarketSample[]).map((sample, index) => ({
      ...sample,
      transactionType: 'transacao' as const,
      sourceCandidateId: `outlier_candidate_${index + 1}`,
      snapshotSha256: 'e'.repeat(64),
      sourceSnapshot: { schemaVersion: 'laudoimob.market-evidence/1.0.0', source: { providerId: 'fixture', externalId: `S${index + 1}` } },
      areaType: 'privativa' as const,
    }));
    const res = runFactorHomogenization(outlierSet, 100);
    expect(res.canReportCentralEstimate).toBe(false);
    expect(res.validSamplesCount).toBeLessThan(3);
    expect(res.estimatedTotalValue).toBe(0);
  });

  it('blocks OLS when a required subject variable is missing', () => {
    const res = runMultipleLinearRegression(sampleSet, {
      area: 120,
      locationIndex: 1,
      ageYears: Number.NaN,
    });
    expect(res.canReportCentralEstimate).toBe(false);
    expect(res.estimatedTotalValue).toBe(0);
    expect(res.warnings.some((warning) => warning.includes('idade aparente do avaliando'))).toBe(true);
  });

  it('blocks alternative valuation methods when required assumptions are incomplete', () => {
    const evol = runEvolutivo({
      landValue: 0,
      builtArea: 0,
      unitConstructionCost: 0,
      apparentAge: Number.NaN,
      usefulLife: 0,
      heideckeCode: '' as never,
      commercializationFactor: 0,
    });
    expect(evol.estimatedTotalValue).toBe(0);
    expect(evol.warnings.some((warning) => warning.includes('Cálculo não executado'))).toBe(true);

    const invol = runInvolutivo({
      vgvTotal: 0,
      landArea: 0,
      builtArea: 0,
      constructionCostPerSqm: 0,
      bdiPct: Number.NaN,
      taxesAndSalesPct: Number.NaN,
      developerMarginPct: Number.NaN,
      projectMonths: 0,
      monthlyDiscountRatePct: Number.NaN,
    });
    expect(invol.presentResidualLand).toBe(0);
    expect(invol.warnings.some((warning) => warning.includes('Cálculo não executado'))).toBe(true);

    const income = runCapitalizacaoRenda({
      monthlyGrossRent: 0,
      vacancyRatePct: Number.NaN,
      operatingExpensesPct: Number.NaN,
      monthlyCapRatePct: 0,
      projectionMonths: 0,
      discountRateMonthlyPct: Number.NaN,
      residualSaleValue: Number.NaN,
    });
    expect(income.dcfPresentValue).toBe(0);
    expect(income.warnings.some((warning) => warning.includes('Cálculo não executado'))).toBe(true);
  });
});
