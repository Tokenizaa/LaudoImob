import {
  createMethodologyCandidateFingerprint,
  type ApplicabilityCriterion,
  type MethodologyCandidate,
  type MethodologyContext,
  type MethodologyEvidenceItem,
  type MethodologyId,
} from './methodologyCatalog';
import { getSupabaseClient } from '../lib/supabase';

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
  jobUpdatedAt?: string;
  propertyUpdatedAt?: string;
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
  if (input.candidate.criteriaEvaluations.length === 0) errors.push('Não há avaliações de critérios aprovados para sustentar a decisão.');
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
      jobUpdatedAt: input.jobUpdatedAt ?? null,
      propertyUpdatedAt: input.propertyUpdatedAt ?? null,
    },
    supersedes_decision_id: input.supersedesDecisionId ?? null,
  });
  if (error) throw new Error(`Não foi possível registrar a decisão metodológica: ${error.message}`);
  return id;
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
