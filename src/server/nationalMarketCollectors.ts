import type { MarketProviderExecutionResult, MarketSearchCriteria } from '../types/domain.ts';
import { normalizeText, type RawMarketListing } from '../engine/marketResearchEngine.ts';
import { validateSafeOutboundHttpsUrl } from './marketResearchSafety.ts';
import { collectNationalPortalListings } from './portalCollectors.ts';

const UA = 'LaudoFacilMarketResearch/2.0 (+pesquisa-publica; contato: suporte)';
const MAX_RESOURCE_BYTES = 5 * 1024 * 1024;
const MAX_ROWS_PER_RESOURCE = 2500;
const MAX_ITBI_DATASETS = 4;
const MAX_LISTING_PAGES = 3;
const requestCache = new Map<string, { at: number; value: string }>();
const robotsCache = new Map<string, { at: number; rules: string[] }>();

function safeText(value: unknown, max = 500): string {
  return typeof value === 'string' ? value.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max) : '';
}

export function parseNationalMarketNumber(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) return value > 0 ? value : undefined;
  if (typeof value !== 'string') return undefined;
  let s = value.replace(/[^\d,.-]/g, '').trim();
  if (!s) return undefined;
  if (s.includes(',') && s.includes('.')) s = s.lastIndexOf(',') > s.lastIndexOf('.') ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
  else if (s.includes(',')) s = s.replace(',', '.');
  else if (/^\d{1,3}(?:\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
  const n = Number(s);
  return Number.isFinite(n) && n > 0 ? n : undefined;
}

function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  const firstLine = text.split(/\r?\n/, 1)[0] || '';
  const delimiter = (firstLine.match(/;/g) || []).length > (firstLine.match(/,/g) || []).length ? ';' : ',';
  let row: string[] = [], cell = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '"' && quoted && text[i + 1] === '"') { cell += '"'; i++; }
    else if (c === '"') quoted = !quoted;
    else if (c === delimiter && !quoted) { row.push(cell); cell = ''; }
    else if ((c === '\n' || c === '\r') && !quoted) {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); cell = '';
      if (row.some(v => v.trim())) rows.push(row);
      row = [];
    } else cell += c;
  }
  row.push(cell);
  if (row.some(v => v.trim())) rows.push(row);
  return rows;
}

function headerIndex(headers: string[], patterns: RegExp[]): number {
  return headers.findIndex(h => patterns.some(p => p.test(normalizeText(h).replace(/[^a-z0-9]/g, ''))));
}

const PRICE_HEADERS = [/^(valortransacao|valortransacaodeclarado|valortransmitido|valortransmissao|valoroperacao|precotransacao|valorvenda|valornegocio|valordeclarado|valordeclaradotransacao|precovenda|valortransferencia)$/];
const AREA_HEADERS = [/^(areaprivativa|areautil|areaconstruida|areaterreno|areaunidade|areaimovel|areatotal|area(m2)?|metragem)$/];
const ADDRESS_HEADERS = [/^(endereco|logradouro|enderecocompleto|rua|localizacao|imovelendereco)$/];
const CITY_HEADERS = [/^(municipio|cidade|nomemunicipio)$/];
const UF_HEADERS = [/^(uf|estado|siglauf)$/];
const DATE_HEADERS = [/^(datatransacao|dataoperacao|datavenda|datatransmissao|dataregistro|datafato|data)$/];

function classifyAreaHeader(header: string): 'privativa' | 'util' | 'construida' | 'terreno' | 'total' | 'nao_identificada' {
  const normalized = normalizeText(header).replace(/[^a-z0-9]/g, '');
  if (normalized.includes('privativa')) return 'privativa';
  if (normalized.includes('util')) return 'util';
  if (normalized.includes('construida')) return 'construida';
  if (normalized.includes('terreno')) return 'terreno';
  if (normalized.includes('total')) return 'total';
  return 'nao_identificada';
}

function isExcludedPriceHeader(header: string): boolean {
  const h = normalizeText(header).replace(/[^a-z0-9]/g, '');
  return /(valorvenal|basecalculo|valorreferencia|valoravaliacao|valoriptu|valoritbi|impostodevido)/.test(h);
}

