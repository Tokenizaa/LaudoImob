import {
  createMethodologyCandidateFingerprint,
  validateCriterionForApproval,
  type ApplicabilityCriterion,
  type MethodologyCandidate,
  type MethodologyContext,
  type MethodologyEvidenceItem,
  type MethodologyId,
  METHODOLOGY_CATALOG_VERSION,
} from './methodologyCatalog.ts';
import { isActiveCalculationEngine } from '../engine/calculationCore.ts';
import { getSupabaseClient } from '../lib/supabase.ts';
import type { SupabaseClient } from '@supabase/supabase-js';

async function requireDecisionActor(): Promise<{ id: string }> {
  const { data, error } = await getSupabaseClient().auth.getUser();
  if (error || !data.user) throw new Error('Usuário não autenticado.');
  return { id: data.user.id };
}

export interface ProfessionalDecisionInput {
  organizationId: string;
  jobId: string;
  appraisalId?: string;
  candidate: MethodologyCandidate;
  context: MethodologyContext;
  evidence: readonly MethodologyEvidenceItem[];
  criteria: readonly ApplicabilityCriterion[];
  normativeBasisAcknowledged: boolean;
  jobContextSource?: Record<string, string | null>;
  rationale: string;
  professionalId?: string;
  professionalName: string;
  professionalCouncil: string;
  professionalRegistration: string;
  professionalUserId?: string;
  conditionsReviewed?: boolean;
  supersedesDecisionId?: string;
}

export function validateProfessionalDecision(input: ProfessionalDecisionInput): string[] {
  const errors: string[] = [];
  if (!input.organizationId.trim() || !input.jobId.trim()) errors.push('Empresa e trabalho são obrigatórios.');
  if (!['eligible', 'eligible_with_conditions'].includes(input.candidate.decisionStatus)) errors.push('Somente candidatos elegíveis podem ser confirmados pelo profissional.');
  if (input.candidate.decisionStatus === 'eligible_with_conditions' && input.conditionsReviewed !== true) errors.push('As condições pendentes precisam ser revisadas e aceitas explicitamente.');
  if (input.rationale.trim().length < 20) errors.push('A justificativa profissional deve conter ao menos 20 caracteres.');
  if (input.professionalName.trim().length < 3) errors.push('Informe o nome do responsável técnico.');
  if (input.professionalCouncil.trim().length < 2 || input.professionalRegistration.trim().length < 2) errors.push('Conselho e registro profissional são obrigatórios.');
  if (!input.candidate.contextFingerprint || !input.candidate.catalogVersion) errors.push('A avaliação não contém versão e fingerprint válidos.');
  if (!input.context || typeof input.context !== 'object' || !Array.isArray(input.evidence) || !Array.isArray(input.criteria)) {
    errors.push('Snapshot completo de contexto, evidências e critérios é obrigatório.');
  } else {
    const expectedFingerprint = createMethodologyCandidateFingerprint(
      input.candidate.methodId,
      input.context,
      input.evidence,
      input.criteria,
    );
    if (expectedFingerprint !== input.candidate.contextFingerprint) {
      errors.push('Fingerprint não corresponde ao contexto, evidências e critérios apresentados para decisão.');
    }
  }
  if (input.normativeBasisAcknowledged !== true) errors.push('O responsável técnico deve confirmar a revisão da fundamentação técnica primária aprovada antes de confirmar.');
  const hasApprovedPrimaryNormativeCriterion = input.criteria.some((criterion) =>
    criterion.kind === 'normative'
    && criterion.lifecycle === 'approved'
    && validateCriterionForApproval(criterion).canApprove
    && criterion.sources.some((source) => source.authority === 'primary_normative'),
  );
  if (!hasApprovedPrimaryNormativeCriterion) errors.push('Decisão profissional bloqueada: falta critério normativo aprovado com fonte técnica primária verificada e licenciada.');
  if (input.candidate.missingContext.length || input.candidate.missingEvidence.length
    || input.candidate.unknownEvidence.length || input.candidate.unverifiedEvidence.length
    || input.candidate.conflictingEvidence.length || input.candidate.pendingEvidence.length
    || input.candidate.conflicts.length) errors.push('A avaliação ainda contém lacunas, conflitos ou evidências pendentes.');
  const invalidCriteria = input.candidate.criteriaEvaluations.some((criterion) =>
    criterion.status !== 'satisfied'
    && !(input.candidate.decisionStatus === 'eligible_with_conditions'
      && input.conditionsReviewed === true
      && criterion.severity === 'condition'
      && criterion.status === 'not_satisfied'),
  );
  if (invalidCriteria) errors.push('Existem critérios não satisfeitos que não podem ser aceitos nesta decisão.');
  return errors;
}

