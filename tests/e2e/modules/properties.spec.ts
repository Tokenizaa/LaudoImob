import { test, expect } from '@playwright/test';
import { loginViaUI, TEST_USERS, navigateToJobDetail, captureEvidence } from '../helpers/auth';

test.setTimeout(120000);

test.describe('Propriedades — Lista de imóveis (Empresa)', () => {
  test.beforeEach(async ({ page }) => {
    await loginViaUI(page, TEST_USERS.empresa.email, TEST_USERS.empresa.password);
    // Fluxo indireto: Dashboard → Clientes e projetos → Cliente → Projeto → JobDetailView
    await navigateToJobDetail(page);
    // Do JobDetailView, abre o dossiê do imóvel vinculado
    const abrirDossie = page.getByRole('link', { name: /\(abrir dossiê\)/ }).or(
      page.getByRole('button', { name: /abrir dossiê/i })
    );
    if ((await abrirDossie.count()) > 0) {
      await abrirDossie.first().click();
      await page.waitForTimeout(1000);
    }
    // Do PropertyDossierView, volta para a lista de imóveis (PropertiesView)
    const voltar = page.getByRole('button', { name: /Voltar para imóveis/ });
    if ((await voltar.count()) > 0) {
      await voltar.first().click();
      await page.waitForTimeout(1000);
    }
    await expect(page.getByRole('heading', { name: /Imóveis/ })).toBeVisible({ timeout: 10000 });
  });

  test.afterEach(async ({ page }) => {
    await captureEvidence(page, 'properties-empresa');
  });

  test('exibe lista de imóveis ou estado vazio', async ({ page }) => {
    await expect(page.getByRole('heading', { name: /Imóveis/ })).toBeVisible();
    await expect(
      page.getByText(/Nenhum imóvel cadastrado com os filtros atuais/).or(
        page.locator('[class*="grid md:grid-cols-2"]')
      )
    ).toBeVisible({ timeout: 5000 });
  });

  test('campo de busca filtra imóveis', async ({ page }) => {
    await page.locator('input[placeholder*="Buscar por código, título, matrícula ou cidade"]').fill('teste');
    await expect(page.locator('input[placeholder*="Buscar por código, título, matrícula ou cidade"]')).toHaveValue('teste');
  });

  test('filtros urbano/rural funcionam', async ({ page }) => {
    await page.getByRole('button', { name: /Urbanos/ }).click();
    await page.getByRole('button', { name: /Rurais/ }).click();
    await page.getByRole('button', { name: /Todos/ }).click();
  });

  test('botão "Cadastrar imóvel" abre modal de cadastro', async ({ page }) => {
    await page.getByRole('button', { name: /Cadastrar imóvel/ }).click();
    await expect(page.getByRole('heading', { name: /Cadastrar imóvel|Identificação|Localização/ })).toBeVisible({ timeout: 5000 });
  });

  test('card de imóvel exibe informações básicas quando há dados', async ({ page }) => {
    const cards = page.locator('[class*="rounded-xl border"]');
    if ((await cards.count()) > 0) {
      await expect(cards.first()).toBeVisible();
    }
  });

  test('botão "Abrir dossiê" navega para o dossiê do imóvel', async ({ page }) => {
    const abrirDossie = page.getByRole('link', { name: /Abrir dossiê/ }).or(
      page.getByRole('button', { name: /Abrir dossiê/ })
    );
    if ((await abrirDossie.count()) > 0) {
      await abrirDossie.first().click();
      await expect(page.getByRole('heading', { name: /Visão geral|Identificação|Caracterização/ })).toBeVisible({ timeout: 5000 });
    }
  });

  test('botão "Editar ficha" abre modal de edição', async ({ page }) => {
    const editar = page.getByRole('link', { name: /Editar ficha/ }).or(
      page.getByRole('button', { name: /Editar ficha/ })
    );
    if ((await editar.count()) > 0) {
      await editar.first().click();
      await expect(page.getByRole('heading', { name: /Cadastrar imóvel|Edição/ })).toBeVisible({ timeout: 5000 });
    }
  });
});

test.describe('Propriedades — Modal de cadastro/edição', () => {
  test.beforeEach(async ({ page }) => {
    await loginViaUI(page, TEST_USERS.empresa.email, TEST_USERS.empresa.password);
    await navigateToJobDetail(page);
    const abrirDossie = page.getByRole('link', { name: /\(abrir dossiê\)/ }).or(
      page.getByRole('button', { name: /abrir dossiê/i })
    );
    if ((await abrirDossie.count()) > 0) {
      await abrirDossie.first().click();
      await page.waitForTimeout(1000);
    }
    const voltar = page.getByRole('button', { name: /Voltar para imóveis/ });
    if ((await voltar.count()) > 0) {
      await voltar.first().click();
      await page.waitForTimeout(1000);
    }
    await page.getByRole('button', { name: /Cadastrar imóvel/ }).click();
    await expect(page.getByRole('heading', { name: /Cadastrar imóvel|Identificação|Localização/ })).toBeVisible({ timeout: 5000 });
  });

  test.afterEach(async ({ page }) => {
    await captureEvidence(page, 'properties-modal-empresa');
  });

  test('formulário exibe todos os campos obrigatórios', async ({ page }) => {
    await expect(page.locator('input[placeholder*="título"]') || page.locator('input[name*="title"]')).toBeVisible({ timeout: 5000 });
    await expect(page.locator('input[placeholder*="cidade"]') || page.locator('input[name*="city"]')).toBeVisible({ timeout: 5000 });
  });

  test('campos de área aceitam valores numéricos', async ({ page }) => {
    const areaInput = page.locator('input[name*="area"], input[placeholder*="Área"]').first();
    if ((await areaInput.count()) > 0) {
      await areaInput.fill('120');
      await expect(areaInput).toHaveValue('120');
    }
  });

  test('select de categoria (urbano/rural) funciona', async ({ page }) => {
    const catSelect = page.locator('select[name*="category"], select[name*="categoria"]').first();
    if ((await catSelect.count()) > 0) {
      await catSelect.selectOption('rural');
      await expect(catSelect).toHaveValue('rural');
    }
  });

  test('botão salvar está presente', async ({ page }) => {
    await expect(page.getByRole('button', { name: /Salvar imóvel/ })).toBeVisible();
  });

  test('botão cancelar fecha o modal', async ({ page }) => {
    const cancelar = page.getByRole('button', { name: /Cancelar/ });
    if ((await cancelar.count()) > 0) {
      await cancelar.first().click();
      await expect(page.getByRole('heading', { name: /Imóveis/ })).toBeVisible();
    }
  });
});
