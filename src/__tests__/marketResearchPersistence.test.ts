import { describe, expect, it } from 'vitest';
import { reconcilePersistedResearchCandidate } from '../engine/marketResearchEngine';
import type { MarketListingCandidate } from '../types/domain';

const freshCandidate: MarketListingCandidate = {
  id: 'candidate-new-run',
  searchId: 'search-new-run',
  providerId: 'quintoandar',
  sourceName: 'QuintoAndar',
  canonicalUrl: 'https://www.quintoandar.com.br/imovel/123',
  listingUrl: 'https://www.quintoandar.com.br/imovel/123',
  transactionType: 'oferta',
  dataNature: 'anuncio',
  totalPrice: 480000,
  area: 45,
  reviewStatus: 'pendente',
};

describe('reconcilePersistedResearchCandidate', () => {
  it('reuses the persisted ID for the same canonical listing', () => {
    const result = reconcilePersistedResearchCandidate(freshCandidate, {
      id: 'candidate-original',
      reviewStatus: 'pendente',
    });
    expect(result.id).toBe('candidate-original');
    expect(result.searchId).toBe('search-new-run');
  });

  it('preserves an incorporated decision and its linked sample on a later search', () => {
    const result = reconcilePersistedResearchCandidate(freshCandidate, {
      id: 'candidate-original',
      reviewStatus: 'incorporado',
      incorporatedSampleId: 'sample-123',
    });
    expect(result).toMatchObject({
      id: 'candidate-original',
      reviewStatus: 'incorporado',
      incorporatedSampleId: 'sample-123',
    });
  });

  it('preserves a discarded decision and its reason on a later search', () => {
    const result = reconcilePersistedResearchCandidate(freshCandidate, {
      id: 'candidate-original',
      reviewStatus: 'descartado',
      exclusionReason: 'Localização incompatível',
    });
    expect(result).toMatchObject({
      id: 'candidate-original',
      reviewStatus: 'descartado',
      exclusionReason: 'Localização incompatível',
    });
  });

  it('keeps the incoming candidate unchanged when there is no previous record', () => {
    expect(reconcilePersistedResearchCandidate(freshCandidate)).toEqual(freshCandidate);
  });
});
