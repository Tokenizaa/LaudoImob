import { requireLatestConfirmedMethodologyDecisionId } from '../catalog/methodologyDecision.ts';
import { runEvolutiveCalculation, type EvolutiveCalculationInput } from '../engine/evolutiveCalculationEngine.ts';
import { runStatisticalRegressionEngine, STATISTICAL_ENGINE_VERSION } from '../engine/statisticalRegressionEngine.ts';
import type { MarketSample, ValuationMethod } from '../types/domain.ts';
import { runResidualCashFlowEngine, runDirectIncomeCapitalizationEngine, runDiscountedIncomeCashFlowEngine, runCostQuantificationEngine, runDirectCostComparisonEngine, type FinancialEngineResult } from '../engine/explicitFinancialEngines.ts';
import {
  CALCULATION_CONTRACT_VERSION, CANONICALIZATION_VERSION, HASH_ALGORITHM,
  fingerprintCalculationInput, isActiveCalculationEngine, type CalculationInputReference, type CalculationSnapshot,
} from '../engine/calculationCore.ts';
import type { CalculationRecord } from '../types/domain.ts';
import { isDemoSample, listCalculations, listJobs, listProperties, listSamples, saveDeterministicCalculation } from './dataService.ts';
import { getSupabaseClient } from './supabase.ts';
import type { DataExecutionContext } from './dataService.ts';
import type { SupabaseClient } from '@supabase/supabase-js';

async function authenticatedUserId(client: SupabaseClient): Promise<string> {
  const { data, error } = await client.auth.getUser();
  if (error || !data.user) throw new Error('Usuário não autenticado.');
  return data.user.id;
}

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
  professionalConfirmation: boolean;
  premisesRationale: string;
}

