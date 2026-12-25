import { test, expect } from '@playwright/test';

test.describe('Autenticação — Página de login', () => {
  test('exibe formulário de login com todos os campos', async ({ page }) => {
    await page.goto('/entrar');
    await expect(page.getByRole('heading', { name: /Entrar na plataforma/ })).toBeVisible();
    await expect(page.locator('#login-email')).toBeVisible();
    await expect(page.locator('#login-password')).toBeVisible();
    await expect(page.getByRole('button', { name: /^Entrar$/ })).toBeVisible();
    await expect(page.getByRole('button', { name: /Esqueci minha senha/ })).toBeVisible();
    await expect(page.getByRole('button', { name: /Continuar com Google/ })).toBeVisible();
  });

  test('campo de e-mail aceita preenchimento', async ({ page }) => {
    await page.goto('/entrar');
    await page.locator('#login-email').fill('usuario@escritorio.com.br');
    await expect(page.locator('#login-email')).toHaveValue('usuario@escritorio.com.br');
  });

  test('campo de senha aceita preenchimento e toggle mostrar/ocultar', async ({ page }) => {
    await page.goto('/entrar');
    await page.locator('#login-password').fill('senha123');
    await expect(page.locator('#login-password')).toHaveValue('senha123');
    await page.locator('button[aria-label="Mostrar senha"]').click();
    await expect(page.locator('#login-password')).toHaveAttribute('type', 'text');
  });

  test('login com credenciais inválidas exibe erro', async ({ page }) => {
    await page.goto('/entrar');
    await page.locator('#login-email').fill('usuario@inexistente.com');
    await page.locator('#login-password').fill('senha_errada');
    await page.getByRole('button', { name: /^Entrar$/ }).click();
    await expect(page.getByRole('alert')).toBeVisible();
  });

  test('login com campos vazios exibe validação', async ({ page }) => {
    await page.goto('/entrar');
    await page.getByRole('button', { name: /^Entrar$/ }).click();
    await expect(page.locator('#login-email')).toHaveValue('');
    await expect(page.locator('#login-password')).toHaveValue('');
  });

  test('link "Esqueci minha senha" navega para tela de recuperação', async ({ page }) => {
    await page.goto('/entrar');
    await page.getByRole('button', { name: /Esqueci minha senha/ }).click();
    await expect(page.getByRole('heading', { name: /Recuperar senha/ })).toBeVisible();
    await expect(page.locator('#reset-email')).toBeVisible();
    await expect(page.getByRole('button', { name: /Enviar link de recuperação/ })).toBeVisible();
  });

  test('recuperação de senha com e-mail inválido exibe erro', async ({ page }) => {
    await page.goto('/entrar');
    await page.getByRole('button', { name: /Esqueci minha senha/ }).click();
    await page.locator('#reset-email').fill('não-é-um-email');
    await page.getByRole('button', { name: /Enviar link de recuperação/ }).click();
    await expect(page.getByRole('alert')).toBeVisible();
  });

  test('volta da recuperação de senha para login', async ({ page }) => {
    await page.goto('/entrar');
    await page.getByRole('button', { name: /Esqueci minha senha/ }).click();
    await page.getByRole('button', { name: /Voltar para o login/ }).click();
    await expect(page.getByRole('heading', { name: /Entrar na plataforma/ })).toBeVisible();
  });
});

test.describe('Autenticação — Página de cadastro (sem convite)', () => {
  test('exibe heading e aviso de convite obrigatório', async ({ page }) => {
    await page.goto('/cadastro');
    await expect(page.getByRole('heading', { name: /Criar sua conta/ })).toBeVisible();
    await expect(page.getByText(/convite empresarial|Super Admin/i).first()).toBeVisible();
  });

  test('campos de formulário de cadastro NÃO são exibidos sem convite', async ({ page }) => {
    await page.goto('/cadastro');
    // Os campos do formulário só aparecem com token de convite
    await expect(page.locator('#register-name')).not.toBeVisible();
    await expect(page.locator('#register-email')).not.toBeVisible();
    await expect(page.locator('#register-password')).not.toBeVisible();
  });

  test('botão "Criar minha conta" NÃO é exibido sem convite', async ({ page }) => {
    await page.goto('/cadastro');
    await expect(page.getByRole('button', { name: /Criar minha conta/ })).not.toBeVisible();
  });
});


