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
 * Clica num card de "Acessos rápidos" do Dashboard.
 * Exemplos de label: 'Clientes e projetos', 'Trabalhos técnicos', 'Documentos e dossiês', 'Equipe e acessos'.
 */
export async function navigateToDashboardCard(page: Page, label: string): Promise<void> {
  await page.getByRole('button', { name: new RegExp(label, 'i') }).first().click();
  await page.waitForTimeout(1000);
}

/**
 * Carrega dados de demonstração ([DEMO]) a partir do dashboard da empresa.
 * Só funciona se o usuário tiver permissão org.manage (owner/admin).
 * Aguarda o término do seed (botão volta ao estado normal).
 * Tem timeout estendido para lidar com variações de rede.
 */
export async function loadDemoData(page: Page): Promise<void> {
  const btn = page.getByRole('button', { name: /Carregar dados \[DEMO\]/ });
  if ((await btn.count()) > 0 && (await btn.first().isVisible())) {
    await btn.first().click();
    // Aguarda o botão não estar mais em estado "Carregando..."
    // Timeout maior para lidar com variações de performance
    await page.waitForFunction(
      () => {
        const b = Array.from(document.querySelectorAll('button')).find(
          (el) => el.textContent?.includes('Carregar dados')
        );
        return b && !b.textContent!.includes('Carregando');
      },
      { timeout: 120000 }
    );
    await page.waitForTimeout(2000);
  }
}

/**
 * Navega até o JobDetailView através do Dashboard.
 * Fluxo: Dashboard → carrega dados [DEMO] se necessário → card "Trabalhos técnicos"
 * → primeiro job → JobDetailView.
 */
export async function navigateToJobDetail(page: Page): Promise<void> {
  await navigateToJobsList(page);
  // Clica no primeiro job para abrir o JobDetailView
  const cards = page.locator('[class*="group rounded-xl border"]');
  if ((await cards.count()) > 0 && (await cards.first().isVisible())) {
    await cards.first().click();
    await page.waitForTimeout(3000);
    // Aguarda o JobDetailView renderizar (aba Avaliação)
    await page.getByRole('button', { name: /Avaliação \(NBR 14653\)/ }).first().waitFor({ state: 'visible', timeout: 20000 });
  }
}

/**
 * Navega até o JobsListView através do Dashboard (sem abrir um job específico).
 * Fluxo: Dashboard → carrega dados [DEMO] se necessário → card "Trabalhos técnicos".
 */
export async function navigateToJobsList(page: Page): Promise<void> {
  await page.goto('/app');
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(2000);
  // Se não houver jobs, carrega dados de demonstração
  const jobsCount = page.locator('[class*="group rounded-xl border"]').count();
  if ((await jobsCount) === 0) {
    await loadDemoData(page);
    // Aguarda aparecimento dos cards (timeout estendido)
    await page.waitForSelector('[class*="group rounded-xl border"]', { timeout: 180000 }).catch(() => {});
  }
  // Clica no card "Trabalhos técnicos" do dashboard para ir ao JobsListView
  await navigateToDashboardCard(page, 'Trabalhos técnicos');
  // Aguarda o h1 específico do JobsListView (não o do Dashboard)
  await page.getByRole('heading', { name: /Trabalhos técnicos/ }).first().waitFor({ state: 'visible', timeout: 30000 });
  await page.waitForTimeout(2000);
}

/**
 * Navega para o dashboard da empresa (/app).
 */
export async function navigateToDashboard(page: Page): Promise<void> {
  await page.goto('/app');
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(1500);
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