export async function persistProfessionalMethodologyDecision(input: ProfessionalDecisionInput): Promise<string> {
  const errors = validateProfessionalDecision(input);
  if (errors.length) throw new Error(errors.join(' '));
  const user = await requireDecisionActor();
  const id = `mdc_${crypto.randomUUID().replaceAll('-', '')}`;
  const { error } = await getSupabaseClient().from('methodology_decisions').insert({
    id, organization_id: input.organizationId, job_id: input.jobId,
    appraisal_id: input.appraisalId ?? null,
    method_id: input.candidate.methodId as MethodologyId,
    catalog_version: input.candidate.catalogVersion,
    candidate_status: input.candidate.decisionStatus,
    decision_status: 'confirmed', rationale: input.rationale.trim(),
    conditions_reviewed: input.conditionsReviewed === true,
    professional_id: input.professionalId ?? null,
    professional_name: input.professionalName.trim(),
    professional_council: input.professionalCouncil.trim(),
    professional_registration: input.professionalRegistration.trim(),
    professional_user_id: input.professionalUserId ?? null,
    confirmed_by: user.id, confirmed_at: new Date().toISOString(),
    context_fingerprint: input.candidate.contextFingerprint,
    evaluation_snapshot: {
      ...input.candidate,
      context: input.context,
      evidence: input.evidence,
      criteria: input.criteria,
      normativeBasisAcknowledged: input.normativeBasisAcknowledged,
      jobContextSource: input.jobContextSource ?? {},
    },
    supersedes_decision_id: input.supersedesDecisionId ?? null,
  });
  if (error) throw new Error(`Não foi possível registrar a decisão metodológica: ${error.message}`);
  return id;
}

