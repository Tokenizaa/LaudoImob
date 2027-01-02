/**
 * Evolutive valuation engine — Phase 3.3.
 *
 * Pure, deterministic calculation. All valuation parameters that require
 * professional judgement (land value, depreciation, cost sources and
 * commercialization factor) must be supplied explicitly with provenance.
 * This engine deliberately does not embed normative tables or default rates.
 */
import {
  fingerprintCalculationInput,
  fingerprintCalculationOutput,
  type CalculationStep,
} from './calculationCore';

export interface EvolutiveCostComponentInput {
  id: string;
  description: string;
  quantity: number;
  quantityUnit: string;
  unitReplacementCost: number;
  costSourceRef: string;
  /** Explicit depreciation ratio in [0, 1], supplied/reviewed by the professional. */
  depreciationRatio: number;
  depreciationBasis: string;
  depreciationSourceRef: string;
}

export interface EvolutiveCalculationInput {
  valuationId: string;
  referenceDate: string;
  landValue: number;
  landValueSourceRef: string;
  components: EvolutiveCostComponentInput[];
  commercializationFactor: number;
  commercializationSourceRef: string;
  valuationArea: number;
  valuationAreaUnit: string;
  professionalDecision: {
    decisionId: string;
    actorId: string;
    reason: string;
  };
}

export interface EvolutiveComponentResult {
  id: string;
  description: string;
  quantity: number;
  quantityUnit: string;
  unitReplacementCost: number;
  reproductionCostNew: number;
  depreciationRatio: number;
  depreciationAmount: number;
  depreciatedCost: number;
  costSourceRef: string;
  depreciationSourceRef: string;
  depreciationBasis: string;
}

export interface EvolutiveCalculationResult {
  methodId: 'evolutivo';
  engineVersion: '3.3.0';
  valuationId: string;
  referenceDate: string;
  landValue: number;
  grossReproductionCost: number;
  totalDepreciation: number;
  depreciatedBuildingValue: number;
  commercializationFactor: number;
  subtotalBeforeCommercialization: number;
  estimatedTotalValue: number;
  valuationArea: number;
  valuationAreaUnit: string;
  estimatedUnitValue: number;
  components: EvolutiveComponentResult[];
  steps: CalculationStep[];
  inputFingerprint: string;
  outputFingerprint: string;
  warnings: string[];
  status: 'pending_professional_review';
}

function assertPositive(value: number, label: string): void {
  if (!Number.isFinite(value) || value <= 0) throw new RangeError(`${label} deve ser um número finito maior que zero.`);
}

function assertText(value: string, label: string): void {
  if (typeof value !== 'string' || !value.trim()) throw new TypeError(`${label} é obrigatório.`);
}

