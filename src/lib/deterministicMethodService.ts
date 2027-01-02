import { requireLatestConfirmedMethodologyDecisionId } from '../catalog/methodologyDecision.ts';
import { runEvolutiveCalculation, type EvolutiveCalculationInput } from '../engine/evolutiveCalculationEngine.ts';
import {
  CALCULATION_CONTRACT_VERSION, CANONICALIZATION_VERSION, HASH_ALGORITHM,
  fingerprintCalculationInput, type CalculationInputReference, type CalculationSnapshot,
} from '../engine/calculationCore.ts';
import type { CalculationRecord } from '../types/domain.ts';
import { listCalculations, listJobs, listProperties, saveDeterministicCalculation } from './dataService.ts';
import { getSupabaseClient } from './supabase.ts';

export interface ExecuteEvolutiveCalculationInput {
  organizationId: string;
  jobId: string;
  landValue: number;
  landValueSourceRef: string;
  components: EvolutiveCalculationInput['components'];
  commercializationFactor: number;
  commercializationSourceRef: string;
  valuationArea: number;
  valuationAreaUnit: string;
  referenceDate: string;
  methodologyDecisionId?: string;
}

export async function executeEvolutiveCalculation(input: ExecuteEvolutiveCalculationInput) {
  const client = getSupabaseClient();
  const { data: auth, error: authError } = await client.auth.getUser();
  if (authError || !auth.user) throw new Error('Usuário não autenticado.');
  if (!input.organizationId.trim() || !input.jobId.trim()) throw new Error('Empresa e trabalho técnico são obrigatórios.');
  const decisionId = await requireLatestConfirmedMethodologyDecisionId({
    organizationId: input.organizationId, jobId: input.jobId, method: 'evolutivo',
    decisionId: input.methodologyDecisionId,
  });
  const [jobs, properties, previous] = await Promise.all([
    listJobs(input.organizationId), listProperties(input.organizationId), listCalculations(input.organizationId, input.jobId),
  ]);
  const job = jobs.find((item) => item.id === input.jobId);
  if (!job?.propertyId) throw new Error('Trabalho técnico sem imóvel avaliando vinculado.');
  const property = properties.find((item) => item.id === job.propertyId);
  if (!property || property.isDemo) throw new Error('O método evolutivo exige imóvel real vinculado ao trabalho.');
  if (input.referenceDate !== job.referenceDate) throw new Error('A data de referência deve corresponder à data formal do trabalho técnico.');
  const { data: decision, error: decisionError } = await client.from('methodology_decisions')
    .select('id,catalog_version,rationale,confirmed_by,confirmed_at')
    .eq('id', decisionId).eq('organization_id', input.organizationId).eq('job_id', input.jobId).maybeSingle();
  if (decisionError) throw decisionError;
  if (!decision?.catalog_version || !decision.confirmed_by || !decision.rationale) {
    throw new Error('A decisão metodológica profissional não possui autoria, justificativa ou versão de catálogo íntegra.');
  }

  const engineInput: EvolutiveCalculationInput = {
    valuationId: input.jobId,
    referenceDate: input.referenceDate,
    landValue: input.landValue,
    landValueSourceRef: input.landValueSourceRef,
    components: input.components,
    commercializationFactor: input.commercializationFactor,
    commercializationSourceRef: input.commercializationSourceRef,
    valuationArea: input.valuationArea,
    valuationAreaUnit: input.valuationAreaUnit,
    professionalDecision: { decisionId, actorId: decision.confirmed_by, reason: decision.rationale },
  };
  const result = runEvolutiveCalculation(engineInput);
  const references = new Map<string, CalculationInputReference>();
  const add = (ref: CalculationInputReference) => {
    const existing = references.get(ref.id);
    if (existing && existing.sourceLabel !== ref.sourceLabel) throw new Error(`Referência ambígua: ${ref.id}`);
    references.set(ref.id, ref);
  };
  add({ id: `property:${property.id}`, kind: 'property', sourceLabel: property.title, verificationStatus: 'declared' });
  add({ id: `methodology-decision:${decisionId}`, kind: 'methodology_decision', sourceLabel: 'Decisão metodológica profissional confirmada', verificationStatus: 'verified' });
  add({ id: input.landValueSourceRef, kind: 'normative_source', sourceLabel: 'Fonte do valor do terreno informada', verificationStatus: 'declared' });
  add({ id: input.commercializationSourceRef, kind: 'parameter', sourceLabel: 'Fundamento do fator de comercialização informado', verificationStatus: 'declared' });
  for (const component of input.components) {
    add({ id: component.costSourceRef, kind: 'parameter', sourceLabel: `Fonte do custo: ${component.description}`, verificationStatus: 'declared' });
    add({ id: component.depreciationSourceRef, kind: 'parameter', sourceLabel: `Fundamento da depreciação: ${component.description}`, verificationStatus: 'declared' });
  }
  const humanDecisions = [{
    id: decisionId, decision: 'confirm_methodology_and_evolutive_premises',
    reason: decision.rationale, actorId: decision.confirmed_by,
    decidedAt: decision.confirmed_at ?? new Date().toISOString(),
  }];
  const snapshot: CalculationSnapshot = {
    contractVersion: CALCULATION_CONTRACT_VERSION,
    canonicalizationVersion: CANONICALIZATION_VERSION,
    hashAlgorithm: HASH_ALGORITHM,
    engineId: 'evolutive-calculation-engine',
    engineVersion: result.engineVersion,
    modelId: 'evolutivo_composicional',
    modelVersion: result.engineVersion,
    methodId: 'evolutivo',
    methodologyCatalogVersion: decision.catalog_version,
    referenceDate: input.referenceDate,
    input: { ...engineInput, propertySnapshot: property },
    references: [...references.values()].sort((x, y) => x.id.localeCompare(y.id)),
    humanDecisions,
  };
  const versionNumber = Math.max(0, ...previous.map((row) => row.versionNumber)) + 1;
  const calculation: Omit<CalculationRecord, 'id' | 'createdBy' | 'createdAt'> = {
    versionNumber,
    methodologyDecisionId: decisionId,
    method: 'evolutivo',
    modelName: 'Método evolutivo composicional',
    summary: 'Composição determinística do valor do terreno e benfeitorias com custos, depreciação e fator de comercialização explícitos.',
    estimatedValue: result.estimatedTotalValue,
    estimatedUnitValue: result.estimatedUnitValue,
    parameters: { valuationArea: input.valuationArea, valuationAreaUnit: input.valuationAreaUnit, componentCount: input.components.length },
    results: result as unknown as Record<string, unknown>,
    warnings: [],
    runStatus: 'pending_review',
    referenceDate: input.referenceDate,
    engineId: 'evolutive-calculation-engine',
    engineVersion: result.engineVersion,
    modelId: 'evolutivo_composicional',
    modelVersion: result.engineVersion,
    methodologyCatalogVersion: decision.catalog_version,
  };
  const persisted = await saveDeterministicCalculation(
    input.organizationId, input.jobId, calculation, snapshot, result.steps, decisionId,
  );
  return { ...persisted, result };
}

