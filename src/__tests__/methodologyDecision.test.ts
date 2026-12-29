import { describe, expect, it } from 'vitest';
import {
  isLatestMethodologyDecisionInvalidated,
  isMethodologyDecisionCompatible,
  validateProfessionalDecision,
  type ProfessionalDecisionInput,
} from '../catalog/methodologyDecision';
import { METHODOLOGY_CATALOG_VERSION } from '../catalog/methodologyCatalog';

const candidate = {
  methodId: 'comparativo_direto',
  objective: 'identify_value',
  catalogVersion: METHODOLOGY_CATALOG_VERSION,
  decisionStatus: 'eligible',
  missingContext: [], missingEvidence: [], unknownEvidence: [],
  unverifiedEvidence: [], conflictingEvidence: [], pendingEvidence: [],
  criteriaEvaluations: [{ criterionId: 'crit-approved-test', status: 'satisfied', severity: 'requirement', reason: 'Critério satisfeito com fonte validada.', sourceIds: ['library-source-test'], onFailure: 'blocked' }], conflicts: [], reasons: ['Evidências verificadas.'],
  risksToReview: [], evidenceChecklist: ['comparáveis'],
  contextFingerprint: 'fp-test-001',
} as unknown as ProfessionalDecisionInput['candidate'];

const validInput: ProfessionalDecisionInput = {
  organizationId: 'org_test', jobId: 'job_test', candidate,
  rationale: 'Método selecionado após análise do contexto e das evidências disponíveis.',
  professionalName: 'Responsável Técnico',
  professionalCouncil: 'CREA-RS',
  professionalRegistration: '123456',
};

describe('professional methodology decision', () => {
  it('uses the latest event so revalidation restores a previously invalidated decision', () => {
    expect(isLatestMethodologyDecisionInvalidated({ event_type: 'invalidated' })).toBe(true);
    expect(isLatestMethodologyDecisionInvalidated({ event_type: 'revalidated' })).toBe(false);
    expect(isLatestMethodologyDecisionInvalidated(null)).toBe(false);
  });
  it('accepts a complete eligible decision with professional identification', () => {
    expect(validateProfessionalDecision(validInput)).toEqual([]);
  });

  it('rejects blocked or insufficient candidates', () => {
    expect(validateProfessionalDecision({
      ...validInput,
      candidate: { ...candidate, decisionStatus: 'insufficient_evidence' },
    })).toContain('Somente candidatos elegíveis podem ser confirmados pelo profissional.');
  });

  it('requires explicit review of conditional eligibility', () => {
    const errors = validateProfessionalDecision({
      ...validInput,
      candidate: { ...candidate, decisionStatus: 'eligible_with_conditions', criteriaEvaluations: [{ criterionId: 'crit-condition', status: 'not_satisfied', severity: 'condition', reason: 'Condição pendente.', sourceIds: ['library-source-test'], onFailure: 'eligible_with_conditions' }] },
    });
    expect(errors).toContain('As condições pendentes precisam ser revisadas e aceitas explicitamente.');
    expect(validateProfessionalDecision({
      ...validInput,
      candidate: { ...candidate, decisionStatus: 'eligible_with_conditions', criteriaEvaluations: [{ criterionId: 'crit-condition', status: 'not_satisfied', severity: 'condition', reason: 'Condição pendente.', sourceIds: ['library-source-test'], onFailure: 'eligible_with_conditions' }] },
      conditionsReviewed: true,
    })).toEqual([]);
  });

  it('requires a reason and professional registration', () => {
    const errors = validateProfessionalDecision({
      ...validInput, rationale: 'ok', professionalRegistration: '',
    });
    expect(errors).toContain('A justificativa profissional deve conter ao menos 20 caracteres.');
    expect(errors).toContain('Conselho e registro profissional são obrigatórios.');
  });

  it('requires exact organization, job, method and confirmed state for calculation compatibility', () => {
    const decision = {
      organization_id: 'org_test', job_id: 'job_test',
      method_id: 'comparativo_direto', decision_status: 'confirmed',
      candidate_status: 'eligible',
    };
    expect(isMethodologyDecisionCompatible({
      decision, organizationId: 'org_test', jobId: 'job_test', method: 'comparativo_direto',
    })).toBe(true);
    expect(isMethodologyDecisionCompatible({
      decision, organizationId: 'other_org', jobId: 'job_test', method: 'comparativo_direto',
    })).toBe(false);
    expect(isMethodologyDecisionCompatible({
      decision: { ...decision, decision_status: 'rejected' },
      organizationId: 'org_test', jobId: 'job_test', method: 'comparativo_direto',
    })).toBe(false);
  });
});
