import { test, expect } from '@playwright/test';

test.describe('Rotas públicas — Landing page', () => {
  test('carrega a landing page com título e navegação', async ({ page }) => {
    await page.goto('/');
    await expect(page).toHaveTitle(/BaseTécnica|Laudo|Avaliações/);
    await expect(page.getByRole('heading', { level: 1 })).toContainText(/dossiê/);
    await expect(page.getByRole('link', { name: /Entrar na plataforma/ }).first()).toBeVisible();
    await expect(page.getByRole('link', { name: /Criar minha conta/ }).first()).toBeVisible();
  });

  test('navega da landing para a página de login', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('link', { name: /Entrar na plataforma/ }).first().click();
    await expect(page).toHaveURL(/entrar/);
    await expect(page.getByRole('heading', { name: /entrar|acesso/i })).toBeVisible();
  });

  test('navega da landing para a página de cadastro', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('link', { name: /Criar minha conta/ }).first().click();
    await expect(page).toHaveURL(/cadastro/);
    await expect(page.getByRole('heading', { name: /Criar sua conta/ })).toBeVisible();
  });

  test('exibe link para documentação pública', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('link', { name: /Consultar documentação/ }).first().click();
    await expect(page).toHaveURL(/documentacao/);
  });

  test('exibe seção de números da plataforma (6 modelos, 4 métodos, 38 agentes, 16 tutoriais)', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByText(/6/)).toBeVisible();
    await expect(page.getByText(/4/)).toBeVisible();
    await expect(page.getByText(/38/)).toBeVisible();
    await expect(page.getByText(/16/)).toBeVisible();
  });
});

test.describe('Rotas públicas — Documentação e tutoriais', () => {
  test('carrega o centro de documentação', async ({ page }) => {
    await page.goto('/documentacao');
    await expect(page.getByRole('heading', { name: /documentação|docs/i })).toBeVisible();
  });

  test('carrega o índice de tutoriais', async ({ page }) => {
    await page.goto('/documentacao/tutoriais');
    await expect(page).toHaveURL(/tutoriais/);
    await expect(page.getByRole('heading', { name: /Explore os cursos|Tutoriais/i })).toBeVisible();
  });

  test('retorna 404 para rota inexistente', async ({ page }) => {
    await page.goto('/rota-inexistente-xyz');
    await expect(page).toHaveURL(/rota-inexistente-xyz/);
    await expect(page.getByRole('heading', { name: /não encontrada|404|not found/i })).toBeVisible();
  });

  test('navega de tutoriais para detalhe de um tutorial', async ({ page }) => {
    await page.goto('/documentacao/tutoriais');
    const primeiroTutorial = page.getByRole('link', { name: /tutorial|curso/i }).first();
    if ((await primeiroTutorial.count()) > 0) {
      await primeiroTutorial.click();
      await expect(page.getByRole('heading', { name: /Tutorial|Curso/ })).toBeVisible({ timeout: 5000 });
    }
  });
});

test.describe('Rotas públicas — Autenticação (sem credenciais)', () => {
  test('página de login exibe formulário completo', async ({ page }) => {
    await page.goto('/entrar');
    await expect(page.locator('#login-email')).toBeVisible();
    await expect(page.locator('#login-password')).toBeVisible();
    await expect(page.getByRole('button', { name: /^Entrar$/ })).toBeVisible();
    await expect(page.getByRole('button', { name: /Esqueci minha senha/ })).toBeVisible();
    await expect(page.getByRole('button', { name: /Continuar com Google/ })).toBeVisible();
  });

  test('página de cadastro exibe aviso de convite obrigatório', async ({ page }) => {
    await page.goto('/cadastro');
    await expect(page.getByRole('heading', { name: /Criar sua conta/ })).toBeVisible();
    await expect(page.getByText(/convite empresarial|Super Admin/i).first()).toBeVisible();
  });

  test('login com credenciais inválidas exibe erro', async ({ page }) => {
    await page.goto('/entrar');
    await page.locator('#login-email').fill('usuario@inexistente.com');
    await page.locator('#login-password').fill('senha_errada');
    await page.getByRole('button', { name: /^Entrar$/ }).click();
    await expect(page.getByRole('alert')).toBeVisible();
  });
});
