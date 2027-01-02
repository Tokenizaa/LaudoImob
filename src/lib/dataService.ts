import { requireLatestConfirmedMethodologyDecisionId } from '../catalog/methodologyDecision.ts';
import type { SupabaseClient } from '@supabase/supabase-js';
import { NATIVE_TEMPLATES } from '../data/nativeTemplates.ts';
import { reconcilePersistedResearchCandidate } from '../engine/marketResearchEngine.ts';
import { fingerprintCalculationInput, fingerprintCalculationOutput, isActiveCalculationEngine, type CalculationSnapshot, type CalculationStep } from '../engine/calculationCore.ts';
import type { OnboardingDraft } from './onboarding.ts';
import {
  buildDemoScenario,
  DEMO_IDS,
  emptySeedResult,
  type DemoClearResult,
  type DemoSeedResult,
} from '../data/demoFixtures.ts';

export { emptySeedResult, type DemoClearResult, type DemoSeedResult };

import { validateReportReadinessForEmission } from '../engine/dossierIntelligence.ts';
import type {
  AiExecutionLog,
  AuditLog,
  CalculationRecord,
  Client,
  CreateJobPhotoInput,
  DossierSnapshot,
  InspectionFinding,
  InspectionRecord,
  JobPhoto,
  MarketListingCandidate,
  MarketResearchLifecycleStatus,
  MarketSample,
  MarketSearchQueryRecord,
  MemberRole,
  Organization,
  OrganizationCreateInput,
  OrganizationUpdatePatch,
  OrgMember,
  Professional,
  Property,
  PropertyDocument,
  PropertyDocumentExtraction,
  PropertyEvidence,
  PropertyHistoryEvent,
  PropertyHistoryEventType,
  PropertyResearchRun,
  ReconciliationQueueItem,
  ReportTemplate,
  ReportVersion,
  TechnicalJob,
  TechnicalReport,
  UserProfile,
  ValuationEvidenceLink,
} from '../types/domain.ts';
import { camelToRow, rowToCamel, timestampToMillis } from './dbMappers.ts';
import { buildRealDemoPropertyProvenance, fetchRandomRealDemoProperty } from './demoPropertyClient.ts';
import { computeSha256Hex, removeOriginalFile, uploadOriginalFile, resolveBucketForKind, sanitizeFileName, validateFileForBucket } from './fileStorage.ts';
import { evaluateMemberChange } from './governance.ts';
import { hasPermission } from './rbac.ts';
import {
  getSupabaseClient,
  handleSupabaseError,
  OperationType,
} from './supabase.ts';

const DATE_COLUMNS = new Set([
  'reference_date',
  'due_date',
  'collection_date',
  'inspection_date',
  'taken_date',
  'issue_date',
  'included_date',
  'recorded_date',
]);

function makeId(prefix = 'id'): string {
  const rand =
    typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 14)
      : Math.random().toString(36).slice(2, 16);
  return `${prefix}_${rand}`;
}

function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    return `{${Object.keys(record).sort().map((key) => `${JSON.stringify(key)}:${canonicalJson(record[key])}`).join(',')}}`;
  }
  return JSON.stringify(value) ?? 'null';
}

function demoScopedId(orgId: string, baseId: string): string {
  return `${orgId}_${baseId}`;
}

export interface DataExecutionContext { client: SupabaseClient; userId: string; userEmail?: string; displayName?: string }

function dataClient(client?: SupabaseClient): SupabaseClient { return client ?? getSupabaseClient(); }

async function requireUser(clientOverride?: SupabaseClient, identityOverride?: { id: string; email?: string; displayName?: string }): Promise<{ id: string; email: string; displayName: string }> {
  if (identityOverride?.id) return { id: identityOverride.id, email: identityOverride.email ?? '', displayName: identityOverride.displayName ?? identityOverride.email ?? 'Profissional' };
  const client = dataClient(clientOverride);
  const { data, error } = await client.auth.getUser();
  if (error || !data.user) {
    throw new Error('Usuário não autenticado.');
  }
  const u = data.user;
  const meta = (u.user_metadata ?? {}) as Record<string, unknown>;
  const displayName =
    (typeof meta.display_name === 'string' && meta.display_name.trim()) ||
    (typeof meta.full_name === 'string' && meta.full_name.trim()) ||
    (u.email ? u.email.split('@')[0] : 'Profissional');
  return { id: u.id, email: u.email ?? '', displayName: displayName.slice(0, 120) };
}

