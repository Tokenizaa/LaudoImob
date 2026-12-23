import { chromium } from 'playwright';
import fs from 'fs';

async function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }
function ct(s) { return (s || '').replace(/\s+/g, ' ').trim(); }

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

// (portal, host, city, uf) - cidades que sabemos que respondem 200 na busca
const PLAN = [
  { name: 'QuintoAndar', host: 'quintoandar.com.br', city: 'São Paulo', uf: 'SP', region: 'Sudeste', t: 'venda' },
  { name: 'QuintoAndar', host: 'quintoandar.com.br', city: 'Salvador', uf: 'BA', region: 'Nordeste', t: 'venda' },
  { name: 'QuintoAndar', host: 'quintoandar.com.br', city: 'Curitiba', uf: 'PR', region: 'Sul', t: 'venda' },
  { name: 'Chaves na Mão', host: 'chavesnamao.com.br', city: 'Salvador', uf: 'BA', region: 'Nordeste', t: 'venda' },
  { name: 'Chaves na Mão', host: 'chavesnamao.com.br', city: 'Curitiba', uf: 'PR', region: 'Sul', t: 'venda' },
  { name: 'Chaves na Mão', host: 'chavesnamao.com.br', city: 'São Paulo', uf: 'SP', region: 'Sudeste', t: 'venda' },
  { name: 'Imovelweb', host: 'imovelweb.com.br', city: 'São Paulo', uf: 'SP', region: 'Sudeste', t: 'venda' },
];

async function allLinks(page) {
  return page.evaluate(() => Array.from(document.querySelectorAll('a[href]')).map((a) => ({
    href: a.href, text: (a.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 160),
  })));
}

function isIndividual(href) {
  const h = href.toLowerCase();
  return h.startsWith('http') && /\d{5,}/.test(h);
}

async function extractImages(page) {
  return page.evaluate(() => {
    const imgs = [];
    const seen = new Set();
    const add = (src, alt, w, h, cls, kind) => {
      if (!src || !src.startsWith('http') || seen.has(src)) return;
      seen.add(src);
      imgs.push({ src, alt: alt || '', w: w || 0, h: h || 0, cls: cls || '', kind });
    };
    document.querySelectorAll('img').forEach((img) => {
      const src = img.src || img.getAttribute('src') || '';
      const ds = img.getAttribute('data-src') || img.getAttribute('data-original') || '';
      const srcset = img.getAttribute('srcset') || '';
      const alt = img.getAttribute('alt') || '';
      const w = img.naturalWidth || 0;
      const h = img.naturalHeight || 0;
      const cls = img.getAttribute('class') || '';
      if (src) add(src, alt, w, h, cls, 'src');
      if (ds) add(ds, alt, w, h, cls, 'data-src');
    });
    document.querySelectorAll('source[srcset]').forEach((s) => {
      const srcset = s.getAttribute('srcset') || '';
      const m = srcset.match(/https?:\/\/[^\s,]+/);
      if (m) add(m[0], '', 0, 0, '', 'source-srcset');
    });
    document.querySelectorAll('a[href]').forEach((a) => {
      const h = a.href;
      if (/\.(jpg|jpeg|png|webp)(\?|$)/i.test(h)) add(h, '', 0, 0, '', 'link');
    });
    return imgs;
  });
}

async function extractListing(page) {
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
  const images = await extractImages(page);
  return { url, title, bodyLen: body.length, bodyPreview: body.slice(0, 1500), jsonLd, og, imageCount: images.length, images };
}

async function run() {
  const browser = await chromium.launch({ headless: true, args: ['--no-sandbox', '--disable-setuid-sandbox'] });
  const out = { portals: [], generatedAt: new Date().toISOString() };
  for (const pl of PLAN) {
    const prec = { name: pl.name, host: pl.host, city: pl.city, uf: pl.uf, region: pl.region, transacao: pl.t, search: null, listing: null, errors: [] };
    out.portals.push(prec);
    const context = await browser.newContext({
      userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
      viewport: { width: 1366, height: 768 }, locale: 'pt-BR', timezoneId: 'America/Sao_Paulo',
    });
    const page = await context.newPage();
    try {
      const surl = searchUrl(pl.host, pl.t, pl.city, pl.uf);
      const res = await page.goto(surl, { waitUntil: 'domcontentloaded', timeout: 60000 });
      await sleep(2000);
      const links = await allLinks(page);
      const individual = links.filter((l) => isIndividual(l.href));
      const seen = new Set(); const uniq = [];
      for (const l of individual) { if (!seen.has(l.href)) { seen.add(l.href); uniq.push(l); } }
      prec.search = { url: surl, status: res ? res.status() : null, title: await page.title().catch(() => ''), individualFound: uniq.length, sample: uniq.slice(0, 3) };
      if (uniq.length > 0) {
        try {
          await page.goto(uniq[0].href, { waitUntil: 'domcontentloaded', timeout: 60000 });
          await sleep(2500);
          prec.listing = await extractListing(page);
        } catch (e) { prec.listing = { error: e.message }; }
      }
    } catch (e) {
      prec.errors.push(e.message);
    }
    await context.close().catch(() => { });
  }
  await browser.close();
  fs.writeFileSync('scripts/explore_final.json', JSON.stringify(out, null, 1));
  console.log('===== salvo scripts/explore_final.json =====');
  for (const pr of out.portals) {
    console.log('\n###', pr.name, '|', pr.city, '/', pr.uf, '|', pr.region, '|', pr.transacao);
    console.log('  search:', pr.search ? (pr.search.status ? pr.search.status : pr.search.error || '?') : '-', '| individualFound:', pr.search ? pr.search.individualFound : '-');
    if (pr.search && pr.search.sample.length) {
      for (const s of pr.search.sample) console.log('    *', s.href, '|', s.text.slice(0, 90));
    }
    if (pr.listing) {
      if (pr.listing.error) { console.log('  listing ERRO:', pr.listing.error); }
      else {
        console.log('  listing OK:', pr.listing.url);
        console.log('    title:', pr.listing.title);
        console.log('    bodyLen:', pr.listing.bodyLen, '| images:', pr.listing.imageCount, '| jsonLd:', pr.listing.jsonLd.length, '| og keys:', Object.keys(pr.listing.og).join(', '));
        console.log('    preview:', pr.listing.bodyPreview.slice(0, 400));
        // main og:image
        if (pr.listing.og['og:image']) console.log('    og:image:', pr.listing.og['og:image']);
        // first few images
        for (const im of (pr.listing.images || []).slice(0, 6)) {
          console.log('    img[' + im.kind + ']', im.w + 'x' + im.h, im.src, '| alt:', im.alt.slice(0, 60));
        }
      }
    }
    if (pr.errors.length) console.log('  ERROS:', pr.errors);
  }
}

run();
