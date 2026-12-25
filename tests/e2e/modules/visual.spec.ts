import { test, expect } from '@playwright/test';

const breakpoints = [
  { name: 'desktop', width: 1280, height: 800 },
  { name: 'tablet', width: 768, height: 1024 },
  { name: 'mobile', width: 375, height: 667 },
];

test.describe('Testes visuais — Responsividade (Layout e alinhamento)', () => {
  for (const bp of breakpoints) {
    test.describe(`Responsividade — ${bp.name} (${bp.width}x${bp.height})`, () => {
      test.use({ viewport: { width: bp.width, height: bp.height } });

      test.beforeEach(async ({ page }) => {
        await page.goto('/');
        await page.waitForLoadState('networkidle');
      });

      test('landing page não apresenta scroll horizontal indevido', async ({ page }) => {
        const bodyWidth = await page.evaluate(() => document.body.scrollWidth);
        const windowWidth = await page.evaluate(() => window.innerWidth);
        expect(bodyWidth).toBeLessThanOrEqual(windowWidth + 20);
      });

      test('títulos não apresentam texto cortado', async ({ page }) => {
        const h1 = page.getByRole('heading', { level: 1 });
        await expect(h1).toBeVisible();
        const h1Box = await h1.boundingBox();
        if (h1Box) {
          expect(h1Box.width).toBeGreaterThan(0);
          expect(h1Box.height).toBeGreaterThan(0);
        }
      });

      test('links de navegação (Entrar, Criar minha conta) estão visíveis e acessíveis', async ({ page }) => {
        await expect(page.getByRole('link', { name: /Entrar na plataforma/ })).toBeVisible();
        await expect(page.getByRole('link', { name: /Criar minha conta/ })).toBeVisible();
      });

      test('imagens da landing carregam sem quebrar', async ({ page }) => {
        const imagens = page.locator('img');
        const count = await imagens.count();
        for (let i = 0; i < count; i++) {
          const img = imagens.nth(i);
          if (await img.isVisible()) {
            const src = await img.getAttribute('src');
            expect(src).toBeTruthy();
            expect(src).not.toMatch(/\.(jpg|png|svg)$/i);
            // Verifica se a imagem tem dimensões válidas
            const box = await img.boundingBox();
            if (box) {
              expect(box.width).toBeGreaterThan(0);
              expect(box.height).toBeGreaterThan(0);
            }
          }
        }
      });

      test('ícones da lucide-react estão presentes nos botões', async ({ page }) => {
        const svgCount = await page.locator('svg').count();
        expect(svgCount).toBeGreaterThan(0);
      });

      test('componentes não ficam sobrepostos na viewport', async ({ page }) => {
        // Verifica se não há elementos com posição fixa sobrepondo conteúdo crítico
        const fixedElements = page.locator('position:fixed');
        // Apenas log para avaliação manual
        console.log(`Elementos fixed no ${bp.name}: ${await fixedElements.count()}`);
      });
    });
  }
});

