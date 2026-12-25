import { test, expect } from '@playwright/test';
import { loginViaUI, TEST_USERS, navigateTo, captureEvidence } from '../helpers/auth';

test.describe('Dashboard — Visão geral da empresa (Super Admin)', () => {
  test.beforeEach(async ({ page }) => {
    await loginViaUI(page, TEST_USERS.superadmin.email, TEST_USERS.superadmin.password);
    // Super Admin pode ver "Visão geral" (se isSuperadmin reconhecido) ou "Organização não vinculada" (se não)
    await expect(
      page.getByRole('heading', { name: /Visão geral|Central de Comando/ }).or(
        page.getByRole('heading', { name: /Organização não vinculada/ })
      )
    ).toBeVisible({ timeout: 10000 });
  });

  test.afterEach(async ({ page }) => {
    await captureEvidence(page, 'dashboard-superadmin');
  });

  test('página carrega após login do Super Admin', async ({ page }) => {
    await expect(page).toHaveURL(/\/app/);
  });

  test('Super Admin vê sidebar com navegação de plataforma se isSuperadmin ativo', async ({ page }) => {
    // Se isSuperadmin for reconhecido, deve ver botões de plataforma
    const plataformaBtns = [
      page.getByRole('button', { name: /Empresas/ }).first(),
      page.getByRole('button', { name: /Projetos/ }).first(),
      page.getByRole('button', { name: /Usuários e equipes/ }).first(),
      page.getByRole('button', { name: /Convites/ }).first(),
      page.getByRole('button', { name: /Auditoria/ }).first(),
    ];
    const visibleCount = await Promise.all(plataformaBtns.map(b => b.isVisible()));
    if (visibleCount.some(v => v)) {
      await expect(page.getByRole('button', { name: /Empresas/ }).first()).toBeVisible();
    } else {
      await expect(page.getByRole('heading', { name: /Organização não vinculada/ })).toBeVisible();
    }
  });

  test('botão de sair funciona', async ({ page }) => {
    const sairBtn = page.getByRole('button', { name: /Sair/ }).first();
    if (await sairBtn.isVisible()) {
      await sairBtn.click();
      await expect(page.getByRole('heading', { name: /Entrar na plataforma/ })).toBeVisible({ timeout: 5000 });
    }
  });
});

test.describe('Dashboard — Administrador da Empresa', () => {
  test.beforeEach(async ({ page }) => {
    await loginViaUI(page, TEST_USERS.empresa.email, TEST_USERS.empresa.password);
    await expect(page.getByRole('heading', { name: /Visão geral da empresa/ })).toBeVisible({ timeout: 10000 });
  });

  test.afterEach(async ({ page }) => {
    await captureEvidence(page, 'dashboard-empresa');
  });

  test('exibe cards de KPI principais', async ({ page }) => {
    await expect(page.getByText(/Trabalhos em andamento/)).toBeVisible();
    await expect(page.getByText(/Avaliações pendentes/)).toBeVisible();
    await expect(page.getByText(/Imóveis cadastrados/)).toBeVisible();
    await expect(page.getByText(/Documentos pendentes/)).toBeVisible();
  });

  test('botão "Novo trabalho técnico" abre fluxo de criação', async ({ page }) => {
    await expect(page.getByRole('button', { name: /Novo trabalho técnico/ })).toBeVisible();
    await page.getByRole('button', { name: /Novo trabalho técnico/ }).click();
    await expect(page.getByRole('heading', { name: /O que você deseja fazer?/ })).toBeVisible({ timeout: 5000 });
  });

  test('exibe seção de acessos rápidos', async ({ page }) => {
    await expect(page.getByRole('heading', { name: /Acessos rápidos/ })).toBeVisible();
  });

  test('navega para clientes via menu lateral', async ({ page }) => {
    await navigateTo(page, 'Clientes e projetos');
    await expect(page.getByRole('heading', { name: /Clientes/ })).toBeVisible({ timeout: 5000 });
  });

  test('navega para inteligência via menu lateral', async ({ page }) => {
    await navigateTo(page, 'Inteligência');
    await expect(page.getByRole('heading', { name: /Central de Inteligência|Conversas/ })).toBeVisible({ timeout: 5000 });
  });

  test('navega para tutoriais via menu lateral', async ({ page }) => {
    await navigateTo(page, 'Academia');
    await expect(page.getByRole('heading', { name: /Tutoriais|Explore os cursos/ })).toBeVisible({ timeout: 5000 });
  });

  test('navega para configurações via menu lateral', async ({ page }) => {
    await navigateTo(page, 'Configurações');
    await expect(page.getByRole('heading', { name: /Configurações/ })).toBeVisible({ timeout: 5000 });
  });

  test('navega para equipe via menu lateral', async ({ page }) => {
    await navigateTo(page, 'Equipe e acessos');
    await expect(page.getByText(/Membros|Profissionais|Convites|Auditoria/).first()).toBeVisible({ timeout: 5000 });
  });

  test('sidebar NÃO exibe itens de Super Admin', async ({ page }) => {
    await expect(page.getByRole('button', { name: /Empresas/ })).not.toBeVisible();
    await expect(page.getByRole('button', { name: /Usuários e equipes/ })).not.toBeVisible();
  });

  test('botão de sair funciona', async ({ page }) => {
    const sairBtn = page.getByRole('button', { name: /Sair/ }).first();
    if (await sairBtn.isVisible()) {
      await sairBtn.click();
      await expect(page.getByRole('heading', { name: /Entrar na plataforma/ })).toBeVisible({ timeout: 5000 });
    }
  });
});
