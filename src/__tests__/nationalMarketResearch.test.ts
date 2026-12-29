import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { MarketListingCandidate, MarketSearchCriteria } from '../types/domain';

const { executeMarketSearchMock } = vi.hoisted(() => ({
  executeMarketSearchMock: vi.fn(),
}));

vi.mock('../server/marketResearch.ts', () => ({
  executeMarketSearch: executeMarketSearchMock,
  listMarketProviderStatuses: vi.fn(() => []),
}));

import {
  attachMarketEvidenceSnapshot,
  executeNationalMarketSearch,
} from '../server/nationalMarketResearch';

const criteria: MarketSearchCriteria = {
  propertyCategory: 'urbano',
  propertyType: 'Apartamento',
  city: 'Porto Alegre',
  state: 'RS',
  radiusKm: 3,
  minSamples: 6,
  transactionFilter: 'todos',
};

const candidate: MarketListingCandidate = {
  id: 'candidate-1',
  searchId: 'search-1',
  providerId: 'quintoandar',
  sourceName: 'QuintoAndar',
  listingUrl: 'https://www.quintoandar.com.br/imovel/123',
  canonicalUrl: 'https://www.quintoandar.com.br/imovel/123',
  title: 'Apartamento anunciado',
  transactionType: 'oferta',
  dataNature: 'anuncio',
  totalPrice: 520000,
  area: 65,
  areaType: 'privativa',
  city: 'Porto Alegre',
  state: 'RS',
  collectedAt: '2026-12-29T12:00:00.000Z',
  reviewStatus: 'pendente',
};

describe('national market research evidence snapshots', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('creates a deterministic SHA-256 snapshot with source, extraction, classification and review provenance', () => {
    const first = attachMarketEvidenceSnapshot(candidate);
    const second = attachMarketEvidenceSnapshot(candidate);

    expect(first.snapshotSha256).toMatch(/^[a-f0-9]{64}$/);
    expect(first.snapshotSha256).toBe(second.snapshotSha256);
    expect(first.sourceSnapshot).toMatchObject({
      schemaVersion: 'laudoimob.market-evidence/1.0.0',
      source: {
        providerId: 'quintoandar',
        sourceName: 'QuintoAndar',
        listingUrl: 'https://www.quintoandar.com.br/imovel/123',
      },
      classification: {
        dataNature: 'anuncio',
        transactionType: 'oferta',
        areaType: 'privativa',
      },
      extracted: {
        totalPrice: 520000,
        area: 65,
        city: 'Porto Alegre',
        state: 'RS',
      },
    });
    expect(JSON.stringify(first.sourceSnapshot)).not.toContain('<html');
  });

  it('executes the complete collector orchestration only once and snapshots its candidates', async () => {
    executeMarketSearchMock.mockResolvedValue({
      searchId: 'search-1',
      executedAtIso: '2026-12-29T12:00:00.000Z',
      criteriaUsed: criteria,
      adjustmentsApplied: [],
      providersQueried: [
        {
          providerId: 'ibge_localidades',
          name: 'IBGE',
          kind: 'estatistica_oficial',
          dataNature: 'estatistica_agregada',
          status: 'sucesso',
          returnedCount: 1,
        },
        {
          providerId: 'quintoandar',
          name: 'QuintoAndar',
          kind: 'portais_imobiliarios',
          dataNature: 'anuncio',
          status: 'sucesso',
          returnedCount: 1,
        },
      ],
      candidates: [candidate],
      counts: { found: 1, valid: 1, duplicated: 0, incomplete: 0, incompatible: 0, discarded: 0, incorporated: 0 },
      warnings: [],
      lifecycleStatus: 'concluida',
      coverageNote: '1 anúncio coletado.',
      hasConfiguredCommercialProvider: false,
    });

    const result = await executeNationalMarketSearch(criteria);

    expect(executeMarketSearchMock).toHaveBeenCalledTimes(1);
    expect(result.candidates).toHaveLength(1);
    expect(result.candidates[0].sourceSnapshot).toBeDefined();
    expect(result.candidates[0].snapshotSha256).toMatch(/^[a-f0-9]{64}$/);
    expect(result.providersQueried).toHaveLength(2);
  });
});
