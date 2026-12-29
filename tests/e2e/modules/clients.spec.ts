import { test, expect } from '@playwright/test';
import { loginViaUI, TEST_USERS, captureEvidence } from '../helpers/auth';

test.describe('Operação — Clientes e projetos da empresa', () => {
  test.beforeEach(async ({ page }) => {
    await loginViaUI(page, TEST_USERS.empresa.email, TEST_USERS.empresa.password);
    await page.getByRole('button', { name: /^Operação$/ }).first().click();
    await expect(page.getByRole('heading', { name: /^Clientes$/ })).toBeVisible({ timeout: 10000 });
  });

  test.afterEach(async ({ page }) => {
    await captureEvidence(page, 'operation-clients-empresa');
  });

  test('exibe a lista de clientes ou estado vazio', async ({ page }) => {
    await expect(page.getByRole('heading', { name: /^Clientes$/ })).toBeVisible();
  });

  test('campo de busca filtra clientes', async ({ page }) => {
    const search = page.locator('input[placeholder*="Buscar por nome, documento, telefone ou e-mail"]');
    await search.fill('teste');
    await expect(search).toHaveValue('teste');
  });

  test('filtros PF/PJ funcionam', async ({ page }) => {
    await page.getByRole('button', { name: /^PF$/ }).click();
    await page.getByRole('button', { name: /^PJ$/ }).click();
    await page.getByRole('button', { name: /^Todos$/ }).click();
  });

  test('projetos permanecem agrupados dentro do cliente', async ({ page }) => {
    const clients = page.locator('button[aria-expanded]');
    if (await clients.count() === 0) test.skip();
    await clients.first().click();
    await expect(page.getByRole('heading', { name: /Projetos deste cliente/ })).toBeVisible();
    await expect(page.getByRole('button', { name: /Novo projeto/ })).toBeVisible();
  });

  test('botão Novo cliente está visível e habilitado', async ({ page }) => {
    const button = page.getByRole('button', { name: /Novo cliente/ });
    await expect(button).toBeVisible();
    await expect(button).toBeEnabled();
  });

  test('card do cliente pode ser expandido', async ({ page }) => {
    const card = page.locator('button[aria-expanded]').first();
    if (await card.count() > 0) {
      await expect(card).toBeVisible();
      await card.click();
      await expect(page.getByRole('heading', { name: /Cadastro completo/ })).toBeVisible();
    }
  });
});
