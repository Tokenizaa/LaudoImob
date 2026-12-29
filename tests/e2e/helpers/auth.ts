import { test as base, type Page, expect } from '@playwright/test';
import dotenv from 'dotenv';

// Carrega variáveis de ambiente do .env para uso nos testes E2E
dotenv.config();

export type UserRole = 'visitor' | 'superadmin' | 'owner' | 'admin' | 'gestor' | 'revisor' | 'profissional' | 'avaliador' | 'perito' | 'colaborador' | 'consulta';

export interface TestUser {
  role: UserRole;
  email: string;
  password: string;
}

export const TEST_USERS: Record<string, TestUser> = {
  superadmin: {
    role: 'superadmin',
    email: process.env.TEST_ADMIN_EMAIL || '',
    password: process.env.TEST_ADMIN_PASSWORD || '',
  },
  empresa: {
    role: 'owner',
    email: process.env.TEST_EMPRESA_EMAIL || '',
    password: process.env.TEST_EMPRESA_PASSWORD || '',
  },
};

/**
 * Faz login via UI preenchendo o formulário de login em /entrar.
 */
export async function loginViaUI(page: Page, email: string, password: string): Promise<void> {
  await page.goto('/entrar');
  await page.locator('#login-email').fill(email);
  await page.locator('#login-password').fill(password);
  await page.getByRole('button', { name: /^Entrar$/ }).click();
  // Aguarda estabilização da página após login (navegação client-side via replaceState)
  await page.waitForTimeout(6000);
}

/**
 * Faz logout clicando no botão Sair.
 */
export async function logout(page: Page): Promise<void> {
  const sairBtn = page.getByRole('button', { name: /Sair/ }).first();
  if (await sairBtn.isVisible()) {
    await sairBtn.click();
  }
  await page.waitForURL(/^\/entrar/, { timeout: 15000 });
}

/**
 * Navega para uma seção da sidebar (usa .first() para evitar strict mode).
 */
export async function navigateTo(page: Page, key: string): Promise<void> {
  await page.getByRole('button', { name: new RegExp(key, 'i') }).first().click();
}

/**
 * Verifica se um elemento está visível e habilitado.
 */
export async function expectInteractive(locator: ReturnType<Page['locator']>): Promise<void> {
  await expect(locator).toBeVisible();
  await expect(locator).toBeEnabled();
}

/**
 * Tira screenshot nomeado para evidências.
 */
export async function captureEvidence(page: Page, name: string): Promise<void> {
  await page.screenshot({ path: `tests/e2e/evidence/${name}.png`, fullPage: true });
}

export const test = base.extend<{ user: TestUser | null }>({
  user: [async ({}, use) => {
    use(null);
  }, { scope: 'test' }],
});
