import type {
  MarketAreaType,
  MarketImage,
  MarketProviderExecutionResult,
  MarketSearchCriteria,
} from '../types/domain.ts';
import { normalizeText, type RawMarketListing } from '../engine/marketResearchEngine.ts';
import { validateSafeOutboundHttpsUrl } from './marketResearchSafety.ts';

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
const USER_AGENT = 'LaudoImob/2.0 (+pesquisa-publica; coleta de dados publicos)';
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

  // --- Preço: apenas do JSON-LD (compatibilidade com teste "sem preço") ---
  const price = parsePortalNumber(offer.price ?? offer.lowPrice ?? candidate.price ?? offeredItem.price);
  // Moeda: do JSON-LD ou meta tags Og
  const currencyFromLd = offer.priceCurrency ?? candidate.priceCurrency;
  const ogPriceCurrency = metaContent(html, 'og:priceCurrency');
  const currency = clean(currencyFromLd || ogPriceCurrency, 8).toUpperCase() || 'BRL';
  // Note: HTML price extraction is handled portal-specifically in
  // extractPortalFields for Imovelweb and Chaves na Mão. Keeping the general
  // case backward-compatible: if no price from JSON-LD, return null.
  const areaProperty = (candidate.additionalProperty || []).find?.((item: any) => /area|metragem/i.test(String(item?.name || '')));
  const areaValue = candidate.floorSize ?? offeredItem.floorSize ?? about.floorSize ?? areaProperty?.value;
  const area = parsePortalNumber(typeof areaValue === 'object' ? areaValue?.value : areaValue);
  const areaType = classifyAreaType(areaProperty?.name || (typeof areaValue === 'object' ? areaValue?.name : undefined));
  if (!price || !area || (currency && currency !== 'BRL')) return null;

  const addressValue = candidate.address ?? offeredItem.address ?? about.address ?? {};
  // Separa logradouro/número do restante do endereço
  const addressRaw = typeof addressValue === 'string' ? addressValue : clean(addressValue.streetAddress || addressValue.name, 240);
  const addressMatch = addressRaw.match(/^(.+?)\s*(\d+)?\s*$/);
  const street = addressMatch ? addressMatch[1].trim() : addressRaw;
  const number = addressMatch ? addressMatch[2] : undefined;

  const city = clean(typeof addressValue === 'object' ? addressValue.addressLocality || addressValue.city : '', 100);
  const stateRaw = clean(typeof addressValue === 'object' ? addressValue.addressRegion || addressValue.state : '', 80);
  const state = stateCodes[normalizeText(stateRaw)] || stateRaw.toUpperCase();

  // Bairro: tenta do JSON-LD primeiro, depois do HTML
  const neighborhood = clean(typeof addressValue === 'object'
    ? addressValue.addressNeighborhood || addressValue.sublocality || addressValue.addressSuburb
    : '', 120);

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
  const garageSpaces = portalFields.garageSpaces
    ? parsePortalNumber(portalFields.garageSpaces)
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
    suites: undefined,
    parkingSpaces: parsePortalNumber(candidate.numberOfParkingSpaces ?? offeredItem.numberOfParkingSpaces),
    // garageSpaces agora disponível como campo separado
    garageSpaces,
    // floor (andar) agora disponível
    floor: floor || undefined,
    furnished: furnished !== undefined ? furnished === 'true' || furnished === 'sim' || furnished === true : undefined,
    // publishedAt já incluso acima
    // Área útil vs total tracking
    areaType,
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
  const timeout = timeoutSignal(ROBOTS_TIMEOUT_MS);
  try {
    const response = await fetch(robotsUrl, {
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
      const regex = new RegExp('^' + regexSource + (terminal ? '$' : ''), 'i');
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
        proxy: 'auto',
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
  offer: Record<string, any>,
  offeredItem: Record<string, any>,
  about: Record<string, any>,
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
  furnished?: string;
  advertiserReference?: string;
  advertiserId?: string;
} {
  const result: Record<string, string | undefined> = {};

  // Comum a todos os portais: data de publicação original (do JSON-LD ou meta)
  if (candidate.datePosted) result.publishedAtOriginal = clean(candidate.datePosted, 40);
  if (candidate.dateModified) result.publishedAtOriginal = Math.max(
    (result.publishedAtOriginal ? result.publishedAtOriginal : ''),
    clean(candidate.dateModified, 40),
  );
  if (!result.publishedAtOriginal && html) {
    const ogPublished = metaContent(html, 'datePublished');
    if (ogPublished) result.publishedAtOriginal = clean(ogPublished, 40);
  }

  // --- QuintoAndar ---
  if (providerId === 'quintoandar') {
    // Vagas de garagem do HTML
    const garageMatch = html.match(/[Vv]aga[s]?\s*(\d+)/);
    if (garageMatch) result.garageSpaces = garageMatch[1];

    // Andar do imóvel
    const floorMatch = html.match(/[Andar|Piso]\s*[:]?\s*(\d+|Térreo|sem andar)/i);
    if (floorMatch) result.floor = clean(floorMatch[1], 40);

    // Mobiliado
    const furnishedMatch = html.match(/[Mm]obili[áa]do/i);
    if (furnishedMatch) {
      const contextMatch = html.match(/[Mm]obili[áa]do[^.]*?(?:sim|não|yes|no)/i);
      result.furnished = contextMatch && contextMatch[0].toLowerCase().includes('não')
        ? false
        : contextMatch && contextMatch[0].toLowerCase().includes('sim')
        ? true
        : undefined;
    }

    // Condomínio e IPTU do HTML
    const condoMatch = html.match(/[Cc]ondom[ıi]nio[^.]*?[Rr]\s?\$?\s?(\d[\d.,]*)/);
    if (condoMatch) result.condominiumFee = condoMatch[1];

    const iptuMatch = html.match(/[Ii]ptu[^.]*?[Rr]\s?\$?\s?(\d[\d.,]*)/);
    if (iptuMatch) {
      result.propertyTax = iptuMatch[1];
      // Tenta detectar periodicidade
      const periodMatch = html.match(/[Ii]ptu[^.]*?(?:mês|anual|quarterly|bimestral)/i);
      if (periodMatch) result.propertyTaxPeriod = clean(periodMatch[0], 30);
    }

    // Referência do anunciante
    const advertiserMatch = html.match(/Anunciado pelo [^\n]+/i);
    if (advertiserMatch) result.advertiserReference = clean(advertiserMatch[0], 120);
  }

  // --- Imovelweb ---
  if (providerId === 'imovelweb') {
    // Código do anúncio Imovelweb
    const imovelwebCodeMatch = html.match(/codigo[_\s]?imovel[:\s]*(\d+)/i);
    if (imovelwebCodeMatch) result.advertiserId = clean(imovelwebCodeMatch[1], 30);

    // Código do anunciante
    const advertiserMatch = html.match(/[Cc]ódigo[_\s]?[Aa]nunciante[:\s]*([^\n\r]+)/i);
    if (advertiserMatch) result.advertiserReference = clean(advertiserMatch[1], 120);

    // Idade do imóvel
    const ageMatch = html.match(/[Ii]dade[^.]*?(\d+)\s*anos/i);
    if (ageMatch) result.ageYears = ageMatch[1];

    // Condomínio
    const condoMatch = html.match(/[Cc]ondom[ıi]nio[^.]*?[Rr]\s?\$?\s?(\d[\d.,]*)/i);
    if (condoMatch) result.condominiumFee = condoMatch[1];

    // IPTU
    const iptuMatch = html.match(/[Ii]ptu[^.]*?[Rr]\s?\$?\s?(\d[\d.,]*)/i);
    if (iptuMatch) {
      result.propertyTax = iptuMatch[1];
      const periodMatch = html.match(/[Ii]ptu[^.]*?(?:mês|anual|bimestral|quarterly)/i);
      if (periodMatch) result.propertyTaxPeriod = clean(periodMatch[0], 30);
    }

    // Data de publicação relativa do HTML
    const relDateMatch = html.match(/[Hh]á\s+(\d+)\s*dia[s]?/i);
    if (relDateMatch && !result.publishedAtOriginal) {
      result.publishedAtOriginal = `há ${relMatch[1]} dias`;
    }
  }

  // --- Chaves na Mão ---
  if (providerId === 'chavesnamao') {
    // CEP/Postal code
    const cepMatch = html.match(/[Cc]EP[:\s]*(\d{5}-?\d{3})/i);
    if (cepMatch) result.postalCode = cepMatch[1];

    // datePosted e dateModified do JSON-LD
    if (candidate.datePosted) result.publishedAtOriginal = clean(candidate.datePosted, 40);
    if (candidate.dateModified && !result.publishedAtOriginal) result.publishedAtOriginal = clean(candidate.dateModified, 40);

    // Vagas do HTML
    const vagaMatch = html.match(/[Vv]aga[s]?[^.]*?(\d+)/i);
    if (vagaMatch) result.garageSpaces = vagaMatch[1];

    // Andar do imóvel
    const floorMatch = html.match(/[Andar|Piso][^.]*?[:]?\s*(\d+|Térreo)/i);
    if (floorMatch) result.floor = clean(floorMatch[1], 40);

    // Mobiliado
    const furnishedMatch = html.match(/[Mm]obili[áa]do/i);
    if (furnishedMatch) {
      const contextMatch = html.match(/[Mm]obili[áa]do[^.]*?(?:sim|não|yes|no)/i);
      result.furnished = contextMatch && contextMatch[0].toLowerCase().includes('não')
        ? false
        : contextMatch && contextMatch[0].toLowerCase().includes('sim')
        ? true
        : undefined;
    }

    // Condomínio
    const condoMatch = html.match(/[Cc]ondom[ıi]nio[^.]*?[Rr]\s?\$?\s?(\d[\d.,]*)/i);
    if (condoMatch) result.condominiumFee = condoMatch[1];

    // IPTU com periodicidade
    const iptuMatch = html.match(/[Ii]ptu[^.]*?[Rr]\s?\$?\s?(\d[\d.,]*)/i);
    if (iptuMatch) {
      result.propertyTax = iptuMatch[1];
      const periodMatch = html.match(/[Ii]ptu[^.]*?(?:mês|anual|bimestral)/i);
      if (periodMatch) result.propertyTaxPeriod = clean(periodMatch[0], 30);
    }

    // Referência do anunciante (nome da imobiliária)
    const agentMatch = html.match(/[Aa]gência[^:]*?[:]?\s*([^\n\r]+)/i);
    if (agentMatch) result.advertiserReference = clean(agentMatch[1], 120);

    // offeredBy do JSON-LD
    if (candidate.offeredBy) result.advertiserId = clean(candidate.offeredBy, 120);
  }

  return result as {
    postalCode?: string;
    condominiumFee?: string;
    propertyTax?: string;
    propertyTaxPeriod?: string;
    ageYears?: string;
    publishedAtOriginal?: string;
    garageSpaces?: string;
    floor?: string;
    furnished?: string;
    advertiserReference?: string;
    advertiserId?: string;
  };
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
