import { afterEach, describe, expect, it, vi } from 'vitest';

const { collectEvidenceMock, findMunicipalityMock } = vi.hoisted(() => ({
  collectEvidenceMock: vi.fn(),
  findMunicipalityMock: vi.fn(),
}));

vi.mock('../server/nationalMarketCollectors.ts', () => ({
  collectNationalMarketEvidence: collectEvidenceMock,
}));
vi.mock('../server/geocodeService.ts', () => ({
  findIbgeMunicipality: findMunicipalityMock,
}));

import { executeMarketSearch } from '../server/marketResearch.ts';

describe('executeMarketSearch public-source orchestration', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it('executes national portal/ITBI collectors and merges their real candidates into the primary result', async () => {
    findMunicipalityMock.mockResolvedValue({ nome: 'Porto Alegre', uf: 'RS', id: 4314902 });
    collectEvidenceMock.mockResolvedValue({
      listings: [{
        providerId: 'quintoandar',
        sourceName: 'QuintoAndar',
        externalId: 'listing-123',
        listingUrl: 'https://www.quintoandar.com.br/imovel/listing-123',
        title: 'Apartamento anunciado',
        propertyCategory: 'urbano',
        propertyType: 'Apartamento',
        transactionType: 'oferta',
        dataNature: 'anuncio',
        totalPrice: 480000,
        area: 60,
        areaType: 'privativa',
        neighborhood: 'Centro Histórico',
        city: 'Porto Alegre',
        state: 'RS',
      }],
      providers: [{
        providerId: 'quintoandar',
        name: 'QuintoAndar',
        kind: 'portais_imobiliarios',
        dataNature: 'anuncio',
        status: 'sucesso',
        returnedCount: 1,
      }],
      warnings: [],
    });
    vi.stubGlobal('fetch', vi.fn(async () => new Response(
      JSON.stringify({ success: true, result: { results: [] } }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    )));

    const result = await executeMarketSearch({
      propertyCategory: 'urbano',
      propertyType: 'Apartamento',
      city: 'Porto Alegre',
      state: 'RS',
      neighborhood: 'Centro Histórico',
      radiusKm: 2,
      targetArea: 60,
      minArea: 45,
      maxArea: 75,
      minSamples: 6,
      transactionFilter: 'todos',
      allowControlledRelaxation: true,
    });

    expect(collectEvidenceMock).toHaveBeenCalledOnce();
    expect(collectEvidenceMock).toHaveBeenCalledWith(expect.objectContaining({
      city: 'Porto Alegre',
      state: 'RS',
      propertyType: 'Apartamento',
    }));
    expect(result.providersQueried.some((provider) => provider.providerId === 'quintoandar')).toBe(true);
    expect(result.candidates).toHaveLength(1);
    expect(result.candidates[0]).toMatchObject({
      providerId: 'quintoandar',
      totalPrice: 480000,
      area: 60,
      dataNature: 'anuncio',
    });
    expect(result.lifecycleStatus).toBe('concluida');
  });
});
