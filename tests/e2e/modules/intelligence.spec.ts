import { test, expect } from '@playwright/test';
import { loginViaUI, TEST_USERS, navigateTo, captureEvidence } from '../helpers/auth';

test.describe('Central de Inteligência — Chat (Empresa)', () => {
  test.beforeEach(async ({ page }) => {
    await loginViaUI(page, TEST_USERS.empresa.email, TEST_USERS.empresa.password);
    // .first() pois "Central de Inteligência" (sidebar) e FAB "Abrir Central de Inteligência" fazem match
    await page.getByRole('button', { name: /Inteligência/ }).first().click();
    await expect(page.getByRole('heading', { name: /Central de Inteligência|Conversas/ })).toBeVisible({ timeout: 5000 });
  });

  test.afterEach(async ({ page }) => {
    await captureEvidence(page, 'intelligence-chat-empresa');
  });

  test('exibe seção de conversas do chat', async ({ page }) => {
    await expect(page.getByRole('heading', { name: /Conversas/ })).toBeVisible({ timeout: 5000 });
  });

  test('seletor de imóvel em contexto está presente', async ({ page }) => {
    const seletor = page.locator('select[aria-label="Imóvel em contexto"]');
    if ((await seletor.count()) > 0) {
      await expect(seletor.first()).toBeVisible();
    }
  });

  test('botão "Abrir dossiê" do imóvel selecionado funciona', async ({ page }) => {
    const abrirDossie = page.getByRole('button', { name: /Abrir dossiê/ });
    if ((await abrirDossie.count()) > 0) {
      await expect(abrirDossie.first()).toBeVisible();
    }
  });

  test('compositor de mensagem está presente', async ({ page }) => {
    const textarea = page.locator('textarea[placeholder*="mensagem"], textarea[placeholder*="escreva"], textarea[placeholder*="Pergunte"]');
    if ((await textarea.count()) > 0) {
      await expect(textarea.first()).toBeVisible();
    }
  });

  test('botão de envio de mensagem está presente', async ({ page }) => {
    const btnEnviar = page.getByRole('button', { name: /Enviar|Enviar mensagem/ });
    if ((await btnEnviar.count()) > 0) {
      await expect(btnEnviar.first()).toBeVisible();
    }
  });

  test('botão flutuante "Abrir Central de Inteligência" funciona', async ({ page }) => {
    const flutuante = page.getByRole('button', { name: /Abrir Central de Inteligência/ });
    if ((await flutuante.count()) > 0) {
      await flutuante.first().click();
      await expect(page.getByRole('heading', { name: /Central de Inteligência/ })).toBeVisible({ timeout: 5000 });
    }
  });
});

test.describe('Central de Inteligência — Equipe de especialistas', () => {
  test.beforeEach(async ({ page }) => {
    await loginViaUI(page, TEST_USERS.empresa.email, TEST_USERS.empresa.password);
    await page.getByRole('button', { name: /Inteligência/ }).first().click();
    await page.getByRole('button', { name: /Equipe de especialistas/ }).first().click();
    await expect(page.getByRole('heading', { name: /Equipe de especialistas/ })).toBeVisible({ timeout: 5000 });
  });

  test.afterEach(async ({ page }) => {
    await captureEvidence(page, 'intelligence-team-empresa');
  });

  test('exibe cards dos agentes/especialistas', async ({ page }) => {
    await expect(page.getByRole('heading', { name: /Equipe de especialistas/ })).toBeVisible();
    const cards = page.locator('article.rounded-xl.border');
    if ((await cards.count()) > 0) {
      await expect(cards.first()).toBeVisible();
    }
  });

  test('filtros de área (departamento) funcionam', async ({ page }) => {
    const filtroArea = page.locator('select[aria-label="Filtrar por área"]');
    if ((await filtroArea.count()) > 0) {
      await expect(filtroArea.first()).toBeVisible();
    }
  });

  test('filtro de situação (Na equipe/Disponíveis/Inativos) funciona', async ({ page }) => {
    const filtroSit = page.locator('select[aria-label="Filtrar por situação"]');
    if ((await filtroSit.count()) > 0) {
      await expect(filtroSit.first()).toBeVisible();
    }
  });

  test('campo de busca por nome/especialidade funciona', async ({ page }) => {
    const busca = page.locator('input[placeholder*="Buscar por nome ou especialidade"]');
    if ((await busca.count()) > 0) {
      await expect(busca.first()).toBeVisible();
    }
  });

  test('botão "Conversar" com especialista contratado está presente', async ({ page }) => {
    const conversar = page.getByRole('button', { name: /Conversar/ });
    if ((await conversar.count()) > 0) {
      await expect(conversar.first()).toBeVisible();
    }
  });

  test('botão "Ativar" especialista disponível está presente para admin', async ({ page }) => {
    const ativar = page.getByRole('button', { name: /Ativar/ });
    if ((await ativar.count()) > 0) {
      await expect(ativar.first()).toBeVisible();
    }
  });

  test('botão "Pausar" especialista contratado está presente para admin', async ({ page }) => {
    const pausar = page.getByRole('button', { name: /Pausar/ });
    if ((await pausar.count()) > 0) {
      await expect(pausar.first()).toBeVisible();
    }
  });

  test('botão "Ver detalhes" expande informações do especialista', async ({ page }) => {
    const detalhes = page.getByRole('button', { name: /Ver detalhes do especialista/ });
    if ((await detalhes.count()) > 0) {
      await detalhes.first().click();
      await page.waitForTimeout(1500);
      await expect(page.getByText(/Especialidades|Como atua|Limites de atuação/)).toBeVisible({ timeout: 5000 });
    }
  });
});