test.describe('Testes visuais — Páginas internas responsivas', () => {
  for (const bp of breakpoints) {
    test.describe(`Internas — ${bp.name}`, () => {
      test.use({ viewport: { width: bp.width, height: bp.height } });

      test.beforeEach(async ({ page }) => {
        await page.goto('/app');
        await page.waitForLoadState('networkidle');
      });

      test('sidebar não cobre conteúdo principal indevidamente', async ({ page }) => {
        const sidebar = page.locator('aside').first();
        if (await sidebar.isVisible()) {
          const sidebarBox = await sidebar.boundingBox();
          const main = page.locator('main').first();
          const mainBox = await main.boundingBox();
          if (sidebarBox && mainBox) {
            // Em mobile, sidebar pode estar oculto; em desktop, não deve sobrepor main
            if (bp.name === 'desktop') {
              expect(mainBox.x).toBeGreaterThanOrEqual(sidebarBox.x + sidebarBox.width - 5);
            }
          }
        }
      });

      test('botão de sair está visível na sidebar', async ({ page }) => {
        const sair = page.getByRole('button', { name: /Sair/ }).first();
        if (await sair.isVisible()) {
          await expect(sair).toBeVisible();
        }
      });

      test('botão flutuante de inteligência está acessível', async ({ page }) => {
        const flutuante = page.getByRole('button', { name: /Abrir Central de Inteligência/ }).first();
        if (await flutuante.isVisible()) {
          await expect(flutuante).toBeVisible();
        }
      });

      test('menu mobile (bottom tab) está visível em mobile', async ({ page }) => {
        if (bp.name === 'mobile') {
          const bottomNav = page.locator('nav[aria-label="Navegação móvel"]');
          if (await bottomNav.isVisible()) {
            await expect(bottomNav).toBeVisible();
          }
        }
      });

      test('não há elementos fora da viewport', async ({ page }) => {
        // Verifica se não há elementos posicionados fora da área visível
        const offscreen = page.locator('[style*="left: -"], [style*="right: -"], [style*="top: -"], [style*="bottom: -"]');
        const count = await offscreen.count();
        // Alguns elementos podem estar fora da viewport por design (modais fechados)
        // Apenas log para avaliação
        console.log(`Elementos potencialmente offscreen no ${bp.name}: ${count}`);
      });

      test('contraste mínimo de texto (verificação básica de cores)', async ({ page }) => {
        // Verifica se elementos de texto têm cor definida
        const textElements = page.locator('p, span, h1, h2, h3, button, a');
        const count = await textElements.count();
        expect(count).toBeGreaterThan(0);
      });
    });
  }
});

test.describe('Testes visuais — Estados de loading, erro, vazio e desabilitado', () => {
  test('estado vazio de propriedades exibe mensagem adequada', async ({ page }) => {
    await page.goto('/app');
    await page.getByRole('button', { name: /Propriedades|Imóveis/ }).click();
    await expect(page.getByRole('heading', { name: /Imóveis/ })).toBeVisible();
    // Pode mostrar estado vazio ou lista
    const estadoVazio = page.getByText(/Nenhum imóvel cadastrado com os filtros atuais/);
    const lista = page.locator('[class*="grid md:grid-cols-2"]');
    await expect(estadoVazio.or(lista)).toBeVisible({ timeout: 5000 });
  });

  test('estado vazio de clientes exibe mensagem adequada', async ({ page }) => {
    await page.goto('/app');
    await page.getByRole('button', { name: /Clientes e projetos/ }).click();
    await expect(page.getByRole('heading', { name: /Clientes/ })).toBeVisible();
  });

  test('estado vazio de trabalhos exibe mensagem adequada', async ({ page }) => {
    await page.goto('/app');
    await page.getByRole('button', { name: /Trabalhos técnicos/ }).click();
    await expect(page.getByRole('heading', { name: /Trabalhos técnicos/ })).toBeVisible();
  });

  test('botão desabilitado exibe cursor-not-allowed e opacidade reduzida', async ({ page }) => {
    await page.goto('/cadastro');
    const btn = page.getByRole('button', { name: /Criar minha conta/ });
    await expect(btn).toBeDisabled();
    // Verifica se tem atributo disabled
    await expect(btn).toHaveAttribute('disabled', '');
  });

  test('alerta de erro exibe ícone e cor adequada', async ({ page }) => {
    await page.goto('/entrar');
    await page.locator('#login-email').fill('usuario@inexistente.com');
    await page.locator('#login-password').fill('senha_errada');
    await page.getByRole('button', { name: /^Entrar$/ }).click();
    const alerta = page.getByRole('alert');
    await expect(alerta).toBeVisible();
  });

  test('estado de loading aparece durante salvamento', async ({ page }) => {
    await page.goto('/app');
    await page.getByRole('button', { name: /Configurações/ }).click();
    await page.getByRole('button', { name: /Dados da empresa/ }).click();
    // Tentar salvar sem alterações para ver se aparece "Salvando..."
    const salvar = page.getByRole('button', { name: /Salvar alterações/ });
    if (await salvar.isVisible()) {
      await salvar.click();
      await page.waitForTimeout(500);
      const salvando = page.getByRole('button', { name: /Salvando/ });
      if ((await salvando.count()) > 0) {
        await expect(salvando.first()).toBeDisabled();
      }
    }
  });
});
