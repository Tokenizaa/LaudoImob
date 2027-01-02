import { describe, expect, it } from 'vitest';
import { runAuthorizedAgentTool } from '../server/agentTools';

describe('desmobilização do motor legado', () => {
  it('blocks every valuation method until the exclusive deterministic engine is integrated', async () => {
    for (const method of ['regressao_linear_multipla', 'involutivo', 'capitalizacao_renda', 'quantificacao_custo', 'comparacao_direta_custo']) {
      const result = await runAuthorizedAgentTool('calculateValuation', { methodologyDecisionVerified: true }, { method });
      expect(result.ok).toBe(false);
      expect(result.data).toMatchObject({ blocked: true, reason: 'METHOD_ENGINE_NOT_INTEGRATED', requestedMethod: method });
      expect(result.limitations.join(' ')).toContain('nunca recorrem ao legado');
    }
  });


  it('requires explicit evolutive premises and never inserts defaults', async () => {
    const result = await runAuthorizedAgentTool('calculateValuation', {
      organizationId: 'org-1', job: { id: 'job-1' } as never, methodologyDecisionVerified: true,
    }, { method: 'evolutivo' });
    expect(result.ok).toBe(false);
    expect(result.data).toMatchObject({ blocked: true, reason: 'EVOLUTIVE_INPUT_REQUIRED' });
  });

  it('requires explicit comparative inputs and never guesses the sample set or adopted area', async () => {
    const result = await runAuthorizedAgentTool('calculateValuation', {
      organizationId: 'org-1',
      job: { id: 'job-1', referenceDate: '2026-12-01' } as never,
      methodologyDecisionVerified: true,
    }, { method: 'comparativo_direto' });
    expect(result.ok).toBe(false);
    expect(result.data).toMatchObject({ blocked: true, reason: 'COMPARATIVE_INPUT_REQUIRED' });
  });

  it('does not reclassify historical calculations through the active review flow', async () => {
    const result = await runAuthorizedAgentTool('reviewCalculation', { organizationId: 'org-1', job: { id: 'job-1' } as never }, { calculationId: 'legacy-1', decision: 'approved', professionalConfirmation: true });
    expect(result.ok).toBe(false);
    expect(result.data).toMatchObject({ blocked: true, reason: 'EXPLICIT_PROFESSIONAL_REVIEW_REQUIRED' });
  });
});