export function runEvolutiveCalculation(input: EvolutiveCalculationInput): EvolutiveCalculationResult {
  assertText(input.valuationId, 'Identificador da avaliação');
  assertText(input.referenceDate, 'Data de referência');
  const parsedDate = new Date(`${input.referenceDate}T00:00:00Z`);
  if (!/^\\d{4}-\\d{2}-\\d{2}$/.test(input.referenceDate) || Number.isNaN(parsedDate.getTime()) || parsedDate.toISOString().slice(0, 10) !== input.referenceDate) {
    throw new TypeError('Data de referência deve usar YYYY-MM-DD válida.');
  }
  assertPositive(input.landValue, 'Valor do terreno');
  assertText(input.landValueSourceRef, 'Referência da fonte do valor do terreno');
  assertPositive(input.commercializationFactor, 'Fator de comercialização');
  assertText(input.commercializationSourceRef, 'Referência da decisão do fator de comercialização');
  assertPositive(input.valuationArea, 'Área de referência');
  assertText(input.valuationAreaUnit, 'Unidade da área');
  assertText(input.professionalDecision?.decisionId, 'Identificador da decisão profissional');
  assertText(input.professionalDecision?.actorId, 'Responsável pela decisão profissional');
  assertText(input.professionalDecision?.reason, 'Justificativa da decisão profissional');
  if (!Array.isArray(input.components) || input.components.length === 0) {
    throw new RangeError('Informe ao menos um componente de custo/benfeitoria.');
  }

  const ids = new Set<string>();
  const components = input.components.map((component): EvolutiveComponentResult => {
    assertText(component.id, 'Identificador do componente');
    if (ids.has(component.id)) throw new TypeError(`Componente duplicado: ${component.id}.`);
    ids.add(component.id);
    assertText(component.description, `Descrição do componente ${component.id}`);
    assertPositive(component.quantity, `Quantidade do componente ${component.id}`);
    assertText(component.quantityUnit, `Unidade da quantidade do componente ${component.id}`);
    assertPositive(component.unitReplacementCost, `Custo unitário do componente ${component.id}`);
    assertText(component.costSourceRef, `Fonte do custo do componente ${component.id}`);
    if (!Number.isFinite(component.depreciationRatio) || component.depreciationRatio < 0 || component.depreciationRatio > 1) {
      throw new RangeError(`Depreciação do componente ${component.id} deve estar entre 0 e 1.`);
    }
    assertText(component.depreciationBasis, `Fundamentação da depreciação do componente ${component.id}`);
    assertText(component.depreciationSourceRef, `Fonte da depreciação do componente ${component.id}`);
    const reproductionCostNew = component.quantity * component.unitReplacementCost;
    const depreciationAmount = reproductionCostNew * component.depreciationRatio;
    return {
      id: component.id,
      description: component.description,
      quantity: component.quantity,
      quantityUnit: component.quantityUnit,
      unitReplacementCost: component.unitReplacementCost,
      reproductionCostNew,
      depreciationRatio: component.depreciationRatio,
      depreciationAmount,
      depreciatedCost: reproductionCostNew - depreciationAmount,
      costSourceRef: component.costSourceRef,
      depreciationSourceRef: component.depreciationSourceRef,
      depreciationBasis: component.depreciationBasis,
    };
  });

  const grossReproductionCost = components.reduce((sum, component) => sum + component.reproductionCostNew, 0);
  const totalDepreciation = components.reduce((sum, component) => sum + component.depreciationAmount, 0);
  const depreciatedBuildingValue = grossReproductionCost - totalDepreciation;
  const subtotalBeforeCommercialization = input.landValue + depreciatedBuildingValue;
  const estimatedTotalValue = subtotalBeforeCommercialization * input.commercializationFactor;
  const estimatedUnitValue = estimatedTotalValue / input.valuationArea;
  if (![grossReproductionCost, totalDepreciation, depreciatedBuildingValue, subtotalBeforeCommercialization, estimatedTotalValue, estimatedUnitValue].every(Number.isFinite)) {
    throw new RangeError('Resultado do cálculo excede a faixa numérica suportada.');
  }\n  if (![grossReproductionCost, totalDepreciation, depreciatedBuildingValue, subtotalBeforeCommercialization, estimatedTotalValue, estimatedUnitValue].every(Number.isFinite)) {\n    throw new RangeError('Resultado do cálculo excede a faixa numérica suportada.');\n  }
  const steps: CalculationStep[] = [
    {
      stepId: 'land-value', sequence: 1, operation: 'input', expression: 'V_T = valor do terreno informado e revisado',
      inputRefs: [input.landValueSourceRef], inputValues: [{ name: 'V_T', value: input.landValue, unit: 'BRL' }],
      result: input.landValue, resultUnit: 'BRL', ruleId: 'EVOLUTIVO.LAND.001', sourceRefs: [input.landValueSourceRef],
    },
    ...components.map((component, index): CalculationStep => ({
      stepId: `component-${component.id}`, sequence: index + 2, operation: 'depreciated_reproduction_cost',
      expression: 'C_RN = quantidade × custo unitário; D = C_RN × taxa explícita; C_D = C_RN − D',
      inputRefs: [component.costSourceRef, component.depreciationSourceRef],
      inputValues: [
        { name: 'quantidade', value: component.quantity, unit: component.quantityUnit },
        { name: 'custo unitário', value: component.unitReplacementCost, unit: 'BRL/' + component.quantityUnit },
        { name: 'taxa de depreciação', value: component.depreciationRatio, unit: 'ratio' },
      ],
      result: component.depreciatedCost, resultUnit: 'BRL',
      ruleId: 'EVOLUTIVO.COMPONENT.001', sourceRefs: [component.costSourceRef, component.depreciationSourceRef],
    })),
    {
      stepId: 'commercialization', sequence: components.length + 2, operation: 'commercialization_factor',
      expression: 'V = (V_T + Σ C_D) × F_C',
      inputRefs: [input.landValueSourceRef, input.commercializationSourceRef],
      inputValues: [
        { name: 'subtotal', value: subtotalBeforeCommercialization, unit: 'BRL' },
        { name: 'fator de comercialização', value: input.commercializationFactor, unit: 'ratio' },
      ],
      result: estimatedTotalValue, resultUnit: 'BRL',
      ruleId: 'EVOLUTIVO.COMMERCIALIZATION.001', sourceRefs: [input.commercializationSourceRef],
    },
  ];
  const snapshot = {
    methodId: 'evolutivo',
    engineVersion: '3.3.0',
    valuationId: input.valuationId,
    referenceDate: input.referenceDate,
    input,
  };
  const inputFingerprint = fingerprintCalculationInput(snapshot);
  const outputPayload = {
    methodId: 'evolutivo' as const,
    engineVersion: '3.3.0' as const,
    valuationId: input.valuationId,
    referenceDate: input.referenceDate,
    landValue: input.landValue,
    grossReproductionCost,
    totalDepreciation,
    depreciatedBuildingValue,
    commercializationFactor: input.commercializationFactor,
    subtotalBeforeCommercialization,
    estimatedTotalValue,
    valuationArea: input.valuationArea,
    valuationAreaUnit: input.valuationAreaUnit,
    estimatedUnitValue,
    components,
    steps,
    inputFingerprint,
    warnings: [] as string[],
    status: 'pending_professional_review' as const,
  };
  return {
    ...outputPayload,
    outputFingerprint: fingerprintCalculationOutput(outputPayload),
  };
}
