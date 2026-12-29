import { describe, expect, it } from 'vitest';
import {
  buildMethodologyContext,
  buildMethodologyEvidence,
  initialMethodologyContextForm,
  mapMethodologyCriteriaRows,
} from '../catalog/methodologyWorkspace';
import type { Property, TechnicalJob } from '../types/domain';

const job: TechnicalJob = {
  id: 'job-1',
  title: 'Avaliação residencial',
  modality: 'avaliacao_urbana',
  status: 'planejamento',
  purpose: 'Identificar valor de mercado',
  objective: 'Valor de mercado',
  referenceDate: '2026-12-29',
  createdBy: 'user-1',
};

const property: Property = {
  id: 'property-1',
  title: 'Apartamento de teste',
  category: 'urbano',
  propertyType: 'Apartamento',
  city: 'Porto Alegre',
  state: 'RS',
  createdBy: 'user-1',
};

describe('methodology workspace adapters', () => {
  it('builds context from persisted job/property data and leaves unspecified scope fields empty', () => {
    const form = initialMethodologyContextForm(job);
    const context = buildMethodologyContext(job, property, form);
    expect(context.objective).toBe('identify_value');
    expect(context.propertyClass).toBe('urbano');
    expect(context.urbanRuralContext).toBe('urban');
    expect(context.typology).toBe('Apartamento');
    expect(context.location).toBe('Porto Alegre/RS');
    expect(context.referenceDate).toBe('2026-12-29');
    expect(context.component).toBeNull();
    expect(context.scope).toBeNull();
  });

  it('does not invent evidence and never upgrades declared samples to verified', () => {
    const evidence = buildMethodologyEvidence([
      { id: 'sample-1', totalPrice: 500000, area: 70, transactionType: 'oferta' },
      { id: 'sample-demo', totalPrice: 400000, area: 60, transactionType: 'oferta', isDemo: true },
      { id: 'sample-excluded', totalPrice: 300000, area: 55, transactionType: 'transacao', excluded: true },
    ]);
    const market = evidence.find((item) => item.key === 'market_observations');
    const price = evidence.find((item) => item.key === 'price_and_unit_basis');
    const comparison = evidence.find((item) => item.key === 'comparability_analysis');
    expect(market?.sourceIds).toEqual(['sample-1']);
    expect(market?.quality).toBe('declared');
    expect(market?.coverage).toBe('partial');
    expect(price?.status).toBe('present');
    expect(comparison?.status).toBe('missing');
    expect(evidence.every((item) => item.quality !== 'verified')).toBe(true);
  });

  it('maps only explicitly approved database criterion rows without fabricating source fields', () => {
    const mapped = mapMethodologyCriteriaRows([{
      id: 'criterion-1',
      method_id: 'comparativo_direto',
      criterion_version: '1.0.0',
      lifecycle: 'approved',
      severity: 'requirement',
      criterion: { label: 'Critério teste', statement: 'Regra de teste', kind: 'operational', rule: { kind: 'context_equals', field: 'objective', expectedValue: 'identify_value', onFailure: 'blocked' } },
      source_references: [{ sourceId: 'source-1', title: 'Fonte', publisher: 'Entidade', authority: 'official_institutional', scope: 'Escopo', verificationStatus: 'verified', licenseStatus: 'cleared', documentId: 'doc-1', excerptId: 'excerpt-1' }],
    }, { id: 'invalid-row', method_id: 'involutivo', criterion: null }]);
    expect(mapped).toHaveLength(1);
    expect(mapped[0].criterionId).toBe('criterion-1');
    expect(mapped[0].methodId).toBe('comparativo_direto');
    expect(mapped[0].lifecycle).toBe('approved');
    expect(mapped[0].sources[0].documentId).toBe('doc-1');
  });
});
