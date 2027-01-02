import {
  FACTOR_ENGINE_VERSION,
  runComparativeFactorEngine,
  type FactorApplication,
  type FactorEngineInput,
  type FactorStudyDefinition,
} from '../engine/comparativeFactorEngine.ts';
import {
  CALCULATION_CONTRACT_VERSION,
  CANONICALIZATION_VERSION,
  HASH_ALGORITHM,
  fingerprintCalculationInput,
  type CalculationInputReference,
  type CalculationSnapshot,
  type CalculationStep,
} from '../engine/calculationCore.ts';
import type { CalculationRecord, MarketSample, MarketAreaType } from '../types/domain.ts';
import { requireLatestConfirmedMethodologyDecisionId } from '../catalog/methodologyDecision.ts';
import {
  listCalculations,
  listJobs,
  listProperties,
  listSamples,
  saveDeterministicCalculation,
  isDemoSample,
} from './dataService.ts';
import { getSupabaseClient } from './supabase.ts';
import type { DataExecutionContext } from './dataService.ts';

export interface ExecuteComparativeFactorCalculationInput {
  organizationId: string;
  jobId: string;
  factorStudyId: string;
  sampleIds: string[];
  subjectArea: number;
  subjectAreaType: Exclude<MarketAreaType, 'nao_identificada'>;
  subjectRegionCode: string;
  referenceDate: string;
  outlierCriterion?: FactorEngineInput['outlierCriterion'];
  approvedExclusions?: FactorEngineInput['approvedExclusions'];
  homogenizationReview?: FactorEngineInput['homogenizationReview'];
  methodologyDecisionId?: string;
  professionalConfirmation: boolean;
  premisesRationale: string;
}

export interface ExecuteComparativeFactorCalculationResult {
  calculationId: string;
  inputFingerprint: string;
  outputFingerprint: string;
  result: ReturnType<typeof runComparativeFactorEngine>;
}

async function authenticatedUserId(clientOverride?: import('@supabase/supabase-js').SupabaseClient): Promise<string> {
  const client = clientOverride ?? getSupabaseClient();
  const { data, error } = await client.auth.getUser();
  if (error || !data.user) throw new Error('Usuário não autenticado.');
  return data.user.id;
}

function factorStudyRow(study: FactorStudyDefinition, organizationId: string, jobId: string, userId: string) {
  return {
    id: study.id,
    organization_id: organizationId,
    job_id: jobId,
    version: study.version,
    status: 'draft',
    study_snapshot: study,
    source_reference_id: study.sourceReferenceId,
    policy_reference_id: study.policyReferenceId,
    property_category: study.propertyCategory,
    property_type: study.propertyType,
    region_codes: study.regionCodes,
    valid_from: study.validFrom,
    valid_until: study.validUntil,
    aggregation_rule: study.aggregationRule,
    offer_adjustment_order: study.offerAdjustmentOrder,
    central_tendency: study.centralTendency,
    minimum_included_samples: study.minimumIncludedSamples,
    snapshot_sha256: fingerprintCalculationInput(study),
    created_by: userId,
  };
}

