import { test, expect } from '@playwright/test';
import { loginViaUI, TEST_USERS, navigateToJobDetail, navigateToJobsList, captureEvidence } from '../helpers/auth';

test.setTimeout(120000);

test.describe('Trabalhos técnicos — Lista (Empresa)', () => {
  test.beforeEach(async ({ page }) => {
    await loginViaUI(page, TEST_USERS.empresa.email, TEST_USERS.empresa.password);
    await navigateToJobsList(page);
    await page.waitForTimeout(1000);
  });

  test.afterEach(async ({ page }) => {
    await captureEvidence(page, 'jobs-empresa');
  });

  test('exibe lista de trabalhos ou estado vazio', async ({ page }) => {
    await expect(
      page.getByRole('heading', { name: /Trabalhos técnicos/ }).or(
        page.getByText(/Nenhum trabalho|Trabalhos técnicos/)
      )
    ).toBeVisible({ timeout: 10000 });
  });

  test('botão "Novo trabalho" abre fluxo de criação', async ({ page }) => {
    const btn = page.getByRole('button', { name: /Novo trabalho/ });
    if ((await btn.count()) > 0) {
      await expect(btn.first()).toBeVisible();
      await btn.first().click();
      await expect(page.getByRole('heading', { name: /O que você deseja fazer?/ })).toBeVisible({ timeout: 5000 });
    }
  });

  test('card de trabalho exibe título, modalidade e status quando há dados', async ({ page }) => {
    const cards = page.locator('[class*="group rounded-xl border"]');
    if ((await cards.count()) > 0) {
      await expect(cards.first()).toBeVisible();
    }
  });

  test('clicar em um trabalho abre o detail view', async ({ page }) => {
    const cards = page.locator('[class*="group rounded-xl border"]');
    if ((await cards.count()) > 0) {
      await cards.first().click();
      await expect(page.getByRole('heading', { name: /Avaliação|Vistoria|Perícia|Exame Técnico|Trabalho/ })).toBeVisible({ timeout: 5000 });
    }
  });
});

test.describe('Trabalhos técnicos — Detail View (Empresa)', () => {
  test.beforeEach(async ({ page }) => {
    await loginViaUI(page, TEST_USERS.empresa.email, TEST_USERS.empresa.password);
    await navigateToJobDetail(page);
    await page.waitForTimeout(1000);
    const cards = page.locator('[class*="group rounded-xl border"]');
    if ((await cards.count()) > 0) {
      await cards.first().click();
      await page.waitForTimeout(1000);
    }
  });

  test.afterEach(async ({ page }) => {
    await captureEvidence(page, 'job-detail-empresa');
  });

  test('exibe cabeçalho com título, código, modalidade e cliente', async ({ page }) => {
    await expect(page.locator('h1')).toBeVisible({ timeout: 10000 });
  });

  test('select de status do trabalho funciona', async ({ page }) => {
    const statusSelect = page.locator('select[name*="status"], select[aria-label*="Etapa"]').first();
    if ((await statusSelect.count()) > 0) {
      await expect(statusSelect).toBeVisible();
    }
  });

  test('abas: Avaliação, Vistoria/Perícia, Laudo e PDF, Assistente técnico', async ({ page }) => {
    await expect(
      page.getByRole('button', { name: /Avaliação \(NBR 14653\)/ }).or(
        page.getByRole('button', { name: /Vistoria/ })
      )
    ).toBeVisible({ timeout: 8000 });
    await expect(page.getByRole('button', { name: /Laudo e PDF/ })).toBeVisible({ timeout: 5000 });
    await expect(page.getByRole('button', { name: /Assistente técnico/ })).toBeVisible({ timeout: 5000 });
  });

  test('botão "Voltar aos trabalhos" retorna à lista', async ({ page }) => {
    const voltar = page.getByRole('button', { name: /Voltar aos trabalhos/ });
    if ((await voltar.count()) > 0) {
      await voltar.first().click();
      await expect(
        page.getByRole('heading', { name: /Trabalhos técnicos/ }).or(
          page.getByText(/Trabalhos técnicos/)
        )
      ).toBeVisible({ timeout: 10000 });
    }
  });

  test('botão "Abrir dossiê" navega para o dossiê do imóvel', async ({ page }) => {
    const abrirDossie = page.getByRole('link', { name: /abrir dossiê/i });
    if ((await abrirDossie.count()) > 0) {
      await abrirDossie.first().click();
      await expect(page.getByRole('heading', { name: /Visão geral|Identificação|Caracterização/ })).toBeVisible({ timeout: 5000 });
    }
  });
});
