import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Property } from '../types/domain';

const mocks = vi.hoisted(() => ({
  getAccessToken: vi.fn(),
  savePropertyResearchRun: vi.fn(),
  savePropertyResearchCandidatesBatch: vi.fn(),
  updatePropertyResearchState: vi.fn(),
  logPropertyHistory: vi.fn(),
}));

vi.mock('../lib/supabase', () => ({ getAccessToken: mocks.getAccessToken }));
vi.mock('../lib/dataService', () => ({
  logPropertyHistory: mocks.logPropertyHistory,
  savePropertyResearchCandidatesBatch: mocks.savePropertyResearchCandidatesBatch,
  savePropertyResearchRun: mocks.savePropertyResearchRun,
  updatePropertyResearchState: mocks.updatePropertyResearchState,
}));

import { triggerPropertyAutoResearch } from '../lib/autoResearchClient';

const property = {
  id: 'prop_research_test',
  title: 'Apartamento teste',
  category: 'urbano',
  propertyType: 'Apartamento',
  address: 'Rua de teste, 100',
  city: 'São Paulo',
  state: 'SP',
  createdBy: 'user_test',
} as Property;

const response = {
  runId: 'prun_msq_test_123',
  propertyId: property.id,
  status: 'sem_referencias' as const,
  startedAtIso: '2026-12-24T02:00:00.000Z',
  finishedAtIso: '2026-12-24T02:00:05.000Z',
  result: {
    searchId: 'msq_test_123',
    executedAtIso: '2026-12-24T02:00:00.000Z',
    criteriaUsed: {
      propertyCategory: 'urbano' as const,
      propertyType: 'Apartamento',
      city: 'São Paulo',
      state: 'SP',
      radiusKm: 2,
      minSamples: 6,
      transactionFilter: 'todos' as const,
    },
    adjustmentsApplied: [],
    providersQueried: [{
      providerId: 'itbi_nacional_aberto',
      name: 'ITBI público',
      kind: 'dados_abertos_publicos' as const,
      dataNature: 'transacao' as const,
      status: 'vazio' as const,
      returnedCount: 0,
      message: 'Nenhum registro individual validado.',
    }],
    candidates: [],
    counts: {
      found: 0,
      valid: 0,
      duplicated: 0,
      incomplete: 0,
      incompatible: 0,
      discarded: 0,
      incorporated: 0,
    },
    warnings: ['Nenhuma referência retornada.'],
    lifecycleStatus: 'sem_referencias' as const,
    coverageNote: 'Nenhuma referência individual retornada pelas fontes públicas consultadas.',
  },
};

describe('autoResearchClient persistence', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getAccessToken.mockResolvedValue('access-token');
    mocks.savePropertyResearchRun.mockResolvedValue(response.runId);
    mocks.savePropertyResearchCandidatesBatch.mockResolvedValue(undefined);
    mocks.updatePropertyResearchState.mockResolvedValue(undefined);
    mocks.logPropertyHistory.mockResolvedValue(undefined);
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => response,
    }));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('keeps completed-run persistence on the server and updates only client presentation state', async () => {
    const result = await triggerPropertyAutoResearch({
      orgId: 'org_test',
      property,
      triggerReason: 'manual',
      force: true,
    });

    expect(mocks.savePropertyResearchRun).not.toHaveBeenCalled();
    expect(mocks.savePropertyResearchCandidatesBatch).not.toHaveBeenCalled();
    expect(result).toMatchObject({
      started: true,
      runId: response.runId,
      status: 'sem_referencias',
      candidateCount: 0,
      coverageNote: response.result.coverageNote,
    });
    expect(mocks.updatePropertyResearchState).toHaveBeenCalled();
    expect(mocks.logPropertyHistory).toHaveBeenCalled();
  });

  it('does not update completed-run state when the backend rejects persistence', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: false,
      status: 500,
      json: async () => ({ error: 'Falha ao persistir pesquisa no servidor.' }),
    }));

    const result = await triggerPropertyAutoResearch({
      orgId: 'org_test',
      property,
      triggerReason: 'manual',
      force: true,
    });

    expect(result.started).toBe(false);
    expect(result.reason).toContain('Falha ao persistir pesquisa no servidor.');
    expect(mocks.updatePropertyResearchState).toHaveBeenCalledWith(
      'org_test',
      property.id,
      expect.objectContaining({ marketResearchStatus: 'falha_temporaria' }),
    );
    expect(mocks.savePropertyResearchRun).not.toHaveBeenCalled();
  });
});
