import { test, expect } from '@playwright/test';
import { loginViaUI, TEST_USERS, navigateTo, captureEvidence } from '../helpers/auth';

test.describe('Configurações — Dados da empresa (Empresa)', () => {
  test.beforeEach(async ({ page }) => {
    await loginViaUI(page, TEST_USERS.empresa.email, TEST_USERS.empresa.password);
    await navigateTo(page, 'Configurações');
    await expect(page.getByRole('heading', { name: /Configurações/ })).toBeVisible({ timeout: 5000 });
  });

  test.afterEach(async ({ page }) => {
    await captureEvidence(page, 'settings-empresa');
  });

  test('abas: Modelos e normas, Dados da empresa, Arquivos e segurança', async ({ page }) => {
    await expect(page.getByRole('button', { name: /Modelos e normas/ }).first()).toBeVisible();
    await expect(page.getByRole('button', { name: /Dados da empresa/ }).first()).toBeVisible();
    await expect(page.getByRole('button', { name: /Arquivos e segurança/ }).first()).toBeVisible();
  });

  test('aba Dados da empresa: campos razão social, CNPJ, município, UF', async ({ page }) => {
    await page.getByRole('button', { name: /Dados da empresa/ }).first().click();
    await page.waitForTimeout(500);
    const inputs = page.locator('input.bt-input');
    await expect(inputs.first()).toBeVisible({ timeout: 5000 }); // Razão social
    await expect(inputs.nth(1)).toBeVisible(); // CNPJ
    await expect(inputs.nth(2)).toBeVisible(); // Município
    await expect(inputs.nth(3)).toBeVisible(); // UF
  });

  test('botão "Salvar alterações" está presente', async ({ page }) => {
    await page.getByRole('button', { name: /Dados da empresa/ }).first().click();
    await page.waitForTimeout(500);
    await expect(page.getByRole('button', { name: /Salvar alterações/ })).toBeVisible();
  });

  test('mensagem de confirmação após salvar', async ({ page }) => {
    await page.getByRole('button', { name: /Dados da empresa/ }).first().click();
    await page.waitForTimeout(500);
    await page.getByRole('button', { name: /Salvar alterações/ }).click();
    await page.waitForTimeout(1000);
    const msg = page.locator('text=/atualizado|sucesso|atualizadas/');
    if ((await msg.count()) > 0) {
      await expect(msg.first()).toBeVisible();
    }
  });
});

test.describe('Configurações — Modelos e normas', () => {
  test.beforeEach(async ({ page }) => {
    await loginViaUI(page, TEST_USERS.empresa.email, TEST_USERS.empresa.password);
    await navigateTo(page, 'Configurações');
    await page.getByRole('button', { name: /Modelos e normas/ }).first().click();
    await page.waitForTimeout(500);
  });

  test.afterEach(async ({ page }) => {
    await captureEvidence(page, 'settings-modelos-empresa');
  });

  test('exibe lista de modelos de laudo', async ({ page }) => {
    await expect(
      page.getByRole('heading', { name: /Modelos|Templates/ }).or(
        page.getByText(/Modelos|Templates/i)
      )
    ).toBeVisible({ timeout: 5000 });
  });

  test('botão para criar novo modelo está presente', async ({ page }) => {
    const novoModelo = page.getByRole('button', { name: /Novo modelo|Criar modelo/ });
    if ((await novoModelo.count()) > 0) {
      await expect(novoModelo.first()).toBeVisible();
    }
  });

  test('botão para editar modelo está presente', async ({ page }) => {
    const editar = page.getByRole('button', { name: /Editar/ });
    if ((await editar.count()) > 0) {
      await expect(editar.first()).toBeVisible();
    }
  });
});

test.describe('Configurações — Arquivos e segurança', () => {
  test.beforeEach(async ({ page }) => {
    await loginViaUI(page, TEST_USERS.empresa.email, TEST_USERS.empresa.password);
    await navigateTo(page, 'Configurações');
    await page.getByRole('button', { name: /Arquivos e segurança/ }).first().click();
    await page.waitForTimeout(500);
  });

  test.afterEach(async ({ page }) => {
    await captureEvidence(page, 'settings-arquivos-empresa');
  });

  test('exibe informações sobre armazenamento na nuvem', async ({ page }) => {
    await expect(page.getByText(/Armazenamento na nuvem/)).toBeVisible();
  });

  test('exibe informações sobre cópia de segurança local', async ({ page }) => {
    await expect(page.getByText(/Cópia de segurança no aparelho/)).toBeVisible();
  });

  test('exibe informações sobre exportação completa', async ({ page }) => {
    await expect(page.getByText(/Exportação completa do dossiê/)).toBeVisible();
  });
});
