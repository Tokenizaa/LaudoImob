import { describe, expect, it } from 'vitest';
import { runAuthorizedAgentTool } from '../server/agentTools';

describe('desmobilização do motor legado', () => {
  it('blocks every valuation method until the exclusive deterministic engine is integrated', async () => {
    for (const method of ['comparativo_direto', 'regressao_linear_multipla', 'evolutivo', 'involutivo', 'capitalizacao_renda']) {
      const result = await runAuthorizedAgentTool('calculateValuation', { methodologyDecisionVerified: true }, { method });
      expect(result.ok).toBe(false);
      expect(result.data).toMatchObject({ blocked: true, reason: 'ACTIVE_ENGINE_INTEGRATION_REQUIRED', requestedMethod: method });
      expect(result.limitations.join(' ')).toContain('Nenhum fallback');
    }
  });

  it('does not reclassify historical calculations through the active review flow', async () => {
    const result = await runAuthorizedAgentTool('reviewCalculation', { calculations: [] });
    expect(result.ok).toBe(false);
    expect(result.data).toMatchObject({ blocked: true, reason: 'HISTORICAL_CALCULATION_NOT_REVIEWABLE_BY_ACTIVE_ENGINE' });
  });
});
