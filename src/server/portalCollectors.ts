import type {
  MarketAreaType,
  MarketImage,
  MarketProviderExecutionResult,
  MarketSearchCriteria,
} from '../types/domain.ts';
import { normalizeText, type RawMarketListing } from '../engine/marketResearchEngine.ts';
import { validateSafeOutboundHttpsUrl, validateSafeOutboundHttpsUrlResolved } from './marketResearchSafety.ts';

/**
 * Coleta de anúncios por HTTP/Firecrawl.
 * Não inicia Chromium, Playwright, browser workers ou processos externos.
 * A busca de URLs usa DuckDuckGo HTML; a leitura das páginas usa Firecrawl v2
 * (sem chave para uso básico, com FIRECRAWL_API_KEY quando configurada).
 */
const SEARCH_TIMEOUT_MS = 7_000;
const SCRAPE_TIMEOUT_MS = 22_000;
const ROBOTS_TIMEOUT_MS = 2_500;
const MAX_SEARCH_RESULTS = 5;
const MAX_LISTINGS_PER_PROVIDER = 5;
const MAX_HTML_BYTES = 2 * 1024 * 1024;
const USER_AGENT = 'LaudoImob/2.0 (+https://laudoimob.vercel.app)';
const FIRECRAWL_SCRAPE_URL = 'https://api.firecrawl.dev/v2/scrape';

const PROVIDERS = [
  { id: 'quintoandar', name: 'QuintoAndar', host: 'www.quintoandar.com.br', domains: ['quintoandar.com.br'] },
  { id: 'chavesnamao', name: 'Chaves na Mão', host: 'www.chavesnamao.com.br', domains: ['chavesnamao.com.br'] },
  { id: 'imovelweb', name: 'Imovelweb', host: 'www.imovelweb.com.br', domains: ['imovelweb.com.br'] },
] as const;

const stateCodes: Record<string, string> = {
  'acre': 'AC', 'alagoas': 'AL', 'amapa': 'AP', 'amazonas': 'AM', 'bahia': 'BA',
  'ceara': 'CE', 'distrito federal': 'DF', 'espirito santo': 'ES', 'goias': 'GO',
  'maranhao': 'MA', 'mato grosso': 'MT', 'mato grosso do sul': 'MS', 'minas gerais': 'MG',
  'para': 'PA', 'paraiba': 'PB', 'parana': 'PR', 'pernambuco': 'PE', 'piaui': 'PI',
  'rio de janeiro': 'RJ', 'rio grande do norte': 'RN', 'rio grande do sul': 'RS',
  'rondonia': 'RO', 'roraima': 'RR', 'santa catarina': 'SC', 'sao paulo': 'SP',
  'sergipe': 'SE', 'tocantins': 'TO',
};

function timeoutSignal(ms: number): { signal: AbortSignal; clear: () => void } {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  return { signal: controller.signal, clear: () => clearTimeout(timer) };
}

function clean(value: unknown, max = 500): string {
  return typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : '';
}

function decodeHtml(value: string): string {
  return value
    .replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)));
}

/** Parse moeda/área brasileira sem confundir ponto de milhar com decimal. */
export function parsePortalNumber(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) return value > 0 ? value : undefined;
  if (typeof value !== 'string') return undefined;
  let s = value.replace(/[^\d,.-]/g, '').trim();
  if (!s) return undefined;
  if (s.includes(',') && s.includes('.')) {
    s = s.lastIndexOf(',') > s.lastIndexOf('.') ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
  } else if (s.includes(',')) {
    s = s.replace(',', '.');
  } else if (/^\d{1,3}(?:\.\d{3})+$/.test(s)) {
    s = s.replace(/\./g, '');
  }
  const number = Number(s);
  return Number.isFinite(number) && number > 0 ? number : undefined;
}

/** Coordenadas preservam o sinal: no Brasil, latitude e longitude normalmente são negativas. */
function parseCoordinate(value: unknown, maxAbsoluteValue: number): number | undefined {
  if (typeof value !== 'number' && typeof value !== 'string') return undefined;
  const raw = typeof value === 'string' ? value.trim().replace(',', '.') : value;
  if (typeof raw === 'string' && !/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(raw)) return undefined;
  const coordinate = Number(raw);
  return Number.isFinite(coordinate) && Math.abs(coordinate) <= maxAbsoluteValue ? coordinate : undefined;
}

function safeUrl(raw: string, allowedDomains?: readonly string[]): URL | null {
  const url = validateSafeOutboundHttpsUrl(raw);
  if (!url) return null;
  if (allowedDomains?.length && !allowedDomains.some((domain) => url.hostname === domain || url.hostname.endsWith('.' + domain))) {
    return null;
  }
  url.hash = '';
  return url;
}

