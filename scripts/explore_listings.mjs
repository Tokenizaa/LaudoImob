import { chromium } from 'playwright';
import fs from 'fs';

async function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }
function ct(s) { return (s || '').replace(/\s+/g, ' ').trim(); }

const TESTS = [
  { city: 'São Paulo', uf: 'SP', region: 'Sudeste' },
  { city: 'Salvador', uf: 'BA', region: 'Nordeste' },
  { city: 'Belém', uf: 'PA', region: 'Norte' },
  { city: 'Curitiba', uf: 'PR', region: 'Sul' },
];

function searchUrl(host, t, city, uf) {
  const c = city.toLowerCase().replace(/ /g, '-');
  const u = uf.toLowerCase();
  const ufName = { sp: 'sp', rj: 'rio-de-janeiro', mg: 'minas-gerais', ba: 'bahia', pa: 'para', df: 'distrito-federal', pr: 'parana', rs: 'rio-grande-do-sul' }[u] || u;
  if (host === 'zapimoveis.com.br') return `https://www.zapimoveis.com.br/${t}/apartamentos/${u}+${c}/`;
  if (host === 'quintoandar.com.br') return `https://www.quintoandar.com.br/${t === 'venda' ? 'comprar' : 'alugar'}/imovel/${c}-${u}-brasil/apartamento`;
  if (host === 'chavesnamao.com.br') return `https://www.chavesnamao.com.br/apartamentos-a-${t}/${u}-${c}/`;
  if (host === 'vivareal.com.br') return `https://www.vivareal.com.br/${t}/${ufName}/${c}/apartamento_residencial/`;
  if (host === 'imovelweb.com.br') return `https://www.imovelweb.com.br/apartamentos-${t}-${c}-${u}.html`;
  return null;
}

async function allLinks(page) {
  return page.evaluate(() => Array.from(document.querySelectorAll('a[href]')).map((a) => ({
    href: a.href, text: (a.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 140),
  })));
}

function looksLikeListing(href, text) {
  const h = href.toLowerCase();
  const t = text.toLowerCase();
  if (/(login|cadastro|anuncie|minha conta|sair|privacidade|termos|simulador|precificador|blog|guias|guia-de)/i.test(h + t)) return false;
  const listingTokens = /(apartamento|casa|sobreado|cobertura|kitnet|imovel|sobrado|flat|loft)/i.test(t);
  const hasId = /\d{5,}/.test(h);
  return ((listingTokens || (hasId && h.split('/').filter(Boolean).length >= 4)) && h.startsWith('http'));
}

async function extractListingData(page) {
  const url = page.url();
  const title = await page.title().catch(() => '');
  const body = await page.locator('body').innerText().catch(() => '').then(ct);
  const jsonLd = await page.evaluate(() => {
    const out = [];
    document.querySelectorAll('script[type="application/ld+json"]').forEach((s) => {
      try { out.push(JSON.parse(s.innerText)); } catch (err) { out.push({ _raw: s.innerText.slice(0, 300) }); }
    });
    return out;
  });
  const og = await page.evaluate(() => {
    const out = {};
    document.querySelectorAll('meta[property]').forEach((m) => { out[m.getAttribute('property')] = m.getAttribute('content'); });
    return out;
  });
  const imgs = await page.evaluate(() => {
    return Array.from(document.querySelectorAll('img')).map((img) => ({
      src: img.src, alt: img.getAttribute('alt') || '', w: img.naturalWidth, h: img.naturalHeight, cls: img.getAttribute('class') || '',
    })).filter((i) => i.src && i.src.startsWith('http') && !i.src.includes('logo') && !i.src.includes('icon'));
  });
  return { url, title, bodyLen: body.length, bodyPreview: body.slice(0, 800), jsonLd, og, imageCount: imgs.length, images: imgs };
}

async function run() {
  const browser = await chromium.launch({ headless: true, args: ['--no-sandbox', '--disable-setuid-sandbox'] });
  const out = { portals: [], generatedAt: new Date().toISOString() };
  const PORTALS = [
    { name: 'ZAP Imóveis', host: 'zapimoveis.com.br' },
    { name: 'QuintoAndar', host: 'quintoandar.com.br' },
    { name: 'Chaves na Mão', host: 'chavesnamao.com.br' },
    { name: 'Viva Real', host: 'vivareal.com.br' },
    { name: 'Imovelweb', host: 'imovelweb.com.br' },
  ];
  const cities = TESTS;
  for (const p of PORTALS) {
    const preport = { name: p.name, host: p.host, cities: [], errors: [] };
    out.portals.push(preport);
    const context = await browser.newContext({
      userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
      viewport: { width: 1366, height: 768 }, locale: 'pt-BR', timezoneId: 'America/Sao_Paulo',
    });
    const page = await context.newPage();
    page.on('pageerror', (e) => preport.errors.push('pageerror(' + p.host + '): ' + e.message));
    for (const c of cities) {
      const cres = { city: c.city, uf: c.uf, region: c.region, search: null, listing: null };
      preport.cities.push(cres);
      const url = searchUrl(p.host, 'venda', c.city, c.uf);
      if (!url) { cres.search = { error: 'sem pattern de URL' }; continue; }
      try {
        const res = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
        await sleep(1500);
        const title = await page.title().catch(() => '');
        const body = await page.locator('body').innerText().catch(() => '').then(ct);
        const links = await allLinks(page);
        const listingLinks = links.filter((l) => looksLikeListing(l.href, l.text));
        const seen = new Set(); const uniq = [];
        for (const l of listingLinks) { if (!seen.has(l.href)) { seen.add(l.href); uniq.push(l); } }
        cres.search = { url, status: res ? res.status() : null, title, bodyLen: body.length, listingCount: uniq.length, samples: uniq.slice(0, 6) };
        if (uniq.length > 0) {
          try {
            await page.goto(uniq[0].href, { waitUntil: 'domcontentloaded', timeout: 60000 });
            await sleep(2000);
            cres.listing = await extractListingData(page);
          } catch (e) { cres.listing = { error: e.message }; }
        }
      } catch (e) {
        cres.search = { url, error: e.message };
      }
    }
    await context.close().catch(() => { });
  }
  await browser.close();
  fs.writeFileSync('scripts/explore_listings.json', JSON.stringify(out, null, 1));
  console.log('===== salvo scripts/explore_listings.json =====');
  for (const pr of out.portals) {
    console.log('\n###', pr.name);
    for (const c of pr.cities) {
      const s = c.search;
      const st = s ? (s.status ? s.status : s.error || '?') : '-';
      const lc = s ? 'listings:' + (s.listingCount ?? 0) : '';
      let lm = '-';
      if (c.listing) {
        if (c.listing.error) lm = 'ERRO:' + c.listing.error;
        else lm = 'ok imgs:' + c.listing.imageCount + ' jsonLd:' + c.listing.jsonLd.length;
      }
      console.log(c.city, '/', c.uf, '|', c.region, '| search:', st, lc, '| listingPage:', lm);
    }
    if (pr.errors.length) { console.log('  ERROS:', pr.errors.slice(0, 3)); }
  }
}

run();
