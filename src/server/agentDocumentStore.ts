import type { SupabaseClient } from '@supabase/supabase-js';
import { computeDocumentSha256, makeDocumentId } from '../lib/agentDocuments.ts';
import { rowToCamel } from '../lib/dbMappers.ts';
import type {
  AgentDepartmentRecord,
  AgentDocumentEditInput,
  AgentDocumentScope,
  AgentDocumentVersion,
  AgentRecord,
  AgentWorkspaceDocument,
} from '../types/agents.ts';
import { getSupabaseAdminClient, isSupabaseAdminConfigured } from './supabaseAdmin.ts';

export class AdminSupabaseUnavailable extends Error {
  constructor(
    message = 'Supabase Admin não configurado: defina SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY no servidor.',
  ) {
    super(message);
    this.name = 'AdminSupabaseUnavailable';
  }
}

export function isAdminSupabaseAvailable(): boolean {
  return isSupabaseAdminConfigured();
}

function getAdminClient(): SupabaseClient {
  if (!isSupabaseAdminConfigured()) {
    throw new AdminSupabaseUnavailable();
  }
  return getSupabaseAdminClient();
}

export interface AgentDocumentRecord extends AgentWorkspaceDocument {
  createdAt?: unknown;
}

function mapDepartmentRow(row: Record<string, unknown>): AgentDepartmentRecord {
  const mapped = rowToCamel<AgentDepartmentRecord & { sortOrder?: number }>(row);
  const { sortOrder, ...rest } = mapped;
  return {
    ...rest,
    order: typeof sortOrder === 'number' ? sortOrder : mapped.order ?? 0,
  };
}

function mapVersionRow(row: Record<string, unknown>): AgentDocumentVersion {
  const mapped = rowToCamel<AgentDocumentVersion & { createdAt?: string }>(row);
  return {
    ...mapped,
    updatedAt: mapped.updatedAt ?? mapped.createdAt,
  };
}

export async function listAgentDocuments(
  orgId: string,
  options: { scope?: AgentDocumentScope; agentId?: string; limit?: number } = {},
): Promise<AgentDocumentRecord[]> {
  const db = getAdminClient();
  let query = db
    .from('agent_workspace_documents')
    .select('*')
    .eq('organization_id', orgId)
    .order('updated_at', { ascending: false });

  if (options.scope) query = query.eq('scope', options.scope);
  if (options.agentId) query = query.eq('agent_id', options.agentId);
  if (options.limit && Number.isFinite(options.limit) && options.limit > 0) {
    query = query.limit(Math.min(500, Math.floor(options.limit)));
  }

  const { data, error } = await query;
  if (error) throw new Error(error.message);
  return (data ?? []).map((row) => rowToCamel<AgentDocumentRecord>(row as Record<string, unknown>));
}

export async function getAgentDocument(
  orgId: string,
  documentId: string,
): Promise<AgentWorkspaceDocument | null> {
  const db = getAdminClient();
  const { data, error } = await db
    .from('agent_workspace_documents')
    .select('*')
    .eq('organization_id', orgId)
    .eq('document_id', documentId)
    .maybeSingle();

  if (error) throw new Error(error.message);
  if (!data) return null;
  return rowToCamel<AgentWorkspaceDocument>(data as Record<string, unknown>);
}

export async function getAgentDocumentByAgentAndFile(
  orgId: string,
  scope: AgentDocumentScope,
  agentId: string | null,
  fileName: string,
): Promise<AgentWorkspaceDocument | null> {
  const documentId = makeDocumentId({ organizationId: orgId, scope, agentId, fileName });
  return getAgentDocument(orgId, documentId);
}

export async function listDocumentVersions(
  orgId: string,
  documentId: string,
): Promise<AgentDocumentVersion[]> {
  const db = getAdminClient();
  const { data, error } = await db
    .from('agent_document_versions')
    .select('*')
    .eq('organization_id', orgId)
    .eq('document_id', documentId)
    .order('version', { ascending: false });

  if (error) throw new Error(error.message);
  return (data ?? []).map((row) => mapVersionRow(row as Record<string, unknown>));
}

export async function createDocumentVersion(
  orgId: string,
  input: AgentDocumentEditInput,
  authorUid: string,
): Promise<{ document: AgentWorkspaceDocument; version: AgentDocumentVersion; _conflict: boolean }> {
  const db = getAdminClient();
  const nowIso = new Date().toISOString();

  const current = await getAgentDocument(orgId, input.documentId);
  const sha256 = computeDocumentSha256(input.content);
  const nextVersion = current ? current.version + 1 : 1;
  const conflict = Boolean(current && current.sha256 !== sha256 && current.content !== input.content);

  const docRow = {
    document_id: input.documentId,
    organization_id: orgId,
    agent_id: current?.agentId ?? null,
    scope: current?.scope ?? 'individual',
    file_name: current?.fileName ?? '',
    content: input.content,
    original_path: current?.originalPath ?? '',
    version: nextVersion,
    sha256,
    is_legacy: current?.isLegacy ?? false,
    migrated_at: typeof current?.migratedAt === 'string' ? current.migratedAt : null,
    updated_by: authorUid,
    change_note: input.changeNote ?? null,
    updated_at: nowIso,
  };

  const { data: savedDoc, error: docError } = await db
    .from('agent_workspace_documents')
    .upsert(docRow, { onConflict: 'organization_id,document_id' })
    .select('*')
    .single();

  if (docError) throw new Error(docError.message);

  const versionId = `adv_${orgId}_${input.documentId}_v${nextVersion}`;
  const versionRow = {
    version_id: versionId,
    organization_id: orgId,
    document_id: input.documentId,
    version: nextVersion,
    content: input.content,
    sha256,
    updated_by: authorUid,
    change_note: input.changeNote ?? null,
    created_at: nowIso,
  };

  const { data: savedVersion, error: versionError } = await db
    .from('agent_document_versions')
    .insert(versionRow)
    .select('*')
    .single();

  if (versionError) throw new Error(versionError.message);

  return {
    document: rowToCamel<AgentWorkspaceDocument>(savedDoc as Record<string, unknown>),
    version: mapVersionRow(savedVersion as Record<string, unknown>),
    _conflict: conflict,
  };
}

