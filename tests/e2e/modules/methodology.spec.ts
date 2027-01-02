import { test, expect } from '@playwright/test';
import { TEST_USERS, loginViaUI, captureEvidence } from '../helpers/auth';

const clientName = process.env.TEST_METHODOLOGY_CLIENT_NAME || '';
const jobTitle = process.env.TEST_METHODOLOGY_JOB_TITLE || '';
const hasMethodologyFixture = Boolean(
  TEST_USERS.empresa.email &&
  TEST_USERS.empresa.password &&
  clientName &&
  jobTitle,
);

test.describe('Catálogo metodológico — trabalho de avaliação', () => {
  test.beforeEach(async ({ page }) => {
    test.skip(
      !hasMethodologyFixture,
      'Configure TEST_EMPRESA_EMAIL, TEST_EMPRESA_PASSWORD, TEST_METHODOLOGY_CLIENT_NAME e TEST_METHODOLOGY_JOB_TITLE para executar o E2E autenticado.',
    );
    await loginViaUI(page, TEST_USERS.empresa.email, TEST_USERS.empresa.password);
    await page.getByRole('button', { name: /Operação/ }).first().click();
    const client = page.getByRole('button', { name: new RegExp(clientName, 'i') }).first();
    await expect(client).toBeVisible({ timeout: 15000 });
    await client.click();
    const project = page.locator('article').filter({ hasText: jobTitle }).first();
    await expect(project).toBeVisible({ timeout: 10000 });
    await project.getByRole('button', { name: /Análise metodológica/ }).click();
    await expect(page.getByRole('dialog', { name: /Análise metodológica/ })).toBeVisible({ timeout: 10000 });
  });

  test.afterEach(async ({ page }) => {
    if (hasMethodologyFixture) await captureEvidence(page, 'methodology-workspace');
  });

  test('apresenta os seis métodos do catálogo versionado', async ({ page }) => {
    const dialog = page.getByRole('dialog', { name: /Análise metodológica/ });
    await expect(dialog.getByRole('heading', { name: /Métodos e aplicabilidade/ })).toBeVisible();
    await expect(dialog.getByRole('button', { name: /Método Comparativo Direto/ })).toBeVisible();
    await expect(dialog.getByRole('button', { name: /Método Involutivo/ })).toBeVisible();
    await expect(dialog.getByRole('button', { name: /Método Evolutivo/ })).toBeVisible();
    await expect(dialog.getByRole('button', { name: /Capitalização da Renda/ })).toBeVisible();
    await expect(dialog.getByRole('button', { name: /Comparação Direta de Custo/ })).toBeVisible();
    await expect(dialog.getByRole('button', { name: /Quantificação de Custo/ })).toBeVisible();
  });

  test('bloqueia confirmação profissional sem fonte normativa primária', async ({ page }) => {
    const dialog = page.getByRole('dialog', { name: /Análise metodológica/ });
    await expect(dialog.getByText(/Gate de fonte normativa primária/)).toBeVisible();
    await expect(dialog.getByText(/confirmação profissional e a execução de cálculo estão bloqueadas/i)).toBeVisible();
    await expect(dialog.getByText(/confirmo que analisei a fundamentação técnica primária aprovada/i)).toBeVisible();
  });

  test('mostra lacunas e não usa amostras declaradas como evidência verificada', async ({ page }) => {
    const dialog = page.getByRole('dialog', { name: /Análise metodológica/ });
    await expect(dialog.getByText(/Evidência insuficiente/).first()).toBeVisible();
    await expect(dialog.getByText(/Evidência ausente:|Evidência ainda não verificada:/i).first()).toBeVisible();
  });
});
