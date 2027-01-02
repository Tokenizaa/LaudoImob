import { describe, expect, it } from 'vitest';
import {
  AUXILIARY_TECHNIQUES,
  CRITERION_LIFECYCLE_TRANSITIONS,
  ECONOMIC_FEASIBILITY_TECHNIQUES,
  METHOD_APPLICABILITY_MATRIX,
  METHODOLOGY_CATALOG,
  METHODOLOGY_CATALOG_VERSION,
  METHODOLOGY_MODELS,
  METHODOLOGY_TREATMENTS,
  REQUIRED_PRIMARY_SOURCE_TARGETS,
  createMethodologyFingerprint,
  evaluateMethodologyCandidate,
  evaluateMethodologyCatalog,
  isCriterionSourceApproved,
  validateCriterionForApproval,
  validateCriterionLifecycleTransition,
  type ApplicabilityCriterion,
  type MethodologyContext,
} from '../catalog/methodologyCatalog';

const completeContext: MethodologyContext = {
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
};

const completeEvidence = [
  { key: 'market_observations', status: 'present' as const, quality: 'verified' as const, coverage: 'complete' as const, sourceIds: ['library-market-1'], dataNature: 'offer' as const },
  { key: 'data_nature_classification', status: 'present' as const, quality: 'verified' as const, coverage: 'complete' as const, sourceIds: ['library-market-2'] },
  { key: 'comparability_analysis', status: 'present' as const, quality: 'verified' as const, coverage: 'complete' as const, sourceIds: ['library-analysis-1'] },
  { key: 'price_and_unit_basis', status: 'present' as const, quality: 'verified' as const, coverage: 'complete' as const, sourceIds: ['library-market-3'] },
];

const verifiedNormativeSource = {
  sourceId: 'norma-primaria-teste',
  title: 'Fonte normativa fictícia apenas para teste unitário',
  publisher: 'Entidade emissora de teste',
  authority: 'primary_normative' as const,
  edition: 'edição de teste',
  clauseOrItem: 'item de teste',
  page: '1',
  scope: 'escopo sintético do teste',
  documentId: 'library-document-test',
  excerptId: 'library-excerpt-test',
  verificationStatus: 'verified' as const,
  licenseStatus: 'cleared' as const,
  verifiedAt: '2026-12-29T00:00:00.000Z',
};

function approvedCriterion(overrides: Partial<ApplicabilityCriterion> = {}): ApplicabilityCriterion {
  return {
    criterionId: 'criterion-1',
    version: '1.0.0',
    methodId: 'comparativo_direto',
    label: 'Critério sintético',
    statement: 'O campo deve corresponder ao valor esperado.',
    kind: 'normative',
    severity: 'requirement',
    lifecycle: 'approved',
    rule: { kind: 'context_equals', field: 'urbanRuralContext', expectedValue: 'urban', onFailure: 'blocked' },
    sources: [verifiedNormativeSource],
    reviewedBy: 'revisor-teste',
    reviewedAt: '2026-12-29T00:00:00.000Z',
    ...overrides,
  };
}