/** Saves only a draft. Confirmation is a separate professional action. */
export async function saveFactorStudyDraft(
  organizationId: string,
  jobId: string,
  study: FactorStudyDefinition,
): Promise<{ id: string; snapshotSha256: string }> {
  const userId = await authenticatedUserId();
  if (!study.id.trim() || !study.version.trim()) throw new Error('Estudo de fatores exige identificador e versão.');
  if (!study.sourceReferenceId.trim() || !study.sourceLabel.trim() || !study.policyReferenceId.trim()) throw new Error('Estudo exige rótulo de fonte, referência de origem e política de amostragem.');
  if (!study.propertyType.trim() || study.regionCodes.length === 0 || study.regionCodes.some((code) => !code.trim()) || new Set(study.regionCodes).size !== study.regionCodes.length) throw new Error('Escopo tipológico e regional do estudo é obrigatório e não pode conter códigos duplicados.');
  if (!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(study.validFrom) || !/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(study.validUntil) || study.validFrom > study.validUntil) throw new Error('Período de validade do estudo é inválido.');
  if (!['multiplicative', 'sum_of_deviations'].includes(study.aggregationRule) || !['arithmetic_mean', 'median'].includes(study.centralTendency)) throw new Error('Regra de agregação e tendência central devem ser declaradas explicitamente.');
  if (study.offerAdjustmentOrder !== 'before_factor_aggregation') throw new Error('A ordem do fator de oferta precisa estar explicitamente declarada antes da agregação dos demais fatores.');
  if (!Number.isInteger(study.minimumIncludedSamples) || study.minimumIncludedSamples < 3) throw new Error('Declare um mínimo operacional de amostras igual ou superior a três observações. Esse número é um mínimo operacional e não define grau normativo.');
  if (study.factors.length === 0 || new Set(study.factors.map((factor) => factor.id)).size !== study.factors.length
    || study.factors.some((factor) => !factor.id.trim() || !factor.label.trim() || !factor.unit.trim() || !factor.applicability.trim() || !['sample_to_subject', 'subject_to_sample'].includes(factor.applicationDirection))) {
    throw new Error('O estudo deve conter fatores únicos, descritos, com unidade, aplicabilidade e direção explícita.');
  }

  const client = getSupabaseClient();
  const payload = factorStudyRow(study, organizationId, jobId, userId);
  const { data: existing, error: lookupError } = await client
    .from('valuation_factor_studies')
    .select('id,status')
    .eq('id', study.id)
    .eq('organization_id', organizationId)
    .eq('job_id', jobId)
    .maybeSingle();
  if (lookupError) throw lookupError;

  if (existing) {
    if (existing.status !== 'draft') throw new Error('Estudo confirmado é imutável. Crie uma nova versão.');
    const { data, error } = await client
      .from('valuation_factor_studies')
      .update({
        version: payload.version,
        study_snapshot: payload.study_snapshot,
        source_reference_id: payload.source_reference_id,
        policy_reference_id: payload.policy_reference_id,
        property_category: payload.property_category,
        property_type: payload.property_type,
        region_codes: payload.region_codes,
        valid_from: payload.valid_from,
        valid_until: payload.valid_until,
        aggregation_rule: payload.aggregation_rule,
        offer_adjustment_order: payload.offer_adjustment_order,
        central_tendency: payload.central_tendency,
        minimum_included_samples: payload.minimum_included_samples,
        snapshot_sha256: payload.snapshot_sha256,
      })
      .eq('id', study.id)
      .eq('organization_id', organizationId)
      .eq('job_id', jobId)
      .eq('status', 'draft')
      .select('id')
      .maybeSingle();
    if (error) throw error;
    if (!data?.id) throw new Error('O rascunho não foi atualizado; ele pode ter sido confirmado por outro profissional.');
  } else {
    const { error } = await client.from('valuation_factor_studies').insert(payload);
    if (error) throw error;
  }

  return { id: study.id, snapshotSha256: payload.snapshot_sha256 };
}

/** Confirmation freezes the complete study snapshot and records the confirming professional. */
export async function confirmFactorStudy(organizationId: string, jobId: string, studyId: string): Promise<void> {
  const userId = await authenticatedUserId();
  const client = getSupabaseClient();
  const { data: draft, error: draftError } = await client
    .from('valuation_factor_studies')
    .select('study_snapshot,snapshot_sha256')
    .eq('id', studyId)
    .eq('organization_id', organizationId)
    .eq('job_id', jobId)
    .eq('status', 'draft')
    .maybeSingle();
  if (draftError) throw draftError;
  if (!draft || fingerprintCalculationInput(draft.study_snapshot) !== draft.snapshot_sha256) {
    throw new Error('Snapshot do estudo não confere com seu fingerprint; a confirmação foi impedida.');
  }
  const { data, error } = await client
    .from('valuation_factor_studies')
    .update({ status: 'confirmed', confirmed_by: userId, confirmed_at: new Date().toISOString() })
    .eq('id', studyId)
    .eq('organization_id', organizationId)
    .eq('job_id', jobId)
    .eq('status', 'draft')
    .select('id')
    .maybeSingle();
  if (error) throw error;
  if (!data?.id) throw new Error('Estudo não encontrado, já confirmado ou sem permissão para confirmação.');
}

