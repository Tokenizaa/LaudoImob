import { requireLatestConfirmedMethodologyDecisionId } from '../catalog/methodologyDecision.ts';
import { runEvolutiveCalculation, type EvolutiveCalculationInput } from '../engine/evolutiveCalculationEngine.ts';
import { runStatisticalRegressionEngine, STATISTICAL_ENGINE_VERSION } from '../engine/statisticalRegressionEngine.ts';
import type { MarketSample } from '../types/domain.ts';
import {
  CALCULATION_CONTRACT_VERSION, CANONICALIZATION_VERSION, HASH_ALGORITHM,
  fingerprintCalculationInput, type CalculationInputReference, type CalculationSnapshot,
} from '../engine/calculationCore.ts';
import type { CalculationRecord } from '../types/domain.ts';
import { isDemoSample, listCalculations, listJobs, listProperties, listSamples, saveDeterministicCalculation } from './dataService.ts';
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

export interface ExecuteStatisticalRegressionInput {
  organizationId: string; jobId: string; sampleIds: string[];
  observations: Array<{ sampleId: string; predictors: Record<string, number> }>;
  subjectPredictors: Record<string, number>; subjectArea: number;
  confidenceLevel: 0.8 | 0.9 | 0.95; referenceDate: string;
  professionalConfirmation: boolean; predictorsRationale: string;
  methodologyDecisionId?: string;
}

