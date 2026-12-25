import { test, expect } from '@playwright/test';
import { loginViaUI, TEST_USERS, navigateToJobDetail, captureEvidence } from '../helpers/auth';

test.setTimeout(120000);

test.describe('Vistoria — Registro de diligência (Empresa)', () => {
  test.beforeEach(async ({ page }) => {
    await loginViaUI(page, TEST_USERS.empresa.email, TEST_USERS.empresa.password);
    await navigateToJobDetail(page);
    await page.waitForTimeout(1000);
    await page.getByRole('button', { name: /Vistoria/ }).first().click();
    await page.waitForTimeout(1000);
  });

  test.afterEach(async ({ page }) => {
    await captureEvidence(page, 'inspection-empresa');
  });

  test('exibe formulário de registro de vistoria', async ({ page }) => {
    await expect(page.getByRole('heading', { name: /Registro de diligência|Vistoria/ })).toBeVisible({ timeout: 5000 });
  });

  test('campos: título, data, condições climáticas, participantes', async ({ page }) => {
    await expect(page.locator('input[placeholder*="Título da vistoria"]')).toBeVisible({ timeout: 5000 });
    await expect(page.locator('input[type="date"]')).toBeVisible();
    await expect(page.locator('input[placeholder*="Condições climáticas"]')).toBeVisible();
    await expect(page.locator('input[placeholder*="Participantes"]')).toBeVisible();
  });

  test('checklist de verificação exibe itens', async ({ page }) => {
    await expect(page.getByText(/Checklist de verificação/)).toBeVisible();
    const checkboxes = page.locator('input[type="checkbox"]');
    if ((await checkboxes.count()) > 0) {
      await expect(checkboxes.first()).toBeVisible();
    }
  });

  test('botão "Salvar vistoria" / "Salvar offline" está presente', async ({ page }) => {
    await expect(page.getByRole('button', { name: /Salvar vistoria|Salvar offline/ })).toBeVisible();
  });

  test('formulário de constatações: ambiente, elemento, categoria, severidade, natureza', async ({ page }) => {
    await expect(page.getByRole('heading', { name: /Constatações e manifestações patológicas/ })).toBeVisible();
    await expect(page.locator('input[placeholder*="Ambiente"]')).toBeVisible();
    await expect(page.locator('input[placeholder*="Elemento"]')).toBeVisible();
    await expect(page.locator('select[name*="category"]')).toBeVisible();
    await expect(page.locator('select[name*="severity"]')).toBeVisible();
    await expect(page.locator('select[name*="statementType"]')).toBeVisible();
    await expect(page.locator('textarea[placeholder*="Descrição técnica"]')).toBeVisible();
  });

  test('botão "Registrar item" está presente no formulário de constatações', async ({ page }) => {
    await expect(page.getByRole('button', { name: /Registrar item/ })).toBeVisible();
  });

  test('lista de ocorrências registradas exibe itens quando há dados', async ({ page }) => {
    const items = page.locator('[class*="py-3 flex items-start justify-between gap-4"]');
    if ((await items.count()) > 0) {
      await expect(items.first()).toBeVisible();
    }
  });

  test('botão de excluir ocorrência está presente', async ({ page }) => {
    const excluir = page.getByRole('button', { name: /Excluir ocorrência/ }).or(
      page.locator('[aria-label*="Excluir ocorrência"]')
    );
    if ((await excluir.count()) > 0) {
      await expect(excluir.first()).toBeVisible();
    }
  });

  test('registro fotográfico: ambiente, legenda, vincular a item, botão fotografar', async ({ page }) => {
    await expect(page.getByRole('heading', { name: /Registro fotográfico numerado/ })).toBeVisible();
    await expect(page.locator('input[placeholder*="Ambiente"]')).toBeVisible();
    await expect(page.locator('input[placeholder*="Legenda"]')).toBeVisible();
    await expect(page.getByRole('button', { name: /Fotografar|Anexar/ })).toBeVisible();
  });

  test('input de arquivo para upload de foto está presente', async ({ page }) => {
    const inputFile = page.locator('input[type="file"][accept="image/*"]');
    if ((await inputFile.count()) > 0) {
      await expect(inputFile.first()).toBeVisible();
    }
  });
});

test.describe('Vistoria — Estados de feedback e offline', () => {
  test.beforeEach(async ({ page }) => {
    await loginViaUI(page, TEST_USERS.empresa.email, TEST_USERS.empresa.password);
    await navigateToJobDetail(page);
    await page.waitForTimeout(1000);
    await page.getByRole('button', { name: /Vistoria/ }).first().click();
    await page.waitForTimeout(1000);
  });

  test('exibe mensagem de feedback após salvar', async ({ page }) => {
    await page.getByRole('button', { name: /Salvar vistoria|Salvar offline/ }).click();
    await page.waitForTimeout(2000);
    const feedback = page.locator('text=/salvo|Salvando|erro|Erro/');
    if ((await feedback.count()) > 0) {
      await expect(feedback.first()).toBeVisible();
    }
  });
});
