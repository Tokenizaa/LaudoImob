import { describe, expect, it, vi } from 'vitest';
import { collectNationalPortalListings, extractJsonLd, extractOg, extractImageUrls, extractListingFromHtml, parsePortalNumber, parseChavesNaMaoSearchMarkdown, robotsAllows } from '../server/portalCollectors';
import type { RawMarketListing } from '../engine/marketResearchEngine';

describe('portalCollectors — utilitários de extração pura', () => {
  const htmlQuintoAndar = `
    <html><head>
      <script type="application/ld+json">
        {
          "@context": "https://schema.org",
          "@graph": [
            { "@type": "WebSite", "name": "QuintoAndar", "url": "https://www.quintoandar.com.br" },
            {
              "@type": "RealEstateListing",
              "@id": "https://www.quintoandar.com.br/imovel/894399000/comprar/apartamento-2-quartos-vila-independencia-sao-paulo",
              "name": "Apartamento com 2 quartos à venda em Vila Independência, São Paulo por R$ 480.000,00",
              "url": "https://www.quintoandar.com.br/imovel/894399000/comprar/apartamento-2-quartos-vila-independencia-sao-paulo",
              "description": "São 45m², com 1 banheiro e 1 vaga de garagem.",
              "image": [
                "https://www.quintoandar.com.br/img/xlg/original894399000-1DSC0561.jpg",
                "https://www.quintoandar.com.br/img/xlg/original894399000-2DSC0562.jpg"
              ],
              "about": {
                "@type": "Apartment",
                "numberOfRooms": 2,
                "numberOfBedrooms": 2,
                "numberOfFullBathrooms": 1,
                "floorSize": { "@type": "QuantitativeValue", "value": 45, "unitCode": "MTK" },
                "address": {
                  "@type": "PostalAddress",
                  "streetAddress": "Rua Amadis, Vila Independência",
                  "addressLocality": "São Paulo",
                  "addressRegion": "SP",
                  "addressCountry": "BR"
                },
                "geo": {
                  "@type": "GeoCoordinates",
                  "latitude": -23.5925617,
                  "longitude": -46.5952186
                },
                "amenityFeature": [
                  { "@type": "LocationFeatureSpecification", "name": "Box", "value": true },
                  { "@type": "LocationFeatureSpecification", "name": "Piscina", "value": true }
                ]
              },
              "offers": { "@type": "OfferForPurchase", "price": 480000, "priceCurrency": "BRL", "availability": "https://schema.org/InStock" }
            }
          ]
        }
      </script>
      <meta property="og:image" content="https://www.quintoandar.com.br/img/1200x800/original894399000-1DSC0561.jpg" />
      <meta property="og:title" content="Apartamento à venda" />
    </head>
    <body>
      <img src="https://www.quintoandar.com.br/img/crop/portrait/300x480/original894399000-1DSC0561.jpg" alt="Sala" class="MediaImage" />
      <img data-src="https://thumbor.static.quintoandar.com.br/img/540x360/original894399000-3DSC0563.jpg" alt="Quarto" class="swiper-lazy" />
      <source srcset="https://cdn.example.com/foto4.webp 800w" />
    </body></html>
  `;

  it('extrai JSON-LD do tipo RealEstateListing com preço, área, endereço e coordenadas', () => {
    const objects = extractJsonLd(htmlQuintoAndar);
    const listing = objects.find((o) => o['@type'] === 'RealEstateListing');
    expect(listing).toBeDefined();
    if (!listing) throw new Error('JSON-LD RealEstateListing não encontrado no fixture.');
    expect(listing.offers.price).toBe(480000);
    expect(listing.offers.priceCurrency).toBe('BRL');
    expect(listing.about.floorSize.value).toBe(45);
    expect(listing.about.numberOfRooms).toBe(2);
    expect(listing.about.address.addressLocality).toBe('São Paulo');
    expect(listing.about.address.addressRegion).toBe('SP');
    expect(listing.about.geo.latitude).toBe(-23.5925617);
    expect(listing.about.geo.longitude).toBe(-46.5952186);
    expect(Array.isArray(listing.image) && listing.image.length).toBe(2);
    expect(listing.about.amenityFeature.map((f: any) => f.name)).toContain('Piscina');
  });

  it('extrai meta tags Open Graph (og:image, og:title)', () => {
    const og = extractOg(htmlQuintoAndar);
    expect(og['og:image']).toBe('https://www.quintoandar.com.br/img/1200x800/original894399000-1DSC0561.jpg');
    expect(og['og:title']).toBe('Apartamento à venda');
  });

  it('extrai URLs de imagem de src, data-src, srcset e links', () => {
    const urls = extractImageUrls(htmlQuintoAndar);
    expect(urls).toContain('https://www.quintoandar.com.br/img/crop/portrait/300x480/original894399000-1DSC0561.jpg');
    expect(urls).toContain('https://thumbor.static.quintoandar.com.br/img/540x360/original894399000-3DSC0563.jpg');
    expect(urls).toContain('https://cdn.example.com/foto4.webp');
    // sem duplicatas
    expect(new Set(urls).size).toBe(urls.length);
  });

  it('ignora URLs não-http e dados inválidos no JSON-LD malformado', () => {
    const objects = extractJsonLd('<script type="application/ld+json">{ not json </script>');
    expect(objects).toEqual([]);
    const urls = extractImageUrls('<img src="/relative.png" /><img src="ftp://x.com/a.jpg" />');
    expect(urls).toEqual([]);
  });

  it('interpreta valores brasileiros sem confundir separador de milhar e decimal', () => {
    expect(parsePortalNumber('R$ 550.000,00')).toBe(550000);
    expect(parsePortalNumber('550.000')).toBe(550000);
    expect(parsePortalNumber('82,50')).toBe(82.5);
    expect(parsePortalNumber('82.50')).toBe(82.5);
    expect(parsePortalNumber('')).toBeUndefined();
  });

  it('constrói anúncio apenas com preço e área explícitos e preserva fonte, endereço e fotos', () => {
    const listing = extractListingFromHtml(
      htmlQuintoAndar,
      'https://www.quintoandar.com.br/imovel/894399000/comprar/apartamento-2-quartos-vila-independencia-sao-paulo',
      'quintoandar',
      'QuintoAndar',
      {
        propertyCategory: 'urbano',
        propertyType: 'Apartamento',
        city: 'São Paulo',
        state: 'SP',
        radiusKm: 5,
        minSamples: 6,
        transactionFilter: 'todos',
      },
    );
    expect(listing).not.toBeNull();
    if (!listing) throw new Error('Anúncio estruturado não foi extraído do fixture.');
    expect(listing).toMatchObject({
      providerId: 'quintoandar',
      sourceName: 'QuintoAndar',
      transactionType: 'oferta',
      dataNature: 'anuncio',
      totalPrice: 480000,
      area: 45,
      areaType: 'nao_identificada',
      city: 'São Paulo',
      state: 'SP',
      propertyType: 'Apartamento',
      latitude: -23.5925617,
      longitude: -46.5952186,
      externalId: '894399000',
    });
    expect(listing?.images?.length).toBeGreaterThanOrEqual(2);
    expect(listing?.images?.[0].isMain).toBe(true);
  });

  it('respects the most specific robots Allow/Disallow rule including query strings', async () => {
    const robots = [
      'User-agent: *',
      'Disallow: /*?*',
      'Allow: /.well-known/',
      'Disallow: /private',
      'Allow: /private/public',
    ].join('\n');
    vi.stubGlobal('fetch', vi.fn(async () => new Response(robots, { status: 200 })));
    try {
      expect(await robotsAllows(new URL('https://www.chavesnamao.com.br/.well-known/search?q=apartamento'))).toBe(true);
      expect(await robotsAllows(new URL('https://www.chavesnamao.com.br/listings?q=apartamento'))).toBe(false);
      expect(await robotsAllows(new URL('https://www.chavesnamao.com.br/private/public/'))).toBe(true);
      expect(await robotsAllows(new URL('https://www.chavesnamao.com.br/private/'))).toBe(false);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('parses the portal documented search endpoint without inventing area semantics', () => {
    const markdown = [
      '# Search results for: apartamento à venda em Porto Alegre RS',
      'Fonte: Chaves na Mão, anúncios ativos consultados agora.',
      '## Apartamento à venda Rua Doutor Eduardo Chartier, Higienópolis - Porto Alegre',
      '- URL: https://www.chavesnamao.com.br/imovel/apartamento-a-venda-rs-porto-alegre-higienopolis-RS905000/id-49385026/',
      '- Preço: R$\u00a0905.000',
      '- Local: Higienópolis, Porto Alegre/RS',
      '- Tipo: Apartamento, venda',
      '- Características: 3 quartos · 4 banheiros · 1 vaga · 125,82 m²',
    ].join('\n');
    const listings = parseChavesNaMaoSearchMarkdown(markdown, {
      propertyCategory: 'urbano',
      propertyType: 'Apartamento',
      city: 'Porto Alegre',
      state: 'RS',
      radiusKm: 5,
      minSamples: 6,
      transactionFilter: 'todos',
    });
    expect(listings).toHaveLength(1);
    expect(listings[0]).toMatchObject({
      providerId: 'chavesnamao',
      dataNature: 'anuncio',
      transactionType: 'oferta',
      totalPrice: 905000,
      area: 125.82,
      areaType: 'nao_identificada',
      neighborhood: 'Higienópolis',
      city: 'Porto Alegre',
      state: 'RS',
      bedrooms: 3,
      bathrooms: 4,
      parkingSpaces: 1,
      externalId: '49385026',
    });
  });

  it('collects public portal listings through Firecrawl HTTP without launching a browser', async () => {
    const criteria = {
      propertyCategory: 'urbano' as const,
      propertyType: 'Apartamento',
      city: 'São Paulo',
      state: 'SP',
      radiusKm: 5,
      minSamples: 6,
      transactionFilter: 'todos' as const,
    };
    const requests: Array<{ url: string; body?: Record<string, unknown> }> = [];
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes('html.duckduckgo.com/html/')) {
        const query = new URL(url).searchParams.get('q') || '';
        const host = query.match(/site:([^\s]+)/)?.[1] || 'www.quintoandar.com.br';
        const listingPath = host.includes('imovelweb')
          ? '/propriedades/apartamento-894399000.html'
          : '/imovel/894399000/comprar/apartamento-2-quartos-sao-paulo';
        return new Response('<a class="result__a" href="https://' + host + listingPath + '">Anúncio público</a>', { status: 200 });
      }
      if (url.endsWith('/robots.txt')) return new Response('', { status: 404 });
      if (url.includes('chavesnamao.com.br/.well-known/search')) return new Response([
        '## Apartamento teste no Bom Fim',
        '- URL: https://www.chavesnamao.com.br/imovel/apartamento-a-venda-rs-porto-alegre-bom-fim-RS420000/id-29955684/',
        '- Preço: R$ 420.000',
        '- Local: Bom Fim, Porto Alegre/RS',
        '- Tipo: Apartamento, venda',
        '- Características: 2 quartos · 1 banheiro · 1 vaga · 80 m²',
      ].join('\n'), { status: 200 });
      if (url === 'https://api.firecrawl.dev/v2/scrape') {
        const body = JSON.parse(String(init?.body || '{}')) as Record<string, unknown>;
        requests.push({ url, body });
        return new Response(JSON.stringify({ success: true, data: { rawHtml: htmlQuintoAndar } }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      throw new Error('Unexpected request: ' + url);
    });
    vi.stubGlobal('fetch', fetchMock);
    try {
      const result = await collectNationalPortalListings(criteria);
      expect(result.listings).toHaveLength(3);
      expect(result.providers.map((provider) => provider.providerId)).toEqual(['chavesnamao', 'quintoandar', 'imovelweb']);
      expect(result.providers.every((provider) => provider.status === 'sucesso')).toBe(true);
      expect(requests).toHaveLength(2);
      expect(requests.every((request) => request.body?.proxy === 'auto')).toBe(true);
      expect(requests.every((request) => (request.body?.location as Record<string, unknown>)?.country === 'BR')).toBe(true);
      expect(fetchMock.mock.calls.some(([input]) => String(input).includes('playwright'))).toBe(false);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('does not query listing portals when the search requires completed transactions', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    try {
      const result = await collectNationalPortalListings({
        propertyCategory: 'urbano',
        propertyType: 'Apartamento',
        city: 'São Paulo',
        state: 'SP',
        radiusKm: 5,
        minSamples: 6,
        transactionFilter: 'transacao',
      });
      expect(result.listings).toHaveLength(0);
      expect(result.providers).toHaveLength(3);
      expect(result.providers.every((provider) => provider.status === 'vazio')).toBe(true);
      expect(result.providers.every((provider) => provider.message?.includes('não comprova transações'))).toBe(true);
      expect(fetchMock).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('não inventa comparável quando preço, área ou moeda não são válidos', () => {
    const noPrice = htmlQuintoAndar.replace('"price": 480000, ', '');
    expect(extractListingFromHtml(noPrice, 'https://www.quintoandar.com.br/imovel/894399000', 'quintoandar', 'QuintoAndar', {
      propertyCategory: 'urbano', propertyType: 'Apartamento', city: 'São Paulo', state: 'SP',
      radiusKm: 5, minSamples: 6, transactionFilter: 'todos',
    })).toBeNull();
    const foreignCurrency = htmlQuintoAndar.replace('"priceCurrency": "BRL"', '"priceCurrency": "USD"');
    expect(extractListingFromHtml(foreignCurrency, 'https://www.quintoandar.com.br/imovel/894399000', 'quintoandar', 'QuintoAndar', {
      propertyCategory: 'urbano', propertyType: 'Apartamento', city: 'São Paulo', state: 'SP',
      radiusKm: 5, minSamples: 6, transactionFilter: 'todos',
    })).toBeNull();
  });

  it('RawMarketListing aceita campo images (tipo unificado)', () => {
    const raw: RawMarketListing = {
      providerId: 'quintoandar',
      sourceName: 'QuintoAndar',
      listingUrl: 'https://www.quintoandar.com.br/imovel/894399000/comprar/x',
      title: 'Apartamento teste',
      transactionType: 'oferta',
      dataNature: 'anuncio',
      totalPrice: 480000,
      area: 45,
      city: 'São Paulo',
      state: 'SP',
      images: [
        {
          url: 'https://www.quintoandar.com.br/img/xlg/original894399000-1DSC0561.jpg',
          highResUrl: 'https://www.quintoandar.com.br/img/xlg/original894399000-1DSC0561.jpg',
          position: 0,
          isMain: true,
          portal: 'quintoandar',
          listingUrl: 'https://www.quintoandar.com.br/imovel/894399000/comprar/x',
          collectedAtIso: '2026-12-21T00:00:00.000Z',
        },
        {
          url: 'https://www.quintoandar.com.br/img/xlg/original894399000-2DSC0562.jpg',
          highResUrl: 'https://www.quintoandar.com.br/img/xlg/original894399000-2DSC0562.jpg',
          thumbnailUrl: 'https://www.quintoandar.com.br/img/crop/portrait/300x480/original894399000-2DSC0562.jpg',
          position: 1,
          isMain: false,
          room: 'Sala',
          portal: 'quintoandar',
          listingUrl: 'https://www.quintoandar.com.br/imovel/894399000/comprar/x',
          collectedAtIso: '2026-12-21T00:00:00.000Z',
        },
      ],
    };
    expect(raw.images).toHaveLength(2);
    expect(raw.images![0].isMain).toBe(true);
    expect(raw.images![1].room).toBe('Sala');
  });
});