export async function requireLatestConfirmedMethodologyDecisionId(input: {
  organizationId: string;
  jobId: string;
  method: string;
  decisionId?: string;
  client?: SupabaseClient;
}): Promise<string> {
  if (!input.organizationId.trim() || !input.jobId.trim() || !input.method.trim()) {
    throw new Error('Empresa, trabalho e método são obrigatórios para localizar a decisão metodológica.');
  }
  const client = input.client ?? getSupabaseClient();
  const { data: decision, error } = await client.from('methodology_decisions')
    .select('id,method_id,catalog_version,decision_status,candidate_status')
    .eq('organization_id', input.organizationId)
    .eq('job_id', input.jobId)
    .order('created_at', { ascending: false })
    .order('id', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw new Error(`Não foi possível consultar a decisão metodológica: ${error.message}`);
  if (!decision || decision.decision_status !== 'confirmed'
    || !['eligible', 'eligible_with_conditions'].includes(decision.candidate_status)) {
    throw new Error('Cálculo bloqueado: não existe decisão profissional confirmada e elegível para este trabalho.');
  }
  if (decision.method_id !== input.method) {
    throw new Error('Cálculo bloqueado: o método informado não corresponde à decisão profissional mais recente.');
  }
  if (input.decisionId && input.decisionId !== decision.id) {
    throw new Error('Cálculo bloqueado: o identificador informado pertence a uma decisão anterior ou substituída.');
  }

  const [versionResult, latestPublishedResult, methodResult, eventResult] = await Promise.all([
    client.from('methodology_catalog_versions')
      .select('status')
      .eq('version', decision.catalog_version)
      .maybeSingle(),
    client.from('methodology_catalog_versions')
      .select('version')
      .eq('status', 'published')
      .order('published_at', { ascending: false })
      .limit(1)
      .maybeSingle(),
    client.from('methodology_catalog_methods')
      .select('definition')
      .eq('catalog_version', METHODOLOGY_CATALOG_VERSION)
      .eq('method_id', input.method)
      .maybeSingle(),
    client.from('methodology_decision_events')
      .select('id,event_type')
      .eq('organization_id', input.organizationId)
      .eq('decision_id', decision.id)
      .in('event_type', ['invalidated', 'revalidated'])
      .order('created_at', { ascending: false })
      .order('id', { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);
  if (versionResult.error) throw new Error(`Não foi possível validar a versão do catálogo: ${versionResult.error.message}`);
  if (versionResult.data?.status !== 'published') {
    throw new Error('Cálculo bloqueado: a versão do catálogo associada à decisão não está publicada.');
  }
  if (latestPublishedResult.error) throw new Error('Não foi possível identificar a versão metodológica publicada mais recente.');
  if (latestPublishedResult.data?.version !== METHODOLOGY_CATALOG_VERSION
    || decision.catalog_version !== METHODOLOGY_CATALOG_VERSION) {
    throw new Error('Cálculo bloqueado: a decisão pertence a uma versão metodológica histórica. Reconfirme o método na versão ativa do catálogo.');
  }
  if (methodResult.error) throw new Error('Não foi possível consultar o motor associado ao método no catálogo ativo.');
  const methodDefinition = methodResult.data?.definition as Record<string, unknown> | null;
  const activeEngineId = typeof methodDefinition?.engineId === 'string' ? methodDefinition.engineId : '';
  if (methodDefinition?.available !== true || !isActiveCalculationEngine(input.method, activeEngineId)) {
    throw new Error('Cálculo bloqueado: o método não possui motor novo ativo e homologado. Nenhum fallback legado é permitido.');
  }
  if (eventResult.error) throw new Error(`Não foi possível validar o histórico da decisão: ${eventResult.error.message}`);
  if (isLatestMethodologyDecisionInvalidated(eventResult.data)) {
    throw new Error('Cálculo bloqueado: a decisão metodológica mais recente foi invalidada.');
  }
  return decision.id;
}

export async function invalidateProfessionalMethodologyDecision(input: {
  organizationId: string; decisionId: string; reason: string; payload?: Record<string, unknown>;
}): Promise<void> {
  const user = await requireDecisionActor();
  if (input.reason.trim().length < 10) throw new Error('A justificativa da invalidação deve conter ao menos 10 caracteres.');
  const { error } = await getSupabaseClient().from('methodology_decision_events').insert({
    organization_id: input.organizationId, decision_id: input.decisionId,
    event_type: 'invalidated', reason: input.reason.trim(),
    payload: input.payload ?? {}, actor_id: user.id,
  });
  if (error) throw new Error(`Não foi possível invalidar a decisão metodológica: ${error.message}`);
}

export async function revalidateProfessionalMethodologyDecision(input: {
  organizationId: string; decisionId: string; reason: string; payload?: Record<string, unknown>;
}): Promise<void> {
  const user = await requireDecisionActor();
  if (input.reason.trim().length < 10) throw new Error('A justificativa da revalidação deve conter ao menos 10 caracteres.');
  const { error } = await getSupabaseClient().from('methodology_decision_events').insert({
    organization_id: input.organizationId, decision_id: input.decisionId,
    event_type: 'revalidated', reason: input.reason.trim(),
    payload: input.payload ?? {}, actor_id: user.id,
  });
  if (error) throw new Error(`Não foi possível registrar a revalidação: ${error.message}`);
}

export function isMethodologyDecisionCompatible(input: {
  decision: { organization_id: string; job_id: string; method_id: string; decision_status: string; candidate_status: string };
  organizationId: string; jobId: string; method: string;
}): boolean {
  return input.decision.organization_id === input.organizationId
    && input.decision.job_id === input.jobId
    && input.decision.method_id === input.method
    && input.decision.decision_status === 'confirmed'
    && ['eligible', 'eligible_with_conditions'].includes(input.decision.candidate_status);
}


/** The caller must pass the latest event ordered by created_at DESC, id DESC. */
export function isLatestMethodologyDecisionInvalidated(
  latestEvent: { event_type: string } | null | undefined,
): boolean {
  return latestEvent?.event_type === 'invalidated';
}
