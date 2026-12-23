import { chromium, type Browser } from 'playwright';
import type {
  MarketImage,
  MarketProviderExecutionResult,
  MarketSearchCriteria,
} from '../types/domain.ts';
import { normalizeText, type RawMarketListing } from '../engine/marketResearchEngine.ts';

/* ============================================================================
   CONFIGURAÇÃO GERAL DOS COLETORES DE PORTAL
   Cada conector é independente: seletores, regras de extração e tratamento de
   erro isolados por portal. Nenhum depende de estrutura HTML comum.
   ========================================================================== */

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';
const NAV_TIMEOUT = 60_000;
const SETTLE_MS = 2000;
const MAX_LISTINGS_PER_PORTAL = 8;
const MAX_IMAGES_PER_LISTING = 40;

interface PortalCity {
  city: string;
  state: string;
}

interface PortalCollectResult {
  listings: RawMarketListing[];
  result: MarketProviderExecutionResult;
}

function nowIso(): string {
  return new Date().toISOString();
}

function parseBrNumber(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) return value > 0 ? value : undefined;
  if (typeof value !== 'string') return undefined;
  let s = value.replace(/[^\d,.-]/g, '').trim();
  if (!s) return undefined;
  if (s.includes(',') && s.includes('.')) {
    s = s.lastIndexOf(',') > s.lastIndexOf('.') ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
  } else if (s.includes(',')) {
    s = s.replace(',', '.');
  }
  const n = Number(s);
  return Number.isFinite(n) && n > 0 ? n : undefined;
}

function clean(s: unknown): string {
  return typeof s === 'string' ? s.replace(/\s+/g, ' ').trim() : '';
}

function extractIdFromUrl(url: string): string | undefined {
  const m = url.match(/(\d{5,})/);
  return m ? m[1] : undefined;
}

function imagePositionRank(src: string): number {
  const lower = src.toLowerCase();
  if (/(primary|main|capa|lead|destaque|foto.?1|image0?1)/i.test(lower)) return 0;
  return 1;
}

/* ============================================================================
   NAVEGADOR COMPARTILHADO
   ========================================================================== */

async function launchBrowser(): Promise<Browser> {
  return chromium.launch({ headless: true, args: ['--no-sandbox', '--disable-setuid-sandbox'] });
}

async function newPage(browser: Browser) {
  const context = await browser.newContext({
    userAgent: UA,
    viewport: { width: 1366, height: 768 },
    locale: 'pt-BR',
    timezoneId: 'America/Sao_Paulo',
  });
  const page = await context.newPage();
  return { context, page };
}

async function gotoSafe(page: any, url: string): Promise<{ ok: boolean; status?: number; error?: string }> {
  try {
    const res = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: NAV_TIMEOUT });
    await page.waitForTimeout(SETTLE_MS);
    return { ok: true, status: res ? res.status() : undefined };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}

/* ============================================================================
   UTILITÁRIOS DE EXTRAÇÃO PURA (testáveis sem browser)
   ========================================================================== */

/** Extrai objetos JSON-LD de um HTML (string). */
export function extractJsonLd(html: string): any[] {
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
        if (node.about) walk(node.about);
        if (node.offers) walk(node.offers);
      };
      walk(value);
    } catch { /* malformed structured metadata */ }
  }
  return out;
}