function mapUserProfileRow(row: Record<string, unknown>, orgIds: string[] = []): UserProfile {
  return {
    uid: String(row.id ?? ''),
    displayName: String(row.display_name ?? 'Profissional'),
    email: String(row.email ?? ''),
    avatarUrl: typeof row.avatar_path === 'string' ? row.avatar_path : undefined,
    defaultOrgId: typeof row.default_org_id === 'string' ? row.default_org_id : undefined,
    orgIds,
    isSuperadmin: Boolean(row.is_superadmin),
    status: row.status === 'suspenso' ? 'suspenso' : 'ativo',
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapMemberRow(row: Record<string, unknown>): OrgMember {
  return {
    uid: String(row.user_id ?? ''),
    displayName: String(row.display_name ?? ''),
    email: String(row.email ?? ''),
    role: row.role as MemberRole,
    status: row.status === 'suspenso' ? 'suspenso' : 'ativo',
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapReportVersionRow(row: Record<string, unknown>): ReportVersion {
  return rowToCamel<ReportVersion>(row);
}

// ============================================================================
// AUDIT LOGS
// ============================================================================

let activePlatformSupportSessionId: string | null = null;

export function setPlatformSupportAuditContext(sessionId: string | null): void {
  activePlatformSupportSessionId = sessionId;
}

export async function logAudit(
  orgId: string,
  action: string,
  entityType: string,
  entityId: string,
  summary: string,
  executionContext?: DataExecutionContext,
): Promise<void> {
  try {
    const user = executionContext ? { id: executionContext.userId, email: executionContext.userEmail ?? '', displayName: executionContext.displayName ?? '' } : await requireUser();
    const client = dataClient(executionContext?.client);
    const logId = makeId('log');
    const { error } = await client.from('audit_logs').insert({
      id: logId,
      organization_id: orgId,
      actor_uid: user.id,
      actor_email: user.email.slice(0, 180),
      action: action.slice(0, 80),
      entity_type: entityType.slice(0, 60),
      entity_id: entityId.slice(0, 128),
      summary: `${activePlatformSupportSessionId ? `[SUPORTE ${activePlatformSupportSessionId}] ` : ''}${summary}`.slice(0, 500),
    });
    if (error) {
      console.warn('Audit log write skipped:', error.message);
    }
  } catch {
    console.warn('Audit log write skipped (offline/unauthenticated).');
  }
}

export async function startPlatformSupportSession(orgId: string, reason: string): Promise<string> {
  const { data, error } = await getSupabaseClient().rpc('start_platform_support_session', {
    p_org_id: orgId,
    p_reason: reason,
  });
  if (error) throw new Error(`Não foi possível iniciar a sessão autorizada de suporte: ${error.message}`);
  if (typeof data !== 'string' || !data) throw new Error('O servidor não retornou o identificador da sessão de suporte.');
  return data;
}

export async function endPlatformSupportSession(sessionId: string): Promise<void> {
  const { error } = await getSupabaseClient().rpc('end_platform_support_session', {
    p_session_id: sessionId,
  });
  if (error) throw new Error(`Não foi possível encerrar a sessão de suporte no servidor: ${error.message}`);
}

export async function getActivePlatformSupportSession(): Promise<{
  id: string;
  organization_id: string;
  started_at: string;
  expires_at: string;
} | null> {
  const { data, error } = await getSupabaseClient()
    .rpc('get_active_platform_support_session')
    .maybeSingle();
  if (error) throw new Error(`Não foi possível recuperar a sessão de suporte: ${error.message}`);
  return (data as unknown as {
    id: string;
    organization_id: string;
    started_at: string;
    expires_at: string;
  } | null) ?? null;
}

export async function listAuditLogs(orgId: string): Promise<AuditLog[]> {
  try {
    const client = getSupabaseClient();
    const { data, error } = await client
      .from('audit_logs')
      .select('*')
      .eq('organization_id', orgId)
      .order('created_at', { ascending: false })
      .limit(100);
    if (error) throw error;
    return (data ?? []).map((row) => rowToCamel<AuditLog>(row as Record<string, unknown>));
  } catch (err) {
    handleSupabaseError(err, OperationType.LIST, `audit_logs?org=${orgId}`);
  }
}

// ============================================================================
// USER PROFILE, ORGANIZATIONS, MEMBERS & INVITATIONS
// ============================================================================

const inFlightUserProfiles = new Map<string, Promise<UserProfile | null>>();
const inFlightOrgCreations = new Map<string, Promise<Organization>>();

export async function getOrCreateUserProfile(): Promise<UserProfile | null> {
  const client = getSupabaseClient();
  const { data: userRes } = await client.auth.getUser();
  const user = userRes.user;
  if (!user) return null;

  const existing = inFlightUserProfiles.get(user.id);
  if (existing) return existing;

  const run = (async (): Promise<UserProfile | null> => {
    try {
      const [profileRes, membershipsRes] = await Promise.all([
        client.from('user_profiles').select('*').eq('id', user.id).maybeSingle(),
        client
          .from('organization_members')
          .select('organization_id, status')
          .eq('user_id', user.id)
          .eq('status', 'ativo'),
      ]);

      if (profileRes.error) throw profileRes.error;
      const orgIds = (membershipsRes.data ?? []).map((m) => String(m.organization_id));

      if (profileRes.data) {
        return mapUserProfileRow(profileRes.data as Record<string, unknown>, orgIds);
      }

      const meta = (user.user_metadata ?? {}) as Record<string, unknown>;
      const displayName = (
        (typeof meta.display_name === 'string' && meta.display_name.trim()) ||
        (typeof meta.full_name === 'string' && meta.full_name.trim()) ||
        user.email?.split('@')[0] ||
        'Profissional'
      ).slice(0, 120);

      const { data: inserted, error: insErr } = await client
        .from('user_profiles')
        .upsert(
          {
            id: user.id,
            display_name: displayName,
            email: (user.email ?? '').slice(0, 180),
          },
          { onConflict: 'id' },
        )
        .select('*')
        .single();

      if (insErr) throw insErr;
      return mapUserProfileRow(inserted as Record<string, unknown>, orgIds);
    } catch (err) {
      handleSupabaseError(err, OperationType.GET, `user_profiles/${user.id}`);
    }
  })();

  inFlightUserProfiles.set(user.id, run);
  try {
    return await run;
  } finally {
    inFlightUserProfiles.delete(user.id);
  }
}

export async function createOrganization(input: OrganizationCreateInput): Promise<Organization> {
  const user = await requireUser();
  const dedupeKey = `${user.id}:${input.name.trim().toLowerCase()}`;
  const inFlight = inFlightOrgCreations.get(dedupeKey);
  if (inFlight) return inFlight;

  const promise = (async (): Promise<Organization> => {
    try {
      const client = getSupabaseClient();
      const orgId = makeId('org');
      const { data, error } = await client.rpc('create_organization_atomic', {
        p_id: orgId,
        p_name: input.name.trim().slice(0, 160),
        p_cnpj: input.cnpj?.trim().slice(0, 32) || null,
        p_city: input.city?.trim().slice(0, 100) || null,
        p_state: input.state?.trim().slice(0, 10) || null,
        p_is_demo: Boolean(input.isDemo),
      });
      if (error) throw error;
      if (!data) throw new Error('Falha ao confirmar criação da organização.');
      let org = rowToCamel<Organization>(data as Record<string, unknown>);
      const extraPatch: Record<string, unknown> = camelToRow({
        address: input.address?.trim() || undefined,
        zipCode: input.zipCode?.trim() || undefined,
        neighborhood: input.neighborhood?.trim() || undefined,
        phone: input.phone?.trim() || undefined,
        email: input.email?.trim() || undefined,
        technicalResponsible: input.technicalResponsible?.trim() || undefined,
        professionalRegistration: input.professionalRegistration?.trim() || undefined,
        onboardingCompleted: input.onboardingCompleted,
        onboardingStep: input.onboardingStep,
      });
      if (Object.keys(extraPatch).length > 0) {
        const { data: updated, error: patchErr } = await client
          .from('organizations')
          .update(extraPatch)
          .eq('id', org.id)
          .select('*')
          .single();
        if (!patchErr && updated) {
          org = rowToCamel<Organization>(updated as Record<string, unknown>);
        }
      }
      return org;
    } catch (err) {
      handleSupabaseError(err, OperationType.CREATE, 'rpc/create_organization_atomic');
    } finally {
      inFlightOrgCreations.delete(dedupeKey);
    }
  })();

  inFlightOrgCreations.set(dedupeKey, promise);
  return promise;
}

export async function acceptOrganizationInvitation(token: string): Promise<Organization> {
  const client = getSupabaseClient();
  const { data, error } = await client.rpc('accept_organization_invitation', { p_token: token });
  if (error) throw error;
  if (!data) throw new Error('O convite não retornou a empresa vinculada.');
  return rowToCamel<Organization>(data as Record<string, unknown>);
}

export async function hasPendingPlatformInvitationForCurrentUser(): Promise<boolean> {
  const { data, error } = await getSupabaseClient().rpc('has_pending_platform_invitation_for_current_user');
  if (error) throw error;
  return data === true;
}

export async function loadOnboardingDraftFromServer(userId: string): Promise<OnboardingDraft | null> {
  const user = await requireUser();
  if (user.id !== userId) throw new Error('Não é permitido acessar o rascunho de outro usuário.');
  const { data, error } = await getSupabaseClient()
    .from('onboarding_drafts')
    .select('draft')
    .eq('user_id', userId)
    .maybeSingle();
  if (error) throw error;
  return data?.draft && typeof data.draft === 'object' ? data.draft as OnboardingDraft : null;
}

export async function saveOnboardingDraftToServer(userId: string, draft: OnboardingDraft): Promise<void> {
  const user = await requireUser();
  if (user.id !== userId) throw new Error('Não é permitido salvar rascunho de outro usuário.');
  const now = new Date().toISOString();
  const { error } = await getSupabaseClient().from('onboarding_drafts').upsert({
    user_id: userId,
    organization_id: draft.orgId ?? null,
    step: draft.step,
    draft: { ...draft, updatedAtIso: now },
    updated_at: now,
  }, { onConflict: 'user_id' });
  if (error) throw error;
}

export async function deleteOnboardingDraftFromServer(userId: string): Promise<void> {
  const user = await requireUser();
  if (user.id !== userId) throw new Error('Não é permitido remover rascunho de outro usuário.');
  const { error } = await getSupabaseClient().from('onboarding_drafts').delete().eq('user_id', userId);
  if (error) throw error;
}

export async function acceptPlatformInvitation(input: {
  token?: string;
  name: string;
  cnpj?: string;
  city?: string;
  state?: string;
  isDemo?: boolean;
}): Promise<Organization> {
  const client = getSupabaseClient();
  const commonArgs = {
    p_org_name: input.name.trim().slice(0, 160),
    p_cnpj: input.cnpj?.trim().slice(0, 32) || null,
    p_city: input.city?.trim().slice(0, 100) || null,
    p_state: input.state?.trim().slice(0, 10) || null,
    p_is_demo: Boolean(input.isDemo),
  };
  const { data, error } = input.token
    ? await client.rpc('accept_platform_invitation', { p_token: input.token, ...commonArgs })
    : await client.rpc('accept_platform_invitation_for_current_user', commonArgs);
  if (error) throw error;
  if (!data) throw new Error('O convite não retornou a empresa criada.');
  return rowToCamel<Organization>(data as Record<string, unknown>);
}

export async function fetchOrganization(orgId: string): Promise<Organization | null> {
  try {
    const client = getSupabaseClient();
    const { data, error } = await client
      .from('organizations')
      .select('*')
      .eq('id', orgId)
      .is('deleted_at', null)
      .maybeSingle();
    if (error) throw error;
    return data ? rowToCamel<Organization>(data as Record<string, unknown>) : null;
  } catch (err) {
    handleSupabaseError(err, OperationType.GET, `organizations/${orgId}`);
  }
}

export async function updateOrganization(
  orgId: string,
  patch: OrganizationUpdatePatch,
): Promise<void> {
  try {
    const client = getSupabaseClient();
    const { error } = await client
      .from('organizations')
      .update(camelToRow(patch as Record<string, unknown>))
      .eq('id', orgId);
    if (error) throw error;
    await logAudit(orgId, 'update', 'organization', orgId, 'Dados cadastrais da organização atualizados.');
  } catch (err) {
    handleSupabaseError(err, OperationType.UPDATE, `organizations/${orgId}`);
  }
}

export async function listMembers(orgId: string): Promise<OrgMember[]> {
  try {
    const client = getSupabaseClient();
    const { data, error } = await client
      .from('organization_members')
      .select('*')
      .eq('organization_id', orgId)
      .order('created_at', { ascending: true });
    if (error) throw error;
    return (data ?? []).map((row) => mapMemberRow(row as Record<string, unknown>));
  } catch (err) {
    handleSupabaseError(err, OperationType.LIST, `organization_members?org=${orgId}`);
  }
}

export async function getMyOrgMember(orgId: string): Promise<OrgMember | null> {
  try {
    const user = await requireUser();
    const client = getSupabaseClient();
    const { data, error } = await client
      .from('organization_members')
      .select('*')
      .eq('organization_id', orgId)
      .eq('user_id', user.id)
      .maybeSingle();
    if (error) throw error;
    return data ? mapMemberRow(data as Record<string, unknown>) : null;
  } catch (err) {
    handleSupabaseError(err, OperationType.GET, `organization_members/${orgId}/me`);
  }
}

export async function updateMemberRole(
  orgId: string,
  memberUid: string,
  role: MemberRole,
  status: 'ativo' | 'suspenso' = 'ativo',
): Promise<void> {
  const user = await requireUser();
  const currentMembers = await listMembers(orgId);
  const check = evaluateMemberChange(currentMembers, user.id, memberUid, role, status);
  if (!check.allowed) {
    throw new Error(check.reason || 'Alteração administrativa não permitida.');
  }
  try {
    const client = getSupabaseClient();
    const { error } = await client
      .from('organization_members')
      .update({ role, status })
      .eq('organization_id', orgId)
      .eq('user_id', memberUid);
    if (error) throw error;
    await logAudit(orgId, 'update_role', 'member', memberUid, `Papel alterado para ${role} (${status}).`);
  } catch (err) {
    handleSupabaseError(err, OperationType.UPDATE, `organization_members/${memberUid}`);
  }
}

export async function transferOrganizationOwnership(orgId: string, newOwnerUid: string): Promise<void> {
  try {
    const client = getSupabaseClient();
    const { error } = await client.rpc('transfer_organization_ownership', {
      p_org_id: orgId,
      p_new_owner_uid: newOwnerUid,
    });
    if (error) throw error;
    await logAudit(orgId, 'transfer_ownership', 'organization', orgId, `Propriedade transferida para ${newOwnerUid}.`);
  } catch (err) {
    handleSupabaseError(err, OperationType.UPDATE, 'rpc/transfer_organization_ownership');
  }
}

export interface OrganizationInvitation {
  id: string;
  organizationId: string;
  email: string;
  role: Exclude<MemberRole, 'owner'>;
  status: 'pendente' | 'aceito' | 'revogado' | 'expirado';
  expiresAt: string | null;
  createdAt?: unknown;
}

export async function createOrganizationInvitation(
  orgId: string,
  email: string,
  role: Exclude<MemberRole, 'owner'>,
): Promise<{ invitation: OrganizationInvitation; url: string }> {
  const user = await requireUser();
  const normalizedEmail = email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) throw new Error('Informe um endereço de e-mail válido.');
  const token = `${crypto.randomUUID()}${crypto.randomUUID().replace(/-/g, '')}`;
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token));
  const tokenHash = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
  const expiresAt = null;
  try {
    const client = getSupabaseClient();
    const { data, error } = await client.from('organization_invitations').insert({
      organization_id: orgId, email: normalizedEmail, role, token_hash: tokenHash,
      invited_by: user.id, expires_at: expiresAt,
    }).select('id, organization_id, email, role, status, expires_at, created_at').single();
    if (error) throw error;
    await logAudit(orgId, 'create_invitation', 'member_invitation', String(data.id), `Convite criado para ${normalizedEmail} com papel ${role}.`);
    const inviteUrl = new URL('/app', window.location.origin);
    inviteUrl.searchParams.set('organization_invite', token);
    return { invitation: rowToCamel<OrganizationInvitation>(data as Record<string, unknown>), url: inviteUrl.toString() };
  } catch (err) {
    handleSupabaseError(err, OperationType.CREATE, 'organization_invitations');
  }
}

export async function revokeOrganizationInvitation(orgId: string, invitationId: string): Promise<void> {
  try {
    const client = getSupabaseClient();
    const { data, error } = await client.from('organization_invitations')
      .update({ status: 'revogado' }).eq('organization_id', orgId).eq('id', invitationId)
      .eq('status', 'pendente').select('id').maybeSingle();
    if (error) throw error;
    if (!data) throw new Error('O convite não está mais pendente ou já foi revogado.');
    await logAudit(orgId, 'revoke_invitation', 'member_invitation', invitationId, 'Convite revogado.');
  } catch (err) {
    handleSupabaseError(err, OperationType.UPDATE, `organization_invitations/${invitationId}`);
  }
}

export async function listOrganizationInvitations(orgId: string): Promise<OrganizationInvitation[]> {
  try {
    const client = getSupabaseClient();
    const { data, error } = await client
      .from('organization_invitations')
      .select('id, organization_id, email, role, status, expires_at, created_at')
      .eq('organization_id', orgId)
      .order('created_at', { ascending: false })
      .limit(50);
    if (error) throw error;
    return (data ?? []).map((row) => rowToCamel<OrganizationInvitation>(row as Record<string, unknown>));
  } catch (err) {
    handleSupabaseError(err, OperationType.LIST, `organization_invitations?org=${orgId}`);
  }
}

// ============================================================================
// PROFESSIONALS
// ============================================================================

export async function listProfessionals(orgId: string, clientOverride?: SupabaseClient): Promise<Professional[]> {
  try {
    const client = dataClient(clientOverride);
    const { data, error } = await client
      .from('professionals')
      .select('*')
      .eq('organization_id', orgId)
      .is('deleted_at', null)
      .order('created_at', { ascending: false })
      .limit(100);
    if (error) throw error;
    return (data ?? []).map((row) => {
      const mapped = rowToCamel<Professional & { linkedUserId?: string }>(row as Record<string, unknown>);
      if (mapped.linkedUserId && !mapped.linkedUid) mapped.linkedUid = mapped.linkedUserId;
      return mapped;
    });
  } catch (err) {
    handleSupabaseError(err, OperationType.LIST, `professionals?org=${orgId}`);
  }
}

export async function saveProfessional(
  orgId: string,
  data: Omit<Professional, 'id' | 'createdAt' | 'updatedAt'>,
  existingId?: string,
): Promise<string> {
  const id = existingId || makeId('prof');
  try {
    const client = getSupabaseClient();
    const row = camelToRow(data as Record<string, unknown>, { dropKeys: new Set(['id', 'linkedUid']) });
    if (data.linkedUid !== undefined) row.linked_user_id = data.linkedUid || null;
    if (existingId) {
      const { error } = await client.from('professionals').update(row).eq('id', id).eq('organization_id', orgId);
      if (error) throw error;
      await logAudit(orgId, 'update', 'professional', id, `Profissional "${data.name}" atualizado.`);
    } else {
      const { error } = await client.from('professionals').insert({
        id,
        organization_id: orgId,
        ...row,
      });
      if (error) throw error;
      await logAudit(
        orgId,
        'create',
        'professional',
        id,
        `Profissional "${data.name}" (${data.councilType} ${data.registrationNumber}) cadastrado.`,
      );
    }
    return id;
  } catch (err) {
    handleSupabaseError(err, OperationType.WRITE, `professionals/${id}`);
  }
}

export async function deleteProfessional(orgId: string, profId: string): Promise<void> {
  try {
    const client = getSupabaseClient();
    const { error } = await client
      .from('professionals')
      .update({ deleted_at: new Date().toISOString() })
      .eq('id', profId)
      .eq('organization_id', orgId);
    if (error) throw error;
    await logAudit(orgId, 'delete', 'professional', profId, 'Profissional removido.');
  } catch (err) {
    handleSupabaseError(err, OperationType.DELETE, `professionals/${profId}`);
  }
}

// ============================================================================
// CLIENTS
// ============================================================================

export async function listClients(orgId: string, clientOverride?: SupabaseClient): Promise<Client[]> {
  try {
    const client = dataClient(clientOverride);
    const { data, error } = await client
      .from('clients')
      .select('*')
      .eq('organization_id', orgId)
      .is('deleted_at', null)
      .order('created_at', { ascending: false })
      .limit(200);
    if (error) throw error;
    return (data ?? []).map((row) => rowToCamel<Client>(row as Record<string, unknown>));
  } catch (err) {
    handleSupabaseError(err, OperationType.LIST, `clients?org=${orgId}`);
  }
}

export async function saveClient(
  orgId: string,
  data: Omit<Client, 'id' | 'createdBy' | 'createdAt' | 'updatedAt'>,
  existingId?: string,
): Promise<string> {
  const user = await requireUser();
  const id = existingId || makeId('cli');
  try {
    const client = getSupabaseClient();
    const row = camelToRow(data as Record<string, unknown>, { dropKeys: new Set(['id']) });
    if (existingId) {
      const { error } = await client.from('clients').update(row).eq('id', id).eq('organization_id', orgId);
      if (error) throw error;
      await logAudit(orgId, 'update', 'client', id, `Cliente "${data.name}" atualizado.`);
    } else {
      const { error } = await client.from('clients').insert({
        id,
        organization_id: orgId,
        created_by: user.id,
        ...row,
      });
      if (error) throw error;
      await logAudit(orgId, 'create', 'client', id, `Cliente "${data.name}" (${data.type}) cadastrado.`);
    }
    return id;
  } catch (err) {
    handleSupabaseError(err, OperationType.WRITE, `clients/${id}`);
  }
}

export async function deleteClient(orgId: string, clientId: string): Promise<void> {
  try {
    const client = getSupabaseClient();
    const { error } = await client
      .from('clients')
      .update({ deleted_at: new Date().toISOString() })
      .eq('id', clientId)
      .eq('organization_id', orgId);
    if (error) throw error;
    await logAudit(orgId, 'delete', 'client', clientId, 'Cliente removido.');
  } catch (err) {
    handleSupabaseError(err, OperationType.DELETE, `clients/${clientId}`);
  }
}

// ============================================================================
// PROPERTIES
// ============================================================================

export async function listProperties(orgId: string, clientOverride?: SupabaseClient): Promise<Property[]> {
  try {
    const client = dataClient(clientOverride);
    const { data, error } = await client
      .from('properties')
      .select('*')
      .eq('organization_id', orgId)
      .is('deleted_at', null)
      .order('created_at', { ascending: false })
      .limit(200);
    if (error) throw error;
    return (data ?? []).map((row) => rowToCamel<Property>(row as Record<string, unknown>));
  } catch (err) {
    handleSupabaseError(err, OperationType.LIST, `properties?org=${orgId}`);
  }
}

export async function saveProperty(
  orgId: string,
  data: Omit<Property, 'id' | 'createdBy' | 'createdAt' | 'updatedAt'>,
  existingId?: string,
): Promise<string> {
  const user = await requireUser();
  const id = existingId || makeId('prop');
  try {
    const client = getSupabaseClient();
    const row = camelToRow(data as Record<string, unknown>, { dropKeys: new Set(['id']) });
    if (existingId) {
      const { error } = await client.from('properties').update(row).eq('id', id).eq('organization_id', orgId);
      if (error) throw error;
      await logAudit(orgId, 'update', 'property', id, `Imóvel "${data.title}" atualizado.`);
      await logPropertyHistory(orgId, id, {
        eventType: 'alteracao_cadastral',
        title: 'Dados do imóvel atualizados',
        summary: `Cadastro ou caracterização técnica de "${data.title}" atualizado.`,
        entityType: 'property',
        entityId: id,
      });
    } else {
      const { error } = await client.from('properties').insert({
        id,
        organization_id: orgId,
        code: data.code || `IMV-${String(Date.now()).slice(-5)}`,
        created_by: user.id,
        ...row,
      });
      if (error) throw error;
      await logAudit(orgId, 'create', 'property', id, `Imóvel "${data.title}" (${data.category}) cadastrado.`);
      await logPropertyHistory(orgId, id, {
        eventType: 'criacao_imovel',
        title: 'Imóvel cadastrado no acervo',
        summary: `${data.category === 'urbano' ? 'Urbano' : 'Rural'} · ${data.propertyType} · ${data.city}/${data.state}`,
        entityType: 'property',
        entityId: id,
      });
    }
    return id;
  } catch (err) {
    handleSupabaseError(err, OperationType.WRITE, `properties/${id}`);
  }
}

export async function deleteProperty(orgId: string, propertyId: string): Promise<void> {
  try {
    const client = getSupabaseClient();
    const { error } = await client
      .from('properties')
      .update({ deleted_at: new Date().toISOString() })
      .eq('id', propertyId)
      .eq('organization_id', orgId);
    if (error) throw error;
    await logAudit(orgId, 'delete', 'property', propertyId, 'Imóvel removido.');
  } catch (err) {
    handleSupabaseError(err, OperationType.DELETE, `properties/${propertyId}`);
  }
}

// ============================================================================
// TECHNICAL JOBS
// ============================================================================

export async function listJobs(orgId: string, clientOverride?: SupabaseClient): Promise<TechnicalJob[]> {
  try {
    const client = dataClient(clientOverride);
    const { data, error } = await client
      .from('jobs')
      .select('*')
      .eq('organization_id', orgId)
      .is('deleted_at', null)
      .order('created_at', { ascending: false })
      .limit(200);
    if (error) throw error;
    return (data ?? []).map((row) => rowToCamel<TechnicalJob>(row as Record<string, unknown>));
  } catch (err) {
    handleSupabaseError(err, OperationType.LIST, `jobs?org=${orgId}`);
  }
}

export async function saveJob(
  orgId: string,
  data: Omit<TechnicalJob, 'id' | 'createdBy' | 'createdAt' | 'updatedAt'>,
  existingId?: string,
): Promise<string> {
  const user = await requireUser();
  const id = existingId || makeId('job');
  try {
    const client = getSupabaseClient();
    const row = camelToRow(data as Record<string, unknown>, {
      dateKeys: DATE_COLUMNS,
      dropKeys: new Set(['id']),
    });
    const propertyLink = data.propertyId
      ? await client.from('properties').select('project_id').eq('organization_id', orgId).eq('id', data.propertyId).maybeSingle()
      : { data: null, error: null };
    if (propertyLink.error) throw propertyLink.error;
    row.project_id = data.projectId || propertyLink.data?.project_id || null;
    if (existingId) {
      const { error } = await client.from('jobs').update(row).eq('id', id).eq('organization_id', orgId);
      if (error) throw error;
      await logAudit(orgId, 'update', 'job', id, `Trabalho "${data.title}" atualizado (${data.status}).`);
    } else {
      const { error } = await client.from('jobs').insert({
        id,
        organization_id: orgId,
        code: data.code || `TRB-${String(Date.now()).slice(-5)}`,
        created_by: user.id,
        ...row,
      });
      if (error) throw error;
      await logAudit(orgId, 'create', 'job', id, `Trabalho "${data.title}" (${data.modality}) criado.`);
      if (data.propertyId) {
        const eventType: PropertyHistoryEventType = data.modality.startsWith('avaliacao')
          ? 'avaliacao'
          : data.modality === 'pericia' || data.modality === 'exame_tecnico'
            ? 'pericia'
            : 'vistoria';
        await logPropertyHistory(orgId, data.propertyId, {
          eventType,
          title: `Novo trabalho vinculado: ${data.title}`,
          summary: `Trabalho técnico aberto na modalidade ${data.modality}.`,
          entityType: 'job',
          entityId: id,
          jobId: id,
        });
      }
    }
    return id;
  } catch (err) {
    handleSupabaseError(err, OperationType.WRITE, `jobs/${id}`);
  }
}

export async function updateJobPatch(
  orgId: string,
  jobId: string,
  patch: Partial<TechnicalJob>,
): Promise<void> {
  try {
    const client = getSupabaseClient();
    const row = camelToRow(patch as Record<string, unknown>, { dateKeys: DATE_COLUMNS });
    const { error } = await client
      .from('jobs')
      .update(row)
      .eq('id', jobId)
      .eq('organization_id', orgId);
    if (error) throw error;
    await logAudit(orgId, 'update', 'job', jobId, 'Status/dados do trabalho atualizados.');
  } catch (err) {
    handleSupabaseError(err, OperationType.UPDATE, `jobs/${jobId}`);
  }
}

// ============================================================================
// MARKET SAMPLES
// ============================================================================

export async function listSamples(orgId: string, jobId: string, clientOverride?: SupabaseClient): Promise<MarketSample[]> {
  try {
    const client = dataClient(clientOverride);
    const { data, error } = await client
      .from('market_samples')
      .select('*')
      .eq('organization_id', orgId)
      .eq('job_id', jobId)
      .order('created_at', { ascending: false });
    if (error) throw error;
    return (data ?? []).map((row) => rowToCamel<MarketSample>(row as Record<string, unknown>));
  } catch (err) {
    handleSupabaseError(err, OperationType.LIST, `market_samples?job=${jobId}`);
  }
}

export async function saveSample(
  orgId: string,
  jobId: string,
  data: Omit<MarketSample, 'id' | 'createdBy' | 'createdAt' | 'updatedAt'>,
  existingId?: string,
): Promise<string> {
  if (!Number.isFinite(data.totalPrice) || data.totalPrice <= 0 || !Number.isFinite(data.area) || data.area <= 0) {
    throw new Error('Informe preço total e área válidos antes de salvar a amostra.');
  }
  if (data.transactionType !== 'oferta' && data.transactionType !== 'transacao') {
    throw new Error('Classifique a amostra como oferta anunciada ou transação efetivamente realizada.');
  }
  if (data.transactionType === 'oferta' && (
    !Number.isFinite(data.factorOffer) || (data.factorOffer ?? 0) <= 0 || !data.factorOfferJustification?.trim()
  )) {
    throw new Error('Toda oferta precisa de fator positivo e justificativa técnica antes de ser salva.');
  }
  if (data.transactionType === 'transacao' && data.factorOffer !== undefined && Math.abs(data.factorOffer - 1) > 1e-9) {
    throw new Error('Transações realizadas não podem receber fator de oferta diferente de 1,00.');
  }
  await requireUser();
  const id = existingId || makeId('smp');
  const unitPrice = data.totalPrice / data.area;
  try {
    const client = getSupabaseClient();
    const row = camelToRow({ ...data, unitPrice } as Record<string, unknown>, {
      dateKeys: DATE_COLUMNS,
      dropKeys: new Set(['id']),
    });
    const { data: savedId, error } = await client.rpc('save_market_sample_from_approved_candidate', {
      p_org_id: orgId,
      p_job_id: jobId,
      p_sample: { ...row, id },
    });
    if (error) throw error;
    if (typeof savedId !== 'string' || !savedId) throw new Error('O banco não confirmou a incorporação da amostra.');
    return savedId;
  } catch (err) {
    handleSupabaseError(err, OperationType.WRITE, `market_samples/${id}`);
  }
}

export async function saveSamplesBatch(
  orgId: string,
  jobId: string,
  samples: Array<Omit<MarketSample, 'id' | 'createdBy' | 'createdAt' | 'updatedAt'>>,
): Promise<string[]> {
  if (samples.length === 0) return [];
  if (samples.length > 500) throw new Error('Importe no máximo 500 amostras por lote.');
  await requireUser();
  const rows = samples.map((sample) => {
    if (!Number.isFinite(sample.totalPrice) || sample.totalPrice <= 0 || !Number.isFinite(sample.area) || sample.area <= 0) {
      throw new Error('O lote contém preço ou área inválidos; nenhuma amostra foi gravada.');
    }
    if (sample.transactionType !== 'oferta' && sample.transactionType !== 'transacao') {
      throw new Error(`A amostra ${sample.code} precisa ser classificada como oferta ou transação.`);
    }
    if (sample.transactionType === 'oferta' && (
      !Number.isFinite(sample.factorOffer) || (sample.factorOffer ?? 0) <= 0 || !sample.factorOfferJustification?.trim()
    )) {
      throw new Error(`A oferta ${sample.code} precisa de fator positivo e justificativa técnica.`);
    }
    if (sample.transactionType === 'transacao' && sample.factorOffer !== undefined && Math.abs(sample.factorOffer - 1) > 1e-9) {
      throw new Error(`A transação ${sample.code} não pode receber fator de oferta diferente de 1,00.`);
    }
    const unitPrice = sample.totalPrice / sample.area;
    return {
      id: makeId('smp'),
      ...camelToRow({ ...sample, unitPrice } as Record<string, unknown>, {
        dateKeys: DATE_COLUMNS,
        dropKeys: new Set(['id']),
      }),
    };
  });

  try {
    const client = getSupabaseClient();
    const { data, error } = await client.rpc('save_market_samples_from_approved_candidates', {
      p_org_id: orgId,
      p_job_id: jobId,
      p_samples: rows,
    });
    if (error) throw error;
    if (!Array.isArray(data) || data.length !== rows.length) {
      throw new Error('O banco não confirmou a incorporação integral do lote de amostras.');
    }
    return data as string[];
  } catch (err) {
    handleSupabaseError(err, OperationType.WRITE, 'market_samples/batch');
  }
}

export async function deleteSample(orgId: string, jobId: string, sampleId: string): Promise<void> {
  try {
    const client = getSupabaseClient();
    const { error } = await client
      .from('market_samples')
      .update({
        excluded: true,
        exclusion_reason: 'Excluída pelo operador; registro preservado para rastreabilidade.',
      })
      .eq('id', sampleId)
      .eq('organization_id', orgId)
      .eq('job_id', jobId);
    if (error) throw error;
  } catch (err) {
    handleSupabaseError(err, OperationType.UPDATE, `market_samples/${sampleId}`);
  }
}

export function isDemoSample(sample: Pick<MarketSample, 'isDemo' | 'source'>): boolean {
  return Boolean(sample.isDemo) || sample.source.trim().toUpperCase().startsWith('[DEMO]');
}

// ============================================================================
// AUTOMATED MARKET RESEARCH (JOB LEVEL)
// ============================================================================

export async function listMarketSearches(
  orgId: string,
  jobId: string,
): Promise<MarketSearchQueryRecord[]> {
  try {
    const client = getSupabaseClient();
    const { data, error } = await client
      .from('market_searches')
      .select('*')
      .eq('organization_id', orgId)
      .eq('job_id', jobId)
      .order('executed_at_iso', { ascending: false });
    if (error) throw error;
    return (data ?? []).map((row) => rowToCamel<MarketSearchQueryRecord>(row as Record<string, unknown>));
  } catch (err) {
    handleSupabaseError(err, OperationType.LIST, `market_searches?job=${jobId}`);
  }
}

export async function saveMarketSearch(
  orgId: string,
  jobId: string,
  data: Omit<MarketSearchQueryRecord, 'id' | 'jobId' | 'createdBy' | 'createdAt'>,
  explicitId?: string,
): Promise<string> {
  const user = await requireUser();
  const id = explicitId || makeId('msq');
  try {
    const client = getSupabaseClient();
    const { error } = await client.from('market_searches').upsert(
      {
        id,
        organization_id: orgId,
        job_id: jobId,
        property_id: data.propertyId || null,
        executed_at_iso: data.executedAtIso.slice(0, 40),
        criteria: data.criteria ?? {},
        adjustments_applied: (data.adjustmentsApplied ?? []).slice(0, 20),
        providers_queried: (data.providersQueried ?? []).slice(0, 20),
        counts: data.counts ?? {},
        warnings: (data.warnings ?? []).slice(0, 30),
        lifecycle_status: data.lifecycleStatus || null,
        coverage_note: data.coverageNote?.slice(0, 500) || null,
        property_fingerprint: data.propertyFingerprint?.slice(0, 64) || null,
        created_by: user.id,
      },
      { onConflict: 'id' },
    );
    if (error) throw error;
    return id;
  } catch (err) {
    handleSupabaseError(err, OperationType.CREATE, `market_searches/${id}`);
  }
}

export async function listMarketCandidates(
  orgId: string,
  jobId: string,
): Promise<MarketListingCandidate[]> {
  try {
    const client = getSupabaseClient();
    const { data, error } = await client
      .from('market_candidates')
      .select('*')
      .eq('organization_id', orgId)
      .eq('job_id', jobId)
      .order('comparability_score', { ascending: false, nullsFirst: false });
    if (error) throw error;
    return (data ?? []).map((row) => rowToCamel<MarketListingCandidate>(row as Record<string, unknown>));
  } catch (err) {
    handleSupabaseError(err, OperationType.LIST, `market_candidates?job=${jobId}`);
  }
}

export async function saveMarketCandidatesBatch(
  orgId: string,
  jobId: string,
  candidates: Array<Omit<MarketListingCandidate, 'createdBy' | 'createdAt' | 'updatedAt'>>,
): Promise<void> {
  if (candidates.length === 0) return;
  const user = await requireUser();
  try {
    const client = getSupabaseClient();
    const rows = candidates.map((c) => {
      const base = camelToRow(c as unknown as Record<string, unknown>);
      return {
        ...base,
        id: c.id,
        organization_id: orgId,
        job_id: jobId,
        source_name: (c.sourceName || 'Fonte externa').slice(0, 160),
        title: c.title?.slice(0, 240) ?? null,
        description: c.description?.slice(0, 1000) ?? null,
        address: c.address?.slice(0, 240) ?? null,
        listing_url: c.listingUrl?.slice(0, 600) ?? null,
        canonical_url: c.canonicalUrl?.slice(0, 600) ?? null,
        exclusion_reason: c.exclusionReason?.slice(0, 300) ?? null,
        validation_issues: (c.validationIssues ?? []).slice(0, 20),
        usage_terms: c.usageTerms?.slice(0, 300) ?? null,
        limitations: c.limitations?.slice(0, 500) ?? null,
        created_by: user.id,
      };
    });
    const { error } = await client.from('market_candidates').upsert(rows, { onConflict: 'id' });
    if (error) throw error;
  } catch (err) {
    handleSupabaseError(err, OperationType.WRITE, `market_candidates?job=${jobId}`);
  }
}

export async function updateMarketCandidateReview(
  orgId: string,
  jobId: string,
  candidateId: string,
  patch: {
    reviewStatus: MarketListingCandidate['reviewStatus'];
    exclusionReason?: string;
    incorporatedSampleId?: string;
  },
): Promise<void> {
  try {
    const client = getSupabaseClient();
    const { error } = await client
      .from('market_candidates')
      .update(
        camelToRow({
          reviewStatus: patch.reviewStatus,
          exclusionReason: patch.exclusionReason?.slice(0, 300),
          incorporatedSampleId: patch.incorporatedSampleId,
        }),
      )
      .eq('id', candidateId)
      .eq('organization_id', orgId)
      .eq('job_id', jobId);
    if (error) throw error;
  } catch (err) {
    handleSupabaseError(err, OperationType.UPDATE, `market_candidates/${candidateId}`);
  }
}

// ============================================================================
// CALCULATIONS (IMMUTABLE VERSIONS)
// ============================================================================

export async function listCalculations(orgId: string, jobId: string, clientOverride?: SupabaseClient): Promise<CalculationRecord[]> {
  try {
    const client = dataClient(clientOverride);
    const { data, error } = await client
      .from('calculations')
      .select('*')
      .eq('organization_id', orgId)
      .eq('job_id', jobId)
      .order('version_number', { ascending: false });
    if (error) throw error;
    const rows = (data ?? []).map((row) => rowToCamel<CalculationRecord>(row as Record<string, unknown>));
    if (!rows.length) return rows;
    const ids = rows.map((row) => row.id);
    const { data: reviews, error: reviewError } = await client.from('calculation_reviews')
      .select('id,calculation_id,decision,rationale,reviewer_name,reviewer_council,reviewer_registration,input_fingerprint,output_fingerprint,created_by,created_at')
      .eq('organization_id', orgId).eq('job_id', jobId).in('calculation_id', ids)
      .order('created_at', { ascending: false }).order('id', { ascending: false });
    if (reviewError) {
      // Missing migration or unavailable review permission must fail closed for emission.
      return rows;
    }
    const latest = new Map<string, Record<string, unknown>>();
    for (const review of reviews ?? []) {
      if (!latest.has(review.calculation_id)) latest.set(review.calculation_id, review as Record<string, unknown>);
    }
    return rows.map((row) => {
      const review = latest.get(row.id);
      const fingerprintMatches = Boolean(review)
        && review?.input_fingerprint === row.inputFingerprint
        && review?.output_fingerprint === row.outputFingerprint;
      return {
        ...row,
        professionalReview: review ? {
          id: String(review.id),
          decision: (fingerprintMatches ? String(review.decision) : 'stale') as NonNullable<CalculationRecord['professionalReview']>['decision'],
          rationale: String(review.rationale ?? ''),
          reviewerName: String(review.reviewer_name ?? ''),
          reviewerCouncil: String(review.reviewer_council ?? ''),
          reviewerRegistration: String(review.reviewer_registration ?? ''),
          reviewerId: String(review.created_by ?? ''),
          reviewedAt: String(review.created_at ?? ''),
          inputFingerprint: String(review.input_fingerprint ?? ''),
          outputFingerprint: String(review.output_fingerprint ?? ''),
        } : undefined,
      };
    });
  } catch (err) {
    handleSupabaseError(err, OperationType.LIST, `calculations?job=${jobId}`);
  }
}

export async function reviewDeterministicCalculation(
  orgId: string,
  jobId: string,
  calculationId: string,
  input: {
    decision: 'approved' | 'rejected' | 'returned_for_correction';
    rationale: string;
    reviewerName: string;
    reviewerCouncil: string;
    reviewerRegistration: string;
    professionalConfirmation: boolean;
  },
  executionContext?: DataExecutionContext,
): Promise<string> {
  const client = dataClient(executionContext?.client);
  const user = executionContext ? { id: executionContext.userId } : await requireUser(client);
  const [jobs, professionals] = await Promise.all([listJobs(orgId, client), listProfessionals(orgId, client)]);
  const job = jobs.find((item) => item.id === jobId);
  const reviewer = professionals.find((item) => item.linkedUid === user.id
    && item.name.trim().toLocaleLowerCase('pt-BR') === input.reviewerName.trim().toLocaleLowerCase('pt-BR')
    && item.councilType === input.reviewerCouncil
    && item.registrationNumber.trim() === input.reviewerRegistration.trim());
  if (!job || !reviewer) throw new Error('Revisor não corresponde a profissional cadastrado, vinculado à própria conta e com registro conferido na organização.');
  if (input.professionalConfirmation !== true) throw new Error('Confirmação expressa do responsável técnico é obrigatória.');
  if (input.rationale.trim().length < 20) throw new Error('A justificativa da revisão deve conter ao menos 20 caracteres.');
  if (input.reviewerName.trim().length < 3 || input.reviewerCouncil.trim().length < 2 || input.reviewerRegistration.trim().length < 2) {
    throw new Error('Nome, conselho e registro do revisor são obrigatórios.');
  }
  // Request-scoped RLS client for server agent calls.
  const { data: calculation, error } = await client.from('calculations')
    .select('id,method,engine_id,run_status,input_fingerprint,output_fingerprint,input_snapshot')
    .eq('id', calculationId).eq('organization_id', orgId).eq('job_id', jobId).maybeSingle();
  if (error) throw error;
  if (!calculation || !calculation.input_snapshot || !isActiveCalculationEngine(calculation.method, calculation.engine_id ?? '')
    || !/^sha256:[0-9a-f]{64}$/.test(calculation.input_fingerprint ?? '')
    || !/^sha256:[0-9a-f]{64}$/.test(calculation.output_fingerprint ?? '')) {
    throw new Error('Somente cálculos do motor determinístico ativo, com snapshot e fingerprints válidos, podem ser revisados.');
  }
  if (calculation.run_status !== 'pending_review') {
    throw new Error('O cálculo não está pendente de revisão profissional ou já foi invalidado.');
  }
  const id = makeId('calrev');
  const { error: insertError } = await client.from('calculation_reviews').insert({
    id, organization_id: orgId, job_id: jobId, calculation_id: calculationId,
    decision: input.decision, rationale: input.rationale.trim(),
    reviewer_name: input.reviewerName.trim(), reviewer_council: input.reviewerCouncil.trim(),
    reviewer_registration: input.reviewerRegistration.trim(),
    input_fingerprint: calculation.input_fingerprint,
    output_fingerprint: calculation.output_fingerprint,
    created_by: user.id,
  });
  if (insertError) throw insertError;
  await logAudit(orgId, 'create', 'calculation_review', id,
    `Revisão profissional ${input.decision} registrada para cálculo ${calculationId}.`, executionContext);
  return id;
}

/**
 * Persists a deterministic calculation run as an immutable version.
 * This is the only supported persistence path for active calculations.
 */
export async function saveDeterministicCalculation(
  orgId: string,
  jobId: string,
  data: Omit<CalculationRecord, 'id' | 'createdBy' | 'createdAt'>,
  snapshot: CalculationSnapshot,
  steps: CalculationStep[],
  methodologyDecisionId?: string,
  executionContext?: DataExecutionContext,
): Promise<{ id: string; inputFingerprint: string; outputFingerprint: string }> {
  const client = dataClient(executionContext?.client);
  const user = executionContext ? { id: executionContext.userId } : await requireUser(client);
  const resolvedMethodologyDecisionId = await requireLatestConfirmedMethodologyDecisionId({
    organizationId: orgId,
    jobId,
    method: data.method,
    decisionId: methodologyDecisionId,
    client,
  });

  if (data.runStatus && data.runStatus !== 'pending_review') throw new Error('Novas memórias devem iniciar exclusivamente como pendentes de revisão profissional.');
  if (data.warnings?.length && data.runStatus !== 'pending_review') throw new Error('Memórias com alertas técnicos devem permanecer pendentes de revisão profissional.');
  if (!Number.isFinite(data.estimatedValue) || (data.estimatedValue ?? 0) <= 0) {
    throw new Error('O valor calculado precisa ser positivo e válido antes de registrar.');
  }
  if (snapshot.methodId !== data.method) throw new Error('O método do snapshot não corresponde ao método do resultado.');
  if (!isActiveCalculationEngine(data.method, snapshot.engineId)) throw new Error('Execução bloqueada: o método não possui motor ativo homologado nesta versão do catálogo. Memórias históricas do legado não podem ser criadas ou reprocessadas.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(snapshot.referenceDate) || Number.isNaN(Date.parse(`${snapshot.referenceDate}T00:00:00.000Z`))) {
    throw new Error('A data de referência do snapshot deve ser uma data ISO válida (AAAA-MM-DD).');
  }
  if (!snapshot.engineId.trim() || !snapshot.engineVersion.trim() || !snapshot.modelId.trim() || !snapshot.modelVersion.trim()) {
    throw new Error('Identificação e versão do motor e do modelo são obrigatórias.');
  }
  if (!Array.isArray(snapshot.references) || !Array.isArray(snapshot.humanDecisions) || !Array.isArray(steps) || steps.length === 0) {
    throw new Error('O snapshot exige referências, decisões humanas e ao menos uma etapa rastreável.');
  }

  const referenceIds = new Set(snapshot.references.map((reference) => reference.id));
  if (referenceIds.size !== snapshot.references.length || snapshot.references.some((reference) => !reference.id.trim() || !reference.sourceLabel.trim())) {
    throw new Error('As referências do snapshot devem possuir identificadores únicos e rótulos de origem.');
  }
  const stepIds = new Set<string>();
  steps.forEach((step, index) => {
    if (!step.stepId.trim() || stepIds.has(step.stepId) || step.sequence !== index + 1) {
      throw new Error('As etapas da memória devem ter identificadores únicos e sequência contínua iniciada em 1.');
    }
    stepIds.add(step.stepId);
    if (!step.operation.trim() || !step.expression.trim() || !step.ruleId.trim()) {
      throw new Error(`A etapa ${step.stepId} não possui operação, expressão ou regra identificada.`);
    }
    if ([...step.inputRefs, ...step.sourceRefs].some((referenceId) => !referenceIds.has(referenceId))) {
      throw new Error(`A etapa ${step.stepId} referencia uma fonte que não existe no snapshot.`);
    }
    if (typeof step.result === 'number' && !Number.isFinite(step.result)) {
      throw new Error(`A etapa ${step.stepId} contém resultado numérico não finito.`);
    }
    if (step.inputValues.some((entry) => typeof entry.value === 'number' && !Number.isFinite(entry.value))) {
      throw new Error(`A etapa ${step.stepId} contém entrada numérica não finita.`);
    }
  });

  // Canonicalization validates the complete input graph before any write.
  const inputFingerprint = fingerprintCalculationInput(snapshot);
  const outputFingerprint = fingerprintCalculationOutput({
    method: data.method,
    modelName: data.modelName,
    summary: data.summary ?? null,
    estimatedValue: data.estimatedValue ?? null,
    estimatedUnitValue: data.estimatedUnitValue ?? null,
    minInterval80: data.minInterval80 ?? null,
    maxInterval80: data.maxInterval80 ?? null,
    rSquared: data.rSquared ?? null,
    adjustedRSquared: data.adjustedRSquared ?? null,
    fStatistic: data.fStatistic ?? null,
    stdError: data.stdError ?? null,
    framingGrade: data.framingGrade ?? null,
    precisionGrade: data.precisionGrade ?? null,
    results: data.results ?? {},
    steps,
  });
  const id = makeId('calc');
  const executedAt = new Date().toISOString();

  try {
    // Request-scoped RLS client for server execution; default browser client for UI execution.
    const { data: decision, error: decisionError } = await client
      .from('methodology_decisions')
      .select('catalog_version,method_id,organization_id,job_id,decision_status')
      .eq('id', resolvedMethodologyDecisionId)
      .maybeSingle();
    if (decisionError) throw decisionError;
    if (
      !decision
      || decision.organization_id !== orgId
      || decision.job_id !== jobId
      || decision.method_id !== data.method
      || decision.decision_status !== 'confirmed'
      || decision.catalog_version !== snapshot.methodologyCatalogVersion
    ) {
      throw new Error('O snapshot não corresponde à decisão metodológica profissional confirmada.');
    }

    const row = camelToRow(data as Record<string, unknown>, {
      dropKeys: new Set(['id', 'methodologyDecisionId', 'inputSnapshot', 'inputReferences', 'humanDecisions', 'calculationSteps']),
    });
    const { error } = await client.from('calculations').insert({
      id,
      organization_id: orgId,
      job_id: jobId,
      ...row,
      created_by: user.id,
      methodology_decision_id: resolvedMethodologyDecisionId,
      calculation_contract_version: snapshot.contractVersion,
      canonicalization_version: snapshot.canonicalizationVersion,
      hash_algorithm: snapshot.hashAlgorithm,
      engine_id: snapshot.engineId,
      engine_version: snapshot.engineVersion,
      model_id: snapshot.modelId,
      model_version: snapshot.modelVersion,
      methodology_catalog_version: snapshot.methodologyCatalogVersion,
      reference_date: snapshot.referenceDate,
      executed_at: executedAt,
      run_status: 'pending_review',
      input_fingerprint: inputFingerprint,
      output_fingerprint: outputFingerprint,
      input_snapshot: snapshot,
      input_references: snapshot.references,
      human_decisions: snapshot.humanDecisions,
      calculation_steps: steps,
    });
    if (error) throw error;

    await logAudit(
      orgId,
      'create',
      'calculation',
      id,
      `Memória determinística v${data.versionNumber} (${data.modelName}) registrada; SHA-256 ${inputFingerprint}.`,
      executionContext,
    );
    return { id, inputFingerprint, outputFingerprint };
  } catch (err) {
    handleSupabaseError(err, OperationType.CREATE, `calculations/${id}`);
  }
}

// ============================================================================
// INSPECTIONS, FINDINGS & PHOTOS
// ============================================================================

export async function listInspections(orgId: string, jobId: string): Promise<InspectionRecord[]> {
  try {
    const client = getSupabaseClient();
    const { data, error } = await client
      .from('inspections')
      .select('*')
      .eq('organization_id', orgId)
      .eq('job_id', jobId)
      .order('created_at', { ascending: false });
    if (error) throw error;
    return (data ?? []).map((row) => rowToCamel<InspectionRecord>(row as Record<string, unknown>));
  } catch (err) {
    handleSupabaseError(err, OperationType.LIST, `inspections?job=${jobId}`);
  }
}

export async function saveInspection(
  orgId: string,
  jobId: string,
  data: Omit<InspectionRecord, 'id' | 'updatedBy' | 'createdAt' | 'updatedAt'>,
  existingId?: string,
): Promise<string> {
  const user = await requireUser();
  const id = existingId || makeId('insp');
  try {
    const client = getSupabaseClient();
    const row = camelToRow(data as Record<string, unknown>, {
      dateKeys: DATE_COLUMNS,
      dropKeys: new Set(['id']),
    });
    if (existingId) {
      const { error } = await client
        .from('inspections')
        .update({ ...row, updated_by: user.id })
        .eq('id', id)
        .eq('organization_id', orgId)
        .eq('job_id', jobId);
      if (error) throw error;
    } else {
      const { error } = await client.from('inspections').insert({
        id,
        organization_id: orgId,
        job_id: jobId,
        updated_by: user.id,
        ...row,
      });
      if (error) throw error;
    }
    return id;
  } catch (err) {
    handleSupabaseError(err, OperationType.WRITE, `inspections/${id}`);
  }
}

export async function listFindings(orgId: string, jobId: string, clientOverride?: SupabaseClient): Promise<InspectionFinding[]> {
  try {
    const client = dataClient(clientOverride);
    const { data, error } = await client
      .from('inspection_findings')
      .select('*')
      .eq('organization_id', orgId)
      .eq('job_id', jobId)
      .order('number', { ascending: true, nullsFirst: false });
    if (error) throw error;
    return (data ?? []).map((row) => rowToCamel<InspectionFinding>(row as Record<string, unknown>));
  } catch (err) {
    handleSupabaseError(err, OperationType.LIST, `inspection_findings?job=${jobId}`);
  }
}

export async function saveFinding(
  orgId: string,
  jobId: string,
  data: Omit<InspectionFinding, 'id' | 'createdBy' | 'createdAt' | 'updatedAt'>,
  existingId?: string,
  options?: { idempotentCreate?: boolean },
): Promise<string> {
  const user = await requireUser();
  const id = existingId || makeId('fnd');
  try {
    const client = getSupabaseClient();
    const row = camelToRow(data as Record<string, unknown>, { dropKeys: new Set(['id']) });
    if (existingId && !options?.idempotentCreate) {
      const { error } = await client
        .from('inspection_findings')
        .update(row)
        .eq('id', id)
        .eq('organization_id', orgId)
        .eq('job_id', jobId);
      if (error) throw error;
    } else {
      const { error } = await client.from('inspection_findings').upsert(
        {
          id,
          organization_id: orgId,
          job_id: jobId,
          sync_version: data.syncVersion ?? 1,
          created_by: user.id,
          ...row,
        },
        { onConflict: 'id' },
      );
      if (error) throw error;
    }
    return id;
  } catch (err) {
    handleSupabaseError(err, OperationType.WRITE, `inspection_findings/${id}`);
  }
}

export async function deleteFinding(orgId: string, jobId: string, findingId: string): Promise<void> {
  try {
    const client = getSupabaseClient();
    const { error } = await client
      .from('inspection_findings')
      .delete()
      .eq('id', findingId)
      .eq('organization_id', orgId)
      .eq('job_id', jobId);
    if (error) throw error;
  } catch (err) {
    handleSupabaseError(err, OperationType.DELETE, `inspection_findings/${findingId}`);
  }
}

export async function listPhotos(orgId: string, jobId: string, clientOverride?: SupabaseClient): Promise<JobPhoto[]> {
  try {
    const client = dataClient(clientOverride);
    const { data, error } = await client
      .from('job_photos')
      .select('*')
      .eq('organization_id', orgId)
      .eq('job_id', jobId)
      .order('number', { ascending: true, nullsFirst: false });
    if (error) throw error;
    return (data ?? []).map((row) => rowToCamel<JobPhoto>(row as Record<string, unknown>));
  } catch (err) {
    handleSupabaseError(err, OperationType.LIST, `job_photos?job=${jobId}`);
  }
}

export async function savePhoto(
  orgId: string,
  jobId: string,
  data: CreateJobPhotoInput,
  explicitId?: string,
): Promise<string> {
  const user = await requireUser();
  const id = explicitId || makeId('pho');
  try {
    if (!data.file) throw new Error('Arquivo da fotografia não informado.');

    const stored = await uploadOriginalFile({
      orgId,
      propertyId: data.propertyId,
      kind: 'evidence',
      itemId: id,
      file: data.file,
    });

    const client = getSupabaseClient();
    const { error } = await client.from('job_photos').upsert(
      {
        id,
        organization_id: orgId,
        job_id: jobId,
        finding_id: data.findingId || null,
        number: data.number ?? null,
        room: data.room,
        caption: data.caption || data.file.name,
        taken_date: data.takenDate || new Date().toISOString().slice(0, 10),
        storage_bucket: stored.storageBucket || 'property-images',
        storage_path: stored.storagePath,
        storage_backend: stored.storageBackend,
        original_file_name: stored.originalFileName,
        mime_type: stored.mimeType,
        file_size_bytes: stored.fileSizeBytes,
        sha256: stored.sha256,
        created_by: user.id,
      },
      { onConflict: 'id' },
    );
    if (error) throw error;
    return id;
  } catch (err) {
    handleSupabaseError(err, OperationType.CREATE, `job_photos/${id}`);
  }
}

export async function deletePhoto(orgId: string, jobId: string, photoId: string): Promise<void> {
  try {
    const client = getSupabaseClient();
    const { data: photo, error: readError } = await client
      .from('job_photos')
      .select('storage_backend,storage_bucket,storage_path')
      .eq('id', photoId)
      .eq('organization_id', orgId)
      .eq('job_id', jobId)
      .maybeSingle();
    if (readError) throw readError;
    const { error } = await client
      .from('job_photos')
      .delete()
      .eq('id', photoId)
      .eq('organization_id', orgId)
      .eq('job_id', jobId);
    if (error) throw error;
    if (photo?.storage_path && photo.storage_backend) {
      const cleanup = await removeOriginalFile({
        storageBackend: photo.storage_backend,
        storageBucket: photo.storage_bucket || undefined,
        storagePath: photo.storage_path,
      });
      if (!cleanup.ok) console.warn('Foto excluída do cadastro; limpeza do binário pendente:', cleanup.error);
    }
  } catch (err) {
    handleSupabaseError(err, OperationType.DELETE, `job_photos/${photoId}`);
  }
}

// ============================================================================
// REPORTS, IMMUTABLE VERSIONS & TEMPLATES
// ============================================================================

export async function listReports(orgId: string, jobId: string): Promise<TechnicalReport[]> {
  try {
    const client = getSupabaseClient();
    const { data, error } = await client
      .from('reports')
      .select('*')
      .eq('organization_id', orgId)
      .eq('job_id', jobId)
      .order('updated_at', { ascending: false });
    if (error) throw error;
    return (data ?? []).map((row) => rowToCamel<TechnicalReport>(row as Record<string, unknown>));
  } catch (err) {
    handleSupabaseError(err, OperationType.LIST, `reports?job=${jobId}`);
  }
}

export async function saveReport(
  orgId: string,
  jobId: string,
  data: Omit<TechnicalReport, 'id' | 'createdBy' | 'createdAt' | 'updatedAt'>,
  existingId?: string,
): Promise<string> {
  const user = await requireUser();
  const id = existingId || makeId('rep');
  try {
    const client = getSupabaseClient();
    const row = camelToRow(data as Record<string, unknown>, { dropKeys: new Set(['id']) });
    const jobLink = await client.from('jobs').select('project_id').eq('organization_id', orgId).eq('id', jobId).maybeSingle();
    if (jobLink.error) throw jobLink.error;
    row.project_id = data.projectId || jobLink.data?.project_id || null;
    if (existingId) {
      const { error } = await client
        .from('reports')
        .update(row)
        .eq('id', id)
        .eq('organization_id', orgId)
        .eq('job_id', jobId);
      if (error) throw error;
    } else {
      const { error } = await client.from('reports').insert({
        id,
        organization_id: orgId,
        job_id: jobId,
        created_by: user.id,
        ...row,
      });
      if (error) throw error;
    }
    return id;
  } catch (err) {
    handleSupabaseError(err, OperationType.WRITE, `reports/${id}`);
  }
}

export async function storeIssuedReportPdf(
  orgId: string,
  jobId: string,
  propertyId: string | undefined,
  reportId: string,
  versionNumber: number,
  blob: Blob,
  generationMetadata: Record<string, unknown> = {},
  executionContext?: DataExecutionContext,
): Promise<string> {
  const client = dataClient(executionContext?.client);
  const user = await requireUser(client, executionContext ? { id: executionContext.userId, email: executionContext.userEmail, displayName: executionContext.displayName } : undefined);
  const [versions, calculations, reportResult] = await Promise.all([
    listReportVersions(orgId, jobId, reportId, client),
    listCalculations(orgId, jobId, client),
    client.from('reports').select('status,active_version').eq('organization_id', orgId).eq('job_id', jobId).eq('id', reportId).maybeSingle(),
  ]);
  if (reportResult.error) throw reportResult.error;
  if (!reportResult.data) throw new Error('Laudo não encontrado para preparar o PDF oficial.');
  const reportStatus = String(reportResult.data.status ?? '');
  const existingVersion = versions.find((version) => version.versionNumber === versionNumber);
  const isRetryOfIssuedVersion = Boolean(existingVersion && ['emitido', 'retificado'].includes(existingVersion.status));
  const expectedVersion = ['emitido', 'retificado'].includes(reportStatus)
    ? Number(reportResult.data.active_version ?? 0) + 1
    : 1;
  if (!isRetryOfIssuedVersion && versionNumber !== expectedVersion) {
    throw new Error('A versão do PDF não corresponde à próxima versão disponível do laudo.');
  }
  const latestCalculation = [...calculations].sort((a,b)=>b.versionNumber-a.versionNumber)[0];
  if (!latestCalculation || latestCalculation.runStatus !== 'pending_review'
    || latestCalculation.professionalReview?.decision !== 'approved'
    || latestCalculation.professionalReview.inputFingerprint !== latestCalculation.inputFingerprint
    || latestCalculation.professionalReview.outputFingerprint !== latestCalculation.outputFingerprint
    || Boolean(latestCalculation.warnings?.length)) {
    throw new Error('PDF oficial bloqueado: a memória de cálculo mais recente não possui revisão profissional vigente, fingerprints coincidentes e alertas resolvidos.');
  }
  const { data: existingFile, error: existingFileError } = await client.from('report_files').select('id,storage_bucket,storage_path')
    .eq('organization_id', orgId).eq('report_id', reportId).eq('report_version', versionNumber).eq('format', 'pdf').maybeSingle();
  if (existingFileError) throw existingFileError;
  if (existingFile) {
    if (!existingFile.storage_bucket || !existingFile.storage_path) throw new Error('Arquivo PDF existente sem caminho de Storage verificável.');
    const { error: storageCheckError } = await client.storage.from(existingFile.storage_bucket).createSignedUrl(existingFile.storage_path, 30);
    if (storageCheckError) throw new Error(`Arquivo PDF registrado, mas ausente no Storage: ${storageCheckError.message}`);
    const { data: existingDocument, error: existingDocumentError } = await client.from('documents').select('id')
      .eq('organization_id', orgId).eq('report_id', reportId).eq('version_number', versionNumber)
      .eq('category', 'laudo_parecer').maybeSingle();
    if (existingDocumentError) throw existingDocumentError;
    if (!existingDocument?.id) throw new Error('Existe arquivo PDF sem documento correspondente; reconciliação necessária antes de nova gravação.');
    return String(existingDocument.id);
  }
  if (isRetryOfIssuedVersion) {
    throw new Error('A versão já foi emitida, mas o PDF original não existe; reconciliação administrativa necessária.');
  }
  const documentId = makeId('report_pdf');
  const fileName = `laudo_${reportId}_v${versionNumber}.pdf`;
  const safeName = sanitizeFileName(fileName);
  const storageBucket = resolveBucketForKind('reports');
  const file = new File([blob], fileName, { type: 'application/pdf' });
  const { mimeType } = validateFileForBucket(file, storageBucket);
  const storagePath = `organizations/${orgId}/properties/${propertyId || 'jobs'}/reports/${reportId}_v${versionNumber}_${safeName}`;
  const sha256 = await computeSha256Hex(file);
  if (!/^[a-f0-9]{64}$/.test(sha256)) throw new Error('SHA-256 inválido para o PDF oficial.');
  const { error: uploadError } = await client.storage.from(storageBucket).upload(storagePath, file, {
    contentType: mimeType, upsert: false,
  });
  if (uploadError) throw new Error(`Não foi possível enviar o PDF oficial ao Supabase Storage: ${uploadError.message}`);
  const stored = {
    storageBackend: 'supabase_storage' as const, storageBucket, storagePath,
    originalFileName: fileName, mimeType, fileSizeBytes: file.size, sha256,
  };
  try {
    const inputSnapshot = {
      engineVersion: 'laudoimob-report-engine/2.1.0',
      reportId, versionNumber, jobId, propertyId: propertyId || null,
      ...generationMetadata,
    };
    const inputSha256 = await computeSha256Hex(new Blob([canonicalJson(inputSnapshot)], { type: 'application/json' }));
    const { error: fileError } = await client.from('report_files').insert({
      organization_id: orgId,
      report_id: reportId,
      report_version: versionNumber,
      file_name: stored.originalFileName,
      format: 'pdf',
      storage_bucket: stored.storageBucket,
      storage_path: stored.storagePath,
      mime_type: stored.mimeType,
      file_size_bytes: stored.fileSizeBytes,
      sha256: stored.sha256,
      created_by: user.id,
      engine_version: 'laudoimob-report-engine/2.1.0',
      input_sha256: inputSha256 || null,
      generation_metadata: { ...inputSnapshot, outputSha256: stored.sha256 },
    });
    if (fileError) throw fileError;
    const { error } = await client.from('documents').insert({
      id: documentId,
      organization_id: orgId,
      property_id: propertyId || null,
      job_id: jobId,
      report_id: reportId,
      name: `Laudo em preparação — versão v${versionNumber}`,
      category: 'laudo_parecer',
      conference_status: 'pendente',
      included_date: new Date().toISOString().slice(0, 10),
      original_file_name: stored.originalFileName,
      mime_type: stored.mimeType,
      file_size_bytes: stored.fileSizeBytes,
      sha256: stored.sha256,
      storage_backend: stored.storageBackend,
      storage_bucket: stored.storageBucket,
      storage_path: stored.storagePath,
      version_number: versionNumber,
      created_by: user.id,
      created_by_name: (user.displayName || user.email).slice(0, 140),
      is_demo: false,
    });
    if (error) throw error;
    await logAudit(orgId, 'issue_pdf', 'report', reportId, `PDF original da versão v${versionNumber} armazenado no dossiê.`, executionContext);
    return documentId;
  } catch (error) {
    await client.from('report_files').delete().eq('organization_id', orgId).eq('report_id', reportId).eq('report_version', versionNumber);
    await client.from('documents').delete().eq('id', documentId).eq('organization_id', orgId);
    await client.storage.from(storageBucket).remove([storagePath]);
    throw error;
  }
}

export async function getPendingIssuedReportPdf(
  orgId: string,
  jobId: string,
  reportId: string,
  executionContext?: DataExecutionContext,
): Promise<{ documentId: string; versionNumber: number } | null> {
  const client = dataClient(executionContext?.client);
  const { data: pendingDocument, error } = await client.from('documents').select('id,version_number')
    .eq('organization_id', orgId).eq('job_id', jobId).eq('report_id', reportId)
    .eq('category', 'laudo_parecer').eq('conference_status', 'pendente')
    .order('version_number', { ascending: false }).limit(1).maybeSingle();
  if (error) throw error;
  if (!pendingDocument || typeof pendingDocument.id !== 'string') return null;
  const versionNumber = Number(pendingDocument.version_number);
  if (!Number.isInteger(versionNumber) || versionNumber < 1) return null;
  const [versions, files] = await Promise.all([
    listReportVersions(orgId, jobId, reportId, client),
    client.from('report_files').select('id,storage_bucket,storage_path').eq('organization_id', orgId)
      .eq('report_id', reportId).eq('report_version', versionNumber).eq('format', 'pdf').limit(1),
  ]);
  const version = versions.find((item) => item.versionNumber === versionNumber);
  const file = files.data?.[0];
  if (!version || !['emitido', 'retificado'].includes(version.status) || files.error || !file?.storage_bucket || !file.storage_path) return null;
  const { error: storageError } = await client.storage.from(file.storage_bucket).createSignedUrl(file.storage_path, 30);
  if (storageError) return null;
  return { documentId: pendingDocument.id, versionNumber };
}

export async function discardPendingIssuedReportPdf(
  orgId: string,
  documentId: string,
  reportId: string,
  versionNumber: number,
  executionContext?: DataExecutionContext,
): Promise<void> {
  const client = dataClient(executionContext?.client);
  const { data, error } = await client.rpc('discard_unissued_report_pdf_atomic', {
    p_org_id: orgId,
    p_document_id: documentId,
    p_report_id: reportId,
    p_version_number: versionNumber,
  });
  if (error) handleSupabaseError(error, OperationType.WRITE, 'rpc/discard_unissued_report_pdf_atomic');
  const receipt = Array.isArray(data) ? data[0] : data;
  if (receipt?.storage_path) {
    const { error: removeError } = await client.storage.from(receipt.storage_bucket || 'reports').remove([receipt.storage_path]);
    if (removeError) throw removeError;
  }
}

export async function finalizeIssuedReportPdf(orgId: string, documentId: string, reportId: string, versionNumber: number, executionContext?: DataExecutionContext): Promise<void> {
  const client = dataClient(executionContext?.client);
  const { data: file, error: fileError } = await client.from('report_files').select('storage_bucket,storage_path')
    .eq('organization_id', orgId).eq('report_id', reportId).eq('report_version', versionNumber).eq('format', 'pdf').maybeSingle();
  if (fileError) throw fileError;
  if (!file?.storage_bucket || !file.storage_path) throw new Error('PDF original não possui referência de Storage válida.');
  const { error: storageError } = await client.storage.from(file.storage_bucket).createSignedUrl(file.storage_path, 30);
  if (storageError) throw new Error(`PDF original não está acessível no Storage: ${storageError.message}`);
  const { error } = await client
    .from('documents')
    .update({
      name: `Laudo emitido — versão v${versionNumber}`,
      conference_status: 'emitido',
    })
    .eq('id', documentId)
    .eq('organization_id', orgId)
    .eq('report_id', reportId)
    .eq('version_number', versionNumber);
  if (error) handleSupabaseError(error, OperationType.WRITE, `documents/${documentId}/finalize`);
}

export interface IssuedReportFileRef {
  id: string;
  reportId: string;
  versionNumber: number;
  fileName: string;
  storageBucket: string;
  storagePath: string;
  sha256?: string;
}

export async function listIssuedReportFiles(orgId: string, reportIds: string[]): Promise<IssuedReportFileRef[]> {
  if (reportIds.length === 0) return [];
  try {
    const client = getSupabaseClient();
    const { data, error } = await client
      .from('report_files')
      .select('id,report_id,report_version,file_name,storage_bucket,storage_path,sha256')
      .eq('organization_id', orgId)
      .in('report_id', reportIds)
      .eq('format', 'pdf')
      .order('report_version', { ascending: true });
    if (error) throw error;
    return (data ?? []).map((row) => ({
      id: String(row.id),
      reportId: String(row.report_id),
      versionNumber: Number(row.report_version),
      fileName: String(row.file_name),
      storageBucket: String(row.storage_bucket),
      storagePath: String(row.storage_path),
      sha256: typeof row.sha256 === 'string' ? row.sha256 : undefined,
    }));
  } catch (err) {
    handleSupabaseError(err, OperationType.LIST, 'report_files');
  }
}
export async function issueReportVersion(
  orgId: string,
  jobId: string,
  report: TechnicalReport,
  nextStatus: 'emitido' | 'retificado',
  reason: string,
  readiness: {
    property?: Property;
    samples: MarketSample[];
    hasSavedCalculation: boolean;
    calculations?: Array<{ id: string; method: string; estimatedValue?: number; estimatedUnitValue?: number; versionNumber: number; parameters?: Record<string, unknown>; warnings?: string[]; runStatus?: string; professionalReview?: { decision: string; inputFingerprint: string; outputFingerprint: string } }>;
    valuationMethod?: string;
    modality?: import('../types/domain.ts').JobModality;
    findingsCount?: number;
    photoCount?: number;
    sections?: Array<{ id: string; content: string; title?: string }>;
    templateSections?: Array<{ id: string; content: string; title: string; required?: boolean }>;
    referenceDate?: string;
    clientName?: string;
    objective?: string;
    purpose?: string;
    responsibleName?: string;
    responsibleCouncil?: string;
    artRrtNumber?: string;
  },
  executionContext?: DataExecutionContext,
): Promise<number> {
  const client = dataClient(executionContext?.client);
  try {
    const [jobs, properties, clients, samples, calculations, findings, photos] = await Promise.all([
      listJobs(orgId, client), listProperties(orgId, client), listClients(orgId, client),
      listSamples(orgId, jobId, client), listCalculations(orgId, jobId, client), listFindings(orgId, jobId, client), listPhotos(orgId, jobId, client),
    ]);
    const job = jobs.find((item) => item.id === jobId);
    const property = job?.propertyId ? properties.find((item) => item.id === job.propertyId) : undefined;
    const customer = job?.clientId ? clients.find((item) => item.id === job.clientId) : undefined;
    if (!job || !property || !customer) throw new Error('Trabalho, imóvel ou contratante não encontrados na base persistida.');
    if (job.isDemo || property.isDemo || customer.isDemo) throw new Error('Emissão oficial bloqueada: trabalho, imóvel ou contratante está marcado como demonstração.');
    const { data: reportRow, error: reportError } = await client.from('reports').select('*')
      .eq('organization_id', orgId).eq('job_id', jobId).eq('id', report.id).maybeSingle();
    if (reportError) throw reportError;
    if (!reportRow) throw new Error('Laudo não encontrado no trabalho informado.');
    const persistedReport = rowToCamel<TechnicalReport>(reportRow as Record<string, unknown>);
    const { data: templateRow, error: templateError } = await client.from('report_templates').select('sections')
      .eq('organization_id', orgId).eq('id', persistedReport.templateId).maybeSingle();
    if (templateError) throw templateError;
    if (!Array.isArray(templateRow?.sections) || templateRow.sections.length === 0) {
      throw new Error('Modelo de laudo ativo não encontrado ou sem seções obrigatórias.');
    }
    const authoritativeReadiness = {
      ...readiness,
      property,
      samples,
      calculations,
      hasSavedCalculation: calculations.length > 0,
      valuationMethod: job.valuationMethod,
      modality: job.modality,
      referenceDate: job.referenceDate,
      clientName: customer.name,
      objective: job.objective,
      purpose: job.purpose,
      sections: (persistedReport.sections ?? []).map((section) => ({ id: section.id, title: section.title, content: section.content })),
      templateSections: templateRow.sections as Array<{ id: string; content: string; title: string; required?: boolean }>,
      responsibleName: persistedReport.responsibleName,
      responsibleCouncil: persistedReport.responsibleCouncil,
      artRrtNumber: persistedReport.artRrtNumber ?? job.artRrtNumber,
    };
    const readinessResult = validateReportReadinessForEmission(authoritativeReadiness);
    if (!readinessResult.ready) {
      throw new Error(`Emissão bloqueada: ${readinessResult.blockers.join(' ')}`);
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Falha ao validar os dados persistidos.';
    throw new Error(`Emissão bloqueada: ${message}`);
  }


  try {
    const { data, error } = await client.rpc('issue_report_version_atomic', {
      p_org_id: orgId,
      p_job_id: jobId,
      p_report_id: report.id,
      p_next_status: nextStatus,
      p_reason: reason.slice(0, 400),
    });
    if (error) throw error;
    return Number(data ?? 1);
  } catch (err) {
    handleSupabaseError(err, OperationType.WRITE, 'rpc/issue_report_version_atomic');
  }
}

export async function listReportVersions(
  orgId: string,
  jobId: string,
  reportId: string,
  clientOverride?: SupabaseClient,
): Promise<ReportVersion[]> {
  try {
    const client = dataClient(clientOverride);
    const { data, error } = await client
      .from('report_versions')
      .select('*')
      .eq('organization_id', orgId)
      .eq('job_id', jobId)
      .eq('report_id', reportId)
      .order('version_number', { ascending: false });
    if (error) throw error;
    return (data ?? []).map((row) => mapReportVersionRow(row as Record<string, unknown>));
  } catch (err) {
    handleSupabaseError(err, OperationType.LIST, `report_versions?report=${reportId}`);
  }
}

export async function listOrgTemplates(orgId: string): Promise<ReportTemplate[]> {
  try {
    const client = getSupabaseClient();
    const { data, error } = await client
      .from('report_templates')
      .select('*')
      .eq('organization_id', orgId)
      .order('created_at', { ascending: false });
    if (error) throw error;
    let persisted = (data ?? []).map((row) => rowToCamel<ReportTemplate>(row as Record<string, unknown>));
    const user = await requireUser();
    const { data: membership } = await client
      .from('organization_members')
      .select('role,status')
      .eq('organization_id', orgId)
      .eq('user_id', user.id)
      .maybeSingle();
    if (membership?.status === 'ativo' && hasPermission(membership.role as MemberRole, 'templates.manage')) {
      const persistedNativeByCode = new Map(
        persisted.filter((template) => template.sourceType === 'nativo').map((template) => [template.code, template]),
      );
      const templatesToSync = NATIVE_TEMPLATES.filter((template) => {
        const saved = persistedNativeByCode.get(template.code);
        return !saved || saved.version !== template.version;
      });
      if (templatesToSync.length > 0) {
        const rows = templatesToSync.map((template) => ({
          id: persistedNativeByCode.get(template.code)?.id || `${orgId}_${template.id}`,
          organization_id: orgId,
          ...camelToRow(template as unknown as Record<string, unknown>, { dropKeys: new Set(['id', 'createdAt', 'updatedAt', 'updatedBy']) }),
          updated_by: user.id,
        }));
        const { error: seedError } = await client.from('report_templates').upsert(rows, { onConflict: 'id' });
        if (!seedError) {
          const { data: refreshed, error: refreshError } = await client
            .from('report_templates')
            .select('*')
            .eq('organization_id', orgId)
            .order('created_at', { ascending: false });
          if (!refreshError) persisted = (refreshed ?? []).map((row) => rowToCamel<ReportTemplate>(row as Record<string, unknown>));
        }
      }
    }
    const persistedCodes = new Set(persisted.map((template) => template.code));
    const fallback = NATIVE_TEMPLATES.filter((template) => !persistedCodes.has(template.code));
    return [...persisted, ...fallback];
  } catch (err) {
    handleSupabaseError(err, OperationType.LIST, `report_templates?org=${orgId}`);
  }
}

export async function saveOrgTemplate(
  orgId: string,
  data: Omit<ReportTemplate, 'id' | 'createdAt' | 'updatedAt'>,
  existingId?: string,
): Promise<string> {
  const user = await requireUser();
  const id = existingId || makeId('tpl');
  try {
    const client = getSupabaseClient();
    const row = camelToRow({ ...data, updatedBy: user.id } as Record<string, unknown>, {
      dropKeys: new Set(['id']),
    });
    const { error } = await client.from('report_templates').upsert(
      {
        id,
        organization_id: orgId,
        ...row,
      },
      { onConflict: 'id' },
    );
    if (error) throw error;
    await logAudit(orgId, 'save', 'template', id, `Modelo "${data.name}" v${data.version} salvo.`);
    return id;
  } catch (err) {
    handleSupabaseError(err, OperationType.WRITE, `report_templates/${id}`);
  }
}

// ============================================================================
// EXPLICIT DEMO SEED & SAFE CLEANUP (DETERMINISTIC, ORG-SCOPED, IDEMPOTENT)
// ============================================================================

export async function seedExplicitDemoData(orgId: string): Promise<DemoSeedResult> {
  const user = await requireUser();
  const client = getSupabaseClient();
  const result = emptySeedResult();

  const { data: memberRow, error: memErr } = await client
    .from('organization_members')
    .select('role, status')
    .eq('organization_id', orgId)
    .eq('user_id', user.id)
    .maybeSingle();

  if (memErr || !memberRow) {
    result.failures.push('Usuário não é membro desta organização.');
    return result;
  }
  if (memberRow.status !== 'ativo') {
    result.failures.push(`Vínculo com a organização está ${memberRow.status}.`);
    return result;
  }

  const scenarioTemplate = buildDemoScenario(orgId, user.id);
  const { data: organization, error: organizationError } = await client
    .from('organizations')
    .select('city,state')
    .eq('id', orgId)
    .maybeSingle();
  if (organizationError || !organization?.city || !organization?.state) {
    result.failures.push('imóvel: informe cidade e UF no cadastro da empresa para selecionar um anúncio real de teste.');
    return result;
  }

  let realListing: Awaited<ReturnType<typeof fetchRandomRealDemoProperty>>;
  try {
    realListing = await fetchRandomRealDemoProperty({
      orgId,
      city: String(organization.city),
      state: String(organization.state),
      propertyType: scenarioTemplate.property.propertyType,
      category: scenarioTemplate.property.category,
    });
  } catch (error) {
    result.failures.push(`imóvel: ${error instanceof Error ? error.message : 'nenhum anúncio real verificável encontrado'}`);
    return result;
  }

  const scenario = {
    ...scenarioTemplate,
    property: {
      ...scenarioTemplate.property,
      title: `[DEMO] ${realListing.title}`,
      category: realListing.category,
      propertyType: realListing.propertyType,
      address: realListing.address,
      street: realListing.address,
      streetNumber: undefined,
      complement: undefined,
      neighborhood: realListing.neighborhood,
      city: realListing.city,
      state: realListing.state,
      zipCode: realListing.zipCode,
      landArea: undefined,
      builtArea: undefined,
      privateArea: undefined,
      usefulArea: realListing.area,
      bedrooms: realListing.bedrooms,
      bathrooms: realListing.bathrooms,
      parkingSpaces: realListing.parkingSpaces,
      constructiveStandard: undefined,
      conservationState: undefined,
      apparentAge: undefined,
      floors: undefined,
      topography: undefined,
      infrastructure: undefined,
      surroundings: undefined,
      regionCharacteristics: undefined,
      ownerName: undefined,
      matricula: undefined,
      cartorio: undefined,
      inscricaoImobiliaria: undefined,
      latitude: realListing.latitude,
      longitude: realListing.longitude,
      geocodeSource: realListing.latitude && realListing.longitude ? 'anuncio_publico' : undefined,
      geocodePrecision: undefined,
      notes: buildRealDemoPropertyProvenance(realListing),
    },
    job: {
      ...scenarioTemplate.job,
      title: `[DEMO] Avaliação de Mercado — ${realListing.title}`,
    },
  };
  const clientId = demoScopedId(orgId, DEMO_IDS.client);
  const propertyId = demoScopedId(orgId, DEMO_IDS.property);
  const jobId = demoScopedId(orgId, DEMO_IDS.job);

  // Client
  try {
    const { data: existing } = await client
      .from('clients')
      .select('id')
      .eq('id', clientId)
      .maybeSingle();
    if (!existing) {
      const row = camelToRow(scenario.client as unknown as Record<string, unknown>, {
        dropKeys: new Set(['id', 'createdBy', 'createdAt', 'updatedAt']),
      });
      const { error } = await client.from('clients').upsert(
        { id: clientId, organization_id: orgId, created_by: user.id, ...row, is_demo: true },
        { onConflict: 'id' },
      );
      if (error) throw error;
      result.created.clients++;
    } else {
      result.existing.clients++;
    }
  } catch (err) {
    result.failures.push(`cliente: ${err instanceof Error ? err.message : String(err)}`);
  }

  // Property
  try {
    if (result.failures.length > 0) return result;
    const { data: existing } = await client
      .from('properties')
      .select('id')
      .eq('id', propertyId)
      .maybeSingle();
    if (!existing) {
      const row = camelToRow(scenario.property as unknown as Record<string, unknown>, {
        dropKeys: new Set(['id', 'createdBy', 'createdAt', 'updatedAt']),
      });
      const { error } = await client.from('properties').upsert(
        {
          id: propertyId,
          organization_id: orgId,
          client_id: clientId,
          created_by: user.id,
          ...row,
          is_demo: true,
        },
        { onConflict: 'id' },
      );
      if (error) throw error;
      result.created.properties++;
    } else {
      result.existing.properties++;
    }
  } catch (err) {
    result.failures.push(`imóvel: ${err instanceof Error ? err.message : String(err)}`);
  }

  // Job
  try {
    if (result.failures.length > 0) return result;
    const { data: existing } = await client
      .from('jobs')
      .select('id')
      .eq('id', jobId)
      .maybeSingle();
    if (!existing) {
      const row = camelToRow(scenario.job as unknown as Record<string, unknown>, {
        dateKeys: DATE_COLUMNS,
        dropKeys: new Set(['id', 'createdBy', 'createdAt', 'updatedAt']),
      });
      const { error } = await client.from('jobs').upsert(
        {
          id: jobId,
          organization_id: orgId,
          client_id: clientId,
          property_id: propertyId,
          created_by: user.id,
          ...row,
          is_demo: true,
        },
        { onConflict: 'id' },
      );
      if (error) throw error;
      result.created.jobs++;
    } else {
      result.existing.jobs++;
    }
  } catch (err) {
    result.failures.push(`trabalho técnico: ${err instanceof Error ? err.message : String(err)}`);
  }

  // Documents (metadata_only)
  for (const docData of scenario.documents) {
    try {
      if (result.failures.length > 0) return result;
      const docId = demoScopedId(orgId, docData.id);
      const { data: existing } = await client
        .from('documents')
        .select('id')
        .eq('id', docId)
        .maybeSingle();
      if (existing) {
        result.existing.documents++;
      } else {
        const row = camelToRow(docData as unknown as Record<string, unknown>, {
          dateKeys: DATE_COLUMNS,
          dropKeys: new Set(['id', 'propertyId', 'createdBy', 'createdAt', 'updatedAt']),
        });
        const { error } = await client.from('documents').upsert(
          {
            id: docId,
            organization_id: orgId,
            property_id: propertyId,
            job_id: jobId,
            storage_backend: 'metadata_only',
            is_demo: true,
            created_by: user.id,
            created_by_name: user.displayName,
            ...row,
          },
          { onConflict: 'id' },
        );
        if (error) throw error;
        result.created.documents++;
      }
    } catch (err) {
      result.failures.push(`documento "${docData.name}": ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  // Evidence (metadata_only)
  for (const evData of scenario.evidence) {
    try {
      if (result.failures.length > 0) return result;
      const evId = demoScopedId(orgId, evData.id);
      const { data: existing } = await client
        .from('property_evidence')
        .select('id')
        .eq('id', evId)
        .maybeSingle();
      if (existing) {
        result.existing.evidence++;
      } else {
        const row = camelToRow(evData as unknown as Record<string, unknown>, {
          dateKeys: DATE_COLUMNS,
          dropKeys: new Set(['id', 'propertyId', 'createdBy', 'createdAt']),
        });
        const { error } = await client.from('property_evidence').upsert(
          {
            id: evId,
            organization_id: orgId,
            property_id: propertyId,
            job_id: jobId,
            storage_backend: 'metadata_only',
            is_demo: true,
            created_by: user.id,
            created_by_name: user.displayName,
            ...row,
          },
          { onConflict: 'id' },
        );
        if (error) throw error;
        result.created.evidence++;
      }
    } catch (err) {
      result.failures.push(`evidência "${evData.title}": ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  // Samples
  for (const sample of scenario.samples) {
    try {
      if (result.failures.length > 0) return result;
      const smpId = demoScopedId(orgId, sample.id);
      const { data: existing } = await client
        .from('market_samples')
        .select('id')
        .eq('id', smpId)
        .maybeSingle();
      if (existing) {
        result.existing.samples++;
      } else {
        const row = camelToRow(sample as unknown as Record<string, unknown>, {
          dateKeys: DATE_COLUMNS,
          dropKeys: new Set(['id', 'createdBy', 'createdAt', 'updatedAt']),
        });
        const { error } = await client.from('market_samples').upsert(
          {
            id: smpId,
            organization_id: orgId,
            job_id: jobId,
            is_demo: true,
            created_by: user.id,
            ...row,
          },
          { onConflict: 'id' },
        );
        if (error) throw error;
        result.created.samples++;
      }
    } catch (err) {
      result.failures.push(`amostra "${sample.code}": ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  if (result.failures.length === 0) {
    try {
      await logAudit(
        orgId,
        'seed_demo',
        'organization',
        orgId,
        `Dados demonstrativos carregados (${result.created.clients + result.created.properties + result.created.jobs} novos, ${result.existing.clients + result.existing.properties + result.existing.jobs} já existentes).`,
      );
      result.created.auditLogs = 1;
    } catch {
      result.warnings.push('Registro de auditoria da carga demonstração não foi gravado.');
    }
  }

  return result;
}

export async function clearDemoData(orgId: string): Promise<DemoClearResult> {
  await requireUser();
  const client = getSupabaseClient();
  const result: DemoClearResult = {
    removed: {
      clients: 0,
      properties: 0,
      jobs: 0,
      documents: 0,
      evidence: 0,
      samples: 0,
      auditLogs: 0,
      historyEvents: 0,
    },
    failures: [],
  };

  const tables: Array<{ table: string; key: keyof DemoClearResult['removed'] }> = [
    { table: 'documents', key: 'documents' },
    { table: 'property_evidence', key: 'evidence' },
    { table: 'market_samples', key: 'samples' },
    { table: 'jobs', key: 'jobs' },
    { table: 'properties', key: 'properties' },
    { table: 'clients', key: 'clients' },
  ];

  for (const { table, key } of tables) {
    try {
      const { data, error } = await client
        .from(table)
        .delete()
        .eq('organization_id', orgId)
        .eq('is_demo', true)
        .select('id');
      if (error) throw error;
      result.removed[key] = data?.length ?? 0;
    } catch (err) {
      result.failures.push(`${table}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  try {
    await logAudit(orgId, 'clear_demo', 'organization', orgId, 'Dados demonstrativos removidos pelo usuário.');
  } catch {
    // Non-critical
  }

  return result;
}

// ============================================================================
// PROPERTY DOSSIER (DOCUMENTS, EVIDENCE, HISTORY, SNAPSHOTS)
// ============================================================================

export async function logPropertyHistory(
  orgId: string,
  propertyId: string,
  input: {
    eventType: PropertyHistoryEventType;
    title: string;
    summary: string;
    entityType?: string;
    entityId?: string;
    jobId?: string;
  },
): Promise<void> {
  if (!propertyId) return;
  try {
    const user = await requireUser();
    const client = getSupabaseClient();
    const propertyLink = await client.from('properties').select('project_id').eq('organization_id', orgId).eq('id', propertyId).maybeSingle();
    if (propertyLink.error) throw propertyLink.error;
    await client.from('property_history_events').insert({
      id: makeId('his'),
      organization_id: orgId,
      property_id: propertyId,
      project_id: propertyLink.data?.project_id || null,
      job_id: input.jobId?.slice(0, 128) || null,
      event_type: input.eventType,
      title: input.title.slice(0, 180),
      summary: input.summary.slice(0, 600),
      entity_type: input.entityType?.slice(0, 60) || null,
      entity_id: input.entityId?.slice(0, 128) || null,
      actor_uid: user.id,
      actor_name: (user.displayName || user.email).slice(0, 140),
    });
  } catch (err) {
    console.warn('Registro no histórico do imóvel ignorado:', err);
  }
}

export async function listPropertyDocuments(
  orgId: string,
  propertyId: string,
): Promise<PropertyDocument[]> {
  try {
    const client = getSupabaseClient();
    const { data, error } = await client
      .from('documents')
      .select('*')
      .eq('organization_id', orgId)
      .eq('property_id', propertyId)
      .is('deleted_at', null)
      .order('created_at', { ascending: false });
    if (error) throw error;
    const documents = (data ?? []).map((row) => rowToCamel<PropertyDocument>(row as Record<string, unknown>));
    if (documents.length === 0) return documents;

    const documentIds = documents.map((document) => document.id);
    const { data: extractionRows, error: extractionError } = await client
      .from('property_document_extractions')
      .select('*')
      .eq('organization_id', orgId)
      .in('document_id', documentIds)
      .order('created_at', { ascending: false });
    if (extractionError) throw extractionError;

    const latestExtractionByDocument = new Map<string, PropertyDocumentExtraction>();
    for (const row of extractionRows ?? []) {
      const extraction = rowToCamel<PropertyDocumentExtraction>(row as Record<string, unknown>);
      if (!latestExtractionByDocument.has(extraction.documentId)) {
        latestExtractionByDocument.set(extraction.documentId, extraction);
      }
    }

    return documents.map((document) => {
      const extraction = latestExtractionByDocument.get(document.id);
      return {
        ...document,
        extraction: extraction && extraction.sourceSha256 === document.sha256 ? extraction : null,
      };
    });
  } catch (err) {
    handleSupabaseError(err, OperationType.LIST, `documents?property=${propertyId}`);
  }
}

export async function reviewPropertyDocumentExtraction(
  orgId: string,
  extractionId: string,
  reviewStatus: 'validado' | 'rejeitado',
): Promise<void> {
  try {
    const client = getSupabaseClient();
    const { error } = await client.rpc('review_property_document_extraction', {
      p_org_id: orgId,
      p_extraction_id: extractionId,
      p_review_status: reviewStatus,
    });
    if (error) throw error;
    await logAudit(
      orgId,
      'update',
      'property_document_extraction',
      extractionId,
      reviewStatus === 'validado' ? 'Extração documental validada após conferência humana.' : 'Extração documental rejeitada após conferência humana.',
    );
  } catch (err) {
    handleSupabaseError(err, OperationType.UPDATE, `property_document_extractions/${extractionId}`);
  }
}

export async function createPropertyDocument(
  orgId: string,
  propertyId: string,
  data: Omit<PropertyDocument, 'id' | 'propertyId' | 'createdBy' | 'createdAt' | 'updatedAt'>,
  explicitId?: string,
): Promise<string> {
  const user = await requireUser();
  const docId = explicitId || makeId('pdoc');
  try {
    const client = getSupabaseClient();
    const row = camelToRow(data as Record<string, unknown>, {
      dateKeys: DATE_COLUMNS,
      dropKeys: new Set(['id', 'propertyId']),
    });
    const propertyLink = await client.from('properties').select('project_id').eq('organization_id', orgId).eq('id', propertyId).maybeSingle();
    if (propertyLink.error) throw propertyLink.error;
    const { error } = await client.from('documents').insert({
      id: docId,
      organization_id: orgId,
      property_id: propertyId,
      ...row,
      project_id: data.projectId || propertyLink.data?.project_id || null,
      name: data.name.trim().slice(0, 200),
      included_date: data.includedDate || new Date().toISOString().slice(0, 10),
      created_by: user.id,
      created_by_name: (user.displayName || user.email).slice(0, 140),
    });
    if (error) throw error;
    await logAudit(
      orgId,
      'create',
      'property_document',
      docId,
      `Documento "${data.name}" incluído no imóvel ${propertyId}.`,
    );
    await logPropertyHistory(orgId, propertyId, {
      eventType: 'inclusao_documento',
      title: `Documento incluído: ${data.name}`,
      summary: `Categoria: ${data.category} · Armazenamento: ${data.storageBackend}`,
      entityType: 'property_document',
      entityId: docId,
      jobId: data.jobId,
    });
    return docId;
  } catch (err) {
    handleSupabaseError(err, OperationType.CREATE, `documents/${docId}`);
  }
}

export async function updatePropertyDocumentMeta(
  orgId: string,
  propertyId: string,
  docId: string,
  patch: Partial<
    Pick<
      PropertyDocument,
      'name' | 'category' | 'issueDate' | 'sourceOrigin' | 'notes' | 'conferenceStatus' | 'statementNature'
    >
  >,
): Promise<void> {
  try {
    const client = getSupabaseClient();
    const row = camelToRow(patch as Record<string, unknown>, { dateKeys: DATE_COLUMNS });
    const { error } = await client
      .from('documents')
      .update(row)
      .eq('id', docId)
      .eq('organization_id', orgId)
      .eq('property_id', propertyId);
    if (error) throw error;
    await logAudit(orgId, 'update', 'property_document', docId, 'Metadados do documento atualizados.');
  } catch (err) {
    handleSupabaseError(err, OperationType.UPDATE, `documents/${docId}`);
  }
}

export async function recordReconciliationItem(
  orgId: string,
  item: Omit<ReconciliationQueueItem, 'id' | 'status' | 'createdBy' | 'createdAt'>,
): Promise<string | null> {
  try {
    const user = await requireUser();
    const client = getSupabaseClient();
    const itemId = makeId('rec');
    const { error } = await client.from('reconciliation_queue').insert({
      id: itemId,
      organization_id: orgId,
      entity_type: item.entityType,
      entity_id: item.entityId,
      property_id: item.propertyId || null,
      storage_backend: item.storageBackend,
      storage_path: item.storagePath,
      error_message: item.errorMessage.slice(0, 500),
      status: 'pendente',
      created_by: user.id,
    });
    if (error) throw error;
    return itemId;
  } catch (err) {
    console.warn('Não foi possível gravar pendência de reconciliação:', err);
    return null;
  }
}

export async function deletePropertyDocument(
  orgId: string,
  propertyId: string,
  docRecord: PropertyDocument,
): Promise<{ binaryCleanupPending: boolean; warning?: string }> {
  if (docRecord.conferenceStatus === 'emitido' || docRecord.conferenceStatus === 'retificado') {
    throw new Error('Documentos emitidos ou retificados são imutáveis e não podem ser excluídos.');
  }
  try {
    const client = getSupabaseClient();
    const { error } = await client
      .from('documents')
      .update({ deleted_at: new Date().toISOString() })
      .eq('id', docRecord.id)
      .eq('organization_id', orgId)
      .eq('property_id', propertyId);
    if (error) throw error;

    const removal = await removeOriginalFile({
      storageBackend: docRecord.storageBackend,
      storagePath: docRecord.storagePath,
    });
    let warning: string | undefined;
    let binaryCleanupPending = false;
    if (!removal.ok && docRecord.storagePath && docRecord.storageBackend !== 'metadata_only') {
      binaryCleanupPending = true;
      await recordReconciliationItem(orgId, {
        entityType: 'property_document',
        entityId: docRecord.id,
        propertyId,
        storageBackend: docRecord.storageBackend,
        storagePath: docRecord.storagePath,
        errorMessage: removal.error || 'Falha ao remover arquivo binário após exclusão do registro.',
      });
      warning = 'Registro removido, mas o arquivo binário ficou pendente na fila de reconciliação.';
    }
    await logAudit(
      orgId,
      'delete',
      'property_document',
      docRecord.id,
      `Documento "${docRecord.name}" removido do dossiê${binaryCleanupPending ? ' (limpeza binária pendente)' : ''}.`,
    );
    return { binaryCleanupPending, warning };
  } catch (err) {
    handleSupabaseError(err, OperationType.DELETE, `documents/${docRecord.id}`);
  }
}

export async function listPropertyEvidence(
  orgId: string,
  propertyId: string,
): Promise<PropertyEvidence[]> {
  try {
    const client = getSupabaseClient();
    const { data, error } = await client
      .from('property_evidence')
      .select('*')
      .eq('organization_id', orgId)
      .eq('property_id', propertyId)
      .is('deleted_at', null)
      .order('created_at', { ascending: false });
    if (error) throw error;
    return (data ?? []).map((row) => rowToCamel<PropertyEvidence>(row as Record<string, unknown>));
  } catch (err) {
    handleSupabaseError(err, OperationType.LIST, `property_evidence?property=${propertyId}`);
  }
}

export async function createPropertyEvidence(
  orgId: string,
  propertyId: string,
  data: Omit<PropertyEvidence, 'id' | 'propertyId' | 'createdBy' | 'createdAt'>,
  explicitId?: string,
): Promise<string> {
  const user = await requireUser();
  const evId = explicitId || makeId('ev');
  try {
    const client = getSupabaseClient();
    const row = camelToRow(data as Record<string, unknown>, {
      dateKeys: DATE_COLUMNS,
      dropKeys: new Set(['id', 'propertyId']),
    });
    const propertyLink = await client.from('properties').select('project_id').eq('organization_id', orgId).eq('id', propertyId).maybeSingle();
    if (propertyLink.error) throw propertyLink.error;
    const { error } = await client.from('property_evidence').insert({
      id: evId,
      organization_id: orgId,
      property_id: propertyId,
      ...row,
      project_id: data.projectId || propertyLink.data?.project_id || null,
      title: data.title.trim().slice(0, 200),
      recorded_date: data.recordedDate || new Date().toISOString().slice(0, 10),
      created_by: user.id,
      created_by_name: (user.displayName || user.email).slice(0, 140),
    });
    if (error) throw error;
    await logAudit(
      orgId,
      'create',
      'property_evidence',
      evId,
      `Evidência "${data.title}" registrada no imóvel ${propertyId}.`,
    );
    await logPropertyHistory(orgId, propertyId, {
      eventType: 'inclusao_evidencia',
      title: `Evidência registrada: ${data.title}`,
      summary: `Tipo: ${data.kind} · Natureza: ${data.statementNature}`,
      entityType: 'property_evidence',
      entityId: evId,
      jobId: data.jobId,
    });
    return evId;
  } catch (err) {
    handleSupabaseError(err, OperationType.CREATE, `property_evidence/${evId}`);
  }
}

export async function deletePropertyEvidence(
  orgId: string,
  propertyId: string,
  evRecord: PropertyEvidence,
): Promise<{ binaryCleanupPending: boolean; warning?: string }> {
  try {
    const client = getSupabaseClient();
    const { error } = await client
      .from('property_evidence')
      .update({ deleted_at: new Date().toISOString() })
      .eq('id', evRecord.id)
      .eq('organization_id', orgId)
      .eq('property_id', propertyId);
    if (error) throw error;

    const removal = await removeOriginalFile({
      storageBackend: evRecord.storageBackend,
      storagePath: evRecord.storagePath,
    });
    let warning: string | undefined;
    let binaryCleanupPending = false;
    if (!removal.ok && evRecord.storagePath && evRecord.storageBackend !== 'metadata_only') {
      binaryCleanupPending = true;
      await recordReconciliationItem(orgId, {
        entityType: 'property_evidence',
        entityId: evRecord.id,
        propertyId,
        storageBackend: evRecord.storageBackend,
        storagePath: evRecord.storagePath,
        errorMessage: removal.error || 'Falha ao remover arquivo binário após exclusão da evidência.',
      });
      warning = 'Evidência removida, mas o arquivo binário ficou pendente na fila de reconciliação.';
    }
    await logAudit(
      orgId,
      'delete',
      'property_evidence',
      evRecord.id,
      `Evidência "${evRecord.title}" removida${binaryCleanupPending ? ' (limpeza binária pendente)' : ''}.`,
    );
    return { binaryCleanupPending, warning };
  } catch (err) {
    handleSupabaseError(err, OperationType.DELETE, `property_evidence/${evRecord.id}`);
  }
}

export async function listPropertyHistory(
  orgId: string,
  propertyId: string,
): Promise<PropertyHistoryEvent[]> {
  try {
    const client = getSupabaseClient();
    const { data, error } = await client
      .from('property_history_events')
      .select('*')
      .eq('organization_id', orgId)
      .eq('property_id', propertyId)
      .order('created_at', { ascending: false })
      .limit(200);
    if (error) throw error;
    return (data ?? []).map((row) => rowToCamel<PropertyHistoryEvent>(row as Record<string, unknown>));
  } catch (err) {
    handleSupabaseError(err, OperationType.LIST, `property_history_events?property=${propertyId}`);
  }
}

export async function listDossierSnapshots(
  orgId: string,
  propertyId: string,
): Promise<DossierSnapshot[]> {
  try {
    const client = getSupabaseClient();
    const { data, error } = await client
      .from('dossier_snapshots')
      .select('*')
      .eq('organization_id', orgId)
      .eq('property_id', propertyId)
      .order('version_number', { ascending: false });
    if (error) throw error;
    return (data ?? []).map((row) => rowToCamel<DossierSnapshot>(row as Record<string, unknown>));
  } catch (err) {
    handleSupabaseError(err, OperationType.LIST, `dossier_snapshots?property=${propertyId}`);
  }
}

export async function createDossierSnapshot(
  orgId: string,
  propertyId: string,
  data: {
    versionNumber?: number;
    title: string;
    reason?: string;
    exportType: DossierSnapshot['exportType'];
    selectedDocumentIds: string[];
    selectedEvidenceIds: string[];
    selectedJobIds: string[];
    itemCount: number;
    file?: {
      storageBucket: string;
      storagePath: string;
      fileName: string;
      mimeType: string;
      fileSizeBytes: number;
      sha256: string;
    };
  },
): Promise<{ id: string; versionNumber: number }> {
  try {
    const client = getSupabaseClient();
    const rpcName = data.file ? 'create_dossier_snapshot_with_file_atomic' : 'create_dossier_snapshot_atomic';
    const rpcArgs: Record<string, unknown> = {
      p_org_id: orgId,
      p_property_id: propertyId,
      p_title: data.title.slice(0, 200),
      p_reason: data.reason?.slice(0, 400) || null,
      p_export_type: data.exportType,
      p_selected_document_ids: data.selectedDocumentIds.slice(0, 200),
      p_selected_evidence_ids: data.selectedEvidenceIds.slice(0, 200),
      p_selected_job_ids: data.selectedJobIds.slice(0, 100),
      p_item_count: data.itemCount,
    };
    if (data.file) {
      Object.assign(rpcArgs, {
        p_storage_bucket: data.file.storageBucket,
        p_storage_path: data.file.storagePath,
        p_file_name: data.file.fileName.slice(0, 240),
        p_mime_type: data.file.mimeType.slice(0, 120),
        p_file_size_bytes: data.file.fileSizeBytes,
        p_sha256: data.file.sha256,
      });
    }
    const { data: rows, error } = await client.rpc(rpcName, rpcArgs);
    if (error) throw error;
    const row = Array.isArray(rows) ? rows[0] : rows;
    return {
      id: String(row?.id ?? `${propertyId}_v1`),
      versionNumber: Number(row?.version_number ?? 1),
    };
  } catch (err) {
    handleSupabaseError(err, OperationType.CREATE, 'rpc/create_dossier_snapshot_atomic');
  }
}

export async function listAllOrgDocuments(
  orgId: string,
  _properties?: Property[],
): Promise<PropertyDocument[]> {
  try {
    const client = getSupabaseClient();
    const { data, error } = await client
      .from('documents')
      .select('*')
      .eq('organization_id', orgId)
      .is('deleted_at', null)
      .order('created_at', { ascending: false })
      .limit(300);
    if (error) throw error;
    return (data ?? []).map((row) => rowToCamel<PropertyDocument>(row as Record<string, unknown>));
  } catch {
    return [];
  }
}

export async function listAllOrgEvidence(
  orgId: string,
  _properties?: Property[],
): Promise<PropertyEvidence[]> {
  try {
    const client = getSupabaseClient();
    const { data, error } = await client
      .from('property_evidence')
      .select('*')
      .eq('organization_id', orgId)
      .is('deleted_at', null)
      .order('created_at', { ascending: false })
      .limit(300);
    if (error) throw error;
    return (data ?? []).map((row) => rowToCamel<PropertyEvidence>(row as Record<string, unknown>));
  } catch {
    return [];
  }
}

// ============================================================================
// PROPERTY-LEVEL AUTOMATIC MARKET RESEARCH
// ============================================================================

export async function updatePropertyResearchState(
  orgId: string,
  propertyId: string,
  patch: {
    marketResearchStatus: MarketResearchLifecycleStatus;
    marketResearchLastRunAt?: string;
    marketResearchLastRunId?: string;
    marketResearchFingerprint?: string;
    marketResearchCount?: number;
    marketResearchError?: string;
    marketResearchCoverageNote?: string;
  },
): Promise<void> {
  try {
    const client = getSupabaseClient();
    const row = camelToRow({
      marketResearchStatus: patch.marketResearchStatus,
      marketResearchLastRunAt: patch.marketResearchLastRunAt?.slice(0, 40),
      marketResearchLastRunId: patch.marketResearchLastRunId?.slice(0, 128),
      marketResearchFingerprint: patch.marketResearchFingerprint?.slice(0, 64),
      marketResearchCount: patch.marketResearchCount,
      marketResearchError: patch.marketResearchError?.slice(0, 400),
      marketResearchCoverageNote: patch.marketResearchCoverageNote?.slice(0, 500),
    });
    const { error } = await client
      .from('properties')
      .update(row)
      .eq('id', propertyId)
      .eq('organization_id', orgId);
    if (error) throw error;
  } catch (err) {
    handleSupabaseError(err, OperationType.UPDATE, `properties/${propertyId}`);
  }
}

export async function listPropertyResearchRuns(
  orgId: string,
  propertyId: string,
): Promise<PropertyResearchRun[]> {
  try {
    const client = getSupabaseClient();
    const { data, error } = await client
      .from('property_research_runs')
      .select('*')
      .eq('organization_id', orgId)
      .eq('property_id', propertyId)
      .order('started_at_iso', { ascending: false });
    if (error) throw error;
    return (data ?? []).map((row) => rowToCamel<PropertyResearchRun>(row as Record<string, unknown>));
  } catch (err) {
    handleSupabaseError(err, OperationType.LIST, `property_research_runs?property=${propertyId}`);
  }
}

export async function savePropertyResearchRun(
  orgId: string,
  propertyId: string,
  runId: string,
  data: Omit<PropertyResearchRun, 'id' | 'propertyId' | 'createdBy' | 'createdAt' | 'updatedAt'>,
  isUpdate = false,
): Promise<string> {
  const user = await requireUser();
  try {
    const client = getSupabaseClient();
    if (isUpdate) {
      const { error } = await client
        .from('property_research_runs')
        .update(
          camelToRow({
            status: data.status,
            finishedAtIso: data.finishedAtIso?.slice(0, 40),
            criteria: data.criteria,
            adjustmentsApplied: (data.adjustmentsApplied ?? []).slice(0, 20),
            providersQueried: (data.providersQueried ?? []).slice(0, 20),
            counts: data.counts,
            warnings: (data.warnings ?? []).slice(0, 30),
            coverageNote: data.coverageNote?.slice(0, 500),
            errorMessage: data.errorMessage?.slice(0, 400),
            attemptNumber: data.attemptNumber,
          }),
        )
        .eq('id', runId)
        .eq('organization_id', orgId)
        .eq('property_id', propertyId);
      if (error) throw error;
    } else {
      const { error } = await client.from('property_research_runs').upsert(
        {
          id: runId,
          organization_id: orgId,
          property_id: propertyId,
          status: data.status,
          trigger_reason: data.triggerReason,
          property_fingerprint: data.propertyFingerprint?.slice(0, 64) || null,
          started_at_iso: data.startedAtIso.slice(0, 40),
          finished_at_iso: data.finishedAtIso?.slice(0, 40) || null,
          criteria: data.criteria ?? {},
          adjustments_applied: (data.adjustmentsApplied ?? []).slice(0, 20),
          providers_queried: (data.providersQueried ?? []).slice(0, 20),
          counts: data.counts ?? {},
          warnings: (data.warnings ?? []).slice(0, 30),
          coverage_note: data.coverageNote?.slice(0, 500) || null,
          error_message: data.errorMessage?.slice(0, 400) || null,
          attempt_number: data.attemptNumber ?? 1,
          created_by: user.id,
        },
        { onConflict: 'id' },
      );
      if (error) throw error;
    }
    return runId;
  } catch (err) {
    handleSupabaseError(err, isUpdate ? OperationType.UPDATE : OperationType.CREATE, `property_research_runs/${runId}`);
  }
}

export async function listPropertyResearchCandidates(
  orgId: string,
  propertyId: string,
): Promise<MarketListingCandidate[]> {
  try {
    const client = getSupabaseClient();
    const { data, error } = await client
      .from('property_research_candidates')
      .select('*')
      .eq('organization_id', orgId)
      .eq('property_id', propertyId)
      .order('comparability_score', { ascending: false, nullsFirst: false });
    if (error) throw error;
    return (data ?? []).map((row) => rowToCamel<MarketListingCandidate>(row as Record<string, unknown>));
  } catch (err) {
    handleSupabaseError(err, OperationType.LIST, `property_research_candidates?property=${propertyId}`);
  }
}

export async function savePropertyResearchCandidatesBatch(
  orgId: string,
  propertyId: string,
  candidates: Array<Omit<MarketListingCandidate, 'createdBy' | 'createdAt' | 'updatedAt'>>,
): Promise<void> {
  if (candidates.length === 0) return;
  const user = await requireUser();
  try {
    const client = getSupabaseClient();
    // Candidate IDs are run-scoped. Reconcile by canonical URL so a repeated
    // search updates the same property candidate instead of creating duplicates,
    // while preserving the evaluator's incorporated/discarded decision.
    const canonicalUrls = Array.from(new Set(candidates.map((candidate) => candidate.canonicalUrl).filter((url): url is string => Boolean(url))));
    const existingRows: Array<{ id: string; canonical_url: string; review_status: MarketListingCandidate['reviewStatus']; exclusion_reason: string | null; incorporated_sample_id: string | null }> = [];
    for (let offset = 0; offset < canonicalUrls.length; offset += 100) {
      const chunk = canonicalUrls.slice(offset, offset + 100);
      const { data, error } = await client
        .from('property_research_candidates')
        .select('id, canonical_url, review_status, exclusion_reason, incorporated_sample_id')
        .eq('organization_id', orgId)
        .eq('property_id', propertyId)
        .in('canonical_url', chunk);
      if (error) throw error;
      existingRows.push(...((data ?? []) as typeof existingRows));
    }
    const existingByCanonicalUrl = new Map(existingRows.map((row) => [row.canonical_url, row]));
    const reconciledCandidates = candidates.map((incoming) => {
      const existing = incoming.canonicalUrl ? existingByCanonicalUrl.get(incoming.canonicalUrl) : undefined;
      return reconcilePersistedResearchCandidate(incoming, existing ? {
        id: existing.id,
        reviewStatus: existing.review_status,
        exclusionReason: existing.exclusion_reason || undefined,
        incorporatedSampleId: existing.incorporated_sample_id || undefined,
      } : undefined);
    });
    const rows = reconciledCandidates.map((c) => {
      const base = camelToRow(c as unknown as Record<string, unknown>);
      return {
        ...base,
        id: c.id,
        organization_id: orgId,
        property_id: propertyId,
        source_name: (c.sourceName || 'Fonte pública').slice(0, 160),
        title: c.title?.slice(0, 240) ?? null,
        description: c.description?.slice(0, 1000) ?? null,
        address: c.address?.slice(0, 240) ?? null,
        listing_url: c.listingUrl?.slice(0, 600) ?? null,
        canonical_url: c.canonicalUrl?.slice(0, 600) ?? null,
        exclusion_reason: c.exclusionReason?.slice(0, 300) ?? null,
        validation_issues: (c.validationIssues ?? []).slice(0, 20),
        usage_terms: c.usageTerms?.slice(0, 300) ?? null,
        limitations: c.limitations?.slice(0, 500) ?? null,
        source_snapshot: c.sourceSnapshot ?? null,
        area_type: c.areaType ?? null,
        created_by: user.id,
      };
    });
    const { error } = await client.from('property_research_candidates').upsert(rows, { onConflict: 'id' });
    if (error) throw error;

    // Append-only evidence history: every distinct source snapshot is preserved,
    // while repeated identical observations are idempotent.
    const observations = reconciledCandidates
      .filter((candidate) => Boolean(candidate.sourceSnapshot && candidate.snapshotSha256))
      .map((candidate) => ({
        organization_id: orgId,
        property_id: propertyId,
        candidate_id: candidate.id,
        search_id: candidate.searchId,
        snapshot_sha256: candidate.snapshotSha256,
        source_snapshot: candidate.sourceSnapshot,
        collected_at: candidate.collectedAt || new Date().toISOString(),
        is_demo: Boolean(candidate.isDemo),
        created_by: user.id,
      }));
    if (observations.length > 0) {
      const { error: observationError } = await client
        .from('property_research_candidate_observations')
        .upsert(observations, {
          onConflict: 'candidate_id,snapshot_sha256',
          ignoreDuplicates: true,
        });
      if (observationError) throw observationError;
    }
  } catch (err) {
    handleSupabaseError(err, OperationType.WRITE, `property_research_candidates?property=${propertyId}`);
  }
}

export async function updatePropertyResearchCandidateReview(
  orgId: string,
  propertyId: string,
  candidateId: string,
  patch: {
    reviewStatus: MarketListingCandidate['reviewStatus'];
    exclusionReason?: string;
    incorporatedSampleId?: string;
  },
): Promise<void> {
  // Incorporation is committed by save_market_sample_from_approved_candidate together
  // with the sample row. Legacy UI callbacks may still notify this helper afterwards.
  if (patch.reviewStatus === 'incorporado') return;
  try {
    const client = getSupabaseClient();
    const { error } = await client.rpc('review_property_research_candidate', {
      p_org_id: orgId,
      p_property_id: propertyId,
      p_candidate_id: candidateId,
      p_review_status: patch.reviewStatus,
      p_exclusion_reason: patch.exclusionReason?.slice(0, 300) || null,
    });
    if (error) throw error;
  } catch (err) {
    handleSupabaseError(err, OperationType.UPDATE, `property_research_candidates/${candidateId}`);
  }
}

// ============================================================================
// AI EXECUTION LOGS & VALUATION EVIDENCE LINKS (APPEND-ONLY)
// ============================================================================

export async function recordAiExecutionLog(
  orgId: string,
  entry: Omit<AiExecutionLog, 'id' | 'orgId' | 'actorUid' | 'createdAt'>,
): Promise<void> {
  try {
    const user = await requireUser();
    const client = getSupabaseClient();
    const { error } = await client.from('ai_execution_logs').insert({
      id: makeId('air'),
      organization_id: orgId,
      job_id: entry.jobId?.slice(0, 128) || null,
      property_id: entry.propertyId?.slice(0, 128) || null,
      task: entry.task.slice(0, 80),
      status: entry.status,
      selected_provider_id: entry.selectedProviderId || null,
      selected_model: entry.selectedModel?.slice(0, 160) || null,
      used_fallback: Boolean(entry.usedFallback),
      attempts: (entry.attempts ?? []).slice(0, 10),
      evidence_count: Math.max(0, Math.min(500, entry.evidenceCount ?? 0)),
      evidence_ids: (entry.evidenceIds ?? []).slice(0, 100),
      validation_issues: (entry.validationIssues ?? []).slice(0, 20),
      rag_mode: entry.ragMode || null,
      actor_uid: user.id,
    });
    if (error) console.warn('AI execution log write skipped:', error.message);
  } catch {
    console.warn('AI execution log write skipped (offline).');
  }
}

export async function linkValuationEvidenceBatch(
  orgId: string,
  links: Array<Omit<ValuationEvidenceLink, 'id' | 'createdBy' | 'createdAt'>>,
): Promise<void> {
  if (links.length === 0) return;
  const user = await requireUser();
  try {
    const client = getSupabaseClient();
    const rows = links.slice(0, 50).map((link) => ({
      id: makeId('vev'),
      organization_id: orgId,
      job_id: link.jobId.slice(0, 128),
      property_id: link.propertyId?.slice(0, 128) || null,
      report_id: link.reportId?.slice(0, 128) || null,
      report_version: link.reportVersion ?? null,
      search_id: link.searchId?.slice(0, 128) || null,
      evidence_type: link.evidenceType,
      evidence_id: link.evidenceId.slice(0, 128),
      source_name: link.sourceName.slice(0, 200),
      data_nature: link.dataNature || null,
      snapshot_summary: link.snapshotSummary.slice(0, 600),
      source_url: link.sourceUrl?.slice(0, 600) || null,
      collected_at_iso: link.collectedAtIso?.slice(0, 40) || null,
      created_by: user.id,
    }));
    const { error } = await client.from('valuation_evidence_links').insert(rows);
    if (error) throw error;
  } catch (err) {
    handleSupabaseError(err, OperationType.WRITE, 'valuation_evidence_links');
  }
}

export { timestampToMillis };
