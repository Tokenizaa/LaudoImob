import { chromium } from 'playwright';

const PORTALS = [
  { name: 'ZAP Imóveis', url: 'https://www.zapimoveis.com.br/' },
  { name: 'QuintoAndar', url: 'https://www.quintoandar.com.br/' },
  { name: 'Chaves na Mão', url: 'https://www.chavesnamao.com.br/' },
  { name: 'Viva Real', url: 'https://www.vivareal.com.br/' },
  { name: 'Imovelweb', url: 'https://www.imovelweb.com.br/' },
];

async function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }
function cleanText(s) { return (s || '').replace(/\s+/g, ' ').trim(); }

async function explorePortal(browser, portal) {
  const report = { name: portal.name, url: portal.url, homepage: null, errors: [], search: null };
  const context = await browser.newContext({
    userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
    viewport: { width: 1366, height: 768 },
    locale: 'pt-BR',
    timezoneId: 'America/Sao_Paulo',
  });
  const page = await context.newPage();
  page.on('pageerror', e => report.errors.push(`pageerror: ${e.message}`));
  try {
    try {
      const res = await page.goto(portal.url, { waitUntil: 'domcontentloaded', timeout: 60000 });
      report.homepage = {
        status: res ? res.status() : null,
        url: page.url(),
        title: await page.title().catch(() => ''),
        bodyTextLen: (await page.locator('body').innerText().catch(() => '')).length,
        htmlLen: (await page.content().catch(() => '')).length,
      };
      const jsonLd = await page.evaluate(() => {
        const scripts = document.querySelectorAll('script[type="application/ld+json"]');
        return Array.from(scripts).map(s => s.innerText.slice(0, 160));
      });
      report.homepage.jsonLdCount = jsonLd.length;
      report.homepage.jsonLdSample = jsonLd;
    } catch (e) {
      report.errors.push(`homepage: ${e.message}`);
    }

    try {
      await page.goto(portal.url, { waitUntil: 'domcontentloaded', timeout: 60000 });
      await sleep(2000);
      const inputSelectors = [
        'input[placeholder*="cidade" i]', 'input[placeholder*="município" i]', 'input[placeholder*="local" i]',
        'input[placeholder*="bairro" i]', 'input[placeholder*="endereço" i]', 'input[placeholder*="cep" i]',
        '[role="combobox"] input', 'input[class*="search" i]', 'input[id*="search" i]',
      ];
      let searchInput = null;
      for (const sel of inputSelectors) {
        const el = page.locator(sel).first();
        if (await el.count() > 0 && (await el.isVisible())) { searchInput = el; break; }
      }
      if (searchInput) {
        await searchInput.click();
        await searchInput.fill('São Paulo');
        await sleep(1200);
        await page.keyboard.press('Enter').catch(() => {});
        await sleep(3000);
        report.search = { inputFound: true, url: page.url(), title: await page.title().catch(() => '') };
      } else {
        report.search = { inputFound: false, note: 'Nenhum input de busca identificado na homepage' };
      }
    } catch (e) {
      report.errors.push(`search: ${e.message}`);
    }

    try {
      const anchors = await page.evaluate(() => {
        const links = Array.from(document.querySelectorAll('a[href]'));
        return links.map(a => ({ href: a.href, text: cleanText(a.innerText).slice(0, 90) }))
          .filter(l => l.text.length > 0);
      });
      const listingLike = anchors.filter(a =>
        /(imovel|apartamento|casa|sobreado|cobertura|kitnet|venda|aluguel|quarto)/i.test(a.text) ||
        /\/imovel|\/apartment|\/house|\/condo|\/apartamento|\/casa/i.test(a.href)
      );
      report.search = report.search || {};
      report.search.sampleLinks = listingLike.slice(0, 10);
    } catch (e) { /* ignore */ }

  } catch (e) {
    report.errors.push(`fatal: ${e.message}`);
  } finally {
    await context.close().catch(() => {});
  }
  return report;
}

(async () => {
  const browser = await chromium.launch({ headless: true, args: ['--no-sandbox', '--disable-setuid-sandbox'] });
  const results = [];
  for (const p of PORTALS) {
    console.log('=== EXPLORANDO', p.name, '===');
    try {
      const r = await explorePortal(browser, p);
      results.push(r);
      console.log(JSON.stringify(r, null, 1).slice(0, 5000));
    } catch (e) {
      console.log(p.name, 'ERRO FATAL', e.message);
      results.push({ name: p.name, url: p.url, errors: [e.message] });
    }
  }
  await browser.close();
  console.log('===== RESUMO FINAL =====');
  for (const r of results) {
    console.log(r.name, '|', r.homepage ? r.homepage.status : 'SEM_HOMEPAGE',
      '|', r.search ? (r.search.inputFound ? 'BUSCA_OK' : 'SEM_BUSCA') : 'SEM_BUSCA',
      '| erros:', r.errors.length);
  }
})();
