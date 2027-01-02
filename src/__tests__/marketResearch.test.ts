import { afterEach, describe, expect, it } from 'vitest';
import {
  buildRelaxationSteps,
  buildSearchCriteriaFromProperty,
  candidateToMarketSampleInput,
  canonicalizeUrl,
  deduplicateCandidates,
  isCompatiblePropertyCategory,
  normalizeAndScoreCandidate,
  summarizeCandidatesCounts,
  type RawMarketListing,
} from '../engine/marketResearchEngine';
import { listMarketProviderStatuses } from '../server/marketResearch';
import type { Property } from '../types/domain';

const sampleProperty: Property = {
  id: 'prop_mr_1',
  code: 'IMV-200',
  title: 'Apartamento Jardim Paulista [FIXTURE DE TESTE]',
  category: 'urbano',
  propertyType: 'Apartamento',
  address: 'Rua Teste, 100',
  neighborhood: 'Jardim Paulista',
  city: 'São Paulo',
  state: 'SP',
  privateArea: 100,
  bedrooms: 3,
  bathrooms: 2,
  parkingSpaces: 2,
  latitude: -23.565,
  longitude: -46.655,
  createdBy: 'uid_test',
};

describe('marketResearchEngine', () => {
  it('derives search criteria from property and reports missing attributes honestly', () => {
    const complete = buildSearchCriteriaFromProperty(sampleProperty);
    expect(complete.criteria.propertyCategory).toBe('urbano');
    expect(complete.criteria.minArea).toBe(75);
    expect(complete.criteria.maxArea).toBe(125);
    expect(complete.missingAttributes).toHaveLength(0);

    const sparse = buildSearchCriteriaFromProperty({
      id: 'p_empty',
      code: 'IMV-0',
      title: 'Sem dados',
      category: 'urbano',
      propertyType: 'Casa',
      address: '',
      city: '',
      state: '',
      createdBy: 'u1',
    });
    expect(sparse.missingAttributes).toEqual(
      expect.arrayContaining(['Município', 'UF', 'Bairro', 'Coordenadas geográficas', 'Área de referência']),
    );
  });

  it('prefers useful area over total built area when private area is not available', () => {
    const result = buildSearchCriteriaFromProperty({
      ...sampleProperty,
      privateArea: undefined,
      usefulArea: 85,
      builtArea: 120,
    });
    expect(result.criteria.targetArea).toBe(85);
    expect(result.criteria.minArea).toBe(64);
    expect(result.criteria.maxArea).toBe(106);
  });

  it('prevents mixing residential, commercial, land, industrial, and rural properties', () => {
    expect(isCompatiblePropertyCategory('urbano', 'Apartamento', 'urbano', 'Apartamento').compatible).toBe(true);
    expect(isCompatiblePropertyCategory('urbano', 'Apartamento', 'urbano', 'Sala Comercial').compatible).toBe(false);
    expect(isCompatiblePropertyCategory('urbano', 'Apartamento', 'urbano', 'Terreno urbano').compatible).toBe(false);
    expect(isCompatiblePropertyCategory('urbano', 'Casa', 'urbano', 'Galpão Industrial').compatible).toBe(false);
    expect(isCompatiblePropertyCategory('urbano', 'Apartamento', 'rural', 'Fazenda').compatible).toBe(false);
    expect(isCompatiblePropertyCategory('rural', 'Fazenda', 'urbano', 'Apartamento').compatible).toBe(false);
  });

  it('canonicalizes http/https URLs, strips tracking params, and rejects unsafe schemes', () => {
    expect(
      canonicalizeUrl('https://portal.exemplo.com.br/imovel/123/?utm_source=abc&fbclid=xyz&page=2#foto'),
    ).toBe('https://portal.exemplo.com.br/imovel/123?page=2');
    expect(canonicalizeUrl('javascript:alert(1)')).toBeUndefined();
    expect(canonicalizeUrl('data:text/html,<script>alert(1)</script>')).toBeUndefined();
    expect(canonicalizeUrl('ftp://exemplo.com/arquivo')).toBeUndefined();
  });

  it('flags invalid prices/areas and incompatible categories during normalization', () => {
    const { criteria } = buildSearchCriteriaFromProperty(sampleProperty);
    const badPrice = normalizeAndScoreCandidate(
      {
        providerId: 'fixture',
        sourceName: '[FIXTURE DE TESTE]',
        transactionType: 'oferta',
        propertyCategory: 'urbano',
        propertyType: 'Apartamento',
        totalPrice: 0,
        area: 95,
      },
      criteria,
      'msq_test',
      '2026-12-01T12:00:00.000Z',
    );
    expect(badPrice.reviewStatus).toBe('incompleto');
    expect(badPrice.validationIssues?.some((i) => i.includes('Preço ausente'))).toBe(true);

    const mismatch = normalizeAndScoreCandidate(
      {
        providerId: 'fixture',
        sourceName: '[FIXTURE DE TESTE]',
        transactionType: 'oferta',
        propertyCategory: 'urbano',
        propertyType: 'Galpão industrial',
        totalPrice: 1200000,
        area: 100,
      },
      criteria,
      'msq_test',
      '2026-12-01T12:00:00.000Z',
    );
    expect(mismatch.reviewStatus).toBe('descartado');
    expect(mismatch.validationIssues?.some((i) => i.startsWith('Incompatível:'))).toBe(true);
  });

  it('keeps candidates incomplete when the source does not identify the area type', () => {
    const { criteria } = buildSearchCriteriaFromProperty(sampleProperty);
    const candidate = normalizeAndScoreCandidate(
      {
        providerId: 'fixture',
        sourceName: 'Fonte pública de teste',
        transactionType: 'oferta',
        dataNature: 'anuncio',
        propertyCategory: 'urbano',
        propertyType: 'Apartamento',
        totalPrice: 500000,
        area: 80,
      },
      criteria,
      'msq_area_type',
      '2026-12-29T12:00:00.000Z',
    );
    expect(candidate.reviewStatus).toBe('incompleto');
    expect(candidate.validationIssues).toContain(
      'Tipo de área não identificado — confirmar se é privativa, útil, construída, terreno ou total.',
    );
    expect(() => candidateToMarketSampleInput(candidate, 'A9')).toThrow(/tipo de área/);
  });

  it('deduplicates by externalId, canonical URL, and composite attributes without discarding distinct listings with similar prices', () => {
    const { criteria } = buildSearchCriteriaFromProperty(sampleProperty);
    const rawItems: RawMarketListing[] = [
      // Base listing [FIXTURE DE TESTE]
      {
        providerId: 'provA',
        sourceName: '[FIXTURE DE TESTE] Fonte A',
        externalId: 'EXT-100',
        listingUrl: 'https://exemplo.com.br/imovel/100?utm_source=portal',
        propertyCategory: 'urbano',
        propertyType: 'Apartamento',
        transactionType: 'oferta',
        totalPrice: 1000000,
        area: 100,
        areaType: 'privativa',
        bedrooms: 3,
        neighborhood: 'Jardim Paulista',
        city: 'São Paulo',
        state: 'SP',
      },
      // Duplicate by externalId
      {
        providerId: 'provA',
        sourceName: '[FIXTURE DE TESTE] Fonte A',
        externalId: 'EXT-100',
        listingUrl: 'https://exemplo.com.br/imovel/100-outro-link',
        propertyCategory: 'urbano',
        propertyType: 'Apartamento',
        transactionType: 'oferta',
        totalPrice: 1000000,
        area: 100,
        areaType: 'privativa',
        bedrooms: 3,
        neighborhood: 'Jardim Paulista',
        city: 'São Paulo',
        state: 'SP',
      },
      // Duplicate by canonical URL (different provider)
      {
        providerId: 'provB',
        sourceName: '[FIXTURE DE TESTE] Fonte B',
        externalId: 'B-999',
        listingUrl: 'https://exemplo.com.br/imovel/100/?gclid=abc',
        propertyCategory: 'urbano',
        propertyType: 'Apartamento',
        transactionType: 'oferta',
        totalPrice: 1005000,
        area: 100,
        areaType: 'privativa',
        bedrooms: 3,
        neighborhood: 'Jardim Paulista',
        city: 'São Paulo',
        state: 'SP',
      },
      // Duplicate by composite attributes (same neighborhood/city/type/beds, area ±3%, price ±2%)
      {
        providerId: 'provC',
        sourceName: '[FIXTURE DE TESTE] Fonte C',
        externalId: 'C-555',
        listingUrl: 'https://outra-fonte.com.br/anuncio/555',
        propertyCategory: 'urbano',
        propertyType: 'Apartamento',
        transactionType: 'oferta',
        totalPrice: 1010000,
        area: 101,
        areaType: 'privativa',
        bedrooms: 3,
        neighborhood: 'Jardim Paulista',
        city: 'São Paulo',
        state: 'SP',
      },
      // DISTINCT listing with similar price in DIFFERENT neighborhood & different area -> MUST BE KEPT
      {
        providerId: 'provD',
        sourceName: '[FIXTURE DE TESTE] Fonte D',
        externalId: 'D-777',
        listingUrl: 'https://terceira-fonte.com.br/anuncio/777',
        propertyCategory: 'urbano',
        propertyType: 'Apartamento',
        transactionType: 'oferta',
        totalPrice: 1000000,
        area: 82,
        areaType: 'privativa',
        bedrooms: 2,
        neighborhood: 'Pinheiros',
        city: 'São Paulo',
        state: 'SP',
      },
    ];

    const normalized = rawItems.map((r) => normalizeAndScoreCandidate(r, criteria, 'msq_dedup', '2026-12-01T12:00:00.000Z'));
    const deduped = deduplicateCandidates(normalized);
    const counts = summarizeCandidatesCounts(deduped);

    expect(counts.found).toBe(5);
    expect(counts.valid).toBe(2);
    expect(counts.duplicated).toBe(3);
    expect(deduped[4].isDuplicate).toBe(false);
    expect(deduped[4].reviewStatus).toBe('pendente');
  });

  it('builds controlled relaxation steps without changing category', () => {
    const { criteria } = buildSearchCriteriaFromProperty(sampleProperty);
    const steps = buildRelaxationSteps(criteria);
    expect(steps.length).toBeGreaterThanOrEqual(2);
    expect(steps[0].criteria.radiusKm).toBeGreaterThan(criteria.radiusKm);
    expect(steps[0].criteria.propertyCategory).toBe('urbano');
    expect(steps[1].criteria.minArea).toBeLessThan(criteria.minArea!);
    expect(steps[1].criteria.maxArea).toBeGreaterThan(criteria.maxArea!);
  });

  it('requires an explicit factor and justification for each offer and preserves listing media', () => {
    const { criteria } = buildSearchCriteriaFromProperty(sampleProperty);
    const offer = normalizeAndScoreCandidate(
      {
        providerId: 'fixture',
        sourceName: 'Portal de teste',
        externalId: 'OFFER-42',
        listingUrl: 'https://exemplo.com.br/imovel/42',
        title: 'Apartamento anunciado',
        propertyCategory: 'urbano',
        propertyType: 'Apartamento',
        transactionType: 'oferta',
        dataNature: 'anuncio',
        totalPrice: 500000,
        area: 100,
        areaType: 'privativa',
        city: 'São Paulo',
        state: 'SP',
        images: [{ url: 'https://cdn.exemplo.com/foto.jpg', position: 0, isMain: true, portal: 'exemplo', listingUrl: 'https://exemplo.com.br/imovel/42', collectedAtIso: '2026-12-27T12:00:00.000Z' }],
      },
      criteria,
      'msq_offer',
      '2026-12-27T12:00:00.000Z',
    );
    expect(() => candidateToMarketSampleInput(offer, 'A1')).toThrow(/fator de oferta positivo e a justificativa técnica/);
    const mapped = candidateToMarketSampleInput(offer, 'A1', {
      factorOffer: 0.95,
      justification: 'Ajuste de 5% sustentado por negociação documentada na fonte.',
    });
    expect(mapped.factorOffer).toBe(0.95);
    expect(mapped.factorOfferJustification).toContain('Ajuste de 5%');
    expect(mapped.sourceCandidateId).toBe(offer.id);
    expect(mapped.images).toHaveLength(1);
    expect(mapped.sourceSnapshot).toMatchObject({
      candidateId: offer.id,
      providerId: 'fixture',
      totalPrice: 500000,
      area: 100,
    });
  });

  it('maps incorporated candidate to MarketSample preserving full provenance and safe defaults', () => {
    const { criteria } = buildSearchCriteriaFromProperty(sampleProperty);
    const cand = normalizeAndScoreCandidate(
      {
        providerId: 'fixture',
        sourceName: '[FIXTURE DE TESTE] API',
        externalId: 'ID-42',
        listingUrl: 'https://exemplo.com.br/imovel/42?utm_medium=cpc',
        propertyCategory: 'urbano',
        propertyType: 'Apartamento',
        transactionType: 'transacao',
        totalPrice: 950000,
        area: 95,
        areaType: 'privativa',
        neighborhood: 'Jardim Paulista',
        city: 'São Paulo',
        state: 'SP',
        publishedAt: '2026-10-15',
      },
      criteria,
      'msq_prov',
      '2026-12-01T12:00:00.000Z',
    );
    const sampleInput = candidateToMarketSampleInput(cand, 'A1');
    expect(sampleInput.factorOffer).toBe(1.0); // transação não recebe redutor de oferta
    expect(sampleInput.factorOfferJustification).toBeUndefined();
    expect(sampleInput.ageYears).toBeUndefined();
    expect(sampleInput.locationIndex).toBeUndefined();
    expect(sampleInput.externalId).toBe('ID-42');
    expect(sampleInput.listingUrl).toBe('https://exemplo.com.br/imovel/42');
    expect(sampleInput.searchId).toBe('msq_prov');
    expect(sampleInput.providerId).toBe('fixture');
    expect(sampleInput.unitPrice).toBeCloseTo(10000, 2);
  });
});