export async function executeEvolutiveCalculation(input: ExecuteEvolutiveCalculationInput, executionContext?: DataExecutionContext) {
  const client = executionContext?.client ?? getSupabaseClient();
  const actorId = executionContext?.userId ?? await authenticatedUserId(client);
  if (input.professionalConfirmation !== true || input.premisesRationale.trim().length < 20) throw new Error('Confirmação profissional expressa e justificativa das premissas evolutivas são obrigatórias.');
  if (!input.organizationId.trim() || !input.jobId.trim()) throw new Error('Empresa e trabalho técnico são obrigatórios.');
  const decisionId = await requireLatestConfirmedMethodologyDecisionId({
    organizationId: input.organizationId, jobId: input.jobId, method: 'evolutivo',
    decisionId: input.methodologyDecisionId,
    client,
  });
  const [jobs, properties, previous] = await Promise.all([
    listJobs(input.organizationId, client), listProperties(input.organizationId, client), listCalculations(input.organizationId, input.jobId, client),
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
    id: decisionId, decision: 'confirm_methodology',
    reason: decision.rationale, actorId: decision.confirmed_by,
    decidedAt: decision.confirmed_at ?? new Date().toISOString(),
  }, {
    id: 'evolutive-input-confirmation', decision: 'confirm_evolutive_inputs_and_premises',
    reason: input.premisesRationale, actorId, decidedAt: new Date().toISOString(),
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
    input.organizationId, input.jobId, calculation, snapshot, result.steps, decisionId, executionContext,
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
    professionalConfirmation: false, premisesRationale: '',
    landValue: args.landValue, landValueSourceRef: args.landValueSourceRef, components: parsed as EvolutiveCalculationInput['components'],
    commercializationFactor: args.commercializationFactor, commercializationSourceRef: args.commercializationSourceRef,
    valuationArea: args.valuationArea, valuationAreaUnit: args.valuationAreaUnit, referenceDate: args.referenceDate,
  };
}

export interface ExecuteStatisticalRegressionInput {
  organizationId: string; jobId: string; sampleIds: string[]; subjectAreaType: 'privativa'|'util'|'construida'|'terreno';
  observations: Array<{ sampleId: string; predictors: Record<string, number> }>;
  subjectPredictors: Record<string, number>; subjectArea: number;
  confidenceLevel: 0.8 | 0.9 | 0.95; referenceDate: string;
  professionalConfirmation: boolean; predictorsRationale: string;
  methodologyDecisionId?: string;
}

export async function executeStatisticalRegressionCalculation(input: ExecuteStatisticalRegressionInput, executionContext?: DataExecutionContext) {
  const client = executionContext?.client ?? getSupabaseClient();
  const actorId = executionContext?.userId ?? await authenticatedUserId(client);
  if (input.professionalConfirmation !== true || input.predictorsRationale.trim().length < 20) {
    throw new Error('Confirmação profissional expressa e justificativa das variáveis são obrigatórias.');
  }
  if (!Number.isFinite(input.subjectArea) || input.subjectArea <= 0) throw new Error('Área adotada deve ser positiva e explícita.');
  if (!input.sampleIds.length || new Set(input.sampleIds).size !== input.sampleIds.length
    || input.observations.length !== input.sampleIds.length) throw new Error('Amostras e observações devem ter correspondência única, sem duplicidade.');
  const decisionId = await requireLatestConfirmedMethodologyDecisionId({
    organizationId: input.organizationId, jobId: input.jobId, method: 'comparativo_direto',
    decisionId: input.methodologyDecisionId,
    client,
  });
  const [jobs, properties, samples, previous] = await Promise.all([
    listJobs(input.organizationId, client), listProperties(input.organizationId, client),
    listSamples(input.organizationId, input.jobId, client), listCalculations(input.organizationId, input.jobId, client),
  ]);
  const job = jobs.find((item) => item.id === input.jobId);
  if (!job?.propertyId || job.referenceDate !== input.referenceDate) throw new Error('Trabalho sem imóvel ou data de referência divergente.');
  const property = properties.find((item) => item.id === job.propertyId);
  if (!property || property.isDemo) throw new Error('Regressão exige imóvel real vinculado ao trabalho.');
  if (property.category === 'rural') throw new Error('Regressão rural bloqueada até o contrato explicitar a unidade de área (m²/ha).');
  const propertyArea = input.subjectAreaType === 'privativa' ? property.privateArea : input.subjectAreaType === 'util' ? property.usefulArea : input.subjectAreaType === 'construida' ? property.builtArea : property.landArea;
  if (!Number.isFinite(propertyArea) || Math.abs((propertyArea ?? 0) - input.subjectArea) > 1e-6) throw new Error('Área e tipo de área do paradigma devem corresponder ao cadastro do imóvel.');
  const selected = input.sampleIds.map((id) => {
    const sample = samples.find((item) => item.id === id);
    if (!sample || isDemoSample(sample) || sample.excluded || !sample.snapshotSha256 || sample.areaType !== input.subjectAreaType || !sample.transactionType) {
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
  const observations = selected.map((sample, index) => {
    if (!Number.isFinite(sample.totalPrice) || sample.totalPrice <= 0 || !Number.isFinite(sample.area) || sample.area <= 0) throw new Error(`Amostra ${sample.code} possui preço ou área inválidos.`);
    return {
    id: sample.id, code: sample.code,
    unitValue: sample.transactionType === 'oferta'
      ? (() => {
          if (!Number.isFinite(sample.factorOffer) || (sample.factorOffer ?? 0) <= 0 || !sample.factorOfferJustification?.trim() || !sample.factorOfferSourceReferenceId?.trim()) throw new Error(`Oferta ${sample.code} exige fator de oferta, justificativa e fonte explícitos.`);
          return sample.totalPrice / sample.area * (sample.factorOffer ?? 0);
        })()
      : (() => {
          if (sample.factorOffer !== undefined && Math.abs(sample.factorOffer - 1) > 1e-9) throw new Error(`Transação ${sample.code} não pode receber fator de oferta diferente de 1,00.`);
          return sample.totalPrice / sample.area;
        })(),
    predictors: input.observations[index].predictors,
    sourceReferenceIds: [`market-sample:${sample.id}`, ...(sample.transactionType === 'oferta' && sample.factorOfferSourceReferenceId ? [sample.factorOfferSourceReferenceId] : [])],
  }; });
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
    ...selected.flatMap((sample) => [{
      id: `market-sample:${sample.id}`, kind: 'market_sample' as const,
      sha256: sample.snapshotSha256, sourceLabel: `${sample.code} — ${sample.source}`,
      verificationStatus: 'declared' as const, capturedAt: sample.collectionDate, unit: 'R$/m²',
    }, ...(sample.transactionType === 'oferta' && sample.factorOfferSourceReferenceId ? [{ id: sample.factorOfferSourceReferenceId, kind: 'parameter' as const, sourceLabel: `Fator de oferta ${sample.code}`, verificationStatus: 'declared' as const }] : [])]),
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
      observations, subjectPredictors: input.subjectPredictors, subjectArea: input.subjectArea, subjectAreaType: input.subjectAreaType,
      confidenceLevel: input.confidenceLevel, marketSampleSnapshots: selected, propertySnapshot: property,
    },
    references, humanDecisions: [
      { id: decisionId, decision: 'confirm_comparative_method', reason: decision.rationale,
        actorId: decision.confirmed_by, decidedAt: decision.confirmed_at ?? new Date().toISOString() },
      { id: 'regression-predictor-specification', decision: 'confirm_predictor_variables',
        reason: input.predictorsRationale, actorId, decidedAt: new Date().toISOString() },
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
    stdError: result.diagnostics.residualStandardError, parameters: { predictorNames: names, confidenceLevel: input.confidenceLevel, sampleIds: input.sampleIds, subjectArea: input.subjectArea, subjectAreaType: input.subjectAreaType },
    results: result as unknown as Record<string, unknown>, warnings, runStatus: 'pending_review',
    referenceDate: input.referenceDate, engineId: 'statistical-regression-engine',
    engineVersion: STATISTICAL_ENGINE_VERSION, modelId: 'inferencia_estatistica_ols',
    modelVersion: STATISTICAL_ENGINE_VERSION, methodologyCatalogVersion: decision.catalog_version,
  };
  const persisted = await saveDeterministicCalculation(input.organizationId, input.jobId, calculation, snapshot, steps, decisionId, executionContext);
  return { ...persisted, result };
}

export type ExplicitFinancialMethodInput =
  | { method:'involutivo'; input:Parameters<typeof runResidualCashFlowEngine>[0]; area?:number }
  | { method:'capitalizacao_renda'; technique:'capitalizacao_direta'; input:Parameters<typeof runDirectIncomeCapitalizationEngine>[0]; area?:number }
  | { method:'capitalizacao_renda'; technique:'fluxo_caixa_descontado'; input:Parameters<typeof runDiscountedIncomeCashFlowEngine>[0]; area?:number }
  | { method:'quantificacao_custo'; input:Parameters<typeof runCostQuantificationEngine>[0]; quantity?:number }
  | { method:'comparacao_direta_custo'; input:Parameters<typeof runDirectCostComparisonEngine>[0]; quantity:number };

function collectFinancialSources(value: unknown, path = 'premissa', output: CalculationInputReference[] = []): CalculationInputReference[] {
  if (!value || typeof value !== 'object') return output;
  if (Array.isArray(value)) {
    value.forEach((entry,index)=>collectFinancialSources(entry,`${path}[${index}]`,output));
    return output;
  }
  for (const [key,entry] of Object.entries(value as Record<string,unknown>)) {
    if (key.endsWith('sourceRef') && typeof entry === 'string' && entry.trim()) {
      output.push({ id:entry, kind:'parameter', sourceLabel:`Fonte declarada: ${entry}`, verificationStatus:'declared' });
    } else if (entry && typeof entry === 'object') collectFinancialSources(entry,`${path}.${key}`,output);
  }
  return output;
}

export async function executeExplicitFinancialMethod(input: {
  organizationId:string; jobId:string; referenceDate:string; methodologyDecisionId?:string; professionalConfirmation:boolean; premisesRationale:string; area?:number; quantity?:number;
} & ExplicitFinancialMethodInput, executionContext?: DataExecutionContext) {
  if (!isActiveCalculationEngine(input.method, 'explicit-financial-engine')) {
    throw new Error(`Execução bloqueada: não existe motor financeiro ativo homologado para o método ${input.method}.`);
  }
  const client=executionContext?.client ?? getSupabaseClient();
  const actorId=executionContext?.userId ?? await authenticatedUserId(client);
  if(input.professionalConfirmation!==true||input.premisesRationale.trim().length<20)throw new Error('Confirmação profissional expressa e justificativa das premissas são obrigatórias.');
  const decisionId=await requireLatestConfirmedMethodologyDecisionId({
    organizationId:input.organizationId,jobId:input.jobId,method:input.method,decisionId:input.methodologyDecisionId,client,
  });
  const [jobs,properties,previous]=await Promise.all([
    listJobs(input.organizationId,client),listProperties(input.organizationId,client),listCalculations(input.organizationId,input.jobId,client),
  ]);
  const job=jobs.find(item=>item.id===input.jobId);
  if(!job?.propertyId||job.referenceDate!==input.referenceDate)throw new Error('Trabalho sem imóvel ou com data de referência divergente.');
  const property=properties.find(item=>item.id===job.propertyId);
  if(!property||property.isDemo)throw new Error('O cálculo exige imóvel real vinculado ao trabalho.');
  const {data:decision,error:decisionError}=await client.from('methodology_decisions')
    .select('id,catalog_version,rationale,confirmed_by,confirmed_at')
    .eq('id',decisionId).eq('organization_id',input.organizationId).eq('job_id',input.jobId).maybeSingle();
  if(decisionError)throw decisionError;
  if(!decision?.catalog_version||!decision.confirmed_by||!decision.rationale)throw new Error('Decisão metodológica profissional sem autoria, justificativa ou versão íntegra.');

  let result:FinancialEngineResult;
  let technique:string;
  if(input.method==='involutivo'){result=runResidualCashFlowEngine(input.input);technique='residual_descontado';}
  else if(input.method==='capitalizacao_renda'&&input.technique==='capitalizacao_direta'){result=runDirectIncomeCapitalizationEngine(input.input);technique='capitalizacao_direta';}
  else if(input.method==='capitalizacao_renda'&&input.technique==='fluxo_caixa_descontado'){result=runDiscountedIncomeCashFlowEngine(input.input);technique='fluxo_caixa_descontado';}
  else if(input.method==='quantificacao_custo'){result=runCostQuantificationEngine(input.input);technique='quantificacao_composicoes';}
  else if(input.method==='comparacao_direta_custo'){result=runDirectCostComparisonEngine(input.input);technique='comparacao_referencias_custo';}
  else throw new Error('Método ou tratamento explícito não suportado.');
  if(result.status!=='calculated'||result.estimate===null)throw new Error('Motor financeiro não produziu resultado calculado válido.');
  const refs=new Map<string,CalculationInputReference>();
  const add=(ref:CalculationInputReference)=>{
    const old=refs.get(ref.id);if(old&&old.sourceLabel!==ref.sourceLabel)throw new Error(`Referência de fonte ambígua: ${ref.id}`);
    refs.set(ref.id,ref);
  };
  add({id:`property:${property.id}`,kind:'property',sourceLabel:property.title,verificationStatus:'declared'});
  add({id:`methodology-decision:${decisionId}`,kind:'methodology_decision',sourceLabel:'Decisão metodológica profissional confirmada',verificationStatus:'verified'});
  for(const reference of collectFinancialSources(input.input))add(reference);
  const referenceIds=[...refs.keys()];
  const steps=result.steps.map(step=>({...step,inputRefs:step.inputRefs.map(id=>id),sourceRefs:step.sourceRefs.map(id=>id)}));
  const snapshot:CalculationSnapshot={
    contractVersion:CALCULATION_CONTRACT_VERSION,canonicalizationVersion:CANONICALIZATION_VERSION,hashAlgorithm:HASH_ALGORITHM,
    engineId:'explicit-financial-engine',engineVersion:result.engineVersion,modelId:technique,modelVersion:result.engineVersion,
    methodId:input.method,methodologyCatalogVersion:decision.catalog_version,referenceDate:input.referenceDate,
    input:{methodInput:input.input,propertySnapshot:property,technique,area:input.area??null,quantity:'quantity' in input?input.quantity??null:null},
    references:[...refs.values()].sort((x,y)=>x.id.localeCompare(y.id)),
    humanDecisions:[{id:decisionId,decision:'confirm_methodology',reason:decision.rationale,actorId:decision.confirmed_by,decidedAt:decision.confirmed_at??new Date().toISOString()},{id:'explicit-financial-premises-confirmation',decision:'confirm_explicit_financial_premises',reason:input.premisesRationale,actorId,decidedAt:new Date().toISOString()}],
  };
  // Each formula step must resolve only to references included in this snapshot.
  for(const calculationStep of steps)if([...calculationStep.inputRefs,...calculationStep.sourceRefs].some(id=>!referenceIds.includes(id)))throw new Error('A memória financeira contém referência não cadastrada no snapshot.');
  const versionNumber=Math.max(0,...previous.map(row=>row.versionNumber))+1;
  const unitValue=input.area&&input.area>0?result.estimate/input.area:input.quantity&&input.quantity>0?result.estimate/input.quantity:undefined;
  const calculation:Omit<CalculationRecord,'id'|'createdBy'|'createdAt'>={
    versionNumber,method:input.method,methodologyDecisionId:decisionId,
    modelName:`Motor determinístico — ${technique}`,summary:`Cálculo ${input.method} pela técnica ${technique}; pendente de revisão profissional.`,
    estimatedValue:result.estimate,estimatedUnitValue:unitValue,
    parameters:{technique,area:input.area??null,quantity:'quantity' in input?input.quantity??null:null},
    results:result as unknown as Record<string,unknown>,warnings:result.warnings,runStatus:'pending_review',
    referenceDate:input.referenceDate,engineId:'explicit-financial-engine',engineVersion:result.engineVersion,
    modelId:technique,modelVersion:result.engineVersion,methodologyCatalogVersion:decision.catalog_version,
  };
  const persisted=await saveDeterministicCalculation(input.organizationId,input.jobId,calculation,snapshot,steps,decisionId,executionContext);
  return {...persisted,result,technique};
}

function object(value:unknown):Record<string,unknown>|null {
  return value&&typeof value==='object'&&!Array.isArray(value)?value as Record<string,unknown>:null;
}
function sourceValue(value:unknown):{value:number;sourceRef:string;label:string;unit:string}|null {
  const row=object(value);if(!row||typeof row.value!=='number'||typeof row.sourceRef!=='string'||typeof row.label!=='string'||typeof row.unit!=='string')return null;
  return {value:row.value,sourceRef:row.sourceRef,label:row.label,unit:row.unit};
}
export function parseExplicitFinancialArguments(method:string,args:Record<string,unknown>):ExplicitFinancialMethodInput|null {
  const raw=object(args.financialInput);if(!raw)return null;
  if(method==='involutivo'){
    const rate=sourceValue(raw.discountRate);if(!rate||!Array.isArray(raw.periods))return null;
    const periods=raw.periods.map(v=>{const row=object(v);const revenue=sourceValue(row?.grossRevenue),costs=sourceValue(row?.developmentCosts),profit=sourceValue(row?.developerProfit);if(!row||typeof row.id!=='string'||typeof row.period!=='number'||!revenue||!costs||!profit)return null;return {id:row.id,period:row.period,grossRevenue:revenue,developmentCosts:costs,developerProfit:profit};});
    if(periods.some(v=>v===null)||!(raw.periodUnit==='month'||raw.periodUnit==='year'))return null;
    return {method:'involutivo',input:{periods:periods as NonNullable<typeof periods[number]>[],discountRate:rate,periodUnit:raw.periodUnit}};
  }
  if(method==='capitalizacao_renda'&&args.technique==='capitalizacao_direta'){
    const income=sourceValue(raw.netOperatingIncome),rate=sourceValue(raw.capitalizationRate);
    if(!income||!rate||!(raw.incomePeriod==='month'||raw.incomePeriod==='year'))return null;
    return {method,technique:'capitalizacao_direta',input:{netOperatingIncome:income,capitalizationRate:rate,incomePeriod:raw.incomePeriod},area:typeof args.subjectArea==='number'?args.subjectArea:undefined};
  }
  if(method==='capitalizacao_renda'&&args.technique==='fluxo_caixa_descontado'){
    const rate=sourceValue(raw.discountRate),terminal=sourceValue(raw.terminalValue);
    if(!rate||!terminal||!Array.isArray(raw.cashFlows)||!(raw.periodUnit==='month'||raw.periodUnit==='year'))return null;
    const flows=raw.cashFlows.map(v=>{const row=object(v),income=sourceValue(row?.netOperatingIncome);if(!row||typeof row.id!=='string'||typeof row.period!=='number'||!income)return null;return {id:row.id,period:row.period,netOperatingIncome:income};});
    if(flows.some(v=>v===null))return null;
    return {method,technique:'fluxo_caixa_descontado',input:{cashFlows:flows as NonNullable<typeof flows[number]>[],discountRate:rate,terminalValue:terminal,periodUnit:raw.periodUnit},area:typeof args.subjectArea==='number'?args.subjectArea:undefined};
  }
  if(method==='quantificacao_custo'){
    const indirect=sourceValue(raw.indirectCosts),bdi=sourceValue(raw.bdiFactor);if(!indirect||!bdi||!Array.isArray(raw.components))return null;
    const components=raw.components.map(v=>{const row=object(v),cost=sourceValue(row?.unitCost);if(!row||typeof row.id!=='string'||typeof row.description!=='string'||typeof row.quantity!=='number'||typeof row.quantitySourceRef!=='string'||typeof row.unit!=='string'||!cost)return null;return {id:row.id,description:row.description,quantity:row.quantity,quantitySourceRef:row.quantitySourceRef,unit:row.unit,unitCost:cost};});
    if(components.some(v=>v===null))return null;
    return {method,input:{components:components as NonNullable<typeof components[number]>[],indirectCosts:indirect,bdiFactor:bdi}};
  }
  if(method==='comparacao_direta_custo'){
    if(!Array.isArray(raw.references)||typeof args.quantity!=='number'||typeof args.quantityUnit!=='string'||typeof args.quantitySourceRef!=='string'||!(raw.centralTendency==='median'||raw.centralTendency==='arithmetic_mean'))return null;
    const refs=raw.references.map(v=>{const row=object(v);if(!row||typeof row.id!=='string'||typeof row.description!=='string'||typeof row.unitCost!=='number'||typeof row.unit!=='string'||typeof row.sourceRef!=='string'||typeof row.adjustmentFactor!=='number'||typeof row.adjustmentSourceRef!=='string')return null;return {id:row.id,description:row.description,unitCost:row.unitCost,unit:row.unit,sourceRef:row.sourceRef,adjustmentFactor:row.adjustmentFactor,adjustmentSourceRef:row.adjustmentSourceRef};});
    if(refs.some(v=>v===null))return null;
    return {method,quantity:args.quantity,input:{references:refs as NonNullable<typeof refs[number]>[],quantity:args.quantity,quantityUnit:args.quantityUnit,quantitySourceRef:args.quantitySourceRef,centralTendency:raw.centralTendency}};
  }
  return null;
}
