import { beforeEach, describe, expect, it, vi } from 'vitest';
import { collectNationalMarketEvidence, collectPublicDemoPropertyListings, parseNationalMarketNumber } from '../server/nationalMarketCollectors';
import { collectNationalPortalListings } from '../server/portalCollectors';

vi.mock('../server/portalCollectors', () => ({
  collectNationalPortalListings: vi.fn(),
}));

const portalMock = vi.mocked(collectNationalPortalListings);

beforeEach(() => {
  portalMock.mockReset();
});

describe('nationalMarketCollectors number parsing', () => {
  it('parses Brazilian currency and area formats without shifting thousands', () => {
    expect(parseNationalMarketNumber('R$ 550.000,00')).toBe(550000);
    expect(parseNationalMarketNumber('550.000')).toBe(550000);
    expect(parseNationalMarketNumber('550000.00')).toBe(550000);
    expect(parseNationalMarketNumber('82,50')).toBe(82.5);
    expect(parseNationalMarketNumber('82.50')).toBe(82.5);
  });

  it('rejects empty, zero and non-numeric values', () => {
    expect(parseNationalMarketNumber('')).toBeUndefined();
    expect(parseNationalMarketNumber('0')).toBeUndefined();
    expect(parseNationalMarketNumber('sem informação')).toBeUndefined();
  });
});

describe('nationalMarketCollectors source boundaries', () => {
  const listing = {
    providerId: 'chavesnamao',
    sourceName: 'Chaves na Mão',
    listingUrl: 'https://www.chavesnamao.com.br/id-123456/',
    transactionType: 'oferta' as const,
    dataNature: 'anuncio' as const,
    city: 'Porto Alegre',
    state: 'RS',
    totalPrice: 500000,
    area: 80,
    areaType: 'privativa' as const,
  };

  it('uses only allowlisted portal collectors and never converts ITBI datasets to candidates', async () => {
    portalMock.mockResolvedValue({
      listings: [listing],
      providers: [{
        providerId: 'chavesnamao',
        name: 'Chaves na Mão',
        kind: 'portais_imobiliarios',
        dataNature: 'anuncio',
        status: 'sucesso',
        returnedCount: 1,
        elapsedMs: 1,
      }],
    });
    const result = await collectNationalMarketEvidence({
      propertyCategory: 'urbano', propertyType: 'Apartamento', city: 'Porto Alegre',
      state: 'RS', radiusKm: 5, minSamples: 6, transactionFilter: 'todos',
    });
    expect(result.listings).toEqual([listing]);
    expect(result.providers.find((provider) => provider.providerId === 'itbi_nacional_aberto')).toMatchObject({
      status: 'nao_configurado',
      returnedCount: 0,
    });
    expect(result.warnings.join(' ')).toContain('Não há fallback genérico');
    expect(portalMock).toHaveBeenCalledTimes(1);
  });

  it('reuses the same allowlisted portal collector for demo listings', async () => {
    portalMock.mockResolvedValue({ listings: [listing], providers: [] });
    const results = await collectPublicDemoPropertyListings({
      propertyCategory: 'urbano', propertyType: 'Apartamento', city: 'Porto Alegre',
      state: 'RS', radiusKm: 5, minSamples: 6, transactionFilter: 'todos',
    });
    expect(results).toEqual([listing]);
    expect(portalMock).toHaveBeenCalledTimes(1);
  });
});
