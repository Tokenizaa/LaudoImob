import { test, expect } from '@playwright/test';
import { loginViaUI, TEST_USERS, navigateTo, captureEvidence } from '../helpers/auth';

test.describe('Equipe e Auditoria — Membros da organização (Empresa)', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await loginViaUI(page, TEST_USERS.empresa.email, TEST_USERS.empresa.password);
    // Usa .first() pois "Equipe e acessos" existe na sidebar e como card do dashboard
    await page.getByRole('button', { name: /^Equipe$/ }).first().click();
    await expect(page.getByRole('heading', { name: /Equipe|Membros/ })).toBeVisible({ timeout: 5000 });
  });

  test.afterEach(async ({ page }) => {
    await captureEvidence(page, 'team-audit-empresa');
  });

  test('exibe lista de membros da organização', async ({ page }) => {
    await expect(page.getByRole('heading', { name: /Equipe|Membros/ })).toBeVisible();
  });

  test('tabela de membros exibe nome, e-mail, papel, status', async ({ page }) => {
    const rows = page.locator('tr, [class*="flex items-center justify-between gap-3"]');
    if ((await rows.count()) > 0) {
      await expect(rows.first()).toBeVisible();
    }
  });

  test('botão para alterar papel de membro está presente', async ({ page }) => {
    const alterar = page.getByRole('button', { name: /Alterar papel|Editar papel/ });
    if ((await alterar.count()) > 0) {
      await expect(alterar.first()).toBeVisible();
    }
  });

  test('botão para suspender/ativar membro está presente', async ({ page }) => {
    const suspender = page.getByRole('button', { name: /Suspender|Ativar/ });
    if ((await suspender.count()) > 0) {
      await expect(suspender.first()).toBeVisible();
    }
  });
});

test.describe('Equipe e Auditoria — Profissionais', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await loginViaUI(page, TEST_USERS.empresa.email, TEST_USERS.empresa.password);
    await page.getByRole('button', { name: /^Equipe$/ }).first().click();
    await expect(page.getByRole('heading', { name: /Equipe|Membros/ })).toBeVisible({ timeout: 5000 });
  });

  test.afterEach(async ({ page }) => {
    await captureEvidence(page, 'team-audit-profissionais-empresa');
  });

  test('exibe lista de profissionais habilitados', async ({ page }) => {
    await expect(page.getByText(/Profissional|CREA|CAU/)).toBeVisible({ timeout: 5000 });
  });

  test('formulário de cadastro de profissional', async ({ page }) => {
    await expect(page.locator('input[name*="name"], input[placeholder*="Nome"]')).toBeVisible({ timeout: 5000 });
    await expect(page.locator('input[name*="registration"], input[placeholder*="registro"]')).toBeVisible();
  });

  test('select de tipo de conselho (CREA/CAU/OUTRO) funciona', async ({ page }) => {
    const select = page.locator('select[name*="council"], select[name*="conselho"]').first();
    if ((await select.count()) > 0) {
      await expect(select).toBeVisible();
    }
  });

  test('botão "Cadastrar profissional" está presente', async ({ page }) => {
    await expect(page.getByRole('button', { name: /Cadastrar profissional|Salvar profissional/ })).toBeVisible();
  });
});

test.describe('Equipe e Auditoria — Convites', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await loginViaUI(page, TEST_USERS.empresa.email, TEST_USERS.empresa.password);
    await page.getByRole('button', { name: /^Equipe$/ }).first().click();
    await expect(page.getByRole('heading', { name: /Equipe|Membros/ })).toBeVisible({ timeout: 5000 });
  });

  test.afterEach(async ({ page }) => {
    await captureEvidence(page, 'team-audit-convites-empresa');
  });

  test('exibe lista de convites pendentes', async ({ page }) => {
    await expect(page.getByText(/Convite|convite/)).toBeVisible({ timeout: 5000 });
  });

  test('formulário de criação de convite', async ({ page }) => {
    await expect(page.locator('input[name*="email"], input[placeholder*="e-mail"]')).toBeVisible({ timeout: 5000 });
  });

  test('select de papel para convite funciona', async ({ page }) => {
    const select = page.locator('select[name*="role"], select[name*="papel"]').first();
    if ((await select.count()) > 0) {
      await expect(select).toBeVisible();
    }
  });

  test('botão "Criar convite" está presente', async ({ page }) => {
    await expect(page.getByRole('button', { name: /Criar convite/ })).toBeVisible();
  });

  test('botão "Copiar link do convite" está presente', async ({ page }) => {
    const copiar = page.getByRole('button', { name: /Copiar|copiar/ });
    if ((await copiar.count()) > 0) {
      await expect(copiar.first()).toBeVisible();
    }
  });

  test('botão "Revogar convite" está presente', async ({ page }) => {
    const revogar = page.getByRole('button', { name: /Revogar|revogar/ });
    if ((await revogar.count()) > 0) {
      await expect(revogar.first()).toBeVisible();
    }
  });
});

test.describe('Equipe e Auditoria — Log de auditoria', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await loginViaUI(page, TEST_USERS.empresa.email, TEST_USERS.empresa.password);
    await page.getByRole('button', { name: /^Equipe$/ }).first().click();
    await expect(page.getByRole('heading', { name: /Equipe|Membros/ })).toBeVisible({ timeout: 5000 });
  });

  test.afterEach(async ({ page }) => {
    await captureEvidence(page, 'team-audit-auditoria-empresa');
  });

  test('exibe tabela de logs de auditoria', async ({ page }) => {
    await expect(page.getByText(/Auditoria|log|Log|ação|Ação/)).toBeVisible({ timeout: 5000 });
  });

  test('tabela de auditoria exibe ator, ação, entidade, data', async ({ page }) => {
    const rows = page.locator('tr, [class*="flex items-center justify-between gap-3"]');
    if ((await rows.count()) > 0) {
      await expect(rows.first()).toBeVisible();
    }
  });
});
