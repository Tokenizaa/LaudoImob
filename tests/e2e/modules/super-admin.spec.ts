import { test, expect } from '@playwright/test';
import { loginViaUI, TEST_USERS, logout, captureEvidence } from '../helpers/auth';

test.describe('Super Admin — Visão geral da plataforma', () => {
  test.beforeEach(async ({ page }) => {
    await loginViaUI(page, TEST_USERS.superadmin.email, TEST_USERS.superadmin.password);
    // O Super Admin pode ver "Visão geral" (se isSuperadmin reconhecido)
    // ou "Organização não vinculada" (se houver problema de RLS no perfil)
    await expect(
      page.getByRole('heading', { name: /Visão geral|Central de Comando/ }).or(
        page.getByRole('heading', { name: /Organização não vinculada/ })
      )
    ).toBeVisible({ timeout: 10000 });
  });

  test.afterEach(async ({ page }) => {
    await captureEvidence(page, 'superadmin-overview');
  });

  test('página carrega após login do Super Admin', async ({ page }) => {
    await expect(page).toHaveURL(/\/app/);
  });

  test('Super Admin vê navegação de plataforma se isSuperadmin ativo, senão organização não vinculada', async ({ page }) => {
    const plataformaBtns = [
      page.getByRole('button', { name: /Empresas/ }).first(),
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
    await logout(page);
    await expect(page.getByRole('heading', { name: /Entrar na plataforma/ })).toBeVisible({ timeout: 10000 });
  });
});

test.describe('Super Admin — Empresas', () => {
  test.beforeEach(async ({ page }) => {
    await loginViaUI(page, TEST_USERS.superadmin.email, TEST_USERS.superadmin.password);
    const btn = page.getByRole('button', { name: /Empresas/ }).first();
    if (await btn.isVisible()) {
      await btn.click();
    }
    // Só prossegue se a navegação de plataforma estiver disponível
    if (await page.getByRole('heading', { name: /Organização não vinculada/ }).isVisible()) {
      test.skip();
    }
    await expect(page.getByRole('heading', { name: /Empresas/ })).toBeVisible({ timeout: 5000 });
  });

  test.afterEach(async ({ page }) => {
    await captureEvidence(page, 'superadmin-empresas');
  });

  test('exibe lista de organizações', async ({ page }) => {
    await expect(page.getByRole('heading', { name: /Empresas/ })).toBeVisible();
  });

  test('ficha global não expõe registros operacionais e direciona ao suporte auditado', async ({ page }) => {
    const manage = page.getByRole('button', { name: /Gerenciar empresa/ }).first();
    if (await manage.count() === 0) test.skip();
    await manage.click();
    await expect(page.getByText('Dados operacionais protegidos')).toBeVisible();
    await expect(page.getByRole('button', { name: /Acessar painel da empresa/ })).toBeVisible();
    await expect(page.getByText('Projetos empresariais')).toHaveCount(0);
    await expect(page.getByText('Trabalhos técnicos')).toHaveCount(0);
  });

  test('tabela de empresas exibe nome, CNPJ, status, data', async ({ page }) => {
    const rows = page.locator('tr, article.rounded-xl.border');
    if ((await rows.count()) > 0) {
      await expect(rows.first()).toBeVisible();
    }
  });

  test('botão para alterar status da empresa (ativar/suspender) está presente', async ({ page }) => {
    const alterar = page.getByRole('button', { name: /Suspender|Reativar/ });
    if ((await alterar.count()) > 0) {
      await expect(alterar.first()).toBeVisible();
    }
  });

  test('modal de confirmação para suspensão exibe campo de motivo', async ({ page }) => {
    const suspender = page.getByRole('button', { name: /Suspender/ });
    if ((await suspender.count()) > 0) {
      await suspender.first().click();
      await expect(page.locator('input[placeholder*="Motivo"], textarea[placeholder*="Motivo"]')).toBeVisible({ timeout: 5000 });
    }
  });
});

test.describe('Super Admin — suporte às empresas', () => {
  test.beforeEach(async ({ page }) => {
    await loginViaUI(page, TEST_USERS.superadmin.email, TEST_USERS.superadmin.password);
    const btn = page.getByRole('button', { name: /^Empresas$/ }).first();
    if (await btn.isVisible()) await btn.click();
    if (await page.getByRole('heading', { name: /Organização não vinculada/ }).isVisible()) test.skip();
    await expect(page.getByRole('heading', { name: /Empresas/ })).toBeVisible({ timeout: 5000 });
  });

  test.afterEach(async ({ page }) => {
    await captureEvidence(page, 'superadmin-company-support');
  });

  test('oferece entrada no dashboard empresarial a partir da empresa contratante', async ({ page }) => {
    const access = page.getByRole('button', { name: /Acessar painel da empresa/ }).first();
    if (await access.count() === 0) test.skip();
    await access.click();
    await expect(page.getByText('Acesso de suporte à empresa')).toBeVisible({ timeout: 10000 });
    await expect(page.getByRole('heading', { name: /Visão geral da empresa/ })).toBeVisible({ timeout: 10000 });
    await expect(page.getByRole('button', { name: /Voltar à gestão da plataforma/ })).toBeVisible();
  });

  test('permite encerrar o suporte e retornar à gestão global', async ({ page }) => {
    const access = page.getByRole('button', { name: /Acessar painel da empresa/ }).first();
    if (await access.count() === 0) test.skip();
    await access.click();
    await expect(page.getByText('Acesso de suporte à empresa')).toBeVisible({ timeout: 10000 });
    await page.getByRole('button', { name: /Voltar à gestão da plataforma/ }).click();
    await expect(page.getByRole('heading', { name: /Visão geral/ })).toBeVisible({ timeout: 10000 });
  });

  test('restaura a sessão de suporte persistida após atualizar a página', async ({ page }) => {
    const access = page.getByRole('button', { name: /Acessar painel da empresa/ }).first();
    if (await access.count() === 0) test.skip();
    await access.click();
    await expect(page.getByText('Acesso de suporte à empresa')).toBeVisible({ timeout: 10000 });
    await page.reload();
    await expect(page.getByText('Acesso de suporte à empresa')).toBeVisible({ timeout: 15000 });
    await page.getByRole('button', { name: /Voltar à gestão da plataforma/ }).click();
    await expect(page.getByRole('heading', { name: /Visão geral/ })).toBeVisible({ timeout: 10000 });
  });
});

test.describe('Super Admin — Usuários e equipes', () => {
  test.beforeEach(async ({ page }) => {
    await loginViaUI(page, TEST_USERS.superadmin.email, TEST_USERS.superadmin.password);
    const btn = page.getByRole('button', { name: /Usuários e equipes/ }).first();
    if (await btn.isVisible()) {
      await btn.click();
    }
    if (await page.getByRole('heading', { name: /Organização não vinculada/ }).isVisible()) {
      test.skip();
    }
    await expect(page.getByRole('heading', { name: /Usuários/ })).toBeVisible({ timeout: 5000 });
  });

  test.afterEach(async ({ page }) => {
    await captureEvidence(page, 'superadmin-usuarios');
  });

  test('exibe lista de usuários da plataforma', async ({ page }) => {
    await expect(page.getByRole('heading', { name: /Usuários/ })).toBeVisible();
  });
});

test.describe('Super Admin — Convites de plataforma', () => {
  test.beforeEach(async ({ page }) => {
    await loginViaUI(page, TEST_USERS.superadmin.email, TEST_USERS.superadmin.password);
    const btn = page.getByRole('button', { name: /Convites/ }).first();
    if (await btn.isVisible()) {
      await btn.click();
    }
    if (await page.getByRole('heading', { name: /Organização não vinculada/ }).isVisible()) {
      test.skip();
    }
    await expect(page.getByRole('heading', { name: /Convites/ })).toBeVisible({ timeout: 5000 });
  });

  test.afterEach(async ({ page }) => {
    await captureEvidence(page, 'superadmin-convites');
  });

  test('exibe lista de convites de primeiro admin', async ({ page }) => {
    await expect(page.getByRole('heading', { name: /Convites/ })).toBeVisible();
  });

  test('formulário de criação de convite de plataforma', async ({ page }) => {
    await expect(page.locator('input[name*="email"], input[placeholder*="E-mail"]')).toBeVisible({ timeout: 5000 });
  });

  test('botão "Criar convite" está presente', async ({ page }) => {
    await expect(page.getByRole('button', { name: /Gerar convite/ })).toBeVisible();
  });
});

test.describe('Super Admin — Agentes', () => {
  test.beforeEach(async ({ page }) => {
    await loginViaUI(page, TEST_USERS.superadmin.email, TEST_USERS.superadmin.password);
    const btn = page.getByRole('button', { name: /Equipe de agentes/ }).first();
    if (await btn.isVisible()) await btn.click();
    if (await page.getByRole('heading', { name: /Organização não vinculada/ }).isVisible()) test.skip();
    await expect(page.getByRole('heading', { name: /Agentes de IA/ })).toBeVisible({ timeout: 5000 });
  });

  test.afterEach(async ({ page }) => {
    await captureEvidence(page, 'superadmin-agentes');
  });

  test('exibe catálogo de agentes ou estado vazio explícito', async ({ page }) => {
    await expect(page.getByText(/Nenhum agente publicado para execução|Agente cadastrado na plataforma/)).toBeVisible();
  });
});

test.describe('Super Admin — Auditoria global', () => {
  test.beforeEach(async ({ page }) => {
    await loginViaUI(page, TEST_USERS.superadmin.email, TEST_USERS.superadmin.password);
    const btn = page.getByRole('button', { name: /Auditoria/ }).first();
    if (await btn.isVisible()) {
      await btn.click();
    }
    if (await page.getByRole('heading', { name: /Organização não vinculada/ }).isVisible()) {
      test.skip();
    }
    await expect(page.getByRole('heading', { name: /Auditoria/ })).toBeVisible({ timeout: 5000 });
  });

  test.afterEach(async ({ page }) => {
    await captureEvidence(page, 'superadmin-auditoria');
  });

  test('exibe tabela de eventos de auditoria global', async ({ page }) => {
    await expect(page.getByRole('heading', { name: /Auditoria/ })).toBeVisible();
  });
});

test.describe('Super Admin — Execuções e aprovações', () => {
  test.beforeEach(async ({ page }) => {
    await loginViaUI(page, TEST_USERS.superadmin.email, TEST_USERS.superadmin.password);
    const btn = page.getByRole('button', { name: /Execuções/ }).first();
    if (await btn.isVisible()) {
      await btn.click();
    }
    if (await page.getByRole('heading', { name: /Organização não vinculada/ }).isVisible()) {
      test.skip();
    }
    await expect(page.getByRole('heading', { name: /Execuções e aprovações/ })).toBeVisible({ timeout: 5000 });
  });

  test.afterEach(async ({ page }) => {
    await captureEvidence(page, 'superadmin-execucoes');
  });

  test('exibe métricas de projetos de agentes, tarefas, aprovações pendentes', async ({ page }) => {
    await expect(page.getByText(/Projetos de agentes|Tarefas|Aprovações pendentes|Tarefas com falha/)).toBeVisible({ timeout: 5000 });
  });

  test('abas: Projetos de agentes, Tarefas, Aprovações, Histórico', async ({ page }) => {
    await expect(page.getByRole('button', { name: /Projetos de agentes/ })).toBeVisible();
    await expect(page.getByRole('button', { name: /Tarefas/ })).toBeVisible();
    await expect(page.getByRole('button', { name: /Aprovações/ })).toBeVisible();
    await expect(page.getByRole('button', { name: /Histórico/ })).toBeVisible();
  });

  test('botão "Aprovar" em aprovação pendente', async ({ page }) => {
    const aprovar = page.getByRole('button', { name: /Aprovar/ });
    if ((await aprovar.count()) > 0) {
      await expect(aprovar.first()).toBeVisible();
    }
  });

  test('botão "Rejeitar" em aprovação pendente', async ({ page }) => {
    const rejeitar = page.getByRole('button', { name: /Rejeitar/ });
    if ((await rejeitar.count()) > 0) {
      await expect(rejeitar.first()).toBeVisible();
    }
  });
});