function rowToItbiListing(headers: string[], values: string[], criteria: MarketSearchCriteria, dataset: any, resource: any): RawMarketListing | null {
  const priceIdx = headerIndex(headers, PRICE_HEADERS);
  const areaPatterns = /terreno|lote|gleba/i.test(criteria.propertyType) ? [/^areaterreno$/, ...AREA_HEADERS] : AREA_HEADERS;
  const areaIdx = headerIndex(headers, areaPatterns);
  if (priceIdx < 0 || areaIdx < 0 || isExcludedPriceHeader(headers[priceIdx])) return null;
  const price = parseNationalMarketNumber(values[priceIdx]);
  const area = parseNationalMarketNumber(values[areaIdx]);
  if (!price || !area || price < 1000 || area < 5 || area > 100000000) return null;
  const cityIdx = headerIndex(headers, CITY_HEADERS);
  const ufIdx = headerIndex(headers, UF_HEADERS);
  const cityValue = cityIdx >= 0 ? safeText(values[cityIdx], 100) : '';
  const ufValue = ufIdx >= 0 ? safeText(values[ufIdx], 8).toUpperCase() : '';
  // Do not infer the municipality from the search criteria: each transaction row
  // must identify its own municipality and UF before it can become an individual candidate.
  if (!cityValue || !ufValue) return null;
  if (normalizeText(cityValue) !== normalizeText(criteria.city)) return null;
  if (ufValue !== criteria.state.toUpperCase()) return null;
  const addressIdx = headerIndex(headers, ADDRESS_HEADERS);
  const dateIdx = headerIndex(headers, DATE_HEADERS);
  const address = addressIdx >= 0 ? safeText(values[addressIdx], 240) : '';
  const date = dateIdx >= 0 ? safeText(values[dateIdx], 32) : '';
  const id = values.find((v, i) => /(id|codigo|inscricao|matricula|numero)/i.test(headers[i] || '') && safeText(v, 100)) || undefined;
  const title = `Transação imobiliária registrada — ${cityValue || criteria.city}/${ufValue || criteria.state}`;
  return {
    providerId: 'itbi_nacional_aberto',
    sourceName: safeText(dataset.organization?.title || dataset.organization?.name || dataset.title || 'Base pública municipal de ITBI', 180),
    externalId: id ? `itbi:${id}` : undefined,
    listingUrl: safeText(resource.url, 600),
    title,
    description: `Registro extraído do conjunto público “${safeText(dataset.title, 180)}”. Campo de preço: ${headers[priceIdx]}; campo de área: ${headers[areaIdx]}.`,
    propertyCategory: criteria.propertyCategory,
    propertyType: criteria.propertyType,
    transactionType: 'transacao',
    dataNature: 'transacao',
    usageTerms: safeText(dataset.license_title || 'Licença informada pelo catálogo; conferir termos do conjunto original.', 240),
    confidenceLevel: 'media',
    limitations: 'Registro extraído de arquivo público de ITBI. A natureza do preço e a área devem ser conferidas no dicionário de dados e na fonte original; não confundir base de cálculo ou valor venal com preço declarado.',
    totalPrice: price,
    area,
    areaType: classifyAreaHeader(headers[areaIdx]),
    address: address || undefined,
    city: cityValue || criteria.city,
    state: ufValue || criteria.state,
    publishedAt: date || safeText(dataset.metadata_modified, 20) || undefined,
  };
}