export function extractJsonLd(html: string): Record<string, any>[] {
  const found: Record<string, any>[] = [];
  const scripts = html.match(/<script\b[^>]*type=["']application\/ld\+json["'][^>]*>[\s\S]*?<\/script>/gi) || [];
  const visit = (node: unknown) => {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) { node.forEach(visit); return; }
    const item = node as Record<string, any>;
    found.push(item);
    for (const key of ['@graph', 'itemListElement', 'mainEntity', 'item', 'about', 'offers', 'itemOffered']) {
      if (item[key]) visit(item[key]);
    }
  };
  for (const script of scripts) {
    const raw = script.replace(/^.*?>/s, '').replace(/<\/script>$/i, '').trim();
    try { visit(JSON.parse(raw)); } catch { /* JSON-LD inválido não interrompe a coleta */ }
  }
  return found;
}

function metaContent(html: string, key: string): string | undefined {
  for (const match of html.matchAll(/<meta\b[^>]*>/gi)) {
    const tag = match[0];
    const name = tag.match(/(?:property|name)=["']([^"']+)["']/i)?.[1];
    const content = tag.match(/content=["']([^"']*)["']/i)?.[1];
    if (name === key && content !== undefined) return decodeHtml(content);
  }
  return undefined;
}

export function extractOg(html: string): Record<string, string> {
  const result: Record<string, string> = {};
  for (const match of html.matchAll(/<meta\b[^>]*(?:property|name)=["'](og:[^"']+)["'][^>]*>/gi)) {
    const value = metaContent(match[0], match[1]);
    if (value !== undefined) result[match[1]] = value;
  }
  return result;
}

function flattenImages(value: unknown): string[] {
  const values = Array.isArray(value) ? value : value ? [value] : [];
  return values.map((item) => typeof item === 'string' ? item : item && typeof item === 'object'
    ? String((item as Record<string, unknown>).url || (item as Record<string, unknown>).contentUrl || '')
    : '').filter(Boolean);
}

export function extractImageUrls(html: string): string[] {
  const urls: string[] = [];
  const add = (raw: string) => {
    const url = safeUrl(decodeHtml(raw));
    if (url && !urls.includes(url.toString())) urls.push(url.toString());
  };
  for (const match of html.matchAll(/<img\b[^>]*(?:src|data-src|data-original)=["']([^"']+)["']/gi)) add(match[1]);
  for (const match of html.matchAll(/srcset=["']([^"']+)["']/gi)) {
    for (const part of match[1].split(',')) add(part.trim().split(/\s+/)[0]);
  }
  for (const match of html.matchAll(/<a\b[^>]+href=["']([^"']+\.(?:jpg|jpeg|png|webp)(?:\?[^"']*)?)["']/gi)) add(match[1]);
  return urls;
}

function buildMarketImages(html: string, jsonLd: Record<string, any>[], listingUrl: string, portal: string): MarketImage[] {
  const urls = [
    ...jsonLd.flatMap((item) => flattenImages(item.image)),
    metaContent(html, 'og:image') || '',
    ...[...html.matchAll(/<img\b[^>]*(?:src|data-src|data-original)=["']([^"']+)["']/gi)].map((m) => decodeHtml(m[1])),
    ...[...html.matchAll(/srcset=["']([^"']+)["']/gi)].flatMap((m) => m[1].split(',').map((part) => part.trim().split(/\s+/)[0])),
  ];
  const seen = new Set<string>();
  const collectedAtIso = new Date().toISOString();
  const images: MarketImage[] = [];
  for (const raw of urls) {
    const url = safeUrl(raw);
    if (!url || seen.has(url.toString()) || images.length >= 12) continue;
    seen.add(url.toString());
    images.push({
      url: url.toString(),
      highResUrl: url.toString(),
      position: images.length,
      isMain: images.length === 0,
      portal,
      listingUrl,
      collectedAtIso,
    });
  }
  return images;
}

function classifyAreaType(label: unknown): MarketAreaType {
  const text = normalizeText(typeof label === 'string' ? label : '');
  if (/area privativa|privativa/.test(text)) return 'privativa';
  if (/area util|util/.test(text)) return 'util';
  if (/area construida|construida|floor size/.test(text)) return 'construida';
  if (/area terreno|terreno|land area/.test(text)) return 'terreno';
  if (/area total|total area/.test(text)) return 'total';
  return 'nao_identificada';
}

function firstObject(objects: Record<string, any>[]): Record<string, any> | undefined {
  return objects.find((item) => {
    const type = Array.isArray(item['@type']) ? item['@type'].join(' ') : String(item['@type'] || '');
    return Boolean(item.offers || item.floorSize || item.price) &&
      /realestatelisting|product|apartment|house|residence|singlefamily|accommodation|offer/i.test(type);
  }) || objects.find((item) => Boolean(item.offers && (item.name || item.url)));
}

function listingType(candidate: Record<string, any>, title: string, fallback: string): string {
  const rawType = Array.isArray(candidate['@type']) ? candidate['@type'].join(' ') : String(candidate['@type'] || '');
  const text = normalizeText(rawType + ' ' + title);
  if (/apartamento|apartment/.test(text)) return 'Apartamento';
  if (/casa|house|single family/.test(text)) return 'Casa';
  if (/terreno|land lot|vacant land/.test(text)) return 'Terreno';
  if (/sala comercial|office|commercial/.test(text)) return 'Imóvel comercial';
  if (/galpao|industrial/.test(text)) return 'Galpão industrial';
  return fallback;
}

export function extractListingFromHtml(
  html: string,
  listingUrl: string,
  providerId: string,
  sourceName: string,
  criteria: MarketSearchCriteria,
): RawMarketListing | null {
  const objects = extractJsonLd(html);
  const candidate = firstObject(objects);
  if (!candidate) return null;
  const offerValue = Array.isArray(candidate.offers) ? candidate.offers[0] : candidate.offers;
  const offer = offerValue && typeof offerValue === 'object' ? offerValue as Record<string, any> : {};
  const offeredItem = candidate.itemOffered && typeof candidate.itemOffered === 'object' ? candidate.itemOffered : {};
  const about = candidate.about && typeof candidate.about === 'object' ? candidate.about : {};

  // --- Preço: JSON-LD primeiro; fallback HTML rotulado apenas no Imovelweb ---
  const structuredPrice = offer.price ?? offer.lowPrice ?? candidate.price ?? offeredItem.price;
  const htmlSalePrice = providerId === 'imovelweb'
    ? metaContent(html, 'product:price:amount') ||
      metaContent(html, 'og:price:amount') ||
      (() => {
        const text = html.replace(/<script\b[\s\S]*?<\/script>/gi, ' ')
          .replace(/<style\b[\s\S]*?<\/style>/gi, ' ')
          .replace(/<[^>]+>/g, ' ')
          .replace(/\s+/g, ' ');
        const labeled = text.match(/(?:pre[cç]o|valor\s+de\s+venda|valor\s+do\s+im[oó]vel)[^R$]{0,80}R?\s*\$?\s*([0-9][0-9.]*,[0-9]{2}|[0-9][0-9.]*)/i);
        return labeled?.[1];
      })()
    : undefined;
  const price = parsePortalNumber(structuredPrice ?? htmlSalePrice);
  // Moeda: do JSON-LD ou meta tags Og
  const currencyFromLd = offer.priceCurrency ?? candidate.priceCurrency;
  const ogPriceCurrency = metaContent(html, 'og:priceCurrency');
  const currency = clean(currencyFromLd || ogPriceCurrency, 8).toUpperCase() || 'BRL';
  const areaProperty = (candidate.additionalProperty || []).find?.((item: any) => /area|metragem/i.test(String(item?.name || '')));
  const areaValue = candidate.floorSize ?? offeredItem.floorSize ?? about.floorSize ?? areaProperty?.value;
  const area = parsePortalNumber(typeof areaValue === 'object' ? areaValue?.value : areaValue);
  const areaType = classifyAreaType(areaProperty?.name || (typeof areaValue === 'object' ? areaValue?.name : undefined));
  if (!price || !area || (currency && currency !== 'BRL')) return null;

  const addressValue = candidate.address ?? offeredItem.address ?? about.address ?? {};
  // Separa logradouro/número do restante do endereço
  const addressRaw = typeof addressValue === 'string' ? addressValue : clean(addressValue.streetAddress || addressValue.name, 240);
  const addressMatch = addressRaw.match(/^(.+?)(?:,?\s+(\d+|s\/n))?\s*$/i);
  const street = addressMatch ? addressMatch[1].trim().replace(/,$/, '') : addressRaw;
  const number = addressMatch?.[2];

  let city = clean(typeof addressValue === 'object' ? addressValue.addressLocality || addressValue.city : '', 100);
  let stateRaw = clean(typeof addressValue === 'object' ? addressValue.addressRegion || addressValue.state : '', 80);
  let neighborhood = clean(typeof addressValue === 'object'
    ? addressValue.addressNeighborhood || addressValue.sublocality || addressValue.addressSuburb
    : '', 120);

  // Imovelweb: addressRegion costuma representar o bairro; addressLocality pode
  // trazer município, UF e país concatenados.
  if (providerId === 'imovelweb') {
    const localityParts = city.split(',').map((part) => clean(part, 100)).filter(Boolean);
    if (localityParts.length > 1) {
      city = localityParts[0];
      const localityState = localityParts.find((part) => Boolean(stateCodes[normalizeText(part)]));
      if (stateRaw && !stateCodes[normalizeText(stateRaw)] && !/^[A-Z]{2}$/i.test(stateRaw)) {
        neighborhood = neighborhood || stateRaw;
      }
      if (localityState) stateRaw = localityState;
    }
    if (stateRaw && !stateCodes[normalizeText(stateRaw)] && !/^[A-Z]{2}$/i.test(stateRaw)) {
      neighborhood = neighborhood || stateRaw;
      stateRaw = '';
    }
  }

  // Chaves na Mão: addressLocality é frequentemente o bairro; containedInPlace
  // identifica o município.
  if (providerId === 'chavesnamao') {
    const contained = candidate.containedInPlace;
    const containedName = typeof contained === 'string'
      ? contained
      : contained && typeof contained === 'object'
        ? contained.name || contained.addressLocality || contained.name
        : '';
    if (containedName) {
      neighborhood = neighborhood || city;
      city = clean(containedName, 100);
    }
  }

  const state = stateCodes[normalizeText(stateRaw)] || stateRaw.toUpperCase();

  const title = clean(candidate.name || offeredItem.name || metaContent(html, 'og:title'), 220);
  const description = clean(candidate.description || offeredItem.description || metaContent(html, 'og:description'), 900);
  const propertyType = listingType(candidate, title, criteria.propertyType);
  // JSON-LD de portais costuma aninhar GeoCoordinates em about.geo/itemOffered.geo.
  const geo = candidate.geo || offeredItem.geo || about.geo || addressValue.geo || {};
  const latitude = parseCoordinate(geo.latitude, 90);
  const longitude = parseCoordinate(geo.longitude, 180);
  const images = buildMarketImages(html, objects, listingUrl, sourceName);
  const externalId = listingUrl.match(/(?:imovel|propriedades|anuncio|imovel-)[/\-]?(\d{5,})/i)?.[1];

  // --- Campos específicos do portal (JSON-LD + HTML) ---
  const portalFields = extractPortalFields(html, candidate, offer, offeredItem, about, providerId);

  // --- Publicação (data) ---
  const publishedAt = clean(
    candidate.datePosted || candidate.datePublished || candidate.dateCreated || portalFields.publishedAtOriginal,
    40,
  ) || undefined;

  // --- Vagas de garagem (do HTML quando não no JSON-LD) ---
  const garageValue = portalFields.garageSpaces === undefined ? undefined : Number(portalFields.garageSpaces);
  const garageSpaces = garageValue !== undefined && Number.isInteger(garageValue) && garageValue >= 0
    ? garageValue
    : undefined;

  // --- Andar do imóvel (do HTML) ---
  const floor = portalFields.floor || undefined;

  // --- Mobiliado (do HTML) ---
  const furnished = portalFields.furnished;

  // --- Características do JSON-LD (amenityFeature) ---
  const amenities: string[] = [];
  if (about.amenityFeature && Array.isArray(about.amenityFeature)) {
    about.amenityFeature.forEach((feat: any) => {
      if (feat.name) amenities.push(feat.name);
    });
  }

  return {
    providerId,
    sourceName,
    externalId,
    listingUrl,
    title: title || `${propertyType} anunciado em ${city || criteria.city}`,
    description: description || undefined,
    propertyCategory: criteria.propertyCategory,
    propertyType,
    transactionType: 'oferta',
    dataNature: 'anuncio',
    usageTerms: 'Anúncio público consultado na página de origem; atribuir a fonte e respeitar seus termos de uso.',
    confidenceLevel: city && state && addressRaw && title ? 'alta' : 'media',
    limitations: 'Preço anunciado, não preço efetivamente negociado. Campos extraídos de metadados estruturados publicados pela página; confirme a atualidade e a comparabilidade antes da incorporação.',
    totalPrice: price,
    area,
    areaType,
    // Novos campos de endereço estruturado
    address: [street, number].filter(Boolean).join(', ') || addressRaw || undefined,
    street,
    streetNumber: number || undefined,
    neighborhood: neighborhood || undefined,
    city: city || undefined,
    state: state || undefined,
    postalCode: portalFields.postalCode || undefined,
    latitude,
    longitude,
    // Novos campos de característica
    bedrooms: parsePortalNumber(candidate.numberOfBedrooms ?? candidate.numberOfRooms ?? offeredItem.numberOfBedrooms),
    bathrooms: parsePortalNumber(candidate.numberOfBathroomsTotal ?? candidate.numberOfFullBathrooms ?? offeredItem.numberOfBathroomsTotal),
    parkingSpaces: parsePortalNumber(candidate.numberOfParkingSpaces ?? offeredItem.numberOfParkingSpaces) ?? garageSpaces,
    // garageSpaces agora disponível como campo separado
    garageSpaces,
    // floor (andar) agora disponível
    floor: floor || undefined,
    furnished,
    // publishedAt já incluso acima
    // Datas
    publishedAt,
    // ID do anunciante / código do portal
    advertiserReference: portalFields.advertiserReference,
    advertiserId: portalFields.advertiserId,
    // Condomínio e IPTU
    condominiumFee: portalFields.condominiumFee ? parsePortalNumber(portalFields.condominiumFee) : undefined,
    propertyTax: portalFields.propertyTax ? parsePortalNumber(portalFields.propertyTax) : undefined,
    propertyTaxPeriod: portalFields.propertyTaxPeriod,
    // Age do imóvel (anos) — do HTML ou JSON-LD
    ageYears: portalFields.ageYears ? parsePortalNumber(portalFields.ageYears) : undefined,
    // Dados de publicação original
    publishedAtOriginal: portalFields.publishedAtOriginal || publishedAt,
    // Características do JSON-LD
    amenities: amenities.length ? amenities : undefined,
    // Imagens
    images: images.length ? images : undefined,
  };
}

function escapeRegex(value: string): string {
  const slash = String.fromCharCode(92);
  const special = '.+?^$()|[]{}';
  return Array.from(value).map((character) =>
    special.includes(character) || character.charCodeAt(0) === 92 ? slash + character : character,
  ).join('');
}

export async function robotsAllows(url: URL): Promise<boolean> {
  const robotsUrl = new URL('/robots.txt', url.origin);
  const safeRobotsUrl = await validateSafeOutboundHttpsUrlResolved(robotsUrl.toString(), [url.hostname]);
  if (!safeRobotsUrl) return false;
  const timeout = timeoutSignal(ROBOTS_TIMEOUT_MS);
  try {
    const response = await fetch(safeRobotsUrl, {
      headers: { 'User-Agent': USER_AGENT, Accept: 'text/plain' },
      redirect: 'error',
      signal: timeout.signal,
    });
    if (response.status === 404 || response.status === 410) return true;
    if (!response.ok) return false;
    const text = (await response.text()).slice(0, 256 * 1024);
    type Rule = { kind: 'allow' | 'disallow'; pattern: string };
    type Group = { agents: string[]; rules: Rule[] };
    const groups: Group[] = [];
    let current: Group = { agents: [], rules: [] };

    for (const rawLine of text.split(/\r?\n/)) {
      const line = rawLine.split('#', 1)[0].trim();
      if (!line) continue;
      const separator = line.indexOf(':');
      if (separator < 0) continue;
      const key = line.slice(0, separator).trim().toLowerCase();
      const value = line.slice(separator + 1).trim();
      if (key === 'user-agent') {
        if (current.agents.length && current.rules.length) {
          groups.push(current);
          current = { agents: [], rules: [] };
        }
        current.agents.push(value.toLowerCase());
      } else if ((key === 'allow' || key === 'disallow') && current.agents.length && value) {
        current.rules.push({ kind: key, pattern: value });
      }
    }
    if (current.agents.length) groups.push(current);

    const productToken = USER_AGENT.split('/')[0].toLowerCase();
    const specificGroups = groups.filter((group) =>
      group.agents.some((agent) => agent !== '*' && productToken.includes(agent)),
    );
    const matchingGroups = specificGroups.length
      ? specificGroups
      : groups.filter((group) => group.agents.includes('*'));
    const target = url.pathname + url.search;
    const matches = matchingGroups.flatMap((group) => group.rules).flatMap((rule) => {
      const terminal = rule.pattern.endsWith('$');
      const sourcePattern = terminal ? rule.pattern.slice(0, -1) : rule.pattern;
      const regexSource = sourcePattern.split('*').map(escapeRegex).join('.*');
      // Robots path matching is case-sensitive; a case-insensitive match could incorrectly allow a disallowed URL.
      const regex = new RegExp('^' + regexSource + (terminal ? String.fromCharCode(36) : ''));
      if (!regex.test(target)) return [];
      const specificity = sourcePattern.replace(/\*/g, '').length;
      return [{ ...rule, specificity }];
    });
    if (!matches.length) return true;
    const maxSpecificity = Math.max(...matches.map((rule) => rule.specificity));
    return matches.some((rule) => rule.specificity === maxSpecificity && rule.kind === 'allow');
  } catch {
    return false;
  } finally {
    timeout.clear();
  }
}

async function searchProviderUrls(
  provider: typeof PROVIDERS[number],
  criteria: MarketSearchCriteria,
): Promise<string[]> {
  const query = `site:${provider.host} ${criteria.propertyType} à venda ${criteria.neighborhood || ''} ${criteria.city} ${criteria.state}`.trim();
  const searchUrl = new URL('https://html.duckduckgo.com/html/');
  searchUrl.searchParams.set('q', query);
  const timeout = timeoutSignal(SEARCH_TIMEOUT_MS);
  try {
    const response = await fetch(searchUrl, {
      headers: { 'User-Agent': USER_AGENT, Accept: 'text/html' },
      redirect: 'error',
      signal: timeout.signal,
    });
    if (!response.ok) throw new Error('Busca de anúncios indisponível (HTTP ' + response.status + ').');
    const html = (await response.text()).slice(0, MAX_HTML_BYTES);
    const links = [...html.matchAll(/<a[^>]+class=["'][^"']*result__a[^"']*["'][^>]+href=["']([^"']+)["'][^>]*>/gi)]
      .map((match) => decodeHtml(match[1]))
      .map((raw) => {
        try {
          const parsed = new URL(raw, 'https://html.duckduckgo.com');
          return parsed.searchParams.get('uddg') || parsed.toString();
        } catch { return ''; }
      });
    const unique = new Set<string>();
    for (const raw of links) {
      const url = safeUrl(raw, provider.domains);
      if (!url) continue;
      if (provider.id === 'quintoandar' && !/\/imovel\/\d{5,}/i.test(url.pathname)) continue;
      if (provider.id === 'imovelweb' && !/\/propriedades\//i.test(url.pathname)) continue;
      if (unique.has(url.toString())) continue;
      unique.add(url.toString());
      if (unique.size >= MAX_SEARCH_RESULTS) break;
    }
    return [...unique];
  } finally {
    timeout.clear();
  }
}

async function scrapeWithFirecrawl(url: string): Promise<{ html: string; usedFirecrawl: boolean }> {
  const timeout = timeoutSignal(SCRAPE_TIMEOUT_MS);
  try {
    const apiKey = process.env.FIRECRAWL_API_KEY;
    const response = await fetch(FIRECRAWL_SCRAPE_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}),
      },
      body: JSON.stringify({
        url,
        formats: ['html', 'rawHtml'],
        onlyMainContent: false,
        maxAge: 0,
        proxy: 'basic',
        location: { country: 'BR', languages: ['pt-BR'] },
        removeBase64Images: true,
      }),
      signal: timeout.signal,
    });
    if (!response.ok) throw new Error(`Firecrawl HTTP ${response.status}`);
    const payload = await response.json() as { success?: boolean; data?: { html?: string; rawHtml?: string } };
    const html = payload.data?.rawHtml || payload.data?.html || '';
    if (!payload.success || !html) throw new Error('Firecrawl não retornou HTML estruturado.');
    if (new TextEncoder().encode(html).byteLength > MAX_HTML_BYTES) throw new Error('Página excede o limite de extração.');
    return { html, usedFirecrawl: true };
  } finally {
    timeout.clear();
  }
}

async function scrapeDirectFallback(url: string): Promise<string> {
  const timeout = timeoutSignal(SCRAPE_TIMEOUT_MS);
  try {
    const response = await fetch(url, {
      headers: { 'User-Agent': USER_AGENT, Accept: 'text/html,application/xhtml+xml' },
      redirect: 'error',
      signal: timeout.signal,
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const html = await response.text();
    if (new TextEncoder().encode(html).byteLength > MAX_HTML_BYTES) throw new Error('Página excede o limite de extração.');
    return html;
  } finally {
    timeout.clear();
  }
}

export function parseChavesNaMaoSearchMarkdown(
  markdown: string,
  criteria: MarketSearchCriteria,
): RawMarketListing[] {
  const listings: RawMarketListing[] = [];
  const sections = markdown.split(/^##\s+/m).slice(1);
  for (const section of sections) {
    const lines = section.split(/\r?\n/);
    const title = clean(lines[0], 220);
    const field = (name: string) => {
      const prefix = '- ' + name.toLowerCase() + ':';
      const line = lines.find((item) => item.trim().toLowerCase().startsWith(prefix));
      return line ? clean(line.trim().slice(prefix.length), 500) : '';
    };
    const rawUrl = field('URL');
    if (!rawUrl) continue;
    const url = safeUrl(rawUrl, ['chavesnamao.com.br']);
    if (!url || !/\/id-\d+\/?$/i.test(url.pathname)) continue;

    const price = parsePortalNumber(field('Preço'));
    const local = field('Local');
    const localParts = local.split(',');
    const cityUf = localParts.pop()?.trim() || '';
    const cityMatch = cityUf.match(/^(.+?)\/([A-Z]{2})$/i);
    if (!price || !cityMatch) continue;
    const city = clean(cityMatch[1], 100);
    const state = cityMatch[2].toUpperCase();
    const neighborhood = clean(localParts.join(', '), 120) || undefined;
    const type = field('Tipo').split(',')[0].trim();
    const characteristics = field('Características');
    const area = parsePortalNumber(characteristics.match(/([\d.,]+)\s*m²/i)?.[1]);
    if (!area) continue;
    const explicitAreaText = normalizeText(title + ' ' + characteristics);
    const areaType: MarketAreaType = /\b(privativa|privativo|privativas|privativos)\b/.test(explicitAreaText)
      ? 'privativa'
      : /\b(util|uteis)\b/.test(explicitAreaText)
        ? 'util'
        : /\b(construida|construido|construidas|construidos)\b/.test(explicitAreaText)
          ? 'construida'
          : /\b(terreno|terrenos)\b/.test(explicitAreaText)
            ? 'terreno'
            : /\b(area total|total de area|area total do imovel)\b/.test(explicitAreaText)
              ? 'total'
              : 'nao_identificada';

    listings.push({
      providerId: 'chavesnamao',
      sourceName: 'Chaves na Mão',
      externalId: url.pathname.match(/id-(\d+)/i)?.[1],
      listingUrl: url.toString(),
      title: title || (type || criteria.propertyType) + ' anunciado em ' + city,
      propertyCategory: criteria.propertyCategory,
      propertyType: type || criteria.propertyType,
      transactionType: 'oferta',
      dataNature: 'anuncio',
      usageTerms: 'Endpoint público de pesquisa documentado pelo próprio portal; confirmar termos e condições de reutilização antes de ampliar a coleta.',
      confidenceLevel: neighborhood ? 'media' : 'baixa',
      limitations: areaType === 'nao_identificada'
        ? 'Resultado do endpoint de busca do portal. Preço é oferta, não transação. O endpoint não identifica a natureza da área nem fornece endereço completo; confirmar anúncio individual e características antes da aprovação.'
        : 'Resultado do endpoint de busca do portal. Preço é oferta, não transação. O tipo de área foi extraído de indicação textual explícita no título/características; confirmar no anúncio individual antes da aprovação.',
      totalPrice: price,
      area,
      areaType,
      neighborhood,
      city,
      state,
      bedrooms: parsePortalNumber(characteristics.match(/(\d+)\s+quartos?/i)?.[1]),
      bathrooms: parsePortalNumber(characteristics.match(/(\d+)\s+banheiros?/i)?.[1]),
      parkingSpaces: parsePortalNumber(characteristics.match(/(\d+)\s+vagas?/i)?.[1]),
    });
  }
  return listings;
}

async function collectChavesNaMaoSearch(
  criteria: MarketSearchCriteria,
): Promise<{ listings: RawMarketListing[]; result: MarketProviderExecutionResult }> {
  const started = Date.now();
  const endpoint = new URL('https://www.chavesnamao.com.br/.well-known/search');
  const query = (criteria.propertyType + ' à venda ' + (criteria.neighborhood || '') + ' ' + criteria.city + ' ' + criteria.state).trim();
  endpoint.searchParams.set('q', query);
  const safeEndpoint = await validateSafeOutboundHttpsUrlResolved(endpoint.toString(), ['www.chavesnamao.com.br']);
  try {
    if (!safeEndpoint) throw new Error('Endpoint bloqueado pela política de segurança ou resolução DNS.');
    if (!await robotsAllows(safeEndpoint)) {
      throw new Error('A política robots.txt não autorizou a consulta ao endpoint público.');
    }
    const timeout = timeoutSignal(SEARCH_TIMEOUT_MS);
    let markdown = '';
    try {
      const response = await fetch(safeEndpoint, {
        headers: { 'User-Agent': USER_AGENT, Accept: 'text/markdown,text/plain;q=0.9,*/*;q=0.5' },
        redirect: 'error',
        signal: timeout.signal,
      });
      if (!response.ok) throw new Error('Endpoint de busca respondeu HTTP ' + response.status + '.');
      markdown = await response.text();
      if (new TextEncoder().encode(markdown).byteLength > MAX_HTML_BYTES) {
        throw new Error('Resposta do endpoint excede o limite de extração.');
      }
    } finally {
      timeout.clear();
    }
    const listings = parseChavesNaMaoSearchMarkdown(markdown, criteria);
    return {
      listings,
      result: {
        providerId: 'chavesnamao',
        name: 'Chaves na Mão',
        kind: 'portais_imobiliarios',
        dataNature: 'anuncio',
        status: listings.length ? 'sucesso' : 'vazio',
        returnedCount: listings.length,
        elapsedMs: Date.now() - started,
        message: 'Endpoint público documentado consultado; ' + listings.length + ' anúncio(s) com preço, área e município extraídos. ' + listings.filter((listing) => listing.areaType !== 'nao_identificada').length + ' têm tipo de área explicitamente identificado; os demais permanecem pendentes de confirmação.',
      },
    };
  } catch (error) {
    return {
      listings: [],
      result: {
        providerId: 'chavesnamao',
        name: 'Chaves na Mão',
        kind: 'portais_imobiliarios',
        dataNature: 'anuncio',
        status: 'erro',
        returnedCount: 0,
        elapsedMs: Date.now() - started,
        message: error instanceof Error ? error.message : 'Falha ao consultar o endpoint público do Chaves na Mão.',
      },
    };
  }
}

function extractPortalFields(
  html: string,
  candidate: Record<string, any>,
  _offer: Record<string, any>,
  _offeredItem: Record<string, any>,
  _about: Record<string, any>,
  providerId: string,
): {
  postalCode?: string;
  condominiumFee?: string;
  propertyTax?: string;
  propertyTaxPeriod?: string;
  ageYears?: string;
  publishedAtOriginal?: string;
  garageSpaces?: string;
  floor?: string;
  furnished?: boolean;
  advertiserReference?: string;
  advertiserId?: string;
} {
  const result: {
    postalCode?: string;
    condominiumFee?: string;
    propertyTax?: string;
    propertyTaxPeriod?: string;
    ageYears?: string;
    publishedAtOriginal?: string;
    garageSpaces?: string;
    floor?: string;
    furnished?: boolean;
    advertiserReference?: string;
    advertiserId?: string;
  } = {};

  // Preserva a data de publicação original; data de modificação não a substitui.
  const posted = candidate.datePosted || candidate.datePublished || candidate.dateCreated;
  if (posted) result.publishedAtOriginal = clean(String(posted), 40);
  if (!result.publishedAtOriginal) {
    const ogPublished = metaContent(html, 'article:published_time') || metaContent(html, 'datePublished');
    if (ogPublished) result.publishedAtOriginal = clean(ogPublished, 40);
  }

  const extractFee = (label: 'condom[ií]nio' | 'iptu') => {
    const match = html.match(new RegExp(label + '[^\\n\\r]{0,100}?[Rr]\\s*\\$?\\s*([0-9][0-9.,]*)', 'i'));
    return match?.[1];
  };
  const extractPeriod = (label: 'condom[ií]nio' | 'iptu') => {
    const match = html.match(new RegExp(label + '[^\\n\\r]{0,140}?(m[eê]s|mensal|anual|bimestral|trimestral)', 'i'));
    return match?.[1]?.toLowerCase();
  };
  const extractFurnished = (): boolean | undefined => {
    const patterns = [
      /(?:não|nao)\s+mobiliad[oa]/i,
      /mobiliad[oa][^.!?\n]{0,35}(?:não|nao)/i,
      /mobiliad[oa][^.!?\n]{0,35}(?:sim|\bcom\b)/i,
    ];
    const negative = html.match(patterns[0]) || html.match(patterns[1]);
    if (negative) return false;
    if (html.match(patterns[2])) return true;
    return undefined;
  };
  const extractFloor = (): string | undefined => {
    const match = html.match(/\b(?:andar|piso)\b\s*[:：-]?\s*(\d{1,3}|t[eê]rreo|sem andar)|\b(\d{1,3})\s*[º°]?\s*(?:andar|piso)\b/i);
    return match?.[1] || match?.[2] ? clean(match[1] || match[2], 40) : undefined;
  };
  const extractGarage = (): string | undefined => {
    // Prioriza o texto renderizado da página; descrições JSON-LD podem divergir
    // das características atualizadas exibidas no anúncio.
    const visibleText = html
      .replace(/<script\b[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style\b[\s\S]*?<\/style>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/&nbsp;|&#160;/gi, ' ')
      .replace(/\s+/g, ' ');
    const match = visibleText.match(/\b(\d{1,2})\s+vagas?\b|\bvagas?\s*[:：-]?\s*(\d{1,2})\b/i);
    return match?.[1] || match?.[2];
  };

  if (providerId === 'quintoandar' || providerId === 'imovelweb' || providerId === 'chavesnamao') {
    result.garageSpaces = extractGarage();
    result.floor = extractFloor();
    result.furnished = extractFurnished();
    result.condominiumFee = extractFee('condom[ií]nio');
    result.propertyTax = extractFee('iptu');
    result.propertyTaxPeriod = extractPeriod('iptu');
  }

  if (providerId === 'quintoandar') {
    const advertiser = html.match(/Anunciado\s+pelo\s+([^<\n\r]+)/i);
    if (advertiser) result.advertiserReference = clean(advertiser[1], 120);
  }

  if (providerId === 'imovelweb') {
    const code = html.match(/(?:c[oó]digo[_\s-]?(?:do[_\s-]?)?im[oó]vel|id[_\s-]?im[oó]vel)[:\s#]*(\d{5,})/i);
    if (code) result.advertiserId = clean(code[1], 40);
    const advertiser = html.match(/c[oó]digo[_\s-]?anunciante[:\s#]*([^<\n\r]+)/i);
    if (advertiser) result.advertiserReference = clean(advertiser[1], 120);
    const age = html.match(/idade[^.!?\n]{0,60}?(\d{1,3})\s*anos/i);
    if (age) result.ageYears = age[1];
    result.condominiumFee = extractFee('condom[ií]nio');
    result.propertyTax = extractFee('iptu');
    result.propertyTaxPeriod = extractPeriod('iptu');
    // Mantém a publicação relativa sem inventar uma data absoluta.
    const relative = html.match(/\bh[aá]\s+(\d{1,4})\s+dias?\b/i);
    if (relative && !result.publishedAtOriginal) result.publishedAtOriginal = `há ${relative[1]} dias`;
  }

  if (providerId === 'chavesnamao') {
    const cep = html.match(/\bCEP[:\s]*(\d{5}-?\d{3})\b/i);
    if (cep) result.postalCode = cep[1];
    if (candidate.offeredBy) {
      const offeredBy = candidate.offeredBy;
      result.advertiserId = clean(typeof offeredBy === 'string' ? offeredBy : offeredBy.name || offeredBy.identifier || '', 120) || undefined;
    }
    const agency = html.match(/(?:ag[eê]ncia|imobili[aá]ria)[^:]{0,30}[:\s]+([^<\n\r]+)/i);
    if (agency && !result.advertiserReference) result.advertiserReference = clean(agency[1], 120);
  }

  return result;
}

async function collectProvider(
  provider: typeof PROVIDERS[number],
  criteria: MarketSearchCriteria,
): Promise<{ listings: RawMarketListing[]; result: MarketProviderExecutionResult }> {
  const started = Date.now();
  let urls: string[];
  try {
    urls = await searchProviderUrls(provider, criteria);
  } catch (error) {
    return {
      listings: [],
      result: {
        providerId: provider.id,
        name: provider.name,
        kind: 'portais_imobiliarios',
        dataNature: 'anuncio',
        status: 'erro',
        returnedCount: 0,
        elapsedMs: Date.now() - started,
        message: error instanceof Error ? error.message : 'Falha ao pesquisar anúncios neste portal.',
      },
    };
  }
  const candidates = urls.slice(0, MAX_LISTINGS_PER_PROVIDER);
  let usedFirecrawlCount = 0;
  let fallbackCount = 0;
  let blockedCount = 0;
  const results = await Promise.allSettled(candidates.map(async (url) => {
    if (!await robotsAllows(new URL(url))) {
      blockedCount++;
      return null;
    }
    let html: string;
    try {
      const scraped = await scrapeWithFirecrawl(url);
      html = scraped.html;
      if (scraped.usedFirecrawl) usedFirecrawlCount++;
    } catch {
      // Fallback HTTP simples: continua compatível com Vercel e não inicia browser.
      fallbackCount++;
      html = await scrapeDirectFallback(url);
    }
    return extractListingFromHtml(html, url, provider.id, provider.name, criteria);
  }));
  const listings = results
    .filter((item): item is PromiseFulfilledResult<RawMarketListing | null> => item.status === 'fulfilled')
    .map((item) => item.value)
    .filter((item): item is RawMarketListing => Boolean(item));
  const failures = results.filter((item) => item.status === 'rejected').length;
  const result: MarketProviderExecutionResult = {
    providerId: provider.id,
    name: provider.name,
    kind: 'portais_imobiliarios',
    dataNature: 'anuncio',
    status: listings.length ? 'sucesso' : failures || blockedCount ? 'erro' : 'vazio',
    returnedCount: listings.length,
    elapsedMs: Date.now() - started,
    message: `${urls.length} página(s) localizada(s), ${listings.length} anúncio(s) com preço e área estruturados. Firecrawl: ${usedFirecrawlCount}; fallback HTTP: ${fallbackCount}; bloqueadas por robots.txt: ${blockedCount}; falhas de leitura: ${failures}.`.slice(0, 700),
  };
  return { listings, result };
}

export async function collectNationalPortalListings(
  criteria: MarketSearchCriteria,
  _options?: { transacao?: string },
): Promise<{ listings: RawMarketListing[]; providers: MarketProviderExecutionResult[] }> {
  if (criteria.transactionFilter === 'transacao') {
    return {
      listings: [],
      providers: PROVIDERS.map((provider) => ({
        providerId: provider.id,
        name: provider.name,
        kind: 'portais_imobiliarios',
        dataNature: 'anuncio',
        status: 'vazio',
        returnedCount: 0,
        elapsedMs: 0,
        message: 'Esta fonte publica anúncios e não comprova transações efetivamente realizadas.',
      })),
    };
  }
  // Chaves na Mão publishes a documented public search endpoint; use it directly
  // instead of scraping search-engine result pages for this provider.
  const genericProviders = PROVIDERS.filter((provider) => provider.id !== 'chavesnamao');
  const results = await Promise.allSettled([
    collectChavesNaMaoSearch(criteria),
    ...genericProviders.map((provider) => collectProvider(provider, criteria)),
  ]);
  const providerOrder = [
    { id: 'chavesnamao', name: 'Chaves na Mão' },
    ...genericProviders.map((provider) => ({ id: provider.id, name: provider.name })),
  ];
  const listings: RawMarketListing[] = [];
  const providers: MarketProviderExecutionResult[] = [];
  results.forEach((result, index) => {
    if (result.status === 'fulfilled') {
      listings.push(...result.value.listings);
      providers.push(result.value.result);
    } else {
      providers.push({
        providerId: providerOrder[index].id,
        name: providerOrder[index].name,
        kind: 'portais_imobiliarios',
        dataNature: 'anuncio',
        status: 'erro',
        returnedCount: 0,
        message: 'Falha ao consultar esta fonte pública.',
        elapsedMs: 0,
      });
    }
  });
  return { listings, providers };
}
 : ''));
      if (!regex.test(target)) return [];
      const specificity = sourcePattern.replace(/\*/g, '').length;
      return [{ ...rule, specificity }];
    });
    if (!matches.length) return true;
    const maxSpecificity = Math.max(...matches.map((rule) => rule.specificity));
    return matches.some((rule) => rule.specificity === maxSpecificity && rule.kind === 'allow');
  } catch {
    return false;
  } finally {
    timeout.clear();
  }
}

async function searchProviderUrls(
  provider: typeof PROVIDERS[number],
  criteria: MarketSearchCriteria,
): Promise<string[]> {
  const query = `site:${provider.host} ${criteria.propertyType} à venda ${criteria.neighborhood || ''} ${criteria.city} ${criteria.state}`.trim();
  const searchUrl = new URL('https://html.duckduckgo.com/html/');
  searchUrl.searchParams.set('q', query);
  const timeout = timeoutSignal(SEARCH_TIMEOUT_MS);
  try {
    const response = await fetch(searchUrl, {
      headers: { 'User-Agent': USER_AGENT, Accept: 'text/html' },
      redirect: 'error',
      signal: timeout.signal,
    });
    if (!response.ok) throw new Error('Busca de anúncios indisponível (HTTP ' + response.status + ').');
    const html = (await response.text()).slice(0, MAX_HTML_BYTES);
    const links = [...html.matchAll(/<a[^>]+class=["'][^"']*result__a[^"']*["'][^>]+href=["']([^"']+)["'][^>]*>/gi)]
      .map((match) => decodeHtml(match[1]))
      .map((raw) => {
        try {
          const parsed = new URL(raw, 'https://html.duckduckgo.com');
          return parsed.searchParams.get('uddg') || parsed.toString();
        } catch { return ''; }
      });
    const unique = new Set<string>();
    for (const raw of links) {
      const url = safeUrl(raw, provider.domains);
      if (!url) continue;
      if (provider.id === 'quintoandar' && !/\/imovel\/\d{5,}/i.test(url.pathname)) continue;
      if (provider.id === 'imovelweb' && !/\/propriedades\//i.test(url.pathname)) continue;
      if (unique.has(url.toString())) continue;
      unique.add(url.toString());
      if (unique.size >= MAX_SEARCH_RESULTS) break;
    }
    return [...unique];
  } finally {
    timeout.clear();
  }
}

async function scrapeWithFirecrawl(url: string): Promise<{ html: string; usedFirecrawl: boolean }> {
  const timeout = timeoutSignal(SCRAPE_TIMEOUT_MS);
  try {
    const apiKey = process.env.FIRECRAWL_API_KEY;
    const response = await fetch(FIRECRAWL_SCRAPE_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}),
      },
      body: JSON.stringify({
        url,
        formats: ['html', 'rawHtml'],
        onlyMainContent: false,
        maxAge: 0,
        proxy: 'basic',
        location: { country: 'BR', languages: ['pt-BR'] },
        removeBase64Images: true,
      }),
      signal: timeout.signal,
    });
    if (!response.ok) throw new Error(`Firecrawl HTTP ${response.status}`);
    const payload = await response.json() as { success?: boolean; data?: { html?: string; rawHtml?: string } };
    const html = payload.data?.rawHtml || payload.data?.html || '';
    if (!payload.success || !html) throw new Error('Firecrawl não retornou HTML estruturado.');
    if (new TextEncoder().encode(html).byteLength > MAX_HTML_BYTES) throw new Error('Página excede o limite de extração.');
    return { html, usedFirecrawl: true };
  } finally {
    timeout.clear();
  }
}

async function scrapeDirectFallback(url: string): Promise<string> {
  const timeout = timeoutSignal(SCRAPE_TIMEOUT_MS);
  try {
    const response = await fetch(url, {
      headers: { 'User-Agent': USER_AGENT, Accept: 'text/html,application/xhtml+xml' },
      redirect: 'error',
      signal: timeout.signal,
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const html = await response.text();
    if (new TextEncoder().encode(html).byteLength > MAX_HTML_BYTES) throw new Error('Página excede o limite de extração.');
    return html;
  } finally {
    timeout.clear();
  }
}

export function parseChavesNaMaoSearchMarkdown(
  markdown: string,
  criteria: MarketSearchCriteria,
): RawMarketListing[] {
  const listings: RawMarketListing[] = [];
  const sections = markdown.split(/^##\s+/m).slice(1);
  for (const section of sections) {
    const lines = section.split(/\r?\n/);
    const title = clean(lines[0], 220);
    const field = (name: string) => {
      const prefix = '- ' + name.toLowerCase() + ':';
      const line = lines.find((item) => item.trim().toLowerCase().startsWith(prefix));
      return line ? clean(line.trim().slice(prefix.length), 500) : '';
    };
    const rawUrl = field('URL');
    if (!rawUrl) continue;
    const url = safeUrl(rawUrl, ['chavesnamao.com.br']);
    if (!url || !/\/id-\d+\/?$/i.test(url.pathname)) continue;

    const price = parsePortalNumber(field('Preço'));
    const local = field('Local');
    const localParts = local.split(',');
    const cityUf = localParts.pop()?.trim() || '';
    const cityMatch = cityUf.match(/^(.+?)\/([A-Z]{2})$/i);
    if (!price || !cityMatch) continue;
    const city = clean(cityMatch[1], 100);
    const state = cityMatch[2].toUpperCase();
    const neighborhood = clean(localParts.join(', '), 120) || undefined;
    const type = field('Tipo').split(',')[0].trim();
    const characteristics = field('Características');
    const area = parsePortalNumber(characteristics.match(/([\d.,]+)\s*m²/i)?.[1]);
    if (!area) continue;

    listings.push({
      providerId: 'chavesnamao',
      sourceName: 'Chaves na Mão',
      externalId: url.pathname.match(/id-(\d+)/i)?.[1],
      listingUrl: url.toString(),
      title: title || (type || criteria.propertyType) + ' anunciado em ' + city,
      propertyCategory: criteria.propertyCategory,
      propertyType: type || criteria.propertyType,
      transactionType: 'oferta',
      dataNature: 'anuncio',
      usageTerms: 'Endpoint público de pesquisa documentado pelo próprio portal; confirmar termos e condições de reutilização antes de ampliar a coleta.',
      confidenceLevel: neighborhood ? 'media' : 'baixa',
      limitations: 'Resultado do endpoint de busca do portal. Preço é oferta, não transação. O endpoint não identifica a natureza da área nem fornece endereço completo; confirmar anúncio individual e características antes da aprovação.',
      totalPrice: price,
      area,
      areaType: 'nao_identificada',
      neighborhood,
      city,
      state,
      bedrooms: parsePortalNumber(characteristics.match(/(\d+)\s+quartos?/i)?.[1]),
      bathrooms: parsePortalNumber(characteristics.match(/(\d+)\s+banheiros?/i)?.[1]),
      parkingSpaces: parsePortalNumber(characteristics.match(/(\d+)\s+vagas?/i)?.[1]),
    });
  }
  return listings;
}

async function collectChavesNaMaoSearch(
  criteria: MarketSearchCriteria,
): Promise<{ listings: RawMarketListing[]; result: MarketProviderExecutionResult }> {
  const started = Date.now();
  const endpoint = new URL('https://www.chavesnamao.com.br/.well-known/search');
  const query = (criteria.propertyType + ' à venda ' + (criteria.neighborhood || '') + ' ' + criteria.city + ' ' + criteria.state).trim();
  endpoint.searchParams.set('q', query);
  try {
    if (!await robotsAllows(endpoint)) {
      throw new Error('A política robots.txt não autorizou a consulta ao endpoint público.');
    }
    const timeout = timeoutSignal(SEARCH_TIMEOUT_MS);
    let markdown = '';
    try {
      const response = await fetch(endpoint, {
        headers: { 'User-Agent': USER_AGENT, Accept: 'text/markdown,text/plain;q=0.9,*/*;q=0.5' },
        redirect: 'error',
        signal: timeout.signal,
      });
      if (!response.ok) throw new Error('Endpoint de busca respondeu HTTP ' + response.status + '.');
      markdown = await response.text();
      if (new TextEncoder().encode(markdown).byteLength > MAX_HTML_BYTES) {
        throw new Error('Resposta do endpoint excede o limite de extração.');
      }
    } finally {
      timeout.clear();
    }
    const listings = parseChavesNaMaoSearchMarkdown(markdown, criteria);
    return {
      listings,
      result: {
        providerId: 'chavesnamao',
        name: 'Chaves na Mão',
        kind: 'portais_imobiliarios',
        dataNature: 'anuncio',
        status: listings.length ? 'sucesso' : 'vazio',
        returnedCount: listings.length,
        elapsedMs: Date.now() - started,
        message: 'Endpoint público documentado consultado; ' + listings.length + ' anúncio(s) com preço, área e município extraídos. O tipo de área permanece não identificado e exige revisão.',
      },
    };
  } catch (error) {
    return {
      listings: [],
      result: {
        providerId: 'chavesnamao',
        name: 'Chaves na Mão',
        kind: 'portais_imobiliarios',
        dataNature: 'anuncio',
        status: 'erro',
        returnedCount: 0,
        elapsedMs: Date.now() - started,
        message: error instanceof Error ? error.message : 'Falha ao consultar o endpoint público do Chaves na Mão.',
      },
    };
  }
}

function extractPortalFields(
  html: string,
  candidate: Record<string, any>,
  _offer: Record<string, any>,
  _offeredItem: Record<string, any>,
  _about: Record<string, any>,
  providerId: string,
): {
  postalCode?: string;
  condominiumFee?: string;
  propertyTax?: string;
  propertyTaxPeriod?: string;
  ageYears?: string;
  publishedAtOriginal?: string;
  garageSpaces?: string;
  floor?: string;
  furnished?: boolean;
  advertiserReference?: string;
  advertiserId?: string;
} {
  const result: {
    postalCode?: string;
    condominiumFee?: string;
    propertyTax?: string;
    propertyTaxPeriod?: string;
    ageYears?: string;
    publishedAtOriginal?: string;
    garageSpaces?: string;
    floor?: string;
    furnished?: boolean;
    advertiserReference?: string;
    advertiserId?: string;
  } = {};

  // Preserva a data de publicação original; data de modificação não a substitui.
  const posted = candidate.datePosted || candidate.datePublished || candidate.dateCreated;
  if (posted) result.publishedAtOriginal = clean(String(posted), 40);
  if (!result.publishedAtOriginal) {
    const ogPublished = metaContent(html, 'article:published_time') || metaContent(html, 'datePublished');
    if (ogPublished) result.publishedAtOriginal = clean(ogPublished, 40);
  }

  const extractFee = (label: 'condom[ií]nio' | 'iptu') => {
    const match = html.match(new RegExp(label + '[^\\n\\r]{0,100}?[Rr]\\s*\\$?\\s*([0-9][0-9.,]*)', 'i'));
    return match?.[1];
  };
  const extractPeriod = (label: 'condom[ií]nio' | 'iptu') => {
    const match = html.match(new RegExp(label + '[^\\n\\r]{0,140}?(m[eê]s|mensal|anual|bimestral|trimestral)', 'i'));
    return match?.[1]?.toLowerCase();
  };
  const extractFurnished = (): boolean | undefined => {
    const patterns = [
      /(?:não|nao)\s+mobiliad[oa]/i,
      /mobiliad[oa][^.!?\n]{0,35}(?:não|nao)/i,
      /mobiliad[oa][^.!?\n]{0,35}(?:sim|\bcom\b)/i,
    ];
    const negative = html.match(patterns[0]) || html.match(patterns[1]);
    if (negative) return false;
    if (html.match(patterns[2])) return true;
    return undefined;
  };
  const extractFloor = (): string | undefined => {
    const match = html.match(/\b(?:andar|piso)\b\s*[:：-]?\s*(\d{1,3}|t[eê]rreo|sem andar)|\b(\d{1,3})\s*[º°]?\s*(?:andar|piso)\b/i);
    return match?.[1] || match?.[2] ? clean(match[1] || match[2], 40) : undefined;
  };
  const extractGarage = (): string | undefined => {
    // Prioriza o texto renderizado da página; descrições JSON-LD podem divergir
    // das características atualizadas exibidas no anúncio.
    const visibleText = html
      .replace(/<script\b[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style\b[\s\S]*?<\/style>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/&nbsp;|&#160;/gi, ' ')
      .replace(/\s+/g, ' ');
    const match = visibleText.match(/\b(\d{1,2})\s+vagas?\b|\bvagas?\s*[:：-]?\s*(\d{1,2})\b/i);
    return match?.[1] || match?.[2];
  };

  if (providerId === 'quintoandar' || providerId === 'imovelweb' || providerId === 'chavesnamao') {
    result.garageSpaces = extractGarage();
    result.floor = extractFloor();
    result.furnished = extractFurnished();
    result.condominiumFee = extractFee('condom[ií]nio');
    result.propertyTax = extractFee('iptu');
    result.propertyTaxPeriod = extractPeriod('iptu');
  }

  if (providerId === 'quintoandar') {
    const advertiser = html.match(/Anunciado\s+pelo\s+([^<\n\r]+)/i);
    if (advertiser) result.advertiserReference = clean(advertiser[1], 120);
  }

  if (providerId === 'imovelweb') {
    const code = html.match(/(?:c[oó]digo[_\s-]?(?:do[_\s-]?)?im[oó]vel|id[_\s-]?im[oó]vel)[:\s#]*(\d{5,})/i);
    if (code) result.advertiserId = clean(code[1], 40);
    const advertiser = html.match(/c[oó]digo[_\s-]?anunciante[:\s#]*([^<\n\r]+)/i);
    if (advertiser) result.advertiserReference = clean(advertiser[1], 120);
    const age = html.match(/idade[^.!?\n]{0,60}?(\d{1,3})\s*anos/i);
    if (age) result.ageYears = age[1];
    result.condominiumFee = extractFee('condom[ií]nio');
    result.propertyTax = extractFee('iptu');
    result.propertyTaxPeriod = extractPeriod('iptu');
    // Mantém a publicação relativa sem inventar uma data absoluta.
    const relative = html.match(/\bh[aá]\s+(\d{1,4})\s+dias?\b/i);
    if (relative && !result.publishedAtOriginal) result.publishedAtOriginal = `há ${relative[1]} dias`;
  }

  if (providerId === 'chavesnamao') {
    const cep = html.match(/\bCEP[:\s]*(\d{5}-?\d{3})\b/i);
    if (cep) result.postalCode = cep[1];
    if (candidate.offeredBy) {
      const offeredBy = candidate.offeredBy;
      result.advertiserId = clean(typeof offeredBy === 'string' ? offeredBy : offeredBy.name || offeredBy.identifier || '', 120) || undefined;
    }
    const agency = html.match(/(?:ag[eê]ncia|imobili[aá]ria)[^:]{0,30}[:\s]+([^<\n\r]+)/i);
    if (agency && !result.advertiserReference) result.advertiserReference = clean(agency[1], 120);
  }

  return result;
}

async function collectProvider(
  provider: typeof PROVIDERS[number],
  criteria: MarketSearchCriteria,
): Promise<{ listings: RawMarketListing[]; result: MarketProviderExecutionResult }> {
  const started = Date.now();
  let urls: string[];
  try {
    urls = await searchProviderUrls(provider, criteria);
  } catch (error) {
    return {
      listings: [],
      result: {
        providerId: provider.id,
        name: provider.name,
        kind: 'portais_imobiliarios',
        dataNature: 'anuncio',
        status: 'erro',
        returnedCount: 0,
        elapsedMs: Date.now() - started,
        message: error instanceof Error ? error.message : 'Falha ao pesquisar anúncios neste portal.',
      },
    };
  }
  const candidates = urls.slice(0, MAX_LISTINGS_PER_PROVIDER);
  let usedFirecrawlCount = 0;
  let fallbackCount = 0;
  let blockedCount = 0;
  const results = await Promise.allSettled(candidates.map(async (url) => {
    if (!await robotsAllows(new URL(url))) {
      blockedCount++;
      return null;
    }
    let html: string;
    try {
      const scraped = await scrapeWithFirecrawl(url);
      html = scraped.html;
      if (scraped.usedFirecrawl) usedFirecrawlCount++;
    } catch {
      // Fallback HTTP simples: continua compatível com Vercel e não inicia browser.
      fallbackCount++;
      html = await scrapeDirectFallback(url);
    }
    return extractListingFromHtml(html, url, provider.id, provider.name, criteria);
  }));
  const listings = results
    .filter((item): item is PromiseFulfilledResult<RawMarketListing | null> => item.status === 'fulfilled')
    .map((item) => item.value)
    .filter((item): item is RawMarketListing => Boolean(item));
  const failures = results.filter((item) => item.status === 'rejected').length;
  const result: MarketProviderExecutionResult = {
    providerId: provider.id,
    name: provider.name,
    kind: 'portais_imobiliarios',
    dataNature: 'anuncio',
    status: listings.length ? 'sucesso' : failures || blockedCount ? 'erro' : 'vazio',
    returnedCount: listings.length,
    elapsedMs: Date.now() - started,
    message: `${urls.length} página(s) localizada(s), ${listings.length} anúncio(s) com preço e área estruturados. Firecrawl: ${usedFirecrawlCount}; fallback HTTP: ${fallbackCount}; bloqueadas por robots.txt: ${blockedCount}; falhas de leitura: ${failures}.`.slice(0, 700),
  };
  return { listings, result };
}

export async function collectNationalPortalListings(
  criteria: MarketSearchCriteria,
  _options?: { transacao?: string },
): Promise<{ listings: RawMarketListing[]; providers: MarketProviderExecutionResult[] }> {
  if (criteria.transactionFilter === 'transacao') {
    return {
      listings: [],
      providers: PROVIDERS.map((provider) => ({
        providerId: provider.id,
        name: provider.name,
        kind: 'portais_imobiliarios',
        dataNature: 'anuncio',
        status: 'vazio',
        returnedCount: 0,
        elapsedMs: 0,
        message: 'Esta fonte publica anúncios e não comprova transações efetivamente realizadas.',
      })),
    };
  }
  // Chaves na Mão publishes a documented public search endpoint; use it directly
  // instead of scraping search-engine result pages for this provider.
  const genericProviders = PROVIDERS.filter((provider) => provider.id !== 'chavesnamao');
  const results = await Promise.allSettled([
    collectChavesNaMaoSearch(criteria),
    ...genericProviders.map((provider) => collectProvider(provider, criteria)),
  ]);
  const providerOrder = [
    { id: 'chavesnamao', name: 'Chaves na Mão' },
    ...genericProviders.map((provider) => ({ id: provider.id, name: provider.name })),
  ];
  const listings: RawMarketListing[] = [];
  const providers: MarketProviderExecutionResult[] = [];
  results.forEach((result, index) => {
    if (result.status === 'fulfilled') {
      listings.push(...result.value.listings);
      providers.push(result.value.result);
    } else {
      providers.push({
        providerId: providerOrder[index].id,
        name: providerOrder[index].name,
        kind: 'portais_imobiliarios',
        dataNature: 'anuncio',
        status: 'erro',
        returnedCount: 0,
        message: 'Falha ao consultar esta fonte pública.',
        elapsedMs: 0,
      });
    }
  });
  return { listings, providers };
}
