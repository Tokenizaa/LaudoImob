import { describe, expect, it } from 'vitest';
import { runEvolutiveCalculation, type EvolutiveCalculationInput } from '../engine/evolutiveCalculationEngine';

const input: EvolutiveCalculationInput = {
  valuationId: 'valuation-001',
  referenceDate: '2027-01-02',
  landValue: 400000,
  landValueSourceRef: 'land-appraisal:decision-12',
  components: [
    {
      id: 'structure', description: 'Estrutura principal', quantity: 200, quantityUnit: 'm2',
      unitReplacementCost: 3000, costSourceRef: 'cost-study:structure-v1',
      depreciationRatio: 0.2, depreciationBasis: 'Taxa aprovada pelo responsável técnico para este componente.',
      depreciationSourceRef: 'technical-decision:depreciation-structure',
    },
    {
      id: 'finishes', description: 'Acabamentos', quantity: 200, quantityUnit: 'm2',
      unitReplacementCost: 800, costSourceRef: 'cost-study:finishes-v1',
      depreciationRatio: 0.35, depreciationBasis: 'Taxa aprovada pelo responsável técnico para este componente.',
      depreciationSourceRef: 'technical-decision:depreciation-finishes',
    },
  ],
  commercializationFactor: 1.05,
  commercializationSourceRef: 'market-study:commercialization-factor',
  valuationArea: 200,
  valuationAreaUnit: 'm2',
  professionalDecision: {
    decisionId: 'decision-001',
    actorId: 'professional-001',
    reason: 'Premissas revisadas e aprovadas para a execução demonstrativa.',
  },
};

describe('evolutiveCalculationEngine — phase 3.3', () => {
  it('calculates each cost component, explicit depreciation and commercialization independently', () => {
    const result = runEvolutiveCalculation(input);
    expect(result.grossReproductionCost).toBe(760000);
    expect(result.totalDepreciation).toBe(176000);
    expect(result.depreciatedBuildingValue).toBe(584000);
    expect(result.subtotalBeforeCommercialization).toBe(984000);
    expect(result.estimatedTotalValue).toBe(1033200);
    expect(result.estimatedUnitValue).toBe(5166);
    expect(result.components[0].depreciatedCost).toBe(480000);
    expect(result.components[1].depreciatedCost).toBe(104000);
    expect(result.steps).toHaveLength(4);
    expect(result.status).toBe('pending_professional_review');
  });

  it('is deterministic and fingerprints changes in the supplied premises', () => {
    const first = runEvolutiveCalculation(input);
    const second = runEvolutiveCalculation(structuredClone(input));
    expect(first).toEqual(second);
    expect(runEvolutiveCalculation({ ...input, commercializationFactor: 1.1 }).inputFingerprint)
      .not.toBe(first.inputFingerprint);
  });

  it('rejects missing sources, duplicate components and implicit depreciation defaults', () => {
    expect(() => runEvolutiveCalculation({ ...input, landValueSourceRef: '' })).toThrow(/fonte do valor do terreno/i);
    expect(() => runEvolutiveCalculation({ ...input, components: [input.components[0], input.components[0]] })).toThrow(/duplicado/i);
    expect(() => runEvolutiveCalculation({
      ...input,
      components: [{ ...input.components[0], depreciationRatio: Number.NaN }],
    })).toThrow(/depreciação/i);
  });

  it('rejects invalid units, dates, costs, ratios and missing professional decision', () => {
    expect(() => runEvolutiveCalculation({ ...input, referenceDate: '02/01/2027' })).toThrow(/YYYY-MM-DD/i);\n    expect(() => runEvolutiveCalculation({ ...input, referenceDate: '2027-02-31' })).toThrow(/YYYY-MM-DD/i);
    expect(() => runEvolutiveCalculation({ ...input, valuationArea: 0 })).toThrow(/Área de referência/i);
    expect(() => runEvolutiveCalculation({ ...input, commercializationFactor: 0 })).toThrow(/Fator de comercialização/i);
    expect(() => runEvolutiveCalculation({ ...input, professionalDecision: { ...input.professionalDecision, reason: '' } })).toThrow(/Justificativa/i);
    expect(() => runEvolutiveCalculation({ ...input, components: [{ ...input.components[0], quantityUnit: '' }] })).toThrow(/Unidade da quantidade/i);
  });

  it('does not embed depreciation tables, fixed commercial bands or automatic approval', () => {
    const result = runEvolutiveCalculation(input);
    expect(result.warnings).toEqual([]);
    expect(result.status).toBe('pending_professional_review');
    expect(result.components.every((component) => component.depreciationSourceRef.length > 0)).toBe(true);
  });
});