async function fetchText(url: URL, maxBytes = MAX_RESOURCE_BYTES): Promise<string> {
  const cached = requestCache.get(url.toString());
  if (cached && Date.now() - cached.at < 30 * 60_000) return cached.value;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3500);
  try {
    const response = await fetch(url.toString(), {
      headers: { 'User-Agent': UA, Accept: 'text/html,application/json,text/csv,*/*' },
      redirect: 'error',
      signal: controller.signal,
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const declared = Number(response.headers.get('content-length') || 0);
    if (declared > maxBytes) throw new Error('Arquivo excede o limite de coleta.');
    const text = await response.text();
    if (new TextEncoder().encode(text).byteLength > maxBytes) throw new Error('Resposta excede o limite de coleta.');
    requestCache.set(url.toString(), { at: Date.now(), value: text });
    return text;
  } finally {
    clearTimeout(timer);
  }
}

function extractRows(payload: unknown): Record<string, unknown>[] {
  if (Array.isArray(payload)) return payload.filter(v => v && typeof v === 'object') as Record<string, unknown>[];
  if (!payload || typeof payload !== 'object') return [];
  const p = payload as Record<string, unknown>;
  for (const key of ['records', 'results', 'data', 'items']) {
    if (Array.isArray(p[key])) {
      const arr = p[key] as unknown[];
      return arr.map(v => v && typeof v === 'object' && 'record' in (v as any) ? (v as any).record : v).filter(v => v && typeof v === 'object') as Record<string, unknown>[];
    }
  }
  return [];
}

function recordsToListings(records: Record<string, unknown>[], criteria: MarketSearchCriteria, dataset: any, resource: any): RawMarketListing[] {
  if (!records.length) return [];
  const headers = Object.keys(records[0]);
  return records.slice(0, MAX_ROWS_PER_RESOURCE).map(record => rowToItbiListing(headers, headers.map(h => String(record[h] ?? '')), criteria, dataset, resource)).filter((v): v is RawMarketListing => Boolean(v));
}

async function collectCkanItbi(criteria: MarketSearchCriteria): Promise<{ listings: RawMarketListing[]; result: MarketProviderExecutionResult }> {
  const started = Date.now();
  const listings: RawMarketListing[] = [];
  let relevant: any[] = [];
  let inspected = 0;
  try {
    const url = validateSafeOutboundHttpsUrl('https://dados.gov.br/api/3/action/package_search', ['dados.gov.br']);
  if (!url) throw new Error('Catálogo nacional de dados abertos indisponível.');
  url.searchParams.set('q', 'ITBI OR "transmissão de bens imóveis" OR "transações imobiliárias"');
  url.searchParams.set('rows', '50');
  const payload = JSON.parse(await fetchText(url, 2 * 1024 * 1024));
  const datasets = Array.isArray(payload?.result?.results) ? payload.result.results : [];
  relevant = datasets.filter((d: any) => /itbi|transmiss[aã]o.*im[oó]ve|transa[cç][aã]o.*imob/i.test(`${d.title || ''} ${d.notes || ''}`)).slice(0, MAX_ITBI_DATASETS);
  for (const dataset of relevant) {
    const resources = Array.isArray(dataset.resources) ? dataset.resources : [];
    for (const resource of resources.slice(0, 3)) {
      if (inspected >= 4 || listings.length >= 1200) break;
      const rawUrl = safeText(resource.url, 1200);
      const resourceUrl = validateSafeOutboundHttpsUrl(rawUrl);
      if (!resourceUrl) continue;
      const format = safeText(resource.format, 20).toLowerCase();
      if (!/csv|json|geojson/.test(format) && !/\.(csv|json|geojson)(\?|$)/i.test(resourceUrl.pathname + resourceUrl.search)) continue;
      inspected++;
      try {
        const text = await fetchText(resourceUrl);
        if (/json|geojson/.test(format) || /^[\s]*[\[{]/.test(text)) {
          const rows = extractRows(JSON.parse(text));
          listings.push(...recordsToListings(rows, criteria, dataset, resource));
        } else {
          const rows = parseCsv(text);
          if (rows.length < 2) continue;
          const headers = rows[0].map(v => v.replace(/^\uFEFF/, '').trim());
          for (const row of rows.slice(1, MAX_ROWS_PER_RESOURCE + 1)) {
            const item = rowToItbiListing(headers, row, criteria, dataset, resource);
            if (item) listings.push(item);
          }
        }
      } catch {
        // A failed or unsupported resource must not stop other datasets.
      }
    }
  }
  } catch { /* catalog failure must not disable direct public-web ITBI discovery */ }
  try {
    const discoveredListings = await collectItbiFromWebDiscovery(criteria);
    listings.push(...discoveredListings);
  } catch { /* web discovery supplements CKAN and is non-fatal */ }
  return {
    listings,
    result: {
      providerId: 'itbi_nacional_aberto',
      name: 'ITBI — descoberta e coleta em dados abertos',
      kind: 'dados_abertos_publicos',
      dataNature: 'transacao',
      status: listings.length ? 'sucesso' : 'vazio',
      returnedCount: listings.length,
      elapsedMs: Date.now() - started,
      message: `${relevant.length} conjunto(s) ITBI descoberto(s), ${inspected} arquivo(s) examinado(s), ${listings.length} registro(s) com preço e área individualizados. A cobertura depende da publicação e do formato dos dados.`,
    },
  };
}

function decodeHtml(value: string): string {
  return value.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)));
}