export async function executeStatisticalRegressionCalculation(input: ExecuteStatisticalRegressionInput) {
  const client = getSupabaseClient();
  const { data: auth, error: authError } = await client.auth.getUser();
  if (authError || !auth.user) throw new Error('Usuário não autenticado.');
  if (input.professionalConfirmation !== true || input.predictorsRationale.trim().length < 20) {
    throw new Error('Confirmação profissional expressa e justificativa das variáveis são obrigatórias.');
  }
  if (!Number.isFinite(input.subjectArea) || input.subjectArea <= 0) throw new Error('Área adotada deve ser positiva e explícita.');
  if (!input.sampleIds.length || new Set(input.sampleIds).size !== input.sampleIds.length
    || input.observations.length !== input.sampleIds.length) throw new Error('Amostras e observações devem ter correspondência única, sem duplicidade.');
  const decisionId = await requireLatestConfirmedMethodologyDecisionId({
    organizationId: input.organizationId, jobId: input.jobId, method: 'comparativo_direto',
    decisionId: input.methodologyDecisionId,
  });
  const [jobs, properties, samples, previous] = await Promise.all([
    listJobs(input.organizationId), listProperties(input.organizationId),
    listSamples(input.organizationId, input.jobId), listCalculations(input.organizationId, input.jobId),
  ]);
  const job = jobs.find((item) => item.id === input.jobId);
  if (!job?.propertyId || job.referenceDate !== input.referenceDate) throw new Error('Trabalho sem imóvel ou data de referência divergente.');
  const property = properties.find((item) => item.id === job.propertyId);
  if (!property || property.isDemo) throw new Error('Regressão exige imóvel real vinculado ao trabalho.');
  const selected = input.sampleIds.map((id) => {
    const sample = samples.find((item) => item.id === id);
    if (!sample || isDemoSample(sample) || sample.excluded || !sample.snapshotSha256) {
      throw new Error(`Amostra ${id} ausente, demonstrativa, excluída ou sem snapshot de origem íntegro.`);
    }
    return sample;
  });
  const names = Object.keys(input.subjectPredictors).sort();
  if (!names.length || selected.some((sample, index) =>
    input.observations[index].sampleId !== sample.id
    || Object.keys(input.observations[index].predictors).sort().join('|') !== names.join('|')
    || names.some((name) => !Number.isFinite(input.observations[index].predictors[name]))
  )) throw new Error('Todas as amostras devem possuir exatamente as variáveis independentes declaradas, com valores finitos.');
  if (names.some((name) => !Number.isFinite(input.subjectPredictors[name]))) throw new Error('Variáveis do imóvel avaliando incompletas ou inválidas.');
  const observations = selected.map((sample, index) => ({
    id: sample.id, code: sample.code,
    unitValue: sample.totalPrice / sample.area,
    predictors: input.observations[index].predictors,
    sourceReferenceIds: [`market-sample:${sample.id}`],
  }));
  const result = runStatisticalRegressionEngine({
    observations, subjectPredictors: input.subjectPredictors, confidenceLevel: input.confidenceLevel,
  });
  if (result.status !== 'calculated' || result.estimate === null || !result.diagnostics) {
    throw new Error(`Regressão bloqueada pelo motor determinístico: ${result.warnings.map((warning) => warning.message).join(' ')}`);
  }
  const { data: decision, error: decisionError } = await client.from('methodology_decisions')
    .select('id,catalog_version,rationale,confirmed_by,confirmed_at')
    .eq('id', decisionId).eq('organization_id', input.organizationId).eq('job_id', input.jobId).maybeSingle();
  if (decisionError) throw decisionError;
  if (!decision?.catalog_version || !decision.confirmed_by) throw new Error('Decisão metodológica profissional sem autoria ou versão publicada.');
  const references = [
    { id: `property:${property.id}`, kind: 'property' as const, sourceLabel: property.title, verificationStatus: 'declared' as const },
    { id: `methodology-decision:${decisionId}`, kind: 'methodology_decision' as const, sourceLabel: 'Decisão metodológica comparativa confirmada', verificationStatus: 'verified' as const },
    ...selected.map((sample) => ({
      id: `market-sample:${sample.id}`, kind: 'market_sample' as const,
      sha256: sample.snapshotSha256, sourceLabel: `${sample.code} — ${sample.source}`,
      verificationStatus: 'declared' as const, capturedAt: sample.collectionDate, unit: 'R$/m²',
    })),
  ];
  const referenceIds = references.map((reference) => reference.id);
  const steps = [
    ...result.coefficients.map((coefficient, index) => ({
      stepId: `ols-coefficient-${index + 1}`, sequence: index + 1,
      operation: 'ordinary_least_squares_coefficient',
      expression: 'Coeficiente estimado por mínimos quadrados ordinários com decomposição QR de Householder.',
      inputRefs: referenceIds, inputValues: [{ name: coefficient.name, value: coefficient.estimate, unit: 'coeficiente' }],
      result: coefficient.estimate, resultUnit: 'coeficiente',
      ruleId: `${STATISTICAL_ENGINE_VERSION}:coefficient-${index + 1}`, sourceRefs: referenceIds,
    })),
    {
      stepId: 'ols-prediction', sequence: result.coefficients.length + 1,
      operation: 'predict_unit_value', expression: 'ŷ = β₀ + Σ(βᵢ × xᵢ)',
      inputRefs: referenceIds,
      inputValues: [{ name: 'área adotada', value: input.subjectArea, unit: 'm²' }],
      result: result.estimate, resultUnit: 'BRL/m²',
      ruleId: `${STATISTICAL_ENGINE_VERSION}:prediction`, sourceRefs: referenceIds,
    },
  ];
  const snapshot: CalculationSnapshot = {
    contractVersion: CALCULATION_CONTRACT_VERSION, canonicalizationVersion: CANONICALIZATION_VERSION,
    hashAlgorithm: HASH_ALGORITHM, engineId: 'statistical-regression-engine',
    engineVersion: STATISTICAL_ENGINE_VERSION, modelId: 'inferencia_estatistica_ols',
    modelVersion: STATISTICAL_ENGINE_VERSION, methodId: 'comparativo_direto',
    methodologyCatalogVersion: decision.catalog_version, referenceDate: input.referenceDate,
    input: {
      observations, subjectPredictors: input.subjectPredictors, subjectArea: input.subjectArea,
      confidenceLevel: input.confidenceLevel, selectedSampleSnapshots: selected, propertySnapshot: property,
    },
    references, humanDecisions: [
      { id: decisionId, decision: 'confirm_comparative_method', reason: decision.rationale,
        actorId: decision.confirmed_by, decidedAt: decision.confirmed_at ?? new Date().toISOString() },
      { id: 'regression-predictor-specification', decision: 'confirm_predictor_variables',
        reason: input.predictorsRationale, actorId: auth.user.id, decidedAt: new Date().toISOString() },
    ],
  };
  const warnings = result.warnings.map((warning) => warning.message);
  const versionNumber = Math.max(0, ...previous.map((row) => row.versionNumber)) + 1;
  const calculation: Omit<CalculationRecord, 'id' | 'createdBy' | 'createdAt'> = {
    versionNumber, methodologyDecisionId: decisionId, method: 'comparativo_direto',
    modelName: 'Inferência estatística — regressão linear múltipla OLS',
    summary: `Regressão OLS com ${observations.length} observações, ${names.length} variáveis independentes e R² ${result.diagnostics.rSquared.toFixed(4)}.`,
    estimatedValue: result.estimate * input.subjectArea, estimatedUnitValue: result.estimate,
    minInterval80: result.confidenceInterval?.level === 0.8 ? result.confidenceInterval.min * input.subjectArea : undefined,
    maxInterval80: result.confidenceInterval?.level === 0.8 ? result.confidenceInterval.max * input.subjectArea : undefined,
    rSquared: result.diagnostics.rSquared, adjustedRSquared: result.diagnostics.adjustedRSquared,
    stdError: result.diagnostics.residualStandardError, parameters: { predictorNames: names, confidenceLevel: input.confidenceLevel, sampleIds: input.sampleIds },
    results: result as unknown as Record<string, unknown>, warnings, runStatus: 'pending_review',
    referenceDate: input.referenceDate, engineId: 'statistical-regression-engine',
    engineVersion: STATISTICAL_ENGINE_VERSION, modelId: 'inferencia_estatistica_ols',
    modelVersion: STATISTICAL_ENGINE_VERSION, methodologyCatalogVersion: decision.catalog_version,
  };
  const persisted = await saveDeterministicCalculation(input.organizationId, input.jobId, calculation, snapshot, steps, decisionId);
  return { ...persisted, result };
}