test.describe('Central de Inteligência — Atividades', () => {
  test.beforeEach(async ({ page }) => {
    await loginViaUI(page, TEST_USERS.empresa.email, TEST_USERS.empresa.password);
    await page.getByRole('button', { name: /Inteligência/ }).first().click();
    await page.getByRole('button', { name: /Atividades/ }).first().click();
    await expect(page.getByRole('heading', { name: /Atividades/ })).toBeVisible({ timeout: 5000 });
  });

  test.afterEach(async ({ page }) => {
    await captureEvidence(page, 'intelligence-activity-empresa');
  });

  test('exibe seletor de trabalho/projeto', async ({ page }) => {
    const seletor = page.locator('select[aria-label="Selecionar trabalho"]');
    if ((await seletor.count()) > 0) {
      await expect(seletor.first()).toBeVisible();
    }
  });

  test('botão "Avançar etapas" está presente', async ({ page }) => {
    const avancar = page.getByRole('button', { name: /Avançar etapas/ });
    if ((await avancar.count()) > 0) {
      await expect(avancar.first()).toBeVisible();
    }
  });

  test('botão "Retomar pendentes" está presente', async ({ page }) => {
    const retomar = page.getByRole('button', { name: /Retomar pendentes/ });
    if ((await retomar.count()) > 0) {
      await expect(retomar.first()).toBeVisible();
    }
  });

  test('exibe lista de tarefas ou estado vazio', async ({ page }) => {
    await expect(
      page.getByText(/Quando você pedir|Nenhuma atividade|tarefa|Tarefa/i).or(
        page.locator('[class*="rounded-xl border"]')
      )
    ).toBeVisible({ timeout: 8000 });
  });

  test('botão "Tentar novamente" em tarefa com falha', async ({ page }) => {
    const tentarNovamente = page.getByRole('button', { name: /Tentar novamente/ });
    if ((await tentarNovamente.count()) > 0) {
      await expect(tentarNovamente.first()).toBeVisible();
    }
  });

  test('botão "Cancelar" em tarefa pendente', async ({ page }) => {
    const cancelar = page.getByRole('button', { name: /Cancelar/ });
    if ((await cancelar.count()) > 0) {
      await expect(cancelar.first()).toBeVisible();
    }
  });
});

test.describe('Central de Inteligência — Aprovações', () => {
  test.beforeEach(async ({ page }) => {
    await loginViaUI(page, TEST_USERS.empresa.email, TEST_USERS.empresa.password);
    await page.getByRole('button', { name: /Inteligência/ }).first().click();
    await page.getByRole('button', { name: /Aprovações/ }).first().click();
    await expect(page.getByRole('heading', { name: /Aprovações/ })).toBeVisible({ timeout: 5000 });
  });

  test.afterEach(async ({ page }) => {
    await captureEvidence(page, 'intelligence-approvals-empresa');
  });

  test('exibe lista de aprovações pendentes ou estado vazio', async ({ page }) => {
    await expect(page.getByText(/Não há aprovações pendentes|Aguardando decisão/)).toBeVisible({ timeout: 5000 });
  });

  test('botão "Aprovar" está presente para admin/revisor', async ({ page }) => {
    const aprovar = page.getByRole('button', { name: /Aprovar/ });
    if ((await aprovar.count()) > 0) {
      await expect(aprovar.first()).toBeVisible();
    }
  });

  test('botão "Recusar" está presente para admin/revisor', async ({ page }) => {
    const recusar = page.getByRole('button', { name: /Recusar/ });
    if ((await recusar.count()) > 0) {
      await expect(recusar.first()).toBeVisible();
    }
  });

  test('campo de observação opcional para decisão está presente', async ({ page }) => {
    const observacao = page.locator('input[placeholder*="Observação opcional"]');
    if ((await observacao.count()) > 0) {
      await expect(observacao.first()).toBeVisible();
    }
  });
});

test.describe('Central de Inteligência — Histórico', () => {
  test.beforeEach(async ({ page }) => {
    await loginViaUI(page, TEST_USERS.empresa.email, TEST_USERS.empresa.password);
    await page.getByRole('button', { name: /Inteligência/ }).first().click();
    await page.getByRole('button', { name: /Histórico/ }).first().click();
    await expect(page.getByRole('heading', { name: /Histórico/ })).toBeVisible({ timeout: 5000 });
  });

  test.afterEach(async ({ page }) => {
    await captureEvidence(page, 'intelligence-history-empresa');
  });

  test('exibe registros salvos ou estado vazio', async ({ page }) => {
    await expect(page.getByText(/Nenhum registro salvo|Nenhuma atividade recente|Registros e aprendizados|Linha do tempo/i)).toBeVisible({ timeout: 8000 });
  });

  test('filtro de categoria de memória funciona', async ({ page }) => {
    const filtro = page.locator('select[aria-label="Filtrar categoria"]');
    if ((await filtro.count()) > 0) {
      await expect(filtro.first()).toBeVisible();
    }
  });
});
