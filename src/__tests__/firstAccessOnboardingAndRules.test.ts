import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ONBOARDING_STEPS,
  clearOnboardingDraft,
  determineInitialOnboardingStep,
  getOnboardingDraftKey,
  loadOnboardingDraft,
  saveOnboardingDraft,
} from '../lib/onboarding';
import { canAccessOrgResource, hasPermission } from '../lib/rbac';
import type { Organization } from '../types/domain';

const makeOrg = (overrides: Partial<Organization> = {}): Organization => ({
  id: 'org_1',
  name: 'Engenharia Alfa',
  ownerUid: 'uid_owner',
  onboardingCompleted: false,
  onboardingStep: 2,
  ...overrides,
});

describe('First-access onboarding routing & resumable progress', () => {
  beforeEach(() => {
    const store = new Map<string, string>();
    vi.stubGlobal('window', {
      localStorage: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => void store.set(k, v),
        removeItem: (k: string) => void store.delete(k),
      },
    });
  });

  it('define as 6 etapas visíveis após consolidar cliente na etapa da organização', () => {
    expect(ONBOARDING_STEPS).toHaveLength(6);
    expect(ONBOARDING_STEPS.map((s) => s.number)).toEqual([1, 2, 3, 4, 5, 6]);
  });

  it('direciona novo usuário sem organização para etapa 1', () => {
    expect(
      determineInitialOnboardingStep({
        org: null,
        clients: [],
        properties: [],
        jobs: [],
      }),
    ).toBe(1);
  });

  it('direciona organização sem cliente, imóvel ou trabalho para a etapa de imóvel após sincronização do cliente na etapa 1', () => {
    expect(
      determineInitialOnboardingStep({
        org: makeOrg(),
        clients: [],
        properties: [],
        jobs: [],
      }),
    ).toBe(3);
  });

  it('direciona organização com cliente mas sem imóvel para etapa 3', () => {
    expect(
      determineInitialOnboardingStep({
        org: makeOrg(),
        clients: [{ id: 'cli_1' }],
        properties: [],
        jobs: [],
      }),
    ).toBe(3);
  });

  it('direciona organização com imóvel mas sem trabalho para etapa 4', () => {
    expect(
      determineInitialOnboardingStep({
        org: makeOrg(),
        clients: [{ id: 'cli_1' }],
        properties: [{ id: 'prop_1' }],
        jobs: [],
      }),
    ).toBe(4);
  });

  it('direciona usuário existente com estrutura completa direto para o painel (null)', () => {
    expect(
      determineInitialOnboardingStep({
        org: makeOrg(),
        clients: [{ id: 'cli_1' }],
        properties: [{ id: 'prop_1' }],
        jobs: [{ id: 'job_1' }],
      }),
    ).toBeNull();
  });

  it('retoma etapa salva no rascunho da mesma organização sem duplicar cadastro', () => {
    saveOnboardingDraft('uid_owner', {
      step: 5,
      stepVersion: 2,
      orgId: 'org_1',
      clientId: 'cli_1',
      propertyId: 'prop_1',
    });
    const draft = loadOnboardingDraft('uid_owner');
    expect(draft?.step).toBe(5);
    expect(draft?.stepVersion).toBe(2);
    expect(getOnboardingDraftKey('uid_owner')).toContain('uid_owner');
    expect(
      determineInitialOnboardingStep({
        org: makeOrg(),
        clients: [{ id: 'cli_1' }],
        properties: [],
        jobs: [],
        draft,
      }),
    ).toBe(5);

    clearOnboardingDraft('uid_owner');
    expect(loadOnboardingDraft('uid_owner')).toBeNull();
  });

  it('ignora rascunho pertencente a outra organização (isolamento multi-tenant)', () => {
    const step = determineInitialOnboardingStep({
      org: makeOrg({ id: 'org_A' }),
      clients: [],
      properties: [],
      jobs: [],
      draft: { step: 6, orgId: 'org_B' },
    });
    expect(step).toBe(3);
  });
});

describe('Contratos de segurança em migrations Supabase e RBAC', () => {
  const schemaText = readFileSync(
    resolve(process.cwd(), 'supabase/migrations/20261223060635_20261222000001_initial_schema.sql'),
    'utf8',
  );
  const rlsText = readFileSync(
    resolve(process.cwd(), 'supabase/migrations/20261223060642_20261222000002_rls_and_rbac.sql'),
    'utf8',
  );

  it('permite campos de onboarding na organização e cria fundador como owner ativo via RPC atômica', () => {
    for (const field of [
      'address',
      'phone',
      'email',
      'technical_responsible',
      'professional_registration',
      'onboarding_completed',
      'onboarding_step',
    ]) {
      expect(schemaText).toContain(field);
    }
    expect(rlsText).toContain('create_organization_atomic');
    expect(rlsText).toContain("'owner'");
    expect(rlsText).toContain("'ativo'");
  });

  it('mantém isolamento multi-tenant e evidências com RLS habilitado', () => {
    expect(canAccessOrgResource('org_1', 'org_1')).toBe(true);
    expect(canAccessOrgResource('org_1', 'org_2')).toBe(false);
    expect(hasPermission('owner', 'clients.write')).toBe(true);
    expect(hasPermission('admin', 'clients.write')).toBe(true);
    expect(hasPermission('colaborador', 'clients.write')).toBe(false);
    expect(hasPermission('consulta', 'clients.write')).toBe(false);
    expect(rlsText).toContain('ALTER TABLE public.property_evidence ENABLE ROW LEVEL SECURITY');
  });

  it('mantém timestamps consistentes em agent_workspace_documents', () => {
    expect(schemaText).toContain('CREATE TABLE IF NOT EXISTS public.agent_workspace_documents');
    expect(schemaText).toContain('created_at timestamptz NOT NULL DEFAULT now()');
    expect(schemaText).toContain('updated_at timestamptz NOT NULL DEFAULT now()');
  });
});
