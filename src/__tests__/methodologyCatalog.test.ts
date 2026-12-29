import { describe, expect, it } from 'vitest';
import {
  ECONOMIC_FEASIBILITY_TECHNIQUES,
  METHODOLOGY_CATALOG,
  METHODOLOGY_CATALOG_VERSION,
  evaluateMethodologyCandidate,
} from '../catalog/methodologyCatalog';

const completeContext = {
  purpose: 'identificar valor de mercado',
  valueConcept: 'valor de mercado',
  propertyClass: 'imóvel urbano',
  typology: 'residencial',
  urbanRuralContext: 'urban' as const,
  scope: 'imóvel completo',
  referenceDate: '2026-12-29',
};

describe('methodology catalog', () => {
  it('registers value and cost methods without treating statistical treatments as methods', () => {
    expect(METHODOLOGY_CATALOG.map((item) => item.id)).toEqual([
      'comparativo_direto',
      'involutivo',
      'evolutivo',
      'capitalizacao_renda',
      'comparacao_direta_custo',
      'quantificacao_custo',
    ]);
    const comparative = METHODOLOGY_CATALOG.find((item) => item.id === 'comparativo_direto');
    expect(comparative?.treatmentIds).toContain('inferencia_estatistica');
    expect(METHODOLOGY_CATALOG.some((item) => item.id === ('inferencia_estatistica' as never))).toBe(false);
  });

  it('keeps economic feasibility techniques separate from valuation methods', () => {
    expect(ECONOMIC_FEASIBILITY_TECHNIQUES).toContain('valor_presente_liquido');
    expect(METHODOLOGY_CATALOG.some((item) => item.id === ('fluxo_caixa_descontado' as never))).toBe(false);
  });

  it('reports missing context instead of silently filling unknown values', () => {
    const result = evaluateMethodologyCandidate('comparativo_direto', {
      purpose: 'identificar valor',
      propertyClass: 'imóvel',
    });
    expect(result.decisionStatus).toBe('insufficient_evidence');
    expect(result.missingContext).toEqual(['typology', 'scope', 'referenceDate']);
  });

  it('does not mark any method eligible while applicability rules lack approved sources', () => {
    for (const method of METHODOLOGY_CATALOG) {
      const result = evaluateMethodologyCandidate(method.id, completeContext);
      expect(result.catalogVersion).toBe(METHODOLOGY_CATALOG_VERSION);
      expect(result.decisionStatus).toBe('insufficient_evidence');
      expect(result.pendingEvidence.length).toBeGreaterThan(0);
    }
  });

  it('exposes a method-specific evidence checklist', () => {
    const result = evaluateMethodologyCandidate('evolutivo', completeContext);
    expect(result.evidenceChecklist).toContain('fontes e data dos custos');
  });
});
