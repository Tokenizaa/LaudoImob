import { chromium } from 'playwright';
import fs from 'fs';

const PORTALS = [
  { name: 'ZAP Imóveis', url: 'https://www.zapimoveis.com.br/', host: 'zapimoveis.com.br' },
  { name: 'QuintoAndar', url: 'https://www.quintoandar.com.br/', host: 'quintoandar.com.br' },
  { name: 'Chaves na Mão', url: 'https://www.chavesnamao.com.br/', host: 'chavesnamao.com.br' },
  { name: 'Viva Real', url: 'https://www.vivareal.com.br/', host: 'vivareal.com.br' },
  { name: 'Imovelweb', url: 'https://www.imovelweb.com.br/', host: 'imovelweb.com.br' },
];

const CANDIDATES = {
  'zapimoveis.com.br': [
    'https://www.zapimoveis.com.br/venda/apartamentos/sp-sao-paulo/',
    'https://www.zapimoveis.com.br/aluguel/apartamentos/sp-sao-paulo/',
  ],
  'vivareal.com.br': [
    'https://www.vivareal.com.br/venda/sp/sao-paulo/apartamento-residencial/',
    'https://www.vivareal.com.br/aluguel/sp/sao-paulo/apartamento-residencial/',
  ],
  'imovelweb.com.br': [
    'https://www.imovelweb.com.br/venda-apartamento-sao-paulo-sp.html',
    'https://www.imovelweb.com.br/aluguel-apartamento-sao-paulo-sp.html',
  ],
  'quintoandar.com.br': [
    'https://www.quintoandar.com.br/venda-imoveis/sao-paulo-sp',
    'https://www.quintoandar.com.br/aluguel-imoveis/sao-paulo-sp',
  ],
  'chavesnamao.com.br': [
    'https://www.chavesnamao.com.br/imovel/venda/apartamento/sao-paulo-sp',
    'https://www.chavesnamao.com.br/imovel/aluguel/apartamento/sao-paulo-sp',
  ],
};

async function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }
function cleanText(s) { return (s || '').replace(/\s+/g, ' ').trim(); }

async function explorePortal(browser, portal) {
  const report = { name: portal.name, url: portal.url, host: portal.host, homepage: null, sections: [], searchPages: [], listing: null, errors: [] };
  const context = await browser.newContext({
    userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
    viewport: { width: 1366, height: 768 }, locale: 'pt-BR', timezoneId: 'America/Sao_Paulo',
  });
  const page = await context.newPage();
  page.on('pageerror', e => report.errors.push(`pageerror: ${e.message}`));
  try {
    const res = await page.goto(portal.url, { waitUntil: 'domcontentloaded', timeout: 60000 });
    report.homepage = { status: res ? res.status() : null, url: page.url(), title: await page.title().catch(()=>'') };

    const allLinks = await page.evaluate(() => Array.from(document.querySelectorAll('a[href]')).map(a => ({ href: a.href, text: (a.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 120) })));
    const isSection = l => /(venda|aluguel|alugar|comprar|imovel|apartamento|casa|sao-paulo|rio-de-janeiro|belo-horizonte|salvador|brasilia|belem|curitiba|porto-alegre)/i.test(l.text)
      && !/(login|cadastro|anuncie|minha conta|sair|sobre |contato|privacidade|termos|imprensa|download|android|ios|app|central de|ajuda)/i.test(l.text);
    report.sections = allLinks.filter(isSection).slice(0, 30);

    const cands = CANDIDATES[portal.host] || [];
    let listingUrl = null;
    for (const cand of cands) {
      try {
        const r2 = await page.goto(cand, { waitUntil: 'domcontentloaded', timeout: 50000 });
        await sleep(1500);
        const title = await page.title().catch(()=>'');
        const bodyLen = (await page.locator('body').innerText().catch(()=>'')).length;
        const links = await page.evaluate(() => Array.from(document.querySelectorAll('a[href]')).map(a => ({ href: a.href, text: (a.innerText || '').replace(/\\s+/g, ' ').trim().slice(0, 120) })));
        const listingLike = links.filter(l =>
          /(apartamento|casa|sobreado|cobertura|kitnet|imovel)/i.test(l.text) ||
          /\/(imovel|apartamento|casa|sobreado|cobertura|kitnet|venda|aluguel)\/[^?#]*\d{4,}/i.test(l.href));
        report.searchPages.push({ url: cand, status: r2 ? r2.status() : null, title, bodyLen, listingLinks: listingLike.slice(0, 8), totalLinks: links.length });
        if (listingLike.length > 0 && !listingUrl) listingUrl = listingLike[0].href;
        if (listingUrl) break;
      } catch (e) {
        report.errors.push(`candidate ${cand}: ${e.message}`);
      }
    }

    if (listingUrl) {
      try {
        const r3 = await page.goto(listingUrl, { waitUntil: 'domcontentloaded', timeout: 60000 });
        await sleep(2000);
        const title = await page.title().catch(()=>'');
        const bodyLen = (await page.locator('body').innerText().catch(()=>'')).length;
        const jsonLd = await page.evaluate(() => {
          const scripts = document.querySelectorAll('script[type="application/ld+json"]');
          return Array.from(scripts).map(s => s.innerText.slice(0, 600));
        });
        const og = await page.evaluate(() => {
          const out = {};
          document.querySelectorAll('meta[property]').forEach(m => { out[m.getAttribute('property')] = m.getAttribute('content'); });
          return out;
        });
        const imgs = await page.evaluate(() => {
          return Array.from(document.querySelectorAll('img')).map(img => ({
            src: img.src, alt: img.getAttribute('alt') || '', w: img.naturalWidth, h: img.naturalHeight,
            cls: img.getAttribute('class') || '',
          })).filter(i => i.src && i.src.startsWith('http'));
        });
        report.listing = { url: listingUrl, status: r3 ? r3.status() : null, title, bodyLen, jsonLd, og, imageCount: imgs.length, images: imgs.slice(0, 20) };
      } catch (e) {
        report.errors.push(`listing ${listingUrl}: ${e.message}`);
      }
    }
  } catch (e) {
    report.errors.push(`fatal: ${e.message}`);
  } finally {
    await context.close().catch(()=>{});
  }
  return report;
}

(async () => {
  const browser = await chromium.launch({ headless: true, args: ['--no-sandbox', '--disable-setuid-sandbox'] });
  const out = { portals: [], generatedAt: new Date().toISOString() };
  for (const p of PORTALS) {
    console.log('=== DEEP', p.name, '===');
    try {
      const r = await explorePortal(browser, p);
      out.portals.push(r);
      console.log(JSON.stringify(r, null, 1).slice(0, 7000));
    } catch (e) {
      console.log(p.name, 'ERRO FATAL', e.message);
      out.portals.push({ name: p.name, url: p.url, errors: [e.message] });
    }
  }
  await browser.close();
  fs.writeFileSync('scripts/explore_deep.json', JSON.stringify(out, null, 1));
  console.log('===== salvo scripts/explore_deep.json =====');
})();