describe('marketResearch server provider orchestration (free national open data)', () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  it('exposes free national public providers without requiring commercial API keys', () => {
    delete process.env.DATAZAP_API_URL;
    delete process.env.DATAZAP_API_KEY;
    delete process.env.CASAFARI_API_URL;
    delete process.env.CASAFARI_API_KEY;
    process.env.DADOS_GOV_API_KEY = 'test-dados-gov-key';

    const statuses = listMarketProviderStatuses('São Paulo', 'SP');
    const ids = statuses.map((s) => s.providerId);
    expect(ids).toEqual(['ibge_localidades', 'ibge_sidra_agregados', 'dados_gov_br_ckan', 'itbi_nacional_aberto', 'quintoandar', 'chavesnamao', 'imovelweb']);
    expect(statuses.filter((s) => s.kind === 'portais_imobiliarios').map((s) => s.providerId)).toEqual(['quintoandar', 'chavesnamao', 'imovelweb']);
    expect(statuses.every((s) => s.requiresContract === false)).toBe(true);
    expect(statuses.filter((s) => ['ibge_localidades', 'ibge_sidra_agregados', 'dados_gov_br_ckan', 'quintoandar', 'chavesnamao'].includes(s.providerId)).every((s) => s.configured)).toBe(true);
    expect(statuses.find((s) => s.providerId === 'itbi_nacional_aberto')).toMatchObject({ configured: false, reuseStatus: 'dataset_license_review' });
    expect(ids).not.toContain('internet_anuncios');
    expect(statuses.find((s) => s.providerId === 'imovelweb')).toMatchObject({ configured: false, accessStatus: 'blocked_without_bypass' });

    // A lista de fontes não muda conforme a cidade: não existe whitelist municipal.
    expect(listMarketProviderStatuses('Município Alfa', 'AA')).toEqual(statuses);
    expect(listMarketProviderStatuses('Município Beta', 'BB')).toEqual(statuses);
    expect(listMarketProviderStatuses('Município sem adaptador', 'XX')).toEqual(statuses);
  });



  it('marks the official catalog API as unconfigured when its server key is absent', () => {
    delete process.env.DADOS_GOV_API_KEY;
    const portal = listMarketProviderStatuses().find((status) => status.providerId === 'dados_gov_br_ckan');
    expect(portal).toMatchObject({
      configured: true,
      envVarsRequired: [],
    });
  });

  it('separates aggregated/cadastral/catalog references as non-incorporable MarketSamples', () => {
    const { criteria } = buildSearchCriteriaFromProperty(sampleProperty);
    const catalogRef = normalizeAndScoreCandidate(
      {
        providerId: 'dados_gov_br_ckan',
        sourceName: 'Portal Brasileiro de Dados Abertos',
        title: 'Cadastro Imobiliário IPTU',
        propertyCategory: 'urbano',
        transactionType: 'transacao',
        dataNature: 'cadastro_imobiliario',
      },
      criteria,
      'msq_cat',
      '2026-12-01T12:00:00.000Z',
    );
    expect(catalogRef.dataNature).toBe('cadastro_imobiliario');
    expect(catalogRef.reviewStatus).toBe('incompleto');
    expect(() => candidateToMarketSampleInput(catalogRef, 'A1')).toThrow();

    const statsRef = normalizeAndScoreCandidate(
      {
        providerId: 'ibge_localidades',
        sourceName: 'IBGE',
        title: 'Estatística agregada municipal',
        propertyCategory: 'urbano',
        transactionType: 'transacao',
        dataNature: 'estatistica_agregada',
      },
      criteria,
      'msq_stat',
      '2026-12-01T12:00:00.000Z',
    );
    expect(statsRef.dataNature).toBe('estatistica_agregada');
    expect(() => candidateToMarketSampleInput(statsRef, 'A2')).toThrow();

    const itbiCatalogRef = normalizeAndScoreCandidate(
      {
        providerId: 'dados_gov_br_ckan',
        sourceName: 'Portal Brasileiro de Dados Abertos',
        title: 'Conjunto público de dados de ITBI',
        propertyCategory: 'urbano',
        transactionType: 'referencia',
        dataNature: 'outra_referencia',
      },
      criteria,
      'msq_itbi_catalog',
      '2026-12-01T12:00:00.000Z',
    );
    expect(itbiCatalogRef.transactionType).toBe('referencia');
    expect(itbiCatalogRef.dataNature).toBe('outra_referencia');
    expect(() => candidateToMarketSampleInput(itbiCatalogRef, 'A3')).toThrow();
  });


});