function getJsonLdObjects(html: string): any[] {
  const out: any[] = [];
  const scripts = html.match(/<script[^>]+type=["']application\/ld\+json["'][^>]*>[\s\S]*?<\/script>/gi) || [];
  for (const script of scripts) {
    const raw = script.replace(/^.*?>/s, '').replace(/<\/script>$/i, '').trim();
    try {
      const value = JSON.parse(raw);
      const walk = (node: any) => {
        if (!node || typeof node !== 'object') return;
        if (Array.isArray(node)) { node.forEach(walk); return; }
        out.push(node);
        if (node['@graph']) walk(node['@graph']);
        if (node.itemListElement) walk(node.itemListElement);
        if (node.mainEntity) walk(node.mainEntity);
        if (node.item) walk(node.item);
      };
      walk(value);
    } catch { /* malformed structured metadata */ }
  }
  return out;
}

function nestedValue(obj: any, keys: string[]): any {
  for (const key of keys) {
    const value = obj?.[key];
    if (value !== undefined && value !== null) return value;
  }
  return undefined;
}

function listingFromPage(url: URL, html: string, criteria: MarketSearchCriteria): RawMarketListing | null {
  const objects = getJsonLdObjects(html);
  const candidate = objects.find(o => /product|realestate|apartment|house|offer|residence/i.test(String(o['@type'] || '')) || o.offers || o.floorSize);
  const offers = candidate?.offers?.[0] || candidate?.offers || {};
  const price = parseNationalMarketNumber(nestedValue(offers, ['price', 'lowPrice']) ?? nestedValue(candidate, ['price']));
  const floor = candidate?.floorSize;
  const area = parseNationalMarketNumber(typeof floor === 'object' ? floor.value : floor) || parseNationalMarketNumber(candidate?.additionalProperty?.find?.((p: any) => /area|metragem/i.test(p.name || ''))?.value);
  if (!price || !area) return null;
  const addressObj = candidate?.address || {};
  const address = typeof addressObj === 'string' ? safeText(addressObj, 220) : safeText(addressObj.streetAddress, 220);
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = decodeHtml(safeText(titleMatch?.[1] || candidate?.name || 'Imóvel anunciado', 220));
  const description = decodeHtml(safeText(candidate?.description || '', 500));
  const city = safeText(addressObj.addressLocality, 100);
  const rawState = safeText(addressObj.addressRegion, 80);
  const neighborhood = safeText(addressObj.addressNeighborhood || addressObj.sublocality || addressObj.addressSuburb, 120);
  const zipCode = safeText(addressObj.postalCode, 20);
  const collectedAtIso = new Date().toISOString();
  const rawImages = Array.isArray(candidate?.image) ? candidate.image : [candidate?.image];
  const images = rawImages.map((item: any) => typeof item === 'string' ? item : item?.url || item?.contentUrl)
    .filter((value: unknown): value is string => typeof value === 'string')
    .map((value: string) => validateSafeOutboundHttpsUrl(value)?.toString())
    .filter((value: string | undefined): value is string => Boolean(value))
    .slice(0, 8)
    .map((imageUrl: string, position: number) => ({
      url: imageUrl, position, isMain: position === 0, portal: url.hostname.replace(/^www\./, ''),
      listingUrl: url.toString(), collectedAtIso,
    }));
  const stateMap: Record<string, string> = { 'rio grande do sul': 'RS', 'sao paulo': 'SP', 'rio de janeiro': 'RJ', 'minas gerais': 'MG', 'parana': 'PR', 'santa catarina': 'SC', 'bahia': 'BA', 'pernambuco': 'PE', 'ceara': 'CE', 'goias': 'GO', 'distrito federal': 'DF', 'espirito santo': 'ES', 'mato grosso': 'MT', 'mato grosso do sul': 'MS', 'para': 'PA', 'paraiba': 'PB', 'rio grande do norte': 'RN', 'maranhao': 'MA', 'piaui': 'PI', 'amazonas': 'AM', 'rondonia': 'RO', 'roraima': 'RR', 'acre': 'AC', 'amapa': 'AP', 'alagoas': 'AL', 'sergipe': 'SE', 'tocantins': 'TO' };
  const state = stateMap[normalizeText(rawState)] || rawState.toUpperCase();
  if (!city || !rawState || normalizeText(city) !== normalizeText(criteria.city) || state !== criteria.state.toUpperCase()) return null;
  const currency = safeText(offers?.priceCurrency || candidate?.priceCurrency, 8).toUpperCase();
  if (currency && currency !== 'BRL') return null;
  const geo = candidate?.geo || {};
  const latitude = parseNationalMarketNumber(geo.latitude);
  const longitude = parseNationalMarketNumber(geo.longitude);
  return {
    providerId: 'internet_anuncios',
    sourceName: url.hostname.replace(/^www\./, ''),
    externalId: candidate?.sku || candidate?.productID || undefined,
    listingUrl: url.toString(),
    title,
    description,
    propertyCategory: criteria.propertyCategory,
    propertyType: criteria.propertyType,
    transactionType: 'oferta',
    dataNature: 'anuncio',
    usageTerms: 'Dados públicos exibidos na página de origem; consultar termos e atribuir a fonte.',
    confidenceLevel: 'media',
    limitations: 'Preço anunciado, não preço efetivamente negociado. Dados extraídos de metadados estruturados publicados pela página.',
    totalPrice: price,
    area,
    address: safeText(addressObj.streetAddress, 220) || address || undefined,
    neighborhood: neighborhood || undefined,
    zipCode: zipCode || undefined,
    city,
    state,
    latitude,
    longitude,
    bedrooms: parseNationalMarketNumber(candidate?.numberOfBedrooms),
    bathrooms: parseNationalMarketNumber(candidate?.numberOfBathroomsTotal),
    parkingSpaces: parseNationalMarketNumber(candidate?.numberOfParkingSpaces),
    images: images.length ? images : undefined,
    publishedAt: safeText(candidate?.datePosted, 32) || undefined,
  };
}

async function robotsAllows(url: URL): Promise<boolean> {
  const base = url.origin;
  let rules = robotsCache.get(base);
  if (!rules || Date.now() - rules.at > 6 * 60 * 60_000) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 2500);
    try {
      const response = await fetch(new URL('/robots.txt', base), {
        headers: { 'User-Agent': UA, Accept: 'text/plain' },
        redirect: 'error',
        signal: controller.signal,
      });
      if (response.status === 404 || response.status === 410) {
        rules = { at: Date.now(), rules: [] };
      } else if (!response.ok) {
        return false;
      } else {
        const text = await response.text();
        const lines = text.slice(0, 256 * 1024).split(/\r?\n/);
        let applies = false;
        const blocked: string[] = [];
        for (const line of lines) {
          const [key, ...rest] = line.split(':');
          const k = (key || '').trim().toLowerCase();
          const v = rest.join(':').trim();
          if (k === 'user-agent') applies = v === '*' || /laudofacil/i.test(v);
          else if (applies && k === 'disallow' && v) blocked.push(v);
        }
        rules = { at: Date.now(), rules: blocked };
      }
      robotsCache.set(base, rules);
    } catch {
      return false;
    } finally {
      clearTimeout(timer);
    }
  }
  return !rules.rules.some(rule => url.pathname.startsWith(rule));
}