export async function getConfirmedFactorStudy(
  organizationId: string,
  jobId: string,
  studyId: string,
  clientOverride?: import('@supabase/supabase-js').SupabaseClient,
): Promise<FactorStudyDefinition> {
  const client = clientOverride ?? getSupabaseClient();
  const { data, error } = await client
    .from('valuation_factor_studies')
    .select('study_snapshot,snapshot_sha256,status')
    .eq('id', studyId)
    .eq('organization_id', organizationId)
    .eq('job_id', jobId)
    .eq('status', 'confirmed')
    .maybeSingle();
  if (error) throw error;
  if (!data) throw new Error('Estudo de fatores confirmado não encontrado.');
  const study = data.study_snapshot as FactorStudyDefinition;
  if (fingerprintCalculationInput(study) !== data.snapshot_sha256) {
    throw new Error('Fingerprint do estudo de fatores não confere com o snapshot persistido.');
  }
  return study;
}

function requireSampleInput(sample: MarketSample, study: FactorStudyDefinition, subjectAreaType: Exclude<MarketAreaType, 'nao_identificada'>): FactorEngineInput['samples'][number] {
  if (sample.factorStudyId !== study.id) throw new Error(`Amostra ${sample.code} não está vinculada ao estudo de fatores selecionado.`);
  if (!sample.areaType || sample.areaType !== subjectAreaType) throw new Error(`Amostra ${sample.code} usa tipo de área diferente ou não identificado; áreas útil, privativa, construída e total não podem ser misturadas.`);
  if (!sample.transactionType || !sample.collectionDate || !sample.propertyCategory || !sample.propertyType || !sample.regionCode) {
    throw new Error(`Amostra ${sample.code} não possui natureza, data, tipologia ou região completos.`);
  }
  if (!sample.factorApplications || typeof sample.factorApplications !== 'object') {
    throw new Error(`Amostra ${sample.code} não possui aplicações de fatores estruturadas.`);
  }
  if (sample.snapshotSha256 && !/^sha256:[0-9a-f]{64}$/.test(sample.snapshotSha256)) {
    throw new Error(`Amostra ${sample.code} possui hash de origem inválido.`);
  }

  const factorSources = Object.values(sample.factorApplications)
    .filter((application) => application.status === 'applied')
    .map((application) => application.sourceReferenceId);
  const sourceReferenceIds = [
    `market-sample:${sample.id}`,
    study.sourceReferenceId,
    study.policyReferenceId,
    ...factorSources,
    ...(sample.transactionType === 'oferta' && sample.factorOfferSourceReferenceId ? [sample.factorOfferSourceReferenceId] : []),
  ];

  return {
    id: sample.id,
    code: sample.code,
    totalPrice: sample.totalPrice,
    area: sample.area,
    transactionType: sample.transactionType,
    collectionDate: sample.collectionDate,
    propertyCategory: sample.propertyCategory,
    propertyType: sample.propertyType,
    regionCode: sample.regionCode,
    factors: sample.factorApplications as Record<string, FactorApplication>,
    offerAdjustment: sample.transactionType === 'oferta'
      ? {
          direction: 'offer_to_transaction',
          value: sample.factorOffer ?? Number.NaN,
          justification: sample.factorOfferJustification ?? '',
          sourceReferenceId: sample.factorOfferSourceReferenceId ?? '',
        }
      : undefined,
    excluded: sample.excluded,
    sourceReferenceIds,
  };
}

