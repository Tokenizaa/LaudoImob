import { chromium } from 'playwright';
import fs from 'fs';

async function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }
function ct(s) { return (s || '').replace(/\s+/g, ' ').trim(); }

// URLs de busca que retornaram 200
const SEARCH_URLS = [
  { name: 'QuintoAndar', host: 'quintoandar.com.br', url: 'https://www.quintoandar.com.br/comprar/imovel/são-paulo-sp-brasil/apartamento' },
  { name: 'QuintoAndar', host: 'quintoandar.com.br', url: 'https://www.quintoandar.com.br/alugar/imovel/são-paulo-sp-brasil/apartamento' },
  { name: 'Chaves na Mão', host: 'chavesnamao.com.br', url: 'https://www.chavesnamao.com.br/apartamentos-a-venda/ba-salvador/' },
  { name: 'Chaves na Mão', host: 'chavesnamao.com.br', url: 'https://www.chavesnamao.com.br/apartamentos-a-venda/pr-curitiba/' },
  { name: 'Imovelweb', host: 'imovelweb.com.br', url: 'https://www.imovelweb.com.br/apartamentos-venda-são-paulo-sp.html' },
];

async function allLinks(page) {
  return page.evaluate(() => Array.from(document.querySelectorAll('a[href]')).map((a) => ({
    href: a.href, text: (a.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 160),
  })));
}

async function run() {
  const browser = await chromium.launch({ headless: true, args: ['--no-sandbox', '--disable-setuid-sandbox'] });
  const out = { portals: [], generatedAt: new Date().toISOString() };
  for (const s of SEARCH_URLS) {
    const prec = { name: s.name, host: s.host, url: s.url, links: [], individual: [], errors: [] };
    out.portals.push(prec);
    const context = await browser.newContext({
      userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
      viewport: { width: 1366, height: 768 }, locale: 'pt-BR', timezoneId: 'America/Sao_Paulo',
    });
    const page = await context.newPage();
    try {
      const res = await page.goto(s.url, { waitUntil: 'domcontentloaded', timeout: 60000 });
      await sleep(2000);
      const links = await allLinks(page);
      prec.links = links;
      // individual: href has 5+ digits and looks like a property slug, not category
      for (const l of links) {
        const h = l.href;
        const hasId = /\d{5,}/.test(h);
        const isCategory = /(alugar|comprar|venda)\/imovel\/[^/]+\/(apartamento|casa|kitnet)(\/|$)/i.test(h) && !/\d{5,}/.test(h);
        if (hasId && !isCategory && h.startsWith('http')) {
          prec.individual.push(l);
        }
      }
      // dedup individual
      const seen = new Set(); const uniq = [];
      for (const l of prec.individual) { if (!seen.has(l.href)) { seen.add(l.href); uniq.push(l); } }
      prec.individual = uniq;
      prec.status = res ? res.status() : null;
      prec.title = await page.title().catch(() => '');
    } catch (e) {
      prec.errors.push(e.message);
    }
    await context.close().catch(() => { });
  }
  await browser.close();
  fs.writeFileSync('scripts/explore_individual.json', JSON.stringify(out, null, 1));
  console.log('===== salvo scripts/explore_individual.json =====');
  for (const pr of out.portals) {
    console.log('\n###', pr.name, pr.url);
    console.log('  status:', pr.status, '| title:', pr.title, '| totalLinks:', pr.links.length, '| individual:', pr.individual.length);
    for (const l of pr.individual.slice(0, 5)) {
      console.log('   *', l.href, '|', l.text);
    }
    if (pr.errors.length) console.log('  ERROS:', pr.errors);
  }
}

run();