describe('methodology catalog — subphases 2.1 to 2.4', () => {
  it('registers six methods and preserves method/model/treatment/auxiliary taxonomy', () => {
    expect(METHODOLOGY_CATALOG.map((item) => item.id)).toEqual([
      'comparativo_direto',
      'involutivo',
      'evolutivo',
      'capitalizacao_renda',
      'comparacao_direta_custo',
      'quantificacao_custo',
    ]);
    expect(METHODOLOGY_MODELS.every((model) => model.methodId in METHOD_APPLICABILITY_MATRIX)).toBe(true);
    const modelIds = METHODOLOGY_MODELS.map((model) => model.id);
    const treatmentIds = METHODOLOGY_TREATMENTS.map((treatment) => treatment.id);
    expect(modelIds.some((id) => treatmentIds.includes(id as never))).toBe(false);
    expect(METHODOLOGY_TREATMENTS.map((item) => item.id)).toContain('inferencia_estatistica');
    expect(METHODOLOGY_TREATMENTS.map((item) => item.id)).toContain('depreciation_explicit');
    expect(METHODOLOGY_TREATMENTS.map((item) => item.id)).not.toContain('ross_heidecke');
    expect(METHODOLOGY_CATALOG.some((item) => item.id === ('inferencia_estatistica' as never))).toBe(false);
    expect(AUXILIARY_TECHNIQUES.map((item) => item.id)).toContain('regressao_linear_ols');
    expect(METHODOLOGY_CATALOG.some((item) => item.id === ('regressao_linear_ols' as never))).toBe(false);
  });

  it('keeps economic feasibility techniques outside the valuation method list', () => {
    expect(ECONOMIC_FEASIBILITY_TECHNIQUES).toEqual([
      'fluxo_caixa_descontado',
      'valor_presente_liquido',
      'taxa_interna_retorno',
      'payback',
    ]);
    expect(METHODOLOGY_CATALOG.some((item) => item.id === ('fluxo_caixa_descontado' as never))).toBe(false);
  });

  it('uses the new active catalog without a legacy compatibility registry', () => {
    expect(METHODOLOGY_CATALOG_VERSION).toBe('methodology-catalog/1.3.2');
    expect(METHODOLOGY_CATALOG.filter((item) => item.objective === 'identify_cost').map((item) => item.id)).toEqual([
      'comparacao_direta_custo',
      'quantificacao_custo',
    ]);
  });

  it('defines an explicit, method-specific matrix with no invented numeric thresholds', () => {
    for (const method of METHODOLOGY_CATALOG) {
      const matrix = METHOD_APPLICABILITY_MATRIX[method.id];
      expect(matrix.requiredContext.length).toBeGreaterThan(0);
      expect(matrix.requiredEvidence.length).toBeGreaterThan(0);
      expect(matrix.preconditions.length).toBeGreaterThan(0);
      expect(matrix.variablesToValidate.length).toBeGreaterThan(0);
      expect(matrix.assumptionsToDocument.length).toBeGreaterThan(0);
      expect(matrix.exclusions.length).toBeGreaterThan(0);
      expect(matrix.dependencies.length).toBeGreaterThan(0);
      expect(matrix.normativeApprovalRequired).toBe(true);
      expect(matrix.risksToReview.length).toBeGreaterThan(0);
    }
    const rural = { ...completeContext, urbanRuralContext: 'rural' as const };
    const result = evaluateMethodologyCandidate('comparativo_direto', rural);
    expect(result.missingContext).toEqual([]);
    expect(result.decisionStatus).toBe('insufficient_evidence');
  });

  it('keeps primary ABNT source targets explicitly unavailable until loaded and licensed', () => {
    expect(REQUIRED_PRIMARY_SOURCE_TARGETS.length).toBeGreaterThan(0);
    expect(REQUIRED_PRIMARY_SOURCE_TARGETS.every((source) => source.status === 'not_loaded')).toBe(true);
  });

  it('rejects normative criterion approval without verified primary source, edition, item, page and license', () => {
    const criterion = approvedCriterion({
      sources: [{ ...verifiedNormativeSource, licenseStatus: 'pending', clauseOrItem: undefined }],
    });
    const validation = validateCriterionForApproval(criterion);
    expect(validation.canApprove).toBe(false);
    expect(validation.reasons.some((reason) => reason.includes('licença'))).toBe(true);
    expect(validation.reasons.some((reason) => reason.includes('item/cláusula'))).toBe(true);
    expect(isCriterionSourceApproved(criterion)).toBe(false);
  });

  it('reports missing context and missing, unknown and conflicting evidence separately', () => {
    const incomplete = evaluateMethodologyCandidate('comparativo_direto', {
      purpose: 'identificar valor',
      objective: 'identify_value',
      propertyClass: 'imóvel',
    });
    expect(incomplete.decisionStatus).toBe('insufficient_evidence');
    expect(incomplete.missingContext).toContain('typology');
    expect(incomplete.missingEvidence).toContain('market_observations');

    const assessed = evaluateMethodologyCandidate('comparativo_direto', completeContext, [
      { key: 'market_observations', status: 'present' },
      { key: 'data_nature_classification', status: 'unknown' },
      { key: 'comparability_analysis', status: 'conflicting' },
      { key: 'price_and_unit_basis', status: 'missing' },
    ]);
    expect(assessed.unknownEvidence).toContain('data_nature_classification');
    expect(assessed.conflictingEvidence).toContain('comparability_analysis');
    expect(assessed.missingEvidence).toContain('price_and_unit_basis');
    expect(assessed.decisionStatus).toBe('insufficient_evidence');
  });

  it('requires Library provenance and verified coverage before evidence can satisfy the matrix', () => {
    const withoutProvenance = completeEvidence.map((item) =>
      item.key === 'market_observations' ? { ...item, sourceIds: [], quality: 'unverified' as const } : item,
    );
    const result = evaluateMethodologyCandidate('comparativo_direto', completeContext, withoutProvenance);
    expect(result.unverifiedEvidence).toContain('market_observations');
    expect(result.unknownEvidence).toContain('market_observations');
    expect(result.decisionStatus).toBe('insufficient_evidence');
  });

  it('requires a Library document and excerpt before approving normative sources', () => {
    const criterion = approvedCriterion({
      sources: [{ ...verifiedNormativeSource, documentId: undefined, excerptId: undefined }],
    });
    const validation = validateCriterionForApproval(criterion);
    expect(validation.canApprove).toBe(false);
    expect(validation.reasons.some((reason) => reason.includes('Biblioteca'))).toBe(true);
  });

  it('does not mark any method eligible when normative criteria and evidence are not approved', () => {
    for (const method of METHODOLOGY_CATALOG) {
      const result = evaluateMethodologyCandidate(method.id, completeContext);
      expect(result.catalogVersion).toBe(METHODOLOGY_CATALOG_VERSION);
      expect(result.decisionStatus).toBe(
        method.objective === completeContext.objective ? 'insufficient_evidence' : 'not_applicable',
      );
      expect(result.pendingEvidence).toEqual([]);
    }
  });

  it('does not allow institutional or technical sources to replace a primary normative criterion', () => {
    const institutionalCriterion = approvedCriterion({
      kind: 'institutional',
      sources: [{
        ...verifiedNormativeSource,
        authority: 'official_institutional',
      }],
    });
    const result = evaluateMethodologyCandidate(
      'comparativo_direto',
      completeContext,
      completeEvidence,
      [institutionalCriterion],
    );
    expect(result.criteriaEvaluations[0].status).toBe('satisfied');
    expect(result.pendingEvidence).toEqual([]);
    expect(result.reasons.some((reason) => reason.includes('Fonte normativa técnica primária pendente'))).toBe(true);
    expect(result.decisionStatus).toBe('insufficient_evidence');
  });

  it('blocks professional eligibility without loaded primary norms', () => {
    const result = evaluateMethodologyCandidate('comparativo_direto', completeContext, completeEvidence);
    expect(result.pendingEvidence).toEqual([]);
    expect(result.decisionStatus).toBe('insufficient_evidence');
    expect(result.reasons.some((reason) => reason.includes('Fonte normativa técnica primária pendente'))).toBe(true);
  });

  it('supports legal-only and combined source compositions without letting legal sources replace technical norms', () => {
    const legalCriterion: ApplicabilityCriterion = {
      ...approvedCriterion(),
      criterionId: 'legal-only-criterion',
      kind: 'legal_regulatory',
      sources: [{
        sourceId: 'legal-primary-test',
        title: 'Lei fictícia apenas para teste',
        publisher: 'Diário Oficial de teste',
        authority: 'primary_legal',
        clauseOrItem: 'art. 1º',
        publishedAt: '2026-01-01',
        scope: 'escopo jurídico sintético',
        documentId: 'legal-document-test',
        excerptId: 'legal-excerpt-test',
        verificationStatus: 'verified',
        licenseStatus: 'cleared',
        verifiedAt: '2026-12-29T00:00:00.000Z',
      }],
    };
    const legalOnly = evaluateMethodologyCandidate('comparativo_direto', completeContext, completeEvidence, [legalCriterion]);
    expect(legalOnly.sourceComposition).toBe('legal_only');
    expect(legalOnly.decisionStatus).toBe('insufficient_evidence');

    const combined = evaluateMethodologyCandidate('comparativo_direto', completeContext, completeEvidence, [
      approvedCriterion(),
      legalCriterion,
    ]);
    expect(combined.sourceComposition).toBe('combined');
    expect(combined.decisionStatus).toBe('eligible');

    const outOfDateLegal = evaluateMethodologyCandidate('comparativo_direto', completeContext, completeEvidence, [{
      ...legalCriterion,
      criterionId: 'future-legal-criterion',
      sources: [{ ...legalCriterion.sources[0], publishedAt: '2027-01-01' }],
    }]);
    expect(outOfDateLegal.criteriaEvaluations[0].status).toBe('pending_source');
    expect(outOfDateLegal.sourceComposition).toBe('none');
  });

  it('preserves superseded sources for historical dates only when their end of validity is documented', () => {
    const historicalNorm = approvedCriterion({
      sources: [{
        ...verifiedNormativeSource,
        verificationStatus: 'superseded',
        effectiveTo: '2026-06-30',
      }],
    });
    const historical = evaluateMethodologyCandidate('comparativo_direto', {
      ...completeContext,
      referenceDate: '2026-03-01',
    }, completeEvidence, [historicalNorm]);
    expect(historical.criteriaEvaluations[0].status).toBe('satisfied');
    expect(historical.decisionStatus).toBe('eligible');

    const current = evaluateMethodologyCandidate('comparativo_direto', completeContext, completeEvidence, [historicalNorm]);
    expect(current.criteriaEvaluations[0].status).toBe('pending_source');
    expect(current.decisionStatus).toBe('insufficient_evidence');
  });

  it('evaluates approved criteria deterministically and produces a stable fingerprint', () => {
    const criterion = approvedCriterion();
    const first = evaluateMethodologyCandidate('comparativo_direto', completeContext, completeEvidence, [criterion]);
    const second = evaluateMethodologyCandidate('comparativo_direto', { ...completeContext }, [...completeEvidence].reverse(), [criterion]);
    expect(first.decisionStatus).toBe('eligible');
    expect(first.contextFingerprint).toBe(second.contextFingerprint);
    expect(first.criteriaEvaluations[0].status).toBe('satisfied');
  });

  it('lets an approved hard blocker prevail over otherwise satisfied criteria', () => {
    const blocker = approvedCriterion({
      criterionId: 'blocker-1',
      severity: 'hard_blocker',
      rule: { kind: 'context_equals', field: 'urbanRuralContext', expectedValue: 'rural', onFailure: 'blocked' },
    });
    const result = evaluateMethodologyCandidate(
      'comparativo_direto',
      { ...completeContext, objective: 'identify_cost' },
      completeEvidence,
      [blocker],
    );
    expect(result.decisionStatus).toBe('blocked');
  });

  it('surfaces conflicting approved criteria instead of resolving them heuristically', () => {
    const first = approvedCriterion({ criterionId: 'conflict-a', conflictGroup: 'context-rurality' });
    const second = approvedCriterion({
      criterionId: 'conflict-b',
      conflictGroup: 'context-rurality',
      rule: { kind: 'context_equals', field: 'urbanRuralContext', expectedValue: 'rural', onFailure: 'insufficient_evidence' },
    });
    const result = evaluateMethodologyCandidate('comparativo_direto', completeContext, completeEvidence, [first, second]);
    expect(result.conflicts).toContain('Critérios aprovados conflitantes no grupo context-rurality.');
    expect(result.decisionStatus).toBe('insufficient_evidence');
  });

  it('returns not_applicable for an objective mismatch without treating it as a normative blocker', () => {
    const result = evaluateMethodologyCandidate('comparacao_direta_custo', {
      ...completeContext,
      objective: 'identify_value',
    });
    expect(result.decisionStatus).toBe('not_applicable');
  });

  it('evaluates the whole catalog without ranking by AI or similarity score', () => {
    const result = evaluateMethodologyCatalog(completeContext);
    expect(result.candidates).toHaveLength(6);
    expect(result.candidates.every((candidate) => candidate.decisionStatus !== 'eligible')).toBe(true);
  });

  it('enforces a one-way criterion lifecycle and requires evidence before approval', () => {
    const criterion = approvedCriterion({ lifecycle: 'reviewed' });
    expect(CRITERION_LIFECYCLE_TRANSITIONS.approved).toEqual(['deprecated']);
    expect(validateCriterionLifecycleTransition(criterion, 'approved').canTransition).toBe(true);
    expect(validateCriterionLifecycleTransition(approvedCriterion(), 'reviewed').canTransition).toBe(false);
    const unverified = approvedCriterion({
      lifecycle: 'reviewed',
      sources: [{ ...verifiedNormativeSource, verificationStatus: 'unverified' }],
    });
    const result = validateCriterionLifecycleTransition(unverified, 'approved');
    expect(result.canTransition).toBe(false);
    expect(result.reasons.some((reason) => reason.includes('verificação'))).toBe(true);
  });

  it('returns eligible_with_conditions only for an unresolved, approved condition', () => {
    const condition = approvedCriterion({
      criterionId: 'condition-1',
      severity: 'condition',
      rule: { kind: 'context_equals', field: 'urbanRuralContext', expectedValue: 'rural', onFailure: 'eligible_with_conditions' },
    });
    const result = evaluateMethodologyCandidate('comparativo_direto', completeContext, completeEvidence, [condition]);
    expect(result.decisionStatus).toBe('eligible_with_conditions');
  });

  it('treats duplicate evidence keys as a conflict, independent of input ordering', () => {
    const duplicated = [
      ...completeEvidence,
      { key: 'market_observations', status: 'unknown' as const },
    ];
    const first = evaluateMethodologyCandidate('comparativo_direto', completeContext, duplicated);
    const second = evaluateMethodologyCandidate('comparativo_direto', completeContext, duplicated.slice().reverse());
    expect(first.conflictingEvidence).toContain('market_observations');
    expect(first.contextFingerprint).toBe(second.contextFingerprint);
    expect(first.decisionStatus).toBe('insufficient_evidence');
  });

  it('detects duplicate criterion identifiers instead of relying on input order', () => {
    const first = approvedCriterion({ criterionId: 'duplicated-criterion' });
    const second = approvedCriterion({
      criterionId: 'duplicated-criterion',
      version: '2.0.0',
      rule: { kind: 'context_equals', field: 'urbanRuralContext', expectedValue: 'rural', onFailure: 'insufficient_evidence' },
    });
    const result = evaluateMethodologyCandidate('comparativo_direto', completeContext, completeEvidence, [second, first]);
    expect(result.conflicts).toContain('Identificador de critério duplicado: duplicated-criterion.');
    expect(result.decisionStatus).toBe('insufficient_evidence');
  });

  it('fingerprint canonicalization ignores object key order', () => {
    expect(createMethodologyFingerprint({ b: 2, a: 1 })).toBe(createMethodologyFingerprint({ a: 1, b: 2 }));
  });
});
