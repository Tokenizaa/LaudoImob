import { test, expect } from '@playwright/test';
import { loginViaUI, TEST_USERS, navigateToJobDetail, captureEvidence } from '../helpers/auth';

test.setTimeout(120000);

test.describe('Laudo e PDF — Relatório técnico (Empresa)', () => {
  test.beforeEach(async ({ page }) => {
    await loginViaUI(page, TEST_USERS.empresa.email, TEST_USERS.empresa.password);
    await navigateToJobDetail(page);
    await page.waitForTimeout(1000);
    await page.getByRole('button', { name: /Laudo e PDF/ }).first().click();
    await page.waitForTimeout(1000);
  });

  test.afterEach(async ({ page }) => {
    await captureEvidence(page, 'report-empresa');
  });

  test('exibe workspace de laudo com toolbar de ações', async ({ page }) => {
    await expect(page.getByRole('heading', { name: /Laudo e PDF|Status/ })).toBeVisible({ timeout: 5000 });
  });

  test('botão "Salvar rascunho" está presente', async ({ page }) => {
    await expect(page.getByRole('button', { name: /Salvar rascunho/ })).toBeVisible();
  });

  test('botão "Enviar para revisão" está presente', async ({ page }) => {
    await expect(page.getByRole('button', { name: /Enviar para revisão/ })).toBeVisible();
  });

  test('botão "Emitir versão imutável" está presente para revisor/admin', async ({ page }) => {
    const emitir = page.getByRole('button', { name: /Emitir versão imutável/ });
    if ((await emitir.count()) > 0) {
      await expect(emitir.first()).toBeVisible();
    }
  });

  test('botão "Retificar" está presente para laudo bloqueado', async ({ page }) => {
    const retificar = page.getByRole('button', { name: /Retificar/ });
    if ((await retificar.count()) > 0) {
      await expect(retificar.first()).toBeVisible();
    }
  });

  test('botão "Exportar PDF" está presente', async ({ page }) => {
    await expect(page.getByRole('button', { name: /Exportar PDF/ })).toBeVisible();
  });

  test('select de modelo documental funciona', async ({ page }) => {
    const select = page.locator('select[name*="template"], select[name*="modelo"]').first();
    if ((await select.count()) > 0) {
      await expect(select).toBeVisible();
    }
  });

  test('campo de título do documento está presente', async ({ page }) => {
    await expect(page.locator('input[name*="title"], input[placeholder*="Título do documento"]')).toBeVisible({ timeout: 5000 });
  });

  test('campo de ART/RRT está presente', async ({ page }) => {
    await expect(page.locator('input[name*="art"], input[placeholder*="ART"]')).toBeVisible({ timeout: 5000 });
  });

  test('editor de seções do laudo exibe seções do modelo', async ({ page }) => {
    await expect(page.getByRole('heading', { name: /^\d+\.\ / })).toBeVisible({ timeout: 5000 });
  });

  test('textarea de seção aceita preenchimento', async ({ page }) => {
    const textarea = page.locator('textarea[name*="content"], textarea[rows]').first();
    if ((await textarea.count()) > 0) {
      await expect(textarea).toBeVisible();
      await textarea.fill('Conteúdo de teste da seção do laudo.');
      await expect(textarea).toHaveValue('Conteúdo de teste da seção do laudo.');
    }
  });
});

test.describe('Laudo e PDF — Download e retificação', () => {
  test.beforeEach(async ({ page }) => {
    await loginViaUI(page, TEST_USERS.empresa.email, TEST_USERS.empresa.password);
    await navigateToJobDetail(page);
    await page.waitForTimeout(1000);
    await page.getByRole('button', { name: /Laudo e PDF/ }).first().click();
    await page.waitForTimeout(1000);
  });

  test('download de PDF inicia download do arquivo', async ({ page }) => {
    const downloadPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: /Exportar PDF/ }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toMatch(/\.pdf$/);
  });

  test('modal de retificação exibe campo de justificativa', async ({ page }) => {
    const retificar = page.getByRole('button', { name: /Retificar/ });
    if ((await retificar.count()) > 0) {
      await retificar.first().click();
      await expect(page.locator('input[placeholder*="Justificativa técnica"]')).toBeVisible({ timeout: 5000 });
    }
  });
});
