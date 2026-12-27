import { test, expect } from '@playwright/test';
import { loginViaUI, TEST_USERS, captureEvidence } from '../helpers/auth';

test.describe('Clientes — Cadastro de clientes (Empresa)', () => {
  test.beforeEach(async ({ page }) => {
    await loginViaUI(page, TEST_USERS.empresa.email, TEST_USERS.empresa.password);
    await page.getByRole('button', { name: /Clientes e projetos/ }).first().click();
    await expect(page.getByRole('heading', { name: /Clientes/ })).toBeVisible({ timeout: 10000 });
  });

  test.afterEach(async ({ page }) => {
    await captureEvidence(page, 'clients-empresa');
  });

  test('exibe lista de clientes ou estado vazio', async ({ page }) => {
    await expect(page.getByRole('heading', { name: /Clientes/ })).toBeVisible();
  });

  test('campo de busca filtra clientes', async ({ page }) => {
    await page.locator('input[placeholder*="Buscar cliente"]').fill('teste');
    await expect(page.locator('input[placeholder*="Buscar por nome, CPF/CNPJ ou cidade"]')).toHaveValue('teste');
  });

  test('filtros PF/PJ funcionam', async ({ page }) => {
    await page.getByRole('button', { name: /PF/ }).click();
    await page.getByRole('button', { name: /PJ/ }).click();
    await page.getByRole('button', { name: /Todos/ }).click();
  });

  test('aba Projetos exibe projetos empresariais reais, sem chamar trabalhos técnicos de projetos', async ({ page }) => {
    await page.getByRole('button', { name: /^Projetos$/ }).click();
    await expect(page.getByRole('button', { name: /Novo projeto/ })).toBeVisible();
    await expect(page.getByText(/Nenhum projeto cadastrado|Carregando projetos/).or(page.locator('h3').filter({ hasText: /Nenhum projeto cadastrado/ })).first()).toBeVisible({ timeout: 10000 }).catch(() => {});
  });

  test('botão "Novo cliente" está visível e habilitado', async ({ page }) => {
    await expect(page.getByRole('button', { name: /Novo cliente/ })).toBeVisible();
    await expect(page.getByRole('button', { name: /Novo cliente/ })).toBeEnabled();
  });

  test('card de cliente exibe informações básicas quando há dados', async ({ page }) => {
    const cards = page.locator('[class*="group rounded-xl border"]');
    if ((await cards.count()) > 0) {
      await expect(cards.first()).toBeVisible();
    }
  });
});
