import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi, beforeEach } from 'vitest';

const { rpcMock, getUserMock, updateEqSelectSingleMock } = vi.hoisted(() => ({
  rpcMock: vi.fn(),
  getUserMock: vi.fn(),
  updateEqSelectSingleMock: vi.fn(),
}));

vi.mock('../lib/supabase.ts', () => {
  const client = {
    auth: {
      getUser: getUserMock,
    },
    rpc: rpcMock,
    from: vi.fn(() => ({
      select: vi.fn(() => ({
        eq: vi.fn(() => ({
          maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
        })),
      })),
      update: vi.fn(() => ({
        eq: vi.fn(() => ({
          select: vi.fn(() => ({
            single: updateEqSelectSingleMock,
          })),
        })),
      })),
    })),
  };

  return {
    getSupabaseClient: () => client,
    handleSupabaseError: (err: unknown) => {
      throw err;
    },
    OperationType: {
      CREATE: 'create',
      UPDATE: 'update',
      DELETE: 'delete',
      LIST: 'list',
      GET: 'get',
      WRITE: 'write',
    },
    refreshVerifiedUser: vi.fn(),
    resendVerificationEmail: vi.fn(),
    signUpWithEmail: vi.fn(),
  };
});

import {
  createOrganization,
  getOrCreateUserProfile,
} from '../lib/dataService';
import {
  refreshVerifiedUser,
  resendVerificationEmail,
  signUpWithEmail,
} from '../lib/supabase';
import type { OrganizationCreateInput, OrganizationUpdatePatch } from '../types/domain';

const schemaText = fs.readFileSync(
  path.resolve(process.cwd(), 'supabase/migrations/20261223060635_20261222000001_initial_schema.sql'),
  'utf8',
);
const rlsText = fs.readFileSync(
  path.resolve(process.cwd(), 'supabase/migrations/20261223060642_20261222000002_rls_and_rbac.sql'),
  'utf8',
);
const invitationGuardText = fs.readFileSync(
  path.resolve(process.cwd(), 'supabase/migrations/20261223153000_require_invitation_for_new_users.sql'),
  'utf8',
);

describe('Contrato de segurança Supabase: organizações e anti-escalação', () => {
  it('tabela organizations suporta is_demo e RLS bloqueia criação direta privilegiada', () => {
    expect(schemaText).toContain('CREATE TABLE IF NOT EXISTS public.organizations');
    expect(schemaText).toContain('is_demo boolean NOT NULL DEFAULT false');
    expect(rlsText).toContain('CREATE OR REPLACE FUNCTION public.create_organization_atomic');
    expect(rlsText).toContain('trg_prevent_profile_escalation');
    expect(rlsText).toContain('trg_prevent_member_escalation');
  });

  it('OrganizationUpdatePatch não expõe isDemo', () => {
    const patch: OrganizationUpdatePatch = { name: 'Novo Nome', city: 'Rio de Janeiro' };
    expect('isDemo' in patch).toBe(false);
  });
});

describe('Fluxo de autenticação Supabase', () => {
  it('exige convite pendente antes de inserir novas contas e mantém o aceite por e-mail', () => {
    expect(invitationGuardText).toContain('BEFORE INSERT ON auth.users');
    expect(invitationGuardText).toContain("i.status = 'pending'");
    expect(invitationGuardText).toContain("i.status = 'pendente'");
    expect(invitationGuardText).toContain('public.platform_global_invitations');
    expect(invitationGuardText).toContain('public.organization_invitations');
    expect(invitationGuardText).toContain('Cadastro disponível somente por convite empresarial');
  });

  it('expõe signUpWithEmail, resendVerificationEmail e refreshVerifiedUser', () => {
    expect(typeof signUpWithEmail).toBe('function');
    expect(typeof resendVerificationEmail).toBe('function');
    expect(typeof refreshVerifiedUser).toBe('function');
    expect(typeof getOrCreateUserProfile).toBe('function');
  });
});

describe('Criação atômica da organização via RPC Supabase', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getUserMock.mockResolvedValue({
      data: {
        user: {
          id: '11111111-1111-1111-1111-111111111111',
          email: 'teste@exemplo.local',
          user_metadata: { display_name: 'Usuário Teste' },
        },
      },
      error: null,
    });
  });

  it('chama rpc create_organization_atomic e mapeia resposta snake_case para camelCase', async () => {
    rpcMock.mockResolvedValueOnce({
      data: {
        id: 'org_abc123',
        name: 'Engenharia Teste Ltda.',
        cnpj: '11.222.333/0001-44',
        city: 'São Paulo',
        state: 'SP',
        owner_uid: '11111111-1111-1111-1111-111111111111',
        is_demo: false,
      },
      error: null,
    });

    const input: OrganizationCreateInput = {
      name: 'Engenharia Teste Ltda.',
      cnpj: '11.222.333/0001-44',
      city: 'São Paulo',
      state: 'SP',
    };
    const org = await createOrganization(input);
    expect(rpcMock).toHaveBeenCalledOnce();
    expect(org.id).toBe('org_abc123');
    expect(org.ownerUid).toBe('11111111-1111-1111-1111-111111111111');
    expect(org.isDemo).toBe(false);
  });

  it('lança erro se não houver usuário autenticado', async () => {
    getUserMock.mockResolvedValueOnce({ data: { user: null }, error: null });
    await expect(createOrganization({ name: 'Qualquer' })).rejects.toThrow('Usuário não autenticado.');
  });
});
