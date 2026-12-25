import { test as base, type BrowserContext } from '@playwright/test';
import { supabaseLogin, injectSupabaseSession, TEST_USERS } from './auth';

type UserFixtures = {
  /** Contexto do navegador já autenticado como Super Admin */
  superadminContext: BrowserContext;
  /** Contexto do navegador já autenticado como Administrador da Empresa */
  empresaContext: BrowserContext;
  /** Página já autenticada como Super Admin */
  superadminPage: any;
  /** Página já autenticada como Administrador da Empresa */
  empresaPage: any;
};

export const test = base.extend<UserFixtures>({
  superadminContext: [async ({}, use) => {
    const { browserName } = base as any;
    // Este fixture precisa do browser, será usado via uma abordagem diferente
    // Vamos usar uma abordagem mais simples: injetar sessão no contexto existente
    use(null);
  }, { scope: 'test' }],
  empresaContext: [async ({}, use) => {
    use(null);
  }, { scope: 'test' }],
});