export async function executeComparativeFactorCalculation(
  input: ExecuteComparativeFactorCalculationInput,
  executionContext?: DataExecutionContext,
): Promise<ExecuteComparativeFactorCalculationResult> {
  const client = executionContext?.client ?? getSupabaseClient();
  const userId = executionContext?.userId ?? await authenticatedUserId(client);
  if (input.professionalConfirmation !== true || input.premisesRationale.trim().length < 20) throw new Error('Confirmação profissional expressa da seleção de amostras, área e premissas é obrigatória.');
  if (!Number.isFinite(input.subjectArea) || input.subjectArea <= 0) throw new Error('Informe explicitamente a área adotada para o imóvel avaliando.');
  if (!['privativa','util','construida','terreno'].includes(input.subjectAreaType)) throw new Error('Tipo de área adotada não suportado ou não identificado.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.referenceDate)) throw new Error('Informe uma data de referência ISO válida.');
  if (!input.subjectRegionCode.trim()) throw new Error('Código regional explícito do imóvel avaliando é obrigatório.');
  if (!Array.isArray(input.sampleIds) || input.sampleIds.length < 3 || new Set(input.sampleIds).size !== input.sampleIds.length) {
    throw new Error('Selecione ao menos três amostras identificadas, sem duplicidade.');
  }

  const [jobs, properties, allSamples, previousCalculations] = await Promise.all([
    listJobs(input.organizationId, client),
    listProperties(input.organizationId, client),
    listSamples(input.organizationId, input.jobId, client),
    listCalculations(input.organizationId, input.jobId, client),
  ]);
  const job = jobs.find((item) => item.id === input.jobId);
  if (!job?.propertyId) throw new Error('O trabalho técnico não possui imóvel avaliando vinculado.');
  const property = properties.find((item) => item.id === job.propertyId);
  if (!property) throw new Error('Imóvel avaliando não encontrado na organização.');
  if (!property.ibgeCode || property.ibgeCode !== input.subjectRegionCode) {
    throw new Error('O código regional informado deve corresponder ao código IBGE registrado no imóvel. Não será inferida região por nome de cidade.');
  }
  const study = await getConfirmedFactorStudy(input.organizationId, input.jobId, input.factorStudyId, client);
  if (property.category === 'rural') throw new Error('Cálculo comparativo rural bloqueado: a unidade de área rural ainda não está explicitada no contrato ativo (m²/ha).');
  const propertyArea = input.subjectAreaType === 'privativa' ? property.privateArea
    : input.subjectAreaType === 'util' ? property.usefulArea
    : input.subjectAreaType === 'construida' ? property.builtArea
    : property.landArea;
  if (!Number.isFinite(propertyArea) || Math.abs((propertyArea ?? 0) - input.subjectArea) > 1e-6) throw new Error('A área adotada deve corresponder ao campo de área do imóvel com o mesmo tipo declarado.');
  if (property.category !== study.propertyCategory || property.propertyType !== study.propertyType) {
    throw new Error('Tipologia do imóvel avaliando não corresponde ao campo de aplicação do estudo.');
  }

  const selected = input.sampleIds.map((id) => {
    const sample = allSamples.find((item) => item.id === id);
    if (!sample) throw new Error(`Amostra selecionada não pertence ao trabalho: ${id}`);
    if (isDemoSample(sample)) throw new Error(`Amostra de demonstração não pode integrar cálculo real: ${sample.code}`);
    return sample;
  });
  const engineSamples = selected.map((sample) => requireSampleInput(sample, study, input.subjectAreaType));
  const subject = {
    area: input.subjectArea,
    propertyCategory: property.category,
    propertyType: property.propertyType,
    regionCode: input.subjectRegionCode,
    referenceDate: input.referenceDate,
  };

  const engineInput: FactorEngineInput = {
    study,
    subject,
    samples: engineSamples,
    outlierCriterion: input.outlierCriterion,
    approvedExclusions: input.approvedExclusions,
    homogenizationReview: input.homogenizationReview,
  };
  const result = runComparativeFactorEngine(engineInput);
  if (result.status !== 'calculated' || result.warnings.length > 0 || result.estimateTotalValue === null || result.estimateUnitValue === null) {
    const detail = result.warnings.map((warning) => warning.message).join(' ');
    throw new Error(`Execução não persistida: status ${result.status}. ${detail}`);
  }

  const methodologyDecisionId = await requireLatestConfirmedMethodologyDecisionId({
    organizationId: input.organizationId,
    jobId: input.jobId,
    method: 'comparativo_direto',
    decisionId: input.methodologyDecisionId,
    client,
  });
  const { data: decision, error: decisionError } = await client
    .from('methodology_decisions')
    .select('id,catalog_version,rationale,confirmed_by,confirmed_at')
    .eq('id', methodologyDecisionId)
    .eq('organization_id', input.organizationId)
    .eq('job_id', input.jobId)
    .maybeSingle();
  if (decisionError) throw decisionError;
  if (!decision?.catalog_version || !decision.rationale || !decision.confirmed_by) throw new Error('Decisão metodológica profissional sem versão, autoria ou justificativa íntegra.');

  const referencesById = new Map<string, CalculationInputReference>();
  const addReference = (reference: CalculationInputReference) => {
    const existing = referencesById.get(reference.id);
    if (existing && existing.sourceLabel !== reference.sourceLabel) {
      throw new Error(`Identificador de referência ambíguo: ${reference.id}`);
    }
    referencesById.set(reference.id, reference);
  };
  const propertyReferenceId = `property:${property.id}`;
  const decisionReferenceId = `methodology-decision:${methodologyDecisionId}`;
  addReference({ id: propertyReferenceId, kind: 'property', sourceLabel: property.title, verificationStatus: 'declared' });
  addReference({ id: decisionReferenceId, kind: 'methodology_decision', sourceLabel: 'Decisão metodológica profissional confirmada', verificationStatus: 'verified' });
  addReference({ id: study.sourceReferenceId, kind: 'parameter', sourceLabel: study.sourceLabel, verificationStatus: 'declared' });
  addReference({ id: study.policyReferenceId, kind: 'parameter', sourceLabel: 'Política operacional de amostragem do estudo', verificationStatus: 'declared' });
  if (input.outlierCriterion?.sourceReferenceId && !referencesById.has(input.outlierCriterion.sourceReferenceId)) addReference({ id: input.outlierCriterion.sourceReferenceId, kind: 'parameter', sourceLabel: 'Referência do critério estatístico de saneamento', verificationStatus: 'declared' });

  for (const sample of selected) {
    addReference({
      id: `market-sample:${sample.id}`,
      kind: 'market_sample',
      sha256: sample.snapshotSha256,
      sourceLabel: `${sample.code} — ${sample.source}`,
      verificationStatus: 'declared',
      capturedAt: sample.collectionDate,
      unit: 'R$/m²',
    });
    for (const [factorId, application] of Object.entries(sample.factorApplications ?? {})) {
      if (application.status === 'applied') {
        addReference({ id: application.sourceReferenceId, kind: 'parameter', sourceLabel: `Fonte do fator ${factorId}`, verificationStatus: 'declared' });
      }
    }
    if (sample.transactionType === 'oferta' && sample.factorOfferSourceReferenceId) {
      addReference({ id: sample.factorOfferSourceReferenceId, kind: 'parameter', sourceLabel: 'Fundamento do fator de oferta', verificationStatus: 'declared' });
    }
  }

  const referenceIds = [...referencesById.keys()].sort();
  const executedAt = new Date().toISOString();
  const humanDecisions: CalculationSnapshot['humanDecisions'] = [
    { id: methodologyDecisionId, decision: 'confirm_comparative_methodology', reason: decision.rationale, actorId: decision.confirmed_by, decidedAt: decision.confirmed_at ?? executedAt },
    { id: 'comparative-input-confirmation', decision: 'confirm_selected_samples_area_and_region', reason: input.premisesRationale, actorId: userId, decidedAt: executedAt },
    ...(input.outlierCriterion ? [{ id: 'outlier-criterion', decision: 'select_outlier_criterion', reason: `Método ${input.outlierCriterion.method} v${input.outlierCriterion.version}; distribuição ${input.outlierCriterion.distribution}; normalidade aceita: ${input.outlierCriterion.acceptedNormality ? 'sim' : 'não'}. ${input.outlierCriterion.justification}`, actorId: input.outlierCriterion.actorId, decidedAt: executedAt }] : []),
    ...(input.approvedExclusions ?? []).map((entry) => ({
      id: `sample-exclusion:${entry.sampleId}`,
      decision: 'exclude_sample',
      reason: entry.reason,
      actorId: entry.actorId,
      decidedAt: executedAt,
    })),
    ...(input.homogenizationReview?.accepted ? [{
      id: 'homogenization-review',
      decision: 'accept_non_reduced_dispersion',
      reason: input.homogenizationReview.reason,
      actorId: input.homogenizationReview.actorId,
      decidedAt: executedAt,
    }] : []),
  ];

  const snapshot: CalculationSnapshot = {
    contractVersion: CALCULATION_CONTRACT_VERSION,
    canonicalizationVersion: CANONICALIZATION_VERSION,
    hashAlgorithm: HASH_ALGORITHM,
    engineId: 'comparative-factor-engine',
    engineVersion: FACTOR_ENGINE_VERSION,
    modelId: study.id,
    modelVersion: study.version,
    methodId: 'comparativo_direto',
    methodologyCatalogVersion: decision.catalog_version,
    referenceDate: input.referenceDate,
    input: {
      study,
      subject,
      propertySnapshot: property,
      selectedSampleIds: input.sampleIds,
      marketSampleSnapshots: selected,
      samples: engineSamples,
      outlierCriterion: input.outlierCriterion ?? null,
      approvedExclusions: input.approvedExclusions ?? [],
      homogenizationReview: input.homogenizationReview ?? null,
    },
    references: [...referencesById.values()].sort((a, b) => a.id.localeCompare(b.id)),
    humanDecisions,
  };

  const calculationInputValues: CalculationStep['inputValues'] = [
    { name: 'sample_count', value: engineSamples.length, unit: 'amostras selecionadas' },
    { name: 'subject_area', value: input.subjectArea, unit: 'm²' },
    { name: 'subject_area_type', value: input.subjectAreaType, unit: 'tipo de área' },
    ...engineSamples.flatMap((sample) => [
      { name: `${sample.code}.transaction_type`, value: sample.transactionType, unit: 'natureza' },
      { name: `${sample.code}.total_price`, value: sample.totalPrice, unit: 'BRL' },
      { name: `${sample.code}.area`, value: sample.area, unit: 'm²' },
      { name: `${sample.code}.unit_price`, value: sample.totalPrice / sample.area, unit: 'BRL/m²' },
      ...(sample.offerAdjustment ? [{ name: `${sample.code}.offer_factor`, value: sample.offerAdjustment.value, unit: 'coeficiente' }] : []),
      ...Object.entries(sample.factors).map(([factorId, application]) => application.status === 'applied'
        ? { name: `${sample.code}.factor.${factorId}`, value: application.value, unit: study.factors.find((factor) => factor.id === factorId)?.unit ?? 'coeficiente' }
        : { name: `${sample.code}.factor.${factorId}`, value: `not_applicable: ${application.reason}`, unit: 'status/justificativa' }),
    ]),
  ];
  const steps: CalculationStep[] = result.formulaTrace.map((trace) => ({
    stepId: `factor-step-${trace.sequence}`,
    sequence: trace.sequence,
    operation: ['unit_price', 'offer_adjustment', 'factor_aggregation', 'homogenization', 'central_tendency', 'total_value'][trace.sequence - 1] ?? 'factor_calculation',
    expression: trace.expression,
    inputRefs: referenceIds,
    inputValues: calculationInputValues,
    result: trace.result,
    resultUnit: trace.unit,
    ruleId: `${FACTOR_ENGINE_VERSION}:step-${trace.sequence}`,
    sourceRefs: referenceIds,
  }));

  const versionNumber = Math.max(0, ...previousCalculations.map((calculation) => calculation.versionNumber)) + 1;
  const calculation: Omit<CalculationRecord, 'id' | 'createdBy' | 'createdAt'> = {
    versionNumber,
    methodologyDecisionId,
    method: 'comparativo_direto',
    modelName: `Tratamento por fatores ${study.version}`,
    summary: `Comparativo por fatores com ${result.estimateStatistics?.count ?? engineSamples.length} amostras e estudo ${study.id} v${study.version}.`,
    estimatedValue: result.estimateTotalValue,
    estimatedUnitValue: result.estimateUnitValue,
    parameters: {
      factorStudyId: study.id,
      factorStudyVersion: study.version,
      aggregationRule: study.aggregationRule,
      centralTendency: study.centralTendency,
      subjectArea: input.subjectArea,
      subjectAreaType: input.subjectAreaType,
      subjectRegionCode: input.subjectRegionCode,
      sampleIds: input.sampleIds,
    },
    results: result as unknown as Record<string, unknown>,
    warnings: [],
    runStatus: 'pending_review',
    referenceDate: input.referenceDate,
    engineId: 'comparative-factor-engine',
    engineVersion: FACTOR_ENGINE_VERSION,
    modelId: study.id,
    modelVersion: study.version,
    methodologyCatalogVersion: decision.catalog_version,
  };

  const persisted = await saveDeterministicCalculation(
    input.organizationId,
    input.jobId,
    calculation,
    snapshot,
    steps,
    methodologyDecisionId,
    executionContext,
  );
  return {
    calculationId: persisted.id,
    inputFingerprint: persisted.inputFingerprint,
    outputFingerprint: persisted.outputFingerprint,
    result,
  };
}

// Phase 3.1 integration: confirmed factor study + explicit market sample set -> deterministic calculation snapshot.

// Confirmed factor studies are fingerprint-checked before they become immutable.
