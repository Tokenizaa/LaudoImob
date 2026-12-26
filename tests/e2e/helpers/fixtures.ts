import { test as base, type BrowserContext, type Page } from '@playwright/test';
import dotenv from 'dotenv';

dotenv.config();

import { TEST_USERS } from './auth';

type UserFixtures = {
  /** Contexto do navegador já autenticado como Super Admin (ou null para fixture alternativo) */
  superadminContext: BrowserContext | null;
  /** Contexto do navegador já autenticado como Administrador da Empresa (ou null para fixture alternativo) */
  empresaContext: BrowserContext | null;
  /** Página já autenticada como Super Admin */
  superadminPage: any;
  /** Página já autenticada como Administrador da Empresa */
  empresaPage: any;
};

export const test = base.extend<UserFixtures>({
  superadminContext: [async ({ }, use) => {
    // Injeção de sessão Supabase via contexto existente
    use(null);
  }, { scope: 'test' }],
  empresaContext: [async ({ }, use) => {
    // Injeção de sessão Supabase via contexto existente
    use(null);
  }, { scope: 'test' }],
});
