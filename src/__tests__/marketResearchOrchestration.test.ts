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
  const originalDadosGovKey = process.env.DADOS_GOV_API_KEY;

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.clearAllMocks();
    if (originalDadosGovKey === undefined) delete process.env.DADOS_GOV_API_KEY;
    else process.env.DADOS_GOV_API_KEY = originalDadosGovKey;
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
    process.env.DADOS_GOV_API_KEY = 'test-dados-gov-key';
    vi.stubGlobal('fetch', vi.fn(async () => new Response(
      JSON.stringify([]),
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

    // Coleta inicial + ampliacao progressiva (etapas de raio e area).
    // Com o mock de 1 candidato por chamada e deduplicacao, esperamos
    // 3 chamadas para verificar que as etapas estaveis nao mais ciclham
    // e o progresso e acumulativo sem o bug do passoIndex %= steps.length.
    // Com 2 steps estaveis (raio + flexibilizacao), esperamos 3 chamadas:
    // 1 inicial + 2 rounds de expansao.
    expect(collectEvidenceMock).toHaveBeenCalledTimes(3);
    expect(collectEvidenceMock).toHaveBeenCalledWith(expect.objectContaining({
      city: 'Porto Alegre',
      state: 'RS',
      propertyType: 'Apartamento',
    }));
    expect(result.providersQueried.some((provider) => provider.providerId === 'quintoandar')).toBe(true);
    // Verificou-se ampliacao progressiva: adjustmentsApplied tem conteudo
    expect(result.adjustmentsApplied).toBeDefined();
    expect(result.adjustmentsApplied.length).toBeGreaterThan(0);
    // Status final valido (parcial ou concluida dependendo da meta e acumulacao)
    expect([ 'parcial', 'concluida' ].includes(result.lifecycleStatus)).toBe(true);
  });
});