/** Extrai meta tags Open Graph de um HTML. */
export function extractOg(html: string): Record<string, string> {
  const out: Record<string, string> = {};
  const matches = html.matchAll(/<meta[^>]+property=["'](og:[a-z:]+)["'][^>]+content=["']([^"']*)["']/gi);
  for (const m of matches) out[m[1]] = m[2];
  return out;
}

/** Extrai URLs de imagem de um HTML (src, data-src, srcset, links). */
export function extractImageUrls(html: string): string[] {
  const urls: string[] = [];
  const seen = new Set<string>();
  const add = (u?: string) => {
    if (!u || !u.startsWith('http')) return;
    if (seen.has(u)) return;
    seen.add(u);
    urls.push(u);
  };
  // src e data-src
  for (const m of html.matchAll(/<img[^>]+(?:src|data-src|data-original)=["']([^"']+)["']/gi)) add(m[1]);
  // srcset
  for (const m of html.matchAll(/srcset=["']([^"']*)["']/gi)) {
    for (const part of m[1].split(',')) {
      const u = part.trim().split(/\s+/)[0];
      add(u);
    }
  }
  // links diretos para imagem
  for (const m of html.matchAll(/<a[^>]+href=["']([^"']+\.(?:jpg|jpeg|png|webp))["']/gi)) add(m[1]);
  return urls;
}

/* ============================================================================
   COLETOR: QUINTOANDAR
   ========================================================================== */

function quintoAndarSearchUrl(city: string, uf: string, transacao: 'venda' | 'aluguel'): string {
  const c = city.toLowerCase().replace(/ /g, '-');
  const u = uf.toLowerCase();
  const action = transacao === 'venda' ? 'comprar' : 'alugar';
  return `https://www.quintoandar.com.br/${action}/imovel/${c}-${u}-brasil/apartamento`;
}

async function collectQuintoAndar(
  browser: Browser,
  cities: PortalCity[],
  transacao: 'venda' | 'aluguel',
): Promise<PortalCollectResult> {
  const listings: RawMarketListing[] = [];
  const started = Date.now();
  let inspectedCities = 0;
  let errors: string[] = [];

  for (const city of cities) {
    if (listings.length >= MAX_LISTINGS_PER_PORTAL) break;
    inspectedCities++;
    const { context, page } = await newPage(browser);
    try {
      const url = quintoAndarSearchUrl(city.city, city.state, transacao);
      const g = await gotoSafe(page, url);
      if (!g.ok) { errors.push(`${city.city}/${city.state}: ${g.error}`); continue; }
      if (g.status && g.status >= 400) { errors.push(`${city.city}/${city.state}: HTTP ${g.status}`); continue; }

      const individual = await page.evaluate(() => {
        const links = Array.from(document.querySelectorAll('a[href]')) as HTMLAnchorElement[];
        return links
          .map((a) => ({ href: a.href, text: (a.innerText || '').replace(/\s+/g, ' ').trim() }))
          .filter((l) =>
            l.href.startsWith('http') &&
            /\/((imovel|classificado)\/\d{5,})/.test(l.href) &&
            !/(login|cadastro|anuncie|minha conta|privacidade|termos|simulador|precificador|blog)/i.test(l.href + l.text)
          );
      });
      const seen = new Set<string>();
      for (const l of individual) {
        if (listings.length >= MAX_LISTINGS_PER_PORTAL) break;
        if (seen.has(l.href)) continue;
        seen.add(l.href);
        try {
          await page.goto(l.href, { waitUntil: 'domcontentloaded', timeout: NAV_TIMEOUT });
          await page.waitForTimeout(SETTLE_MS);
          const listing = await extractQuintoAndarListing(page, l.href, city, transacao);
          if (listing) listings.push(listing);
        } catch (e) {
          errors.push(`anúncio ${l.href}: ${e instanceof Error ? e.message : String(e)}`);
        }
      }
    } catch (e) {
      errors.push(`${city.city}/${city.state}: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      await context.close().catch(() => { });
    }
  }

  const result: MarketProviderExecutionResult = {
    providerId: 'quintoandar',
    name: 'QuintoAndar',
    kind: 'dados_abertos_publicos',
    dataNature: 'anuncio',
    status: listings.length ? 'sucesso' : errors.length ? 'erro' : 'vazio',
    returnedCount: listings.length,
    message: `${inspectedCities} cidade(s) consultada(s), ${listings.length} anúncio(s) individual(is) coletado(s). ${errors.length ? errors.join('; ') : ''}`.slice(0, 700),
    elapsedMs: Date.now() - started,
  };
  return { listings, result };
}

async function extractQuintoAndarListing(page: any, url: string, city: PortalCity, transacao: 'venda' | 'aluguel'): Promise<RawMarketListing | null> {
  const title = await page.title().catch(() => '');
  const html = await page.content().catch(() => '');
  const jsonLd = extractJsonLd(html);
  const og = extractOg(html);

  const realEstate = jsonLd.find((o: any) => o['@type'] === 'RealEstateListing') || {};
  const about = realEstate.about || {};
  const offers = realEstate.offers || {};

  const price = parseBrNumber(offers.price ?? offers.lowPrice ?? og['og:price:amount']);
  const area = parseBrNumber(about.floorSize?.value ?? about.floorSize);
  const bedrooms = typeof about.numberOfRooms === 'number' ? about.numberOfRooms : parseBrNumber(about.numberOfRooms);
  const bathrooms = typeof about.numberOfFullBathrooms === 'number' ? about.numberOfFullBathrooms : parseBrNumber(about.numberOfFullBathrooms);
  const addressObj = about.address || {};
  const street = clean(addressObj.streetAddress);
  const locality = clean(addressObj.addressLocality) || city.city;
  const region = clean(addressObj.addressRegion) || city.state;
  const geo = about.geo || {};
  const latitude = typeof geo.latitude === 'number' ? geo.latitude : parseBrNumber(geo.latitude);
  const longitude = typeof geo.longitude === 'number' ? geo.longitude : parseBrNumber(geo.longitude);

  if (!price || !area) return null;

  const jsonLdImages: string[] = Array.isArray(realEstate.image) ? realEstate.image : realEstate.image ? [realEstate.image] : [];
  const ogImage = og['og:image'] ? [og['og:image']] : [];
  const domImages = extractImageUrls(html);
  const allImages = [...jsonLdImages, ...ogImage, ...domImages];
  const images: MarketImage[] = [];
  const seenImg = new Set<string>();
  let position = 0;
  for (const src of allImages) {
    if (images.length >= MAX_IMAGES_PER_LISTING) break;
    if (seenImg.has(src)) continue;
    seenImg.add(src);
    images.push({
      url: src,
      highResUrl: src,
      position: position++,
      isMain: position === 0,
      portal: 'quintoandar',
      listingUrl: url,
      collectedAtIso: nowIso(),
      width: undefined,
      height: undefined,
      alt: undefined,
      caption: undefined,
    });
  }

  return {
    providerId: 'quintoandar',
    sourceName: 'QuintoAndar',
    externalId: extractIdFromUrl(url),
    listingUrl: url,
    title: clean(title) || clean(realEstate.name) || `Imóvel à ${transacao} — ${locality}/${region}`,
    description: clean(realEstate.description ?? og['og:description']),
    propertyCategory: 'urbano',
    propertyType: 'Apartamento',
    transactionType: 'oferta',
    dataNature: 'anuncio',
    usageTerms: 'Dados públicos exibidos na página do anúncio (QuintoAndar); consultar termos e atribuir a fonte.',
    confidenceLevel: 'media',
    limitations: 'Preço anunciado, não preço efetivamente negociado. Extraído de metadados estruturados (JSON-LD) da página.',
    totalPrice: price,
    area,
    address: street || undefined,
    neighborhood: undefined,
    city: locality,
    state: region,
    latitude,
    longitude,
    bedrooms,
    bathrooms,
    parkingSpaces: undefined,
    standard: undefined,
    conservation: undefined,
    publishedAt: undefined,
    images,
  };
}

/* ============================================================================
   COLETOR: CHAVES NA MÃO
   ========================================================================== */

function chavesSearchUrl(city: string, uf: string, transacao: 'venda' | 'aluguel'): string {
  const c = city.toLowerCase().replace(/ /g, '-');
  const u = uf.toLowerCase();
  const action = transacao === 'venda' ? 'a-venda' : 'para-alugar';
  return `https://www.chavesnamao.com.br/apartamentos-${action}/${u}-${c}/`;
}

async function collectChavesNaMao(
  browser: Browser,
  cities: PortalCity[],
  transacao: 'venda' | 'aluguel',
): Promise<PortalCollectResult> {
  const listings: RawMarketListing[] = [];
  const started = Date.now();
  let inspectedCities = 0;
  let errors: string[] = [];

  for (const city of cities) {
    if (listings.length >= MAX_LISTINGS_PER_PORTAL) break;
    inspectedCities++;
    const { context, page } = await newPage(browser);
    try {
      const url = chavesSearchUrl(city.city, city.state, transacao);
      const g = await gotoSafe(page, url);
      if (!g.ok) { errors.push(`${city.city}/${city.state}: ${g.error}`); continue; }
      if (g.status && g.status >= 400) { errors.push(`${city.city}/${city.state}: HTTP ${g.status}`); continue; }

      const individual = await page.evaluate(() => {
        const links = Array.from(document.querySelectorAll('a[href]')) as HTMLAnchorElement[];
        return links
          .map((a) => ({ href: a.href, text: (a.innerText || '').replace(/\s+/g, ' ').trim() }))
          .filter((l) =>
            l.href.startsWith('http') &&
            /\/id-\d+\//.test(l.href) &&
            !/(login|cadastro|anuncie|minha conta|privacidade|termos|simulador|precificador|blog|app-store|google-play|play.google|itunes.apple)/i.test(l.href + l.text)
          );
      });
      const seen = new Set<string>();
      for (const l of individual) {
        if (listings.length >= MAX_LISTINGS_PER_PORTAL) break;
        if (seen.has(l.href)) continue;
        seen.add(l.href);
        try {
          await page.goto(l.href, { waitUntil: 'domcontentloaded', timeout: NAV_TIMEOUT });
          await page.waitForTimeout(SETTLE_MS);
          const listing = await extractChavesListing(page, l.href, city, transacao);
          if (listing) listings.push(listing);
        } catch (e) {
          errors.push(`anúncio ${l.href}: ${e instanceof Error ? e.message : String(e)}`);
        }
      }
    } catch (e) {
      errors.push(`${city.city}/${city.state}: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      await context.close().catch(() => { });
    }
  }

  const result: MarketProviderExecutionResult = {
    providerId: 'chavesnamao',
    name: 'Chaves na Mão',
    kind: 'dados_abertos_publicos',
    dataNature: 'anuncio',
    status: listings.length ? 'sucesso' : errors.length ? 'erro' : 'vazio',
    returnedCount: listings.length,
    message: `${inspectedCities} cidade(s) consultada(s), ${listings.length} anúncio(s) individual(is) coletado(s). ${errors.length ? errors.join('; ') : ''}`.slice(0, 700),
    elapsedMs: Date.now() - started,
  };
  return { listings, result };
}

async function extractChavesListing(page: any, url: string, city: PortalCity, transacao: 'venda' | 'aluguel'): Promise<RawMarketListing | null> {
  const title = await page.title().catch(() => '');
  const html = await page.content().catch(() => '');
  const jsonLd = extractJsonLd(html);
  const og = extractOg(html);

  const webPage = jsonLd.find((o: any) => o['@type'] === 'WebPage') || {};
  const datePublished = webPage.datePublished || webPage.dateModified;
  const price = parseBrNumber(og['og:description']) ?? extractPriceFromBody(html);
  const area = extractAreaFromBody(html);

  const bodyText = await page.locator('body').innerText().catch(() => '').then(clean);
  const externalId = extractIdFromUrl(url);

  if (!price || !area) return null;

  const ogImage = og['og:image'] ? [og['og:image']] : [];
  const domImages = extractImageUrls(html).filter((u) => /imn\/|imoveis\//.test(u) || u.includes('chavesnamao'));
  const allImages = [...ogImage, ...domImages];
  const images: MarketImage[] = [];
  const seenImg = new Set<string>();
  let position = 0;
  for (const src of allImages) {
    if (images.length >= MAX_IMAGES_PER_LISTING) break;
    if (seenImg.has(src)) continue;
    seenImg.add(src);
    images.push({
      url: src,
      highResUrl: src.replace(/\/\d{3,4}x\d{3,4}\//, '/1200x0630/'),
      thumbnailUrl: src,
      position: position++,
      isMain: position === 0,
      portal: 'chavesnamao',
      listingUrl: url,
      collectedAtIso: nowIso(),
      alt: undefined,
      caption: undefined,
    });
  }

  return {
    providerId: 'chavesnamao',
    sourceName: 'Chaves na Mão',
    externalId,
    listingUrl: url,
    title: clean(title) || clean(webPage.name) || `Imóvel à ${transacao} — ${city.city}/${city.state}`,
    description: clean(webPage.description ?? og['og:description']),
    propertyCategory: 'urbano',
    propertyType: 'Apartamento',
    transactionType: 'oferta',
    dataNature: 'anuncio',
    usageTerms: 'Dados públicos exibidos na página do anúncio (Chaves na Mão); consultar termos e atribuir a fonte.',
    confidenceLevel: 'media',
    limitations: 'Preço anunciado, não preço efetivamente negociado. Endereço pode ser aproximado ("Localização aproximada").',
    totalPrice: price,
    area,
    address: extractAddressFromBody(bodyText),
    neighborhood: extractNeighborhoodFromBody(bodyText),
    city: city.city,
    state: city.state,
    latitude: undefined,
    longitude: undefined,
    bedrooms: extractBedroomsFromBody(bodyText),
    bathrooms: extractBathroomsFromBody(bodyText),
    parkingSpaces: extractParkingFromBody(bodyText),
    standard: undefined,
    conservation: undefined,
    publishedAt: datePublished,
    images,
  };
}

/* ============================================================================
   COLETOR: IMOVELWEB
   (busca acessível; páginas individuais bloqueadas por Cloudflare)
   ========================================================================== */

function imovelwebSearchUrl(city: string, uf: string, transacao: 'venda' | 'aluguel'): string {
  const c = city.toLowerCase().replace(/ /g, '-');
  const u = uf.toLowerCase();
  const action = transacao === 'venda' ? 'venda' : 'aluguel';
  return `https://www.imovelweb.com.br/apartamentos-${action}-${c}-${u}.html`;
}

async function collectImovelweb(
  browser: Browser,
  cities: PortalCity[],
  transacao: 'venda' | 'aluguel',
): Promise<PortalCollectResult> {
  const listings: RawMarketListing[] = [];
  const started = Date.now();
  let inspectedCities = 0;
  let errors: string[] = [];
  let cloudflare = false;

  for (const city of cities) {
    if (listings.length >= MAX_LISTINGS_PER_PORTAL) break;
    inspectedCities++;
    const { context, page } = await newPage(browser);
    try {
      const url = imovelwebSearchUrl(city.city, city.state, transacao);
      const g = await gotoSafe(page, url);
      if (!g.ok) { errors.push(`${city.city}/${city.state}: ${g.error}`); continue; }
      if (g.status && g.status >= 400) {
        if (/cloudflare|segurança|verificação/i.test(await page.title().catch(() => ''))) cloudflare = true;
        errors.push(`${city.city}/${city.state}: HTTP ${g.status}`);
        continue;
      }
      const pageListings = await extractImovelwebFromSearch(page, url, city, transacao);
      listings.push(...pageListings);
    } catch (e) {
      errors.push(`${city.city}/${city.state}: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      await context.close().catch(() => { });
    }
  }

  const result: MarketProviderExecutionResult = {
    providerId: 'imovelweb',
    name: 'Imovelweb',
    kind: 'dados_abertos_publicos',
    dataNature: 'anuncio',
    status: listings.length ? 'sucesso' : errors.length ? 'erro' : 'vazio',
    returnedCount: listings.length,
    message: `${inspectedCities} cidade(s) consultada(s), ${listings.length} anúncio(s) coletado(s) na página de busca. Páginas individuais bloqueadas por Cloudflare. ${errors.length ? errors.join('; ') : ''}`.slice(0, 700),
    elapsedMs: Date.now() - started,
  };
  if (cloudflare) (result as any).limitations = 'Anúncios individuais bloqueados por Cloudflare (verificação de bot). Apenas a listagem de busca está acessível.';
  return { listings, result };
}

async function extractImovelwebFromSearch(page: any, url: string, city: PortalCity, transacao: 'venda' | 'aluguel'): Promise<RawMarketListing[]> {
  const listings: RawMarketListing[] = [];
  const cards = await page.evaluate(() => {
    const items = Array.from(document.querySelectorAll('a[href]')) as HTMLAnchorElement[];
      return items
      .map((a) => ({ href: a.href, text: (a.innerText || '').replace(/\s+/g, ' ').trim() }))
      .filter((l) =>
        l.href.startsWith('http') && /\/propriedades\/.+-\d{7,}\.html/.test(l.href)
      );
  });
  const seen = new Set<string>();
  for (const c of cards) {
    if (listings.length >= MAX_LISTINGS_PER_PORTAL) break;
    if (seen.has(c.href)) continue;
    seen.add(c.href);
    const text = c.text;
    const priceNum = parseBrNumber(text);
    const areaM = text.match(/(\d{2,4})\s*m²?/i);
    const bedsM = text.match(/(\d)\s*(quarto|dormit[oó]rio)/i);
    const bathsM = text.match(/(\d)\s*banheiro/i);
    const parksM = text.match(/(\d)\s*vaga/i);
    const areaNum = areaM ? parseBrNumber(areaM[1]) : undefined;
    if (!priceNum || !areaNum) continue;
    listings.push({
      providerId: 'imovelweb',
      sourceName: 'Imovelweb',
      externalId: extractIdFromUrl(c.href),
      listingUrl: c.href,
      title: clean(text).slice(0, 220) || `Apartamento à ${transacao} — ${city.city}/${city.state}`,
      description: undefined,
      propertyCategory: 'urbano',
      propertyType: 'Apartamento',
      transactionType: 'oferta',
      dataNature: 'anuncio',
      usageTerms: 'Dados da listagem de busca pública (Imovelweb); consultar termos da fonte.',
      confidenceLevel: 'baixa',
      limitations: 'Campos extraídos da listagem de busca (não da página individual). Página individual bloqueada por Cloudflare.',
      totalPrice: priceNum,
      area: areaNum,
      address: undefined,
      neighborhood: undefined,
      city: city.city,
      state: city.state,
      latitude: undefined,
      longitude: undefined,
      bedrooms: bedsM ? Number(bedsM[1]) : undefined,
      bathrooms: bathsM ? Number(bathsM[1]) : undefined,
      parkingSpaces: parksM ? Number(parksM[1]) : undefined,
      standard: undefined,
      conservation: undefined,
      publishedAt: undefined,
      images: [],
    });
  }
  return listings;
}

/* ============================================================================
   COLETORES COM BLOQUEIO CONFIRMADO (ZAP e Viva Real) — registram limitação
   ========================================================================== */

async function collectBlockedPortal(
  providerId: string,
  name: string,
  cities: PortalCity[],
  transacao: 'venda' | 'aluguel',
  blockNote: string,
): Promise<PortalCollectResult> {
  const started = Date.now();
  const result: MarketProviderExecutionResult = {
    providerId,
    name,
    kind: 'dados_abertos_publicos',
    dataNature: 'anuncio',
    status: 'erro',
    returnedCount: 0,
    message: `${cities.length} cidade(s) planejada(s), 0 anúncio(s) coletado(s). ${blockNote}`,
    elapsedMs: Date.now() - started,
  };
  return { listings: [], result };
}

/* ============================================================================
   PONTO DE ENTRADA NACIONAL DOS PORTAIS
   ========================================================================== */

export async function collectNationalPortalListings(
  criteria: MarketSearchCriteria,
  options: { cities?: PortalCity[]; transacao?: 'venda' | 'aluguel' } = {},
): Promise<{
  listings: RawMarketListing[];
  providers: MarketProviderExecutionResult[];
}> {
  const transacao = options.transacao ?? 'venda';
  const cities = options.cities ?? [{ city: criteria.city, state: criteria.state }];
  const listings: RawMarketListing[] = [];
  const providers: MarketProviderExecutionResult[] = [];

  const browser = await launchBrowser();
  try {
    try {
      const r = await collectQuintoAndar(browser, cities, transacao);
      listings.push(...r.listings);
      providers.push(r.result);
    } catch (e) {
      providers.push(portalError('quintoandar', 'QuintoAndar', e));
    }
    try {
      const r = await collectChavesNaMao(browser, cities, transacao);
      listings.push(...r.listings);
      providers.push(r.result);
    } catch (e) {
      providers.push(portalError('chavesnamao', 'Chaves na Mão', e));
    }
    try {
      const r = await collectImovelweb(browser, cities, transacao);
      listings.push(...r.listings);
      providers.push(r.result);
    } catch (e) {
      providers.push(portalError('imovelweb', 'Imovelweb', e));
    }
    try {
      const r = await collectBlockedPortal('zapimoveis', 'ZAP Imóveis', cities, transacao,
        'Acesso bloqueado por Cloudflare (403 Attention Required) nas páginas de busca e anúncio. Sem autorização não há coleta.');
      providers.push(r.result);
    } catch (e) {
      providers.push(portalError('zapimoveis', 'ZAP Imóveis', e));
    }
    try {
      const r = await collectBlockedPortal('vivareal', 'Viva Real', cities, transacao,
        'Acesso bloqueado por Cloudflare (403/404) nas páginas de busca e anúncio. Sem autorização não há coleta.');
      providers.push(r.result);
    } catch (e) {
      providers.push(portalError('vivareal', 'Viva Real', e));
    }
  } finally {
    await browser.close().catch(() => { });
  }

  return { listings, providers };
}

function portalError(providerId: string, name: string, e: unknown): MarketProviderExecutionResult {
  return {
    providerId,
    name,
    kind: 'dados_abertos_publicos',
    dataNature: 'anuncio',
    status: 'erro',
    returnedCount: 0,
    message: `Falha na coleta: ${e instanceof Error ? e.message : String(e)}`,
    elapsedMs: 0,
  };
}

/* ============================================================================
   EXTRATORES DE CORPO (Chaves na Mão — texto da página)
   ========================================================================== */

function extractPriceFromBody(html: string): number | undefined {
  const m = html.match(/R\$\s*([\d.]+(?:[\d]{3})*(?:[\d]{1,2})?)/);
  return m ? parseBrNumber(m[1]) : undefined;
}

function extractAreaFromBody(html: string): number | undefined {
  const m = html.match(/(\d{2,4})\s*m²\s*(úteis|totais|privativos)?/i);
  return m ? parseBrNumber(m[1]) : undefined;
}

function extractAddressFromBody(text: string): string | undefined {
  const m = text.match(/(?:Rua|Avenida|Av\.|Alameda|Travessa|Estrada|Rodovia)\s+[^,]+/i);
  return m ? clean(m[0]) : undefined;
}

function extractNeighborhoodFromBody(text: string): string | undefined {
  const m = text.match(/bairro\s+([^,.]+)/i);
  return m ? clean(m[1]) : undefined;
}

function extractBedroomsFromBody(text: string): number | undefined {
  const m = text.match(/(\d)\s*(quarto|dormit[oó]rio)/i);
  return m ? Number(m[1]) : undefined;
}
function extractBathroomsFromBody(text: string): number | undefined {
  const m = text.match(/(\d)\s*banheiro/i);
  return m ? Number(m[1]) : undefined;
}
function extractParkingFromBody(text: string): number | undefined {
  const m = text.match(/(\d)\s*vaga/i);
  return m ? Number(m[1]) : undefined;
}