async function searchDuckDuckGo(query: string): Promise<string[]> {
  const url = validateSafeOutboundHttpsUrl('https://html.duckduckgo.com/html/', ['html.duckduckgo.com']);
  if (!url) return [];
  url.searchParams.set('q', query);
  const html = await fetchText(url, 2 * 1024 * 1024);
  const links = [...html.matchAll(/<a[^>]+class=["'][^"']*result__a[^"']*["'][^>]+href=["']([^"']+)["'][^>]*>/gi)]
    .map(match => decodeHtml(match[1]))
    .map(raw => {
      try {
        const parsed = new URL(raw, 'https://html.duckduckgo.com');
        const target = parsed.searchParams.get('uddg');
        return target || parsed.toString();
      } catch { return ''; }
    })
    .filter(Boolean);
  return Array.from(new Set(links)).slice(0, MAX_LISTING_PAGES);
}

async function collectItbiFromWebDiscovery(criteria: MarketSearchCriteria): Promise<RawMarketListing[]> {
  const queries = [
    `ITBI dados abertos CSV ${criteria.city} ${criteria.state}`,
    `base ITBI transações imobiliárias download ${criteria.city} ${criteria.state}`,
  ];
  const discovered = new Set<string>();
  const queryResults = await Promise.allSettled(queries.map(searchDuckDuckGo));
  for (const item of queryResults) if (item.status === 'fulfilled') item.value.forEach(url => discovered.add(url));
  const listings: RawMarketListing[] = [];
  let resourcesRead = 0;
  for (const raw of Array.from(discovered).slice(0, 3)) {
    const pageUrl = validateSafeOutboundHttpsUrl(raw);
    if (!pageUrl || !await robotsAllows(pageUrl)) continue;
    try {
      let resources: string[] = [];
      let pageTitle = pageUrl.hostname;
      if (/\.(csv|json|geojson)(\?|$)/i.test(pageUrl.pathname + pageUrl.search)) {
        resources = [pageUrl.toString()];
      } else {
        const html = await fetchText(pageUrl, 1_500_000);
        const lowerHtml = html.toLowerCase();
        const titleStart = lowerHtml.indexOf('<title');
        const titleTagEnd = titleStart >= 0 ? html.indexOf('>', titleStart) : -1;
        const titleEnd = titleTagEnd >= 0 ? lowerHtml.indexOf('</title>', titleTagEnd + 1) : -1;
        const titleText = titleEnd >= 0 ? html.slice(titleTagEnd + 1, titleEnd) : '';
        pageTitle = decodeHtml(safeText(titleText || pageUrl.hostname, 180));

        resources = [...html.matchAll(/href=["']([^"']+\.(?:csv|json|geojson)(?:\?[^"']*)?)["']/gi)]
          .map(match => {
            try { return new URL(decodeHtml(match[1]), pageUrl).toString(); } catch { return ''; }
          }).filter(Boolean);
      }
      for (const resourceRaw of resources.slice(0, 1)) {
        if (resourcesRead >= 3 || listings.length >= 1000) break;
        const resourceUrl = validateSafeOutboundHttpsUrl(resourceRaw);
        if (!resourceUrl || !await robotsAllows(resourceUrl)) continue;
        resourcesRead++;
        try {
          const text = await fetchText(resourceUrl);
          const dataset = { title: pageTitle, organization: { title: pageUrl.hostname }, license_title: 'Consultar licença da fonte municipal original.' };
          const resource = { url: resourceUrl.toString() };
          if (/json|geojson/i.test(resourceUrl.pathname) || /^[\s]*[\[{]/.test(text)) {
            listings.push(...recordsToListings(extractRows(JSON.parse(text)), criteria, dataset, resource));
          } else {
            const rows = parseCsv(text);
            if (rows.length < 2) continue;
            const headers = rows[0].map(v => v.replace(/^\uFEFF/, '').trim());
            for (const row of rows.slice(1, MAX_ROWS_PER_RESOURCE + 1)) {
              const item = rowToItbiListing(headers, row, criteria, dataset, resource);
              if (item) listings.push(item);
            }
          }
        } catch { /* ignore unsupported, restricted or malformed resource */ }
      }
    } catch { /* one portal never interrupts national discovery */ }
  }
  return listings;
}

async function collectInternetListings(criteria: MarketSearchCriteria): Promise<{ listings: RawMarketListing[]; result: MarketProviderExecutionResult }> {
  const started = Date.now();
  const location = [criteria.neighborhood, criteria.city, criteria.state, 'Brasil'].filter(Boolean).join(' ');
  const type = criteria.propertyType || 'imóvel';
  const queries = [
    `${type} à venda ${location}`,
    `${type} venda ${location} preço m²`,
  ];
  const urls = new Set<string>();
  const queryResults = await Promise.allSettled(queries.map(searchDuckDuckGo));
  for (const item of queryResults) if (item.status === 'fulfilled') item.value.forEach(value => urls.add(value));
  const listings: RawMarketListing[] = [];
  for (const raw of Array.from(urls).slice(0, MAX_LISTING_PAGES)) {
    const url = validateSafeOutboundHttpsUrl(raw);
    if (!url || !await robotsAllows(url)) continue;
    try {
      const html = await fetchText(url, 2 * 1024 * 1024);
      const listing = listingFromPage(url, html, criteria);
      if (listing) listings.push(listing);
    } catch { /* source-specific failures do not abort the national search */ }
  }
  return {
    listings,
    result: {
      providerId: 'internet_anuncios',
      name: 'Pesquisa na internet — anúncios imobiliários públicos',
      kind: 'dados_abertos_publicos',
      dataNature: 'anuncio',
      status: listings.length ? 'sucesso' : 'vazio',
      returnedCount: listings.length,
      elapsedMs: Date.now() - started,
      message: `${urls.size} página(s) candidata(s) descobertas; ${listings.length} anúncio(s) com preço e área estruturados coletados. Páginas sem dados verificáveis foram descartadas.`,
    },
  };
}

/** Coleta anúncios públicos reais para aferição do onboarding. Usa somente fetch/HTML/JSON-LD,
 * respeita robots.txt e não inicializa Playwright ou navegador. */
export async function collectPublicDemoPropertyListings(criteria: MarketSearchCriteria): Promise<RawMarketListing[]> {
  const { listings } = await collectInternetListings(criteria);
  return listings.filter((item) =>
    item.dataNature === 'anuncio' && item.transactionType === 'oferta' &&
    Boolean(item.listingUrl && item.sourceName && item.city && item.state && item.totalPrice && item.area),
  );
}

export async function collectNationalMarketEvidence(criteria: MarketSearchCriteria): Promise<{
  listings: RawMarketListing[];
  providers: MarketProviderExecutionResult[];
  warnings: string[];
}> {
  const warnings: string[] = [];
  const results = await Promise.allSettled([
    collectCkanItbi(criteria),
    collectInternetListings(criteria),
    collectNationalPortalListings(criteria),
  ]);
  const listings: RawMarketListing[] = [];
  const providers: MarketProviderExecutionResult[] = [];
  results.forEach((result) => {
    if (result.status === 'fulfilled') {
      const value = result.value;
      if ('providers' in value) {
        // collectNationalPortalListings retorna { listings, providers[] }
        listings.push(...value.listings);
        providers.push(...value.providers);
      } else {
        listings.push(...value.listings);
        providers.push(value.result);
      }
    } else {
      warnings.push('Uma fonte de coleta falhou temporariamente.');
    }
  });
  if (!providers.some(p => p.returnedCount > 0)) warnings.push('Nenhuma fonte retornou comparáveis individualizados com preço e área nesta execução. Isso não significa ausência de mercado; as fontes podem não publicar dados estruturados ou estar indisponíveis.');
  return { listings, providers, warnings };
}
