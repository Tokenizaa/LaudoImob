import { describe, expect, it } from 'vitest';
import {
  evaluateMethodologyCandidate,
  METHODOLOGY_CATALOG_VERSION,
  type ApplicabilityCriterion,
  type MethodologyContext,
  type MethodologyEvidenceItem,
} from '../catalog/methodologyCatalog';
import {
  isLatestMethodologyDecisionInvalidated,
  isMethodologyDecisionCompatible,
  validateProfessionalDecision,
  type ProfessionalDecisionInput,
} from '../catalog/methodologyDecision';

const context: MethodologyContext = {
  purpose: 'identificar valor de mercado',
  objective: 'identify_value',
  valueConcept: 'valor de mercado',
  propertyClass: 'imóvel urbano',
  typology: 'residencial',
  urbanRuralContext: 'urban',
  component: 'imóvel completo',
  scope: 'imóvel completo',
  referenceDate: '2026-12-29',
  location: 'Porto Alegre/RS',
  constraints: ['sem restrições conhecidas'],
};

const evidence: MethodologyEvidenceItem[] = [
  { key: 'market_observations', status: 'present', quality: 'verified', coverage: 'complete', sourceIds: ['library-market-1'], dataNature: 'offer' },
  { key: 'data_nature_classification', status: 'present', quality: 'verified', coverage: 'complete', sourceIds: ['library-market-2'] },
  { key: 'comparability_analysis', status: 'present', quality: 'verified', coverage: 'complete', sourceIds: ['library-analysis-1'] },
  { key: 'price_and_unit_basis', status: 'present', quality: 'verified', coverage: 'complete', sourceIds: ['library-market-3'] },
];

const source = {
  sourceId: 'abnt-source-test',
  title: 'Fonte normativa fictícia usada somente em teste unitário',
  publisher: 'ABNT (fixture de teste)',
  authority: 'primary_normative' as const,
  edition: 'edição sintética',
  clauseOrItem: 'item sintético',
  page: '1',
  scope: 'escopo sintético',
  documentId: 'library-document-test',
  excerptId: 'library-excerpt-test',
  verificationStatus: 'verified' as const,
  licenseStatus: 'cleared' as const,
  verifiedAt: '2026-12-29T00:00:00.000Z',
};

const criteria: ApplicabilityCriterion[] = [{
  criterionId: 'criterion-test',
  version: '1.0.0',
  methodId: 'comparativo_direto',
  label: 'Critério sintético',
  statement: 'O campo deve corresponder ao valor esperado.',
  kind: 'normative',
  severity: 'requirement',
  lifecycle: 'approved',
  rule: { kind: 'context_equals', field: 'urbanRuralContext', expectedValue: 'urban', onFailure: 'blocked' },
  sources: [source],
  reviewedBy: 'revisor-teste',
  reviewedAt: '2026-12-29T00:00:00.000Z',
}];

const candidate = evaluateMethodologyCandidate('comparativo_direto', context, evidence, criteria);

const validInput: ProfessionalDecisionInput = {
  organizationId: 'org_test',
  jobId: 'job_test',
  candidate,
  context,
  evidence,
  criteria,
  normativeBasisAcknowledged: true,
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

  it('accepts a complete eligible decision with professional identification and full provenance snapshot', () => {
    expect(candidate.decisionStatus).toBe('eligible');
    expect(validateProfessionalDecision(validInput)).toEqual([]);
  });

  it('requires the professional to acknowledge the normative caveat', () => {
    expect(validateProfessionalDecision({ ...validInput, normativeBasisAcknowledged: false })).toContain(
      'O responsável técnico deve confirmar a revisão da fundamentação técnica primária aprovada antes de confirmar.',
    );
  });

  it('rejects a forged eligible candidate when the criteria contain no approved primary technical norm', () => {
    const withoutNorm = evaluateMethodologyCandidate('comparativo_direto', context, evidence, []);
    const forgedCandidate = { ...withoutNorm, decisionStatus: 'eligible' as const };
    const errors = validateProfessionalDecision({
      ...validInput,
      candidate: forgedCandidate,
      criteria: [],
    });
    expect(errors).toContain('Decisão profissional bloqueada: falta critério normativo aprovado com fonte técnica primária verificada e licenciada.');
  });

  it('rejects blocked or insufficient candidates', () => {
    expect(validateProfessionalDecision({
      ...validInput,
      candidate: { ...candidate, decisionStatus: 'insufficient_evidence' },
    })).toContain('Somente candidatos elegíveis podem ser confirmados pelo profissional.');
  });

  it('requires explicit review of conditional eligibility', () => {
    const conditionalCriteria: ApplicabilityCriterion[] = [{
      ...criteria[0],
      severity: 'condition',
      rule: { kind: 'context_equals', field: 'urbanRuralContext', expectedValue: 'rural', onFailure: 'eligible_with_conditions' },
    }];
    const conditionalCandidate = evaluateMethodologyCandidate('comparativo_direto', context, evidence, conditionalCriteria);
    const errors = validateProfessionalDecision({
      ...validInput,
      candidate: conditionalCandidate,
    });
    expect(errors).toContain('As condições pendentes precisam ser revisadas e aceitas explicitamente.');
    expect(validateProfessionalDecision({
      ...validInput,
      candidate: conditionalCandidate,
      criteria: conditionalCriteria,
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

  it('rejects a fingerprint that does not match the persisted context, evidence and criteria', () => {
    const errors = validateProfessionalDecision({
      ...validInput,
      context: { ...context, location: 'Outra cidade/RS' },
    });
    expect(errors).toContain('Fingerprint não corresponde ao contexto, evidências e critérios apresentados para decisão.');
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
