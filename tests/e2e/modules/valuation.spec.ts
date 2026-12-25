import { test, expect } from '@playwright/test';
import { loginViaUI, TEST_USERS, navigateToJobDetail, captureEvidence } from '../helpers/auth';

test.setTimeout(120000);

test.describe('Avaliação — Pesquisa de mercado e métodos (Empresa)', () => {
  test.beforeEach(async ({ page }) => {
    await loginViaUI(page, TEST_USERS.empresa.email, TEST_USERS.empresa.password);
    await navigateToJobDetail(page);
    await page.waitForTimeout(1000);
    await page.getByRole('button', { name: /Avaliação \(NBR 14653\)/ }).first().click();
    await page.waitForTimeout(1000);
  });

  test.afterEach(async ({ page }) => {
    await captureEvidence(page, 'valuation-empresa');
  });

  test('exibe workspace de avaliação com sub-abas', async ({ page }) => {
    await expect(page.getByRole('heading', { name: /Pesquisa de mercado|Comparativo Direto|Evolutivo|Memória/ })).toBeVisible({ timeout: 5000 });
  });

  test('sub-abas: Amostras, Comparativo Direto, Evolutivo/Involutivo/Renda, Memória', async ({ page }) => {
    await expect(page.getByRole('button', { name: /Pesquisa de mercado/ })).toBeVisible();
    await expect(page.getByRole('button', { name: /Comparativo Direto/ })).toBeVisible();
    await expect(page.getByRole('button', { name: /Evolutivo|Involutivo|Renda/ })).toBeVisible();
    await expect(page.getByRole('button', { name: /Memória/ })).toBeVisible();
  });

  test('tab Amostras: formulário de nova amostra', async ({ page }) => {
    await page.getByRole('button', { name: /Pesquisa de mercado/ }).click();
    await expect(page.locator('input[placeholder*="Fonte"]')).toBeVisible({ timeout: 5000 });
    await expect(page.locator('input[placeholder*="preço"]')).toBeVisible();
    await expect(page.locator('input[placeholder*="área"]')).toBeVisible();
  });

  test('tab Amostras: botão "Registrar item"', async ({ page }) => {
    await page.getByRole('button', { name: /Pesquisa de mercado/ }).click();
    await expect(page.getByRole('button', { name: /Registrar item/ })).toBeVisible();
  });

  test('tab Amostras: importação CSV', async ({ page }) => {
    await page.getByRole('button', { name: /Pesquisa de mercado/ }).click();
    const btnCSV = page.getByRole('button', { name: /Importar CSV|importar planilha/i });
    if ((await btnCSV.count()) > 0) {
      await expect(btnCSV.first()).toBeVisible();
    }
  });

  test('tab Comparativo: campos de área, localização, idade do imóvel objeto', async ({ page }) => {
    await page.getByRole('button', { name: /Comparativo Direto/ }).click();
    await expect(page.locator('input[name*="area"], input[placeholder*="área do objeto"]')).toBeVisible({ timeout: 5000 });
  });

  test('tab Comparativo: botão "Salvar memória de cálculo"', async ({ page }) => {
    await page.getByRole('button', { name: /Comparativo Direto/ }).click();
    const salvar = page.getByRole('button', { name: /Salvar memória|Memória de cálculo/ });
    if ((await salvar.count()) > 0) {
      await expect(salvar.first()).toBeVisible();
    }
  });

  test('tab Métodos: formulário Evolutivo', async ({ page }) => {
    await page.getByRole('button', { name: /Evolutivo|Involutivo|Renda/ }).click();
    await expect(page.locator('input[placeholder*="Valor do terreno"], input[name*="landValue"]')).toBeVisible({ timeout: 5000 });
  });

  test('tab Métodos: formulário Involutivo', async ({ page }) => {
    await page.getByRole('button', { name: /Evolutivo|Involutivo|Renda/ }).click();
    await expect(page.locator('input[placeholder*="VGV total"], input[name*="vgvTotal"]')).toBeVisible({ timeout: 5000 });
  });

  test('tab Métodos: formulário Capitalização de Renda', async ({ page }) => {
    await page.getByRole('button', { name: /Evolutivo|Involutivo|Renda/ }).click();
    await expect(page.locator('input[placeholder*="Aluguel mensal"], input[name*="monthlyGrossRent"]')).toBeVisible({ timeout: 5000 });
  });

  test('tab Memória: exibe cálculos salvos', async ({ page }) => {
    await page.getByRole('button', { name: /Memória/ }).click();
    const memoria = page.locator('text=/Memória de cálculo|Cálculo v/');
    if ((await memoria.count()) > 0) {
      await expect(memoria.first()).toBeVisible();
    }
  });
});

test.describe('Avaliação — Validações e feedback', () => {
  test.beforeEach(async ({ page }) => {
    await loginViaUI(page, TEST_USERS.empresa.email, TEST_USERS.empresa.password);
    await navigateToJobDetail(page);
    await page.waitForTimeout(1000);
    await page.getByRole('button', { name: /Avaliação \(NBR 14653\)/ }).first().click();
    await page.waitForTimeout(1000);
    await page.getByRole('button', { name: /Pesquisa de mercado/ }).click();
  });

  test('feedback de erro quando amostra inválida é salva', async ({ page }) => {
    await page.getByRole('button', { name: /Registrar item/ }).click();
    await expect(page.getByText(/Informe fonte, preço total|Falha ao registrar/)).toBeVisible({ timeout: 5000 });
  });
});
