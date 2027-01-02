import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  computeProgressiveRadiusPlan,
  computePropertyResearchFingerprint,
  evaluateDossierCompleteness,
  getAdaptiveFieldsForType,
  hasSufficientLocationForSearch,
  shouldAutoRefreshResearch,
  validateReportReadinessForEmission,
} from '../engine/dossierIntelligence';
import type { MarketSample, Property } from '../types/domain';

const baseProperty: Property = {
  id: 'prop_test_1',
  title: 'Imóvel de Teste',
  category: 'urbano',
  propertyType: 'Apartamento',
  city: 'Belo Horizonte',
  state: 'MG',
  createdBy: 'uid_1',
};

describe('progressive onboarding & adaptive dossier intelligence', () => {
  it('adapts physical fields accurately across all property typologies', () => {
    const apt = getAdaptiveFieldsForType('urbano', 'Apartamento');
    expect(apt.showPrivateArea).toBe(true);
    expect(apt.showBedrooms).toBe(true);
    expect(apt.showRuralAreaHa).toBe(false);
    expect(apt.showLandArea).toBe(false);

    const terreno = getAdaptiveFieldsForType('urbano', 'Terreno urbano');
    expect(terreno.showLandArea).toBe(true);
    expect(terreno.showBedrooms).toBe(false);
    expect(terreno.showBuiltArea).toBe(false);

    const rural = getAdaptiveFieldsForType('rural', 'Fazenda');
    expect(rural.showRuralAreaHa).toBe(true);
    expect(rural.showTopography).toBe(true);
    expect(rural.showBedrooms).toBe(false);

    const industrial = getAdaptiveFieldsForType('urbano', 'Galpão industrial');
    expect(industrial.showBuiltArea).toBe(true);
    expect(industrial.showUsefulArea).toBe(true);
    expect(industrial.showBedrooms).toBe(false);

    const comercial = getAdaptiveFieldsForType('urbano', 'Sala comercial');
    expect(comercial.showPrivateArea).toBe(true);
    expect(comercial.showParkingSpaces).toBe(true);
    expect(comercial.showBedrooms).toBe(false);
  });

  it('computes progressive radius plans scaled to property typology', () => {
    expect(computeProgressiveRadiusPlan('urbano', 'Apartamento').initialKm).toBe(1);
    expect(computeProgressiveRadiusPlan('urbano', 'Terreno').initialKm).toBe(2);
    expect(computeProgressiveRadiusPlan('urbano', 'Sala comercial').initialKm).toBe(1.5);
    expect(computeProgressiveRadiusPlan('urbano', 'Galpão industrial').initialKm).toBe(3);
    expect(computeProgressiveRadiusPlan('rural', 'Fazenda').initialKm).toBe(15);
  });

  it('accepts minimal Brazilian city+UF for initial search and distinguishes precision levels', () => {
    expect(hasSufficientLocationForSearch({ city: '', state: 'MG' }).sufficient).toBe(false);
    expect(hasSufficientLocationForSearch({ city: 'Palmas', state: 'TO' })).toEqual({
      sufficient: true,
      precisionLevel: 'parcial',
      missing: ['Logradouro ou CEP'],
    });
    expect(
      hasSufficientLocationForSearch({
        city: 'Manaus',
        state: 'AM',
        street: 'Av. Eduardo Ribeiro',
        latitude: -3.119,
        longitude: -60.021,
      }).precisionLevel,
    ).toBe('completa');
  });

  it('detects relevant changes via research fingerprint while ignoring unrelated notes', () => {
    const fp1 = computePropertyResearchFingerprint(baseProperty);
    const withNotes = { ...baseProperty, notes: 'Anotação interna irrelevante para busca.' };
    expect(shouldAutoRefreshResearch(withNotes, fp1).changed).toBe(false);

    const moved = { ...baseProperty, neighborhood: 'Savassi', privateArea: 120 };
    expect(shouldAutoRefreshResearch(moved, fp1).changed).toBe(true);
  });

  it('evaluates all 12 dossier sections and separates % completion from normative approval', () => {
    const res = evaluateDossierCompleteness({
      property: baseProperty,
      documents: [],
      evidence: [],
      jobs: [],
      researchRuns: [],
      researchCandidates: [],
    });
    expect(res.sections).toHaveLength(12);
    expect(res.disclaimer.toLowerCase()).toContain('não representa aprovação técnica');
    expect(res.completionPct).toBeGreaterThanOrEqual(0);
    expect(res.completionPct).toBeLessThan(100);
    expect(res.pendingItems.length).toBeGreaterThan(0);
  });

  it('blocks valuation report emission when area, samples, calculation, or real data are missing', () => {
    const missing = validateReportReadinessForEmission({
      property: baseProperty,
      samples: [],
      hasSavedCalculation: false,
      valuationMethod: 'comparativo_direto',
    });
    expect(missing.ready).toBe(false);
    expect(missing.blockers.length).toBeGreaterThanOrEqual(3);

    const demoSample: MarketSample = {
      id: 's1',
      code: 'AM-01',
      source: '[DEMO] Portal X',
      totalPrice: 500000,
      area: 100,
      isDemo: true,
      createdBy: 'u1',
    };
    const withDemo = validateReportReadinessForEmission({
      property: { ...baseProperty, privateArea: 100 },
      samples: [
        demoSample,
        { ...demoSample, id: 's2', code: 'AM-02' },
        { ...demoSample, id: 's3', code: 'AM-03' },
      ],
      hasSavedCalculation: true,
      valuationMethod: 'comparativo_direto',
    });
    expect(withDemo.ready).toBe(false);
    expect(withDemo.blockers.some((b) => b.includes('[DEMO]'))).toBe(true);

    const realSample: MarketSample = {
      id: 'r1',
      code: 'AM-01',
      source: 'Registro público de transação',
      transactionType: 'transacao',
      factorOffer: 1,
      totalPrice: 500000,
      area: 100,
      areaType: 'privativa',
      createdBy: 'u1',
    };
    const duplicated = validateReportReadinessForEmission({
      property: { ...baseProperty, privateArea: 100 },
      samples: [realSample, { ...realSample, id: 'r2' }, { ...realSample, id: 'r3' }],
      hasSavedCalculation: true,
      valuationMethod: 'comparativo_direto',
    });
    expect(duplicated.ready).toBe(false);
    expect(duplicated.blockers.some((b) => b.includes('independentes'))).toBe(true);

    const ready = validateReportReadinessForEmission({
      property: { ...baseProperty, privateArea: 100 },
      samples: [
        { ...realSample, id: 'r1', externalId: 'tx-1', providerId: 'fonte-a' },
        { ...realSample, id: 'r2', externalId: 'tx-2', providerId: 'fonte-a', totalPrice: 510000 },
        { ...realSample, id: 'r3', externalId: 'tx-3', providerId: 'fonte-a', totalPrice: 520000 },
      ],
      hasSavedCalculation: true,
      calculations: [{
        id: 'calc-reviewed', method: 'comparativo_direto', estimatedValue: 500000, estimatedUnitValue: 5000, versionNumber: 1,
        parameters: { subjectArea: 100, subjectAreaType: 'privativa' },
        runStatus: 'pending_review',
        professionalReview: { decision: 'approved', inputFingerprint: `sha256:${'a'.repeat(64)}`, outputFingerprint: `sha256:${'b'.repeat(64)}` },
      }],
      valuationMethod: 'comparativo_direto',
      referenceDate: '2026-12-27', clientName: 'Cliente A', objective: 'Estimar o valor de mercado', purpose: 'Garantia bancária', responsibleName: 'Engenheiro Responsável', responsibleCouncil: 'CREA 12345', artRrtNumber: 'ART-12345',
    });
    expect(ready.ready).toBe(true);
    expect(ready.blockers).toHaveLength(0);
  });

  it('blocks offers without a technical factor justification and calculations with unresolved warnings', () => {
    const property = { ...baseProperty, privateArea: 100 };
    const offers: MarketSample[] = [
      { id: 'o1', code: 'O1', source: 'Portal A', transactionType: 'oferta' as const, totalPrice: 500000, area: 100, factorOffer: 0.9, createdBy: 'u1' },
      { id: 'o2', code: 'O2', source: 'Portal B', transactionType: 'oferta' as const, totalPrice: 510000, area: 100, factorOffer: 0.9, createdBy: 'u1' },
      { id: 'o3', code: 'O3', source: 'Portal C', transactionType: 'oferta' as const, totalPrice: 520000, area: 100, factorOffer: 0.9, createdBy: 'u1' },
    ];
    const common = {
      property,
      samples: offers,
      hasSavedCalculation: true,
      valuationMethod: 'comparativo_direto',
      referenceDate: '2026-12-27',
      clientName: 'Cliente A',
      objective: 'Estimar o valor de mercado',
      purpose: 'Garantia bancária',
      responsibleName: 'Engenheiro Responsável',
      responsibleCouncil: 'CREA 12345',
      artRrtNumber: 'ART-12345',
    };
    const missingJustification = validateReportReadinessForEmission(common);
    expect(missingJustification.ready).toBe(false);
    expect(missingJustification.blockers.some((blocker) => blocker.includes('justificativa técnica'))).toBe(true);

    const unresolvedCalculation = validateReportReadinessForEmission({
      ...common,
      samples: offers.map((sample) => ({
        ...sample,
        factorOfferJustification: 'Ajuste sustentado por pesquisa local registrada.',
      })),
      calculations: [{
        id: 'calc-1',
        method: 'comparativo_direto',
        estimatedValue: 500000,
        estimatedUnitValue: 5000,
        versionNumber: 1,
        warnings: ['Amostra sem justificativa técnica.'],
      }],
    });
    expect(unresolvedCalculation.ready).toBe(false);
    expect(unresolvedCalculation.blockers.some((blocker) => blocker.includes('alerta(s) não resolvido(s)'))).toBe(true);
  });

  it('blocks issuance when the property itself is demonstrative, even with real market samples and a saved calculation', () => {
    const result = validateReportReadinessForEmission({
      property: { ...baseProperty, privateArea: 100, isDemo: true },
      samples: [
        { id: 'r1', code: 'R1', source: 'Fonte pública A', transactionType: 'transacao' as const, factorOffer: 1, areaType: 'privativa' as const, externalId: 'a', providerId: 'p', totalPrice: 500000, area: 100, createdBy: 'u1' },
        { id: 'r2', code: 'R2', source: 'Fonte pública A', transactionType: 'transacao' as const, factorOffer: 1, areaType: 'privativa' as const, externalId: 'b', providerId: 'p', totalPrice: 510000, area: 100, createdBy: 'u1' },
        { id: 'r3', code: 'R3', source: 'Fonte pública A', transactionType: 'transacao' as const, factorOffer: 1, areaType: 'privativa' as const, externalId: 'c', providerId: 'p', totalPrice: 520000, area: 100, createdBy: 'u1' },
      ],
      hasSavedCalculation: true,
      valuationMethod: 'comparativo_direto',
    });
    expect(result.ready).toBe(false);
    expect(result.blockers.some((blocker) => blocker.includes('demonstrativo'))).toBe(true);
  });

  it('rejects a calculation whose method or numeric result does not match the appraisal', () => {
    const common = {
      property: { ...baseProperty, privateArea: 100 },
      samples: [
        { id: 'r1', code: 'R1', source: 'Fonte A', transactionType: 'transacao' as const, factorOffer: 1, areaType: 'privativa' as const, externalId: 'a', providerId: 'p', totalPrice: 500000, area: 100, createdBy: 'u1' },
        { id: 'r2', code: 'R2', source: 'Fonte A', transactionType: 'transacao' as const, factorOffer: 1, areaType: 'privativa' as const, externalId: 'b', providerId: 'p', totalPrice: 510000, area: 100, createdBy: 'u1' },
        { id: 'r3', code: 'R3', source: 'Fonte A', transactionType: 'transacao' as const, factorOffer: 1, areaType: 'privativa' as const, externalId: 'c', providerId: 'p', totalPrice: 520000, area: 100, createdBy: 'u1' },
      ],
      hasSavedCalculation: true,
      valuationMethod: 'comparativo_direto',
      referenceDate: '2026-12-27',
      clientName: 'Cliente A',
      objective: 'Estimar o valor de mercado',
      purpose: 'Garantia bancária',
      responsibleName: 'Engenheiro Responsável',
      responsibleCouncil: 'CREA 12345',
      artRrtNumber: 'ART-12345',
    };
    const wrongMethod = validateReportReadinessForEmission({
      ...common,
      calculations: [{ id: 'calc1', versionNumber: 1, method: 'evolutivo', estimatedValue: 500000, estimatedUnitValue: 5000 }],
    });
    expect(wrongMethod.ready).toBe(false);
    expect(wrongMethod.blockers.some((blocker) => blocker.includes('não corresponde'))).toBe(true);

    const missingResult = validateReportReadinessForEmission({
      ...common,
      calculations: [{ id: 'calc2', versionNumber: 2, method: 'comparativo_direto' }],
    });
    expect(missingResult.ready).toBe(false);
    expect(missingResult.blockers.some((blocker) => blocker.includes('valor estimado numérico válido'))).toBe(true);
  });

  it('blocks issuance without a fixed reference date and identified professional responsibility', () => {
    const result = validateReportReadinessForEmission({
      property: { ...baseProperty, privateArea: 100 },
      samples: [
        { id: 'r1', code: 'R1', source: 'Fonte A', transactionType: 'transacao' as const, factorOffer: 1, areaType: 'privativa' as const, externalId: 'a', providerId: 'p', totalPrice: 500000, area: 100, createdBy: 'u1' },
        { id: 'r2', code: 'R2', source: 'Fonte A', transactionType: 'transacao' as const, factorOffer: 1, areaType: 'privativa' as const, externalId: 'b', providerId: 'p', totalPrice: 510000, area: 100, createdBy: 'u1' },
        { id: 'r3', code: 'R3', source: 'Fonte A', transactionType: 'transacao' as const, factorOffer: 1, areaType: 'privativa' as const, externalId: 'c', providerId: 'p', totalPrice: 520000, area: 100, createdBy: 'u1' },
      ],
      hasSavedCalculation: true,
      valuationMethod: 'comparativo_direto',
    });
    expect(result.ready).toBe(false);
    expect(result.blockers.some((blocker) => blocker.includes('Data de referência'))).toBe(true);
    expect(result.blockers.some((blocker) => blocker.includes('Responsável técnico'))).toBe(true);
    expect(result.blockers.some((blocker) => blocker.includes('ART/RRT'))).toBe(true);
  });

  it('blocks template guidance from being issued as if it were technical report content', () => {
    const property = { ...baseProperty, privateArea: 100 };
    const samples: MarketSample[] = [
      { id: 'r1', code: 'R1', source: 'Fonte A', transactionType: 'transacao' as const, factorOffer: 1, areaType: 'privativa' as const, externalId: 'a', providerId: 'p', totalPrice: 500000, area: 100, createdBy: 'u1' },
      { id: 'r2', code: 'R2', source: 'Fonte A', transactionType: 'transacao' as const, factorOffer: 1, areaType: 'privativa' as const, externalId: 'b', providerId: 'p', totalPrice: 510000, area: 100, createdBy: 'u1' },
      { id: 'r3', code: 'R3', source: 'Fonte A', transactionType: 'transacao' as const, factorOffer: 1, areaType: 'privativa' as const, externalId: 'c', providerId: 'p', totalPrice: 520000, area: 100, createdBy: 'u1' },
    ];
    const templateSections = [
      { id: 's1', title: 'Identificação', content: 'Identificação do solicitante, objetivo e finalidade.', required: true },
      { id: 's2', title: 'Conclusão', content: 'Apresentar a conclusão técnica fundamentada.', required: true },
    ];
    const templateOnly = validateReportReadinessForEmission({
      property, samples, hasSavedCalculation: true, valuationMethod: 'comparativo_direto',
      sections: templateSections.map(({ id, title, content }) => ({ id, title, content })),
      templateSections,
    });
    expect(templateOnly.ready).toBe(false);
    expect(templateOnly.blockers.filter((blocker) => blocker.includes('orientação do modelo'))).toHaveLength(2);

    const authored = validateReportReadinessForEmission({
      property, samples, hasSavedCalculation: true, valuationMethod: 'comparativo_direto',
      sections: [
        { id: 's1', title: 'Identificação', content: 'Solicitante: Cliente A. Objetivo: estimar o valor de mercado em 27/12/2026.' },
        { id: 's2', title: 'Conclusão', content: 'O resultado decorre do método comparativo e das amostras registradas na memória de cálculo.' },
      ],
      templateSections,
      calculations: [{
        id: 'calc-reviewed', method: 'comparativo_direto', estimatedValue: 500000, estimatedUnitValue: 5000, versionNumber: 1,
        parameters: { subjectArea: 100, subjectAreaType: 'privativa' },
        runStatus: 'pending_review',
        professionalReview: { decision: 'approved', inputFingerprint: `sha256:${'a'.repeat(64)}`, outputFingerprint: `sha256:${'b'.repeat(64)}` },
      }],
      referenceDate: '2026-12-27', clientName: 'Cliente A', objective: 'Estimar o valor de mercado', purpose: 'Garantia bancária', responsibleName: 'Engenheiro Responsável', responsibleCouncil: 'CREA 12345', artRrtNumber: 'ART-12345',
    });
    expect(authored.ready).toBe(true);
    expect(authored.blockers).toHaveLength(0);
  });

  it('keeps Supabase SQL schema synchronized with Property fields and research tables', () => {
    const schema = readFileSync(
      resolve(process.cwd(), 'supabase/migrations/20261223060635_20261222000001_initial_schema.sql'),
      'utf8',
    );
    expect(schema).toContain('CREATE TABLE IF NOT EXISTS public.property_research_runs');
    expect(schema).toContain('CREATE TABLE IF NOT EXISTS public.property_research_candidates');
    for (const field of [
      'market_research_status',
      'market_research_fingerprint',
      'ibge_code',
      'geocode_precision',
      'rural_area_ha',
      'onboarding_completed',
    ]) {
      expect(schema).toContain(field);
    }
  });
});