export async function restoreDocumentVersion(
  orgId: string,
  documentId: string,
  version: number,
  authorUid: string,
): Promise<AgentWorkspaceDocument> {
  const db = getAdminClient();
  const nowIso = new Date().toISOString();

  const [currentRes, versionRes] = await Promise.all([
    db
      .from('agent_workspace_documents')
      .select('*')
      .eq('organization_id', orgId)
      .eq('document_id', documentId)
      .maybeSingle(),
    db
      .from('agent_document_versions')
      .select('*')
      .eq('organization_id', orgId)
      .eq('document_id', documentId)
      .eq('version', version)
      .maybeSingle(),
  ]);

  if (currentRes.error) throw new Error(currentRes.error.message);
  if (versionRes.error) throw new Error(versionRes.error.message);
  if (!currentRes.data) throw new Error('Documento nao encontrado.');
  if (!versionRes.data) throw new Error('Versao solicitada nao encontrada.');

  const current = rowToCamel<AgentWorkspaceDocument>(currentRes.data as Record<string, unknown>);
  const target = mapVersionRow(versionRes.data as Record<string, unknown>);

  const nextVersion = current.version + 1;
  const sha256 = computeDocumentSha256(target.content);
  const changeNote = `Restaurado da versao ${version} (hash ${target.sha256.slice(0, 12)})`;

  const { data: updated, error: updateError } = await db
    .from('agent_workspace_documents')
    .update({
      content: target.content,
      version: nextVersion,
      sha256,
      updated_at: nowIso,
      updated_by: authorUid,
      change_note: changeNote,
    })
    .eq('organization_id', orgId)
    .eq('document_id', documentId)
    .select('*')
    .single();

  if (updateError) throw new Error(updateError.message);

  // Record restored version in immutable version history
  await db.from('agent_document_versions').insert({
    version_id: `adv_${orgId}_${documentId}_v${nextVersion}`,
    organization_id: orgId,
    document_id: documentId,
    version: nextVersion,
    content: target.content,
    sha256,
    updated_by: authorUid,
    change_note: changeNote,
    created_at: nowIso,
  });

  return rowToCamel<AgentWorkspaceDocument>(updated as Record<string, unknown>);
}

export async function documentExists(orgId: string, documentId: string): Promise<boolean> {
  const db = getAdminClient();
  const { data, error } = await db
    .from('agent_workspace_documents')
    .select('document_id')
    .eq('organization_id', orgId)
    .eq('document_id', documentId)
    .maybeSingle();

  if (error) throw new Error(error.message);
  return Boolean(data);
}

// ---------------------------------------------------------------------------
// Registro de agentes e departamentos (cadastro operacional, fonte de verdade para execucao)
// ---------------------------------------------------------------------------

export async function getAgentRecord(orgId: string, agentId: string): Promise<AgentRecord | null> {
  const db = getAdminClient();
  const { data, error } = await db
    .from('agents')
    .select('*')
    .eq('organization_id', orgId)
    .eq('id', agentId)
    .maybeSingle();

  if (error) throw new Error(error.message);
  if (!data) return null;
  return rowToCamel<AgentRecord>(data as Record<string, unknown>);
}

export async function listAgentRecords(orgId: string): Promise<AgentRecord[]> {
  const db = getAdminClient();
  const { data, error } = await db
    .from('agents')
    .select('*')
    .eq('organization_id', orgId)
    .limit(200);

  if (error) throw new Error(error.message);
  return (data ?? []).map((row) => rowToCamel<AgentRecord>(row as Record<string, unknown>));
}

export async function getAgentDepartment(
  _orgId: string,
  departmentId: string,
): Promise<AgentDepartmentRecord | null> {
  const db = getAdminClient();
  const { data, error } = await db
    .from('agent_departments')
    .select('*')
    .eq('id', departmentId)
    .maybeSingle();

  if (error) throw new Error(error.message);
  if (!data) return null;
  return mapDepartmentRow(data as Record<string, unknown>);
}

export async function listAgentDepartments(_orgId: string): Promise<AgentDepartmentRecord[]> {
  const db = getAdminClient();
  const { data, error } = await db
    .from('agent_departments')
    .select('*')
    .order('sort_order', { ascending: true })
    .limit(50);

  if (error) throw new Error(error.message);
  return (data ?? []).map((row) => mapDepartmentRow(row as Record<string, unknown>));
}