export function parseEvolutiveCalculationArguments(args: Record<string, unknown>): Omit<ExecuteEvolutiveCalculationInput, 'organizationId' | 'jobId' | 'methodologyDecisionId'> | null {
  const components = args.components;
  if (!Array.isArray(components)) return null;
  const parsed = components.map((value) => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
    const row = value as Record<string, unknown>;
    if (typeof row.id !== 'string' || typeof row.description !== 'string'
      || typeof row.quantity !== 'number' || typeof row.quantityUnit !== 'string'
      || typeof row.unitReplacementCost !== 'number' || typeof row.costSourceRef !== 'string'
      || typeof row.depreciationRatio !== 'number' || typeof row.depreciationBasis !== 'string'
      || typeof row.depreciationSourceRef !== 'string') return null;
    return {
      id: row.id, description: row.description, quantity: row.quantity, quantityUnit: row.quantityUnit,
      unitReplacementCost: row.unitReplacementCost, costSourceRef: row.costSourceRef,
      depreciationRatio: row.depreciationRatio, depreciationBasis: row.depreciationBasis,
      depreciationSourceRef: row.depreciationSourceRef,
    };
  });
  if (parsed.some((row) => row === null)) return null;
  if (typeof args.landValue !== 'number' || typeof args.landValueSourceRef !== 'string'
    || typeof args.commercializationFactor !== 'number' || typeof args.commercializationSourceRef !== 'string'
    || typeof args.valuationArea !== 'number' || typeof args.valuationAreaUnit !== 'string'
    || typeof args.referenceDate !== 'string') return null;
  return {
    landValue: args.landValue, landValueSourceRef: args.landValueSourceRef, components: parsed as EvolutiveCalculationInput['components'],
    commercializationFactor: args.commercializationFactor, commercializationSourceRef: args.commercializationSourceRef,
    valuationArea: args.valuationArea, valuationAreaUnit: args.valuationAreaUnit, referenceDate: args.referenceDate,
  };
}
