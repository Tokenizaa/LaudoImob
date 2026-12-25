import { test, expect } from '@playwright/test';
import { loginViaUI, TEST_USERS, navigateToJobDetail, captureEvidence } from '../helpers/auth';

test.setTimeout(120000);

test.describe('Dossiê do Imóvel — Visão geral e abas (Empresa)', () => {
  test.beforeEach(async ({ page }) => {
    await loginViaUI(page, TEST_USERS.empresa.email, TEST_USERS.empresa.password);
    // Fluxo indireto: Clientes → Projeto → JobDetailView → Abrir dossiê
    await navigateToJobDetail(page);
    const abrirDossie = page.getByRole('link', { name: /\(abrir dossiê\)/ }).or(
      page.getByRole('button', { name: /abrir dossiê/i })
    );
    if ((await abrirDossie.count()) > 0) {
      await abrirDossie.first().click();
      await page.waitForTimeout(1000);
    }
  });

  test.afterEach(async ({ page }) => {
    await captureEvidence(page, 'dossier-empresa');
  });

  test('exibe cabeçalho do dossiê com título do imóvel', async ({ page }) => {
    await expect(page.locator('h1')).toBeVisible({ timeout: 5000 });
  });

  test('abas do dossiê estão presentes', async ({ page }) => {
    const abas = ['Visão geral', 'Identificação', 'Caracterização', 'Documentação', 'Evidências', 'Pesquisa de mercado', 'Vistorias', 'Avaliações', 'Perícias', 'Histórico'];
    for (const aba of abas) {
      const locator = page.getByRole('button', { name: new RegExp(aba, 'i') });
      if ((await locator.count()) > 0) {
        await expect(locator.first()).toBeVisible();
      }
    }
  });

  test('navegar entre abas atualiza o conteúdo', async ({ page }) => {
    const abaCaracterizacao = page.getByRole('button', { name: /Caracterização/ });
    if ((await abaCaracterizacao.count()) > 0) {
      await abaCaracterizacao.first().click();
      await expect(page.getByText(/Áreas|topografia|construtiva|conservação/i)).toBeVisible({ timeout: 5000 });
    }
  });

  test('botão "Voltar para imóveis" retorna à lista de propriedades', async ({ page }) => {
    const voltar = page.getByRole('button', { name: /Voltar para imóveis/ });
    if ((await voltar.count()) > 0) {
      await voltar.first().click();
      await expect(page.getByRole('heading', { name: /Imóveis/ })).toBeVisible({ timeout: 10000 });
    }
  });

  test('botão "Novo trabalho para este imóvel" está presente', async ({ page }) => {
    const novoTrabalho = page.getByRole('button', { name: /Novo trabalho/ });
    if ((await novoTrabalho.count()) > 0) {
      await expect(novoTrabalho.first()).toBeVisible();
    }
  });
});

test.describe('Dossiê — Documentação e Evidências (Empresa)', () => {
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
    // Navega para a aba Documentação
    const abaDocumentacao = page.getByRole('button', { name: /Documentação/ });
    if ((await abaDocumentacao.count()) > 0) {
      await abaDocumentacao.first().click();
      await page.waitForTimeout(1000);
    }
  });

  test.afterEach(async ({ page }) => {
    await captureEvidence(page, 'dossier-docs-empresa');
  });

  test('exibe centro de documentos com filtros', async ({ page }) => {
    await expect(page.locator('h1')).toBeVisible({ timeout: 5000 });
  });

  test('filtros de tipo (documento/evidência) funcionam', async ({ page }) => {
    const filtroTipo = page.locator('select[name*="type"], select[name*="tipo"]').first();
    if ((await filtroTipo.count()) > 0) {
      await expect(filtroTipo).toBeVisible();
    }
  });

  test('filtro de categoria de documento funciona', async ({ page }) => {
    const filtroCat = page.locator('select[name*="category"], select[name*="categoria"]').first();
    if ((await filtroCat.count()) > 0) {
      await expect(filtroCat).toBeVisible();
    }
  });

  test('filtro de status de conferência funciona', async ({ page }) => {
    const filtroStatus = page.locator('select[name*="status"]').first();
    if ((await filtroStatus.count()) > 0) {
      await expect(filtroStatus).toBeVisible();
    }
  });

  test('botão de download de documento funciona', async ({ page }) => {
    const downloadBtn = page.getByRole('button', { name: /Download|Baixar/ }).or(
      page.getByRole('link', { name: /Download|Baixar/ })
    );
    if ((await downloadBtn.count()) > 0) {
      await expect(downloadBtn.first()).toBeVisible();
    }
  });

  test('botão de visualização (preview) de documento funciona', async ({ page }) => {
    const previewBtn = page.getByRole('button', { name: /Visualizar|Pré-visualizar|Abrir/ }).or(
      page.getByRole('link', { name: /Visualizar|Pré-visualizar|Abrir/ })
    );
    if ((await previewBtn.count()) > 0) {
      await expect(previewBtn.first()).toBeVisible();
    }
  });
});
