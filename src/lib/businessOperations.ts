import {
  createPropertyDocument,
  deleteClient,
  deleteProperty,
  fetchOrganization,
  listAllOrgDocuments,
  listClients,
  listJobs,
  listMembers,
  listProperties,
  logAudit,
  saveClient,
  saveJob,
  saveProperty,
  updateOrganization,
  updatePropertyDocumentMeta,
} from './dataService.ts';
import { canAccessOrgResource, hasPermission, type PermissionAction } from './rbac.ts';
import type {
  Client,
  JobModality,
  MemberRole,
  OrgMember,
  Organization,
  Property,
  PropertyDocument,
  TechnicalJob,
  ValuationMethod,
} from '../types/domain.ts';

export type OperationDomain =
  | 'organization'
  | 'clients'
  | 'properties'
  | 'jobs'
  | 'documents'
  | 'tracking';

export type OperationAutonomyLevel = 1 | 2 | 3;

export type OperationOrigin = 'chat' | 'formulario' | 'automacao' | 'sistema';

export type OperationAction =
  | 'get'
  | 'search'
  | 'list'
  | 'list_members'
  | 'create'
  | 'update'
  | 'delete'
  | 'close_or_emit'
  | 'update_meta'
  | 'identify_missing'
  | 'replace_official'
  | 'summary'
  | 'pendings'
  | 'next_steps';

export interface OperationActorContext {
  userOrgId: string;
  userId: string;
  userName?: string;
  role: MemberRole;
  agentId: string;
  origin: OperationOrigin;
}

export interface BusinessOperationRequest {
  orgId: string;
  domain: OperationDomain;
  action: OperationAction;
  targetId?: string;
  targetQuery?: string;
  payload?: Record<string, unknown>;
  confirmed?: boolean;
  reason?: string;
}

export interface AmbiguousCandidate {
  id: string;
  label: string;
  detail?: string;
}

export interface BusinessOperationResult {
  status:
    | 'executed'
    | 'needs_confirmation'
    | 'ambiguous'
    | 'denied'
    | 'not_found'
    | 'invalid'
    | 'error';
  domain: OperationDomain;
  action: OperationAction;
  autonomyLevel: OperationAutonomyLevel;
  message: string;
  entityId?: string;
  entityLabel?: string;
  data?: unknown;
  changedFields?: string[];
  before?: Record<string, unknown>;
  after?: Record<string, unknown>;
  candidates?: AmbiguousCandidate[];
  confirmationSummary?: string;
  auditLogged?: boolean;
  syncedEventEmitted?: boolean;
}

export interface DataChangedEventDetail {
  orgId: string;
  domain: OperationDomain;
  entityId?: string;
  action: OperationAction;
  origin: OperationOrigin;
  agentId: string;
  timestampIso: string;
}

export const DATA_CHANGED_EVENT = 'basetecnica:data-changed';

export function emitDataChangedEvent(detail: DataChangedEventDetail): boolean {
  try {
    if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
      window.dispatchEvent(new CustomEvent(DATA_CHANGED_EVENT, { detail }));
      return true;
    }
  } catch {
    // Non-browser environment (e.g. unit tests / SSR)
  }
  return false;
}

export function subscribeDataChangedEvent(
  handler: (detail: DataChangedEventDetail) => void,
): () => void {
  if (typeof window === 'undefined' || typeof window.addEventListener !== 'function') {
    return () => {};
  }
  const listener = (ev: Event) => {
    const custom = ev as CustomEvent<DataChangedEventDetail>;
    if (custom?.detail) handler(custom.detail);
  };
  window.addEventListener(DATA_CHANGED_EVENT, listener);
  return () => window.removeEventListener(DATA_CHANGED_EVENT, listener);
}

export interface BusinessOperationDeps {
  fetchOrganization: (orgId: string) => Promise<Organization | null>;
  updateOrganization: (orgId: string, patch: Partial<Organization>) => Promise<void>;
  listMembers: (orgId: string) => Promise<OrgMember[]>;
  listClients: (orgId: string) => Promise<Client[]>;
  saveClient: (
    orgId: string,
    data: Omit<Client, 'id' | 'createdBy' | 'createdAt' | 'updatedAt'>,
    existingId?: string,
  ) => Promise<string>;
  deleteClient: (orgId: string, clientId: string) => Promise<void>;
  listProperties: (orgId: string) => Promise<Property[]>;
  saveProperty: (
    orgId: string,
    data: Omit<Property, 'id' | 'createdBy' | 'createdAt' | 'updatedAt'>,
    existingId?: string,
  ) => Promise<string>;
  deleteProperty: (orgId: string, propertyId: string) => Promise<void>;
  listJobs: (orgId: string) => Promise<TechnicalJob[]>;
  saveJob: (
    orgId: string,
    data: Omit<TechnicalJob, 'id' | 'createdBy' | 'createdAt' | 'updatedAt'>,
    existingId?: string,
  ) => Promise<string>;
  listAllOrgDocuments: (orgId: string, properties: Property[]) => Promise<PropertyDocument[]>;
  createPropertyDocument: (
    orgId: string,
    propertyId: string,
    data: Omit<PropertyDocument, 'id' | 'createdBy' | 'createdAt' | 'updatedAt'>,
  ) => Promise<string>;
  updatePropertyDocumentMeta: (
    orgId: string,
    propertyId: string,
    docId: string,
    patch: Partial<PropertyDocument>,
  ) => Promise<void>;
  logAudit: (
    orgId: string,
    action: string,
    entityType: string,
    entityId: string,
    summary: string,
  ) => Promise<void>;
  emitChange: (detail: DataChangedEventDetail) => boolean;
}

const DEFAULT_DEPS: BusinessOperationDeps = {
  fetchOrganization,
  updateOrganization,
  listMembers,
  listClients,
  saveClient,
  deleteClient,
  listProperties,
  saveProperty,
  deleteProperty,
  listJobs,
  saveJob,
  listAllOrgDocuments,
  createPropertyDocument,
  updatePropertyDocumentMeta,
  logAudit,
  emitChange: emitDataChangedEvent,
};

export function classifyAutonomyLevel(
  domain: OperationDomain,
  action: OperationAction,
): OperationAutonomyLevel {
  // Level 1: consultas
  if (
    action === 'get' ||
    action === 'search' ||
    action === 'list' ||
    action === 'list_members' ||
    action === 'identify_missing' ||
    action === 'summary' ||
    action === 'pendings' ||
    action === 'next_steps'
  ) {
    return 1;
  }
  // Level 3: ações críticas, irreversíveis, exclusões, emissão/encerramento ou substituição documental oficial
  if (
    action === 'delete' ||
    action === 'close_or_emit' ||
    action === 'replace_official'
  ) {
    return 3;
  }
  // Level 2: criação e edições reversíveis e inequívocas
  if (domain === 'organization' || domain === 'clients' || domain === 'properties' || domain === 'jobs' || domain === 'documents') {
    return 2;
  }
  return 3;
}

function requiredPermissionFor(
  domain: OperationDomain,
  action: OperationAction,
): PermissionAction | null {
  if (classifyAutonomyLevel(domain, action) === 1) return null;
  if (domain === 'organization') return 'org.manage';
  if (domain === 'clients') return 'clients.write';
  if (domain === 'properties') return 'properties.write';
  if (domain === 'jobs') {
    if (action === 'close_or_emit') return 'reports.approve_issue';
    if (action === 'delete') return 'jobs.delete';
    return 'jobs.create';
  }
  if (domain === 'documents') {
    if (action === 'replace_official') return 'reports.rectify';
    return 'properties.write';
  }
  return null;
}

function norm(s: string | undefined): string {
  return (s ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function strOpt(v: unknown, maxLen = 200): string | undefined {
  if (typeof v !== 'string') return undefined;
  const trimmed = v.trim();
  return trimmed ? trimmed.slice(0, maxLen) : undefined;
}

function numOpt(v: unknown): number | undefined {
  if (typeof v === 'number' && Number.isFinite(v) && v >= 0) return v;
  if (typeof v === 'string') {
    const cleaned = v.trim().replace(/\./g, '').replace(',', '.');
    if (!cleaned) return undefined;
    const parsed = Number(cleaned);
    if (Number.isFinite(parsed) && parsed >= 0) return parsed;
  }
  return undefined;
}

function resolveTarget<T extends { id: string }>(
  items: T[],
  targetId: string | undefined,
  targetQuery: string | undefined,
  getSearchText: (item: T) => string,
  toCandidate: (item: T) => AmbiguousCandidate,
):
  | { status: 'found'; item: T }
  | { status: 'not_found' }
  | { status: 'ambiguous'; candidates: AmbiguousCandidate[] } {
  if (targetId) {
    const exact = items.find((i) => i.id === targetId);
    if (exact) return { status: 'found', item: exact };
    return { status: 'not_found' };
  }
  const q = norm(targetQuery);
  if (!q) {
    if (items.length === 1) return { status: 'found', item: items[0] };
    if (items.length === 0) return { status: 'not_found' };
    return { status: 'ambiguous', candidates: items.slice(0, 8).map(toCandidate) };
  }
  const matches = items.filter((item) => norm(getSearchText(item)).includes(q));
  if (matches.length === 0) return { status: 'not_found' };
  if (matches.length === 1) return { status: 'found', item: matches[0] };
  return { status: 'ambiguous', candidates: matches.slice(0, 8).map(toCandidate) };
}

function formatAuditSummary(params: {
  origin: OperationOrigin;
  agentId: string;
  description: string;
  changedFields?: string[];
  before?: Record<string, unknown>;
  after?: Record<string, unknown>;
}): string {
  const parts = [`[origem:${params.origin}|agente:${params.agentId}]`, params.description];
  if (params.changedFields && params.changedFields.length > 0) {
    const diffs = params.changedFields.slice(0, 5).map((f) => {
      const b = params.before?.[f] ?? 'vazio';
      const a = params.after?.[f] ?? 'vazio';
      return `${f}: ${String(b)} -> ${String(a)}`;
    });
    parts.push(`(${diffs.join('; ')})`);
  }
  return parts.join(' ').slice(0, 500);
}

function pickDiff(
  beforeObj: Record<string, unknown>,
  patchObj: Record<string, unknown>,
): { changedFields: string[]; before: Record<string, unknown>; after: Record<string, unknown> } {
  const changedFields: string[] = [];
  const before: Record<string, unknown> = {};
  const after: Record<string, unknown> = {};
  for (const [k, nextVal] of Object.entries(patchObj)) {
    if (nextVal === undefined) continue;
    const prevVal = beforeObj[k];
    if (String(prevVal ?? '') !== String(nextVal ?? '')) {
      changedFields.push(k);
      before[k] = prevVal ?? null;
      after[k] = nextVal;
    }
  }
  return { changedFields, before, after };
}

const VALID_MODALITIES = new Set<JobModality>([
  'avaliacao_urbana',
  'avaliacao_rural',
  'vistoria_constatacao',
  'vistoria_conformidade',
  'vistoria_causalidade',
  'exame_tecnico',
  'pericia',
]);

const VALID_VALUATION_METHODS = new Set<ValuationMethod>([
  'comparativo_direto',
  'evolutivo',
  'involutivo',
  'capitalizacao_renda',
]);

/**
 * Executor central tipado, validado e auditável de operações de negócio do Laudo Fácil.
 * Reutiliza exclusivamente os serviços oficiais (`src/lib/dataService.ts`), nunca grava
 * diretamente no Firestore fora deles e emite evento para sincronização automática de formulários.
 */
export async function executeBusinessOperation(
  request: BusinessOperationRequest,
  actor: OperationActorContext,
  deps: BusinessOperationDeps = DEFAULT_DEPS,
): Promise<BusinessOperationResult> {
  const autonomyLevel = classifyAutonomyLevel(request.domain, request.action);

  // 1. Multi-tenant isolation guard
  if (!canAccessOrgResource(actor.userOrgId, request.orgId)) {
    return {
      status: 'denied',
      domain: request.domain,
      action: request.action,
      autonomyLevel,
      message: 'Acesso negado: não é permitido operar registros de outra organização.',
    };
  }

  // 2. RBAC guard
  const perm = requiredPermissionFor(request.domain, request.action);
  if (perm && !hasPermission(actor.role, perm)) {
    return {
      status: 'denied',
      domain: request.domain,
      action: request.action,
      autonomyLevel,
      message: `Seu perfil atual (${actor.role}) não possui permissão para executar esta ação.`,
    };
  }

  const payload = request.payload ?? {};

  const finalizeMutation = async (params: {
    entityType: string;
    entityId: string;
    entityLabel: string;
    auditAction: string;
    description: string;
    changedFields?: string[];
    before?: Record<string, unknown>;
    after?: Record<string, unknown>;
    data?: unknown;
  }): Promise<BusinessOperationResult> => {
    await deps.logAudit(
      request.orgId,
      params.auditAction,
      params.entityType,
      params.entityId,
      formatAuditSummary({
        origin: actor.origin,
        agentId: actor.agentId,
        description: params.description,
        changedFields: params.changedFields,
        before: params.before,
        after: params.after,
      }),
    );
    const syncedEventEmitted = deps.emitChange({
      orgId: request.orgId,
      domain: request.domain,
      entityId: params.entityId,
      action: request.action,
      origin: actor.origin,
      agentId: actor.agentId,
      timestampIso: new Date().toISOString(),
    });
    return {
      status: 'executed',
      domain: request.domain,
      action: request.action,
      autonomyLevel,
      message: params.description,
      entityId: params.entityId,
      entityLabel: params.entityLabel,
      data: params.data,
      changedFields: params.changedFields,
      before: params.before,
      after: params.after,
      auditLogged: true,
      syncedEventEmitted,
    };
  };

  try {
    // ======================== ORGANIZATION ========================
    if (request.domain === 'organization') {
      if (request.action === 'get') {
        const org = await deps.fetchOrganization(request.orgId);
        if (!org) {
          return {
            status: 'not_found',
            domain: 'organization',
            action: 'get',
            autonomyLevel,
            message: 'Organização não localizada.',
          };
        }
        return {
          status: 'executed',
          domain: 'organization',
          action: 'get',
          autonomyLevel,
          message: `Organização "${org.name}" carregada${org.city ? ` (${org.city}${org.state ? `/${org.state}` : ''})` : ''}.`,
          entityId: org.id,
          entityLabel: org.name,
          data: org,
        };
      }
      if (request.action === 'list_members') {
        const members = await deps.listMembers(request.orgId);
        return {
          status: 'executed',
          domain: 'organization',
          action: 'list_members',
          autonomyLevel,
          message: `${members.length} membro(s) registrado(s) na organização.`,
          data: members,
        };
      }
      if (request.action === 'update') {
        const current = await deps.fetchOrganization(request.orgId);
        if (!current) {
          return {
            status: 'not_found',
            domain: 'organization',
            action: 'update',
            autonomyLevel,
            message: 'Organização não localizada para atualização.',
          };
        }
        const patch: Partial<Organization> = {};
        if (strOpt(payload.name, 160)) patch.name = strOpt(payload.name, 160);
        if (payload.cnpj !== undefined) patch.cnpj = strOpt(payload.cnpj, 32) ?? '';
        if (payload.city !== undefined) patch.city = strOpt(payload.city, 100) ?? '';
        if (payload.state !== undefined) {
          const uf = strOpt(payload.state, 10)?.toUpperCase();
          if (uf && uf.length !== 2) {
            return {
              status: 'invalid',
              domain: 'organization',
              action: 'update',
              autonomyLevel,
              message: 'A sigla do estado (UF) deve conter exatamente 2 letras.',
            };
          }
          patch.state = uf ?? '';
        }
        if (payload.address !== undefined) patch.address = strOpt(payload.address, 240) ?? '';
        if (payload.phone !== undefined) patch.phone = strOpt(payload.phone, 40) ?? '';
        if (payload.email !== undefined) patch.email = strOpt(payload.email, 180) ?? '';
        if (payload.technicalResponsible !== undefined) {
          patch.technicalResponsible = strOpt(payload.technicalResponsible, 140) ?? '';
        }
        if (payload.professionalRegistration !== undefined) {
          patch.professionalRegistration = strOpt(payload.professionalRegistration, 80) ?? '';
        }

        const diff = pickDiff(current as unknown as Record<string, unknown>, patch as Record<string, unknown>);
        if (diff.changedFields.length === 0) {
          return {
            status: 'invalid',
            domain: 'organization',
            action: 'update',
            autonomyLevel,
            message: 'Nenhuma alteração cadastral nova foi identificada para aplicar na organização.',
          };
        }
        await deps.updateOrganization(request.orgId, patch);
        return await finalizeMutation({
          entityType: 'organization',
          entityId: request.orgId,
          entityLabel: patch.name ?? current.name,
          auditAction: 'agent_update',
          description: `Dados da organização "${current.name}" atualizados (${diff.changedFields.join(', ')}).`,
          changedFields: diff.changedFields,
          before: diff.before,
          after: diff.after,
          data: { ...current, ...patch },
        });
      }
    }

    // ======================== CLIENTS ========================
    if (request.domain === 'clients') {
      const clients = await deps.listClients(request.orgId);

      if (request.action === 'list' || request.action === 'search') {
        const q = norm(request.targetQuery ?? strOpt(payload.query, 120));
        const filtered = q
          ? clients.filter((c) => norm(`${c.name} ${c.document ?? ''} ${c.email ?? ''}`).includes(q))
          : clients;
        return {
          status: 'executed',
          domain: 'clients',
          action: request.action,
          autonomyLevel,
          message:
            filtered.length === 0
              ? 'Nenhum cliente encontrado para esse filtro.'
              : `${filtered.length} cliente(s) encontrado(s): ${filtered.slice(0, 6).map((c) => c.name).join(', ')}.`,
          data: filtered,
        };
      }

      if (request.action === 'get') {
        const found = resolveTarget(
          clients,
          request.targetId,
          request.targetQuery,
          (c) => `${c.name} ${c.document ?? ''}`,
          (c) => ({ id: c.id, label: c.name, detail: `${c.type}${c.document ? ` · ${c.document}` : ''}` }),
        );
        if (found.status === 'not_found') {
          return { status: 'not_found', domain: 'clients', action: 'get', autonomyLevel, message: 'Cliente não encontrado.' };
        }
        if (found.status === 'ambiguous') {
          return {
            status: 'ambiguous',
            domain: 'clients',
            action: 'get',
            autonomyLevel,
            message: 'Encontrei mais de um cliente correspondente. Selecione qual deseja consultar:',
            candidates: found.candidates,
          };
        }
        return {
          status: 'executed',
          domain: 'clients',
          action: 'get',
          autonomyLevel,
          message: `Cliente "${found.item.name}" (${found.item.type}) encontrado.`,
          entityId: found.item.id,
          entityLabel: found.item.name,
          data: found.item,
        };
      }

      if (request.action === 'create') {
        const name = strOpt(payload.name, 180);
        if (!name || name.length < 2) {
          return {
            status: 'invalid',
            domain: 'clients',
            action: 'create',
            autonomyLevel,
            message: 'Informe o nome completo ou razão social do cliente (mínimo de 2 caracteres).',
          };
        }
        const type: 'PF' | 'PJ' = payload.type === 'PJ' ? 'PJ' : 'PF';
        const data: Omit<Client, 'id' | 'createdBy' | 'createdAt' | 'updatedAt'> = {
          type,
          name,
          document: strOpt(payload.document, 32),
          email: strOpt(payload.email, 180),
          phone: strOpt(payload.phone, 40),
          address: strOpt(payload.address, 240),
          notes: strOpt(payload.notes, 1000),
        };
        const clientId = await deps.saveClient(request.orgId, data);
        return await finalizeMutation({
          entityType: 'client',
          entityId: clientId,
          entityLabel: name,
          auditAction: 'agent_create',
          description: `Cliente "${name}" (${type}) cadastrado com sucesso.`,
          changedFields: Object.keys(data).filter((k) => data[k as keyof typeof data] !== undefined),
          after: data as unknown as Record<string, unknown>,
          data: { id: clientId, ...data, createdBy: actor.userId },
        });
      }

      if (request.action === 'update') {
        const found = resolveTarget(
          clients,
          request.targetId,
          request.targetQuery,
          (c) => `${c.name} ${c.document ?? ''}`,
          (c) => ({ id: c.id, label: c.name, detail: `${c.type}${c.phone ? ` · ${c.phone}` : ''}` }),
        );
        if (found.status === 'not_found') {
          return { status: 'not_found', domain: 'clients', action: 'update', autonomyLevel, message: 'Não localizei esse cliente para atualizar.' };
        }
        if (found.status === 'ambiguous') {
          return {
            status: 'ambiguous',
            domain: 'clients',
            action: 'update',
            autonomyLevel,
            message: 'Há mais de um cliente parecido. Selecione exatamente qual deseja atualizar:',
            candidates: found.candidates,
          };
        }
        const current = found.item;
        const next: Omit<Client, 'id' | 'createdBy' | 'createdAt' | 'updatedAt'> = {
          type: payload.type === 'PJ' ? 'PJ' : payload.type === 'PF' ? 'PF' : current.type,
          name: strOpt(payload.name, 180) ?? current.name,
          document: payload.document !== undefined ? strOpt(payload.document, 32) : current.document,
          email: payload.email !== undefined ? strOpt(payload.email, 180) : current.email,
          phone: payload.phone !== undefined ? strOpt(payload.phone, 40) : current.phone,
          address: payload.address !== undefined ? strOpt(payload.address, 240) : current.address,
          notes: payload.notes !== undefined ? strOpt(payload.notes, 1000) : current.notes,
        };
        const diff = pickDiff(current as unknown as Record<string, unknown>, next as unknown as Record<string, unknown>);
        if (diff.changedFields.length === 0) {
          return { status: 'invalid', domain: 'clients', action: 'update', autonomyLevel, message: 'Nenhuma alteração diferente dos dados atuais do cliente.' };
        }
        await deps.saveClient(request.orgId, next, current.id);
        return await finalizeMutation({
          entityType: 'client',
          entityId: current.id,
          entityLabel: next.name,
          auditAction: 'agent_update',
          description: `Cliente "${next.name}" atualizado (${diff.changedFields.join(', ')}).`,
          changedFields: diff.changedFields,
          before: diff.before,
          after: diff.after,
          data: { ...current, ...next },
        });
      }

      if (request.action === 'delete') {
        const found = resolveTarget(
          clients,
          request.targetId,
          request.targetQuery,
          (c) => `${c.name} ${c.document ?? ''}`,
          (c) => ({ id: c.id, label: c.name, detail: c.type }),
        );
        if (found.status === 'not_found') {
          return { status: 'not_found', domain: 'clients', action: 'delete', autonomyLevel, message: 'Cliente não encontrado para exclusão.' };
        }
        if (found.status === 'ambiguous') {
          return {
            status: 'ambiguous',
            domain: 'clients',
            action: 'delete',
            autonomyLevel,
            message: 'Selecione qual cliente deseja remover:',
            candidates: found.candidates,
          };
        }
        if (!request.confirmed) {
          return {
            status: 'needs_confirmation',
            domain: 'clients',
            action: 'delete',
            autonomyLevel: 3,
            entityId: found.item.id,
            entityLabel: found.item.name,
            message: `Confirmar exclusão do cliente "${found.item.name}"? Esta é uma ação crítica e irreversível.`,
            confirmationSummary: `Excluir permanentemente o cadastro do cliente "${found.item.name}" (${found.item.type}).`,
          };
        }
        await deps.deleteClient(request.orgId, found.item.id);
        return await finalizeMutation({
          entityType: 'client',
          entityId: found.item.id,
          entityLabel: found.item.name,
          auditAction: 'agent_delete',
          description: `Cliente "${found.item.name}" removido após confirmação explícita.`,
          before: { name: found.item.name, type: found.item.type },
        });
      }
    }

    // ======================== PROPERTIES ========================
    if (request.domain === 'properties') {
      const properties = await deps.listProperties(request.orgId);

      if (request.action === 'list' || request.action === 'search') {
        const q = norm(request.targetQuery ?? strOpt(payload.query, 120));
        const filtered = q
          ? properties.filter((p) =>
              norm(`${p.title} ${p.code ?? ''} ${p.ownerName ?? ''} ${p.address ?? ''} ${p.city} ${p.propertyType}`).includes(q),
            )
          : properties;
        return {
          status: 'executed',
          domain: 'properties',
          action: request.action,
          autonomyLevel,
          message:
            filtered.length === 0
              ? 'Nenhum imóvel encontrado para esse critério.'
              : `${filtered.length} imóvel(is) encontrado(s): ${filtered.slice(0, 6).map((p) => p.title).join(', ')}.`,
          data: filtered,
        };
      }

      if (request.action === 'get') {
        const found = resolveTarget(
          properties,
          request.targetId,
          request.targetQuery,
          (p) => `${p.title} ${p.code ?? ''} ${p.ownerName ?? ''} ${p.address ?? ''} ${p.city}`,
          (p) => ({ id: p.id, label: p.title, detail: `${p.city}/${p.state}${p.ownerName ? ` · Prop.: ${p.ownerName}` : ''}` }),
        );
        if (found.status === 'not_found') {
          return { status: 'not_found', domain: 'properties', action: 'get', autonomyLevel, message: 'Imóvel não encontrado.' };
        }
        if (found.status === 'ambiguous') {
          return {
            status: 'ambiguous',
            domain: 'properties',
            action: 'get',
            autonomyLevel,
            message: 'Encontrei mais de um imóvel correspondente. Selecione qual deseja consultar:',
            candidates: found.candidates,
          };
        }
        return {
          status: 'executed',
          domain: 'properties',
          action: 'get',
          autonomyLevel,
          message: `Imóvel "${found.item.title}" localizado em ${found.item.city}/${found.item.state}.`,
          entityId: found.item.id,
          entityLabel: found.item.title,
          data: found.item,
        };
      }

      if (request.action === 'create') {
        const city = strOpt(payload.city, 100);
        const state = strOpt(payload.state, 10)?.toUpperCase();
        const propertyType = strOpt(payload.propertyType, 80) ?? 'Imóvel';
        const title = strOpt(payload.title, 180) ?? `${propertyType}${city ? ` — ${city}` : ''}`;
        if (!city || !state || state.length !== 2) {
          return {
            status: 'invalid',
            domain: 'properties',
            action: 'create',
            autonomyLevel,
            message: 'Para cadastrar um imóvel, informe ao menos cidade e UF (2 letras).',
          };
        }
        const data: Omit<Property, 'id' | 'createdBy' | 'createdAt' | 'updatedAt'> = {
          title,
          category: payload.category === 'rural' ? 'rural' : 'urbano',
          propertyType,
          city,
          state,
          address: strOpt(payload.address, 240),
          neighborhood: strOpt(payload.neighborhood, 120),
          zipCode: strOpt(payload.zipCode, 20),
          ownerName: strOpt(payload.ownerName, 160),
          clientId: strOpt(payload.clientId, 128),
          purpose: strOpt(payload.purpose, 160),
          matricula: strOpt(payload.matricula, 80),
          landArea: numOpt(payload.landArea),
          builtArea: numOpt(payload.builtArea),
          bedrooms: numOpt(payload.bedrooms),
          bathrooms: numOpt(payload.bathrooms),
          parkingSpaces: numOpt(payload.parkingSpaces),
          notes: strOpt(payload.notes, 2000),
        };
        const propertyId = await deps.saveProperty(request.orgId, data);
        return await finalizeMutation({
          entityType: 'property',
          entityId: propertyId,
          entityLabel: title,
          auditAction: 'agent_create',
          description: `Imóvel "${title}" (${city}/${state}) cadastrado com sucesso.`,
          changedFields: Object.keys(data).filter((k) => data[k as keyof typeof data] !== undefined),
          after: data as unknown as Record<string, unknown>,
          data: { id: propertyId, ...data, createdBy: actor.userId },
        });
      }

      if (request.action === 'update') {
        const found = resolveTarget(
          properties,
          request.targetId,
          request.targetQuery,
          (p) => `${p.title} ${p.code ?? ''} ${p.ownerName ?? ''} ${p.address ?? ''} ${p.city}`,
          (p) => ({
            id: p.id,
            label: p.title,
            detail: `${p.city}/${p.state}${p.builtArea ? ` · ${p.builtArea} m²` : ''}${p.ownerName ? ` · Prop.: ${p.ownerName}` : ''}`,
          }),
        );
        if (found.status === 'not_found') {
          return { status: 'not_found', domain: 'properties', action: 'update', autonomyLevel, message: 'Não encontrei esse imóvel para atualizar.' };
        }
        if (found.status === 'ambiguous') {
          return {
            status: 'ambiguous',
            domain: 'properties',
            action: 'update',
            autonomyLevel,
            message: 'Há mais de um imóvel correspondente. Selecione qual deve ser alterado:',
            candidates: found.candidates,
          };
        }
        const current = found.item;
        const nextBuiltArea = payload.builtArea !== undefined ? numOpt(payload.builtArea) : current.builtArea;
        const nextLandArea = payload.landArea !== undefined ? numOpt(payload.landArea) : current.landArea;
        if (payload.builtArea !== undefined && nextBuiltArea === undefined) {
          return { status: 'invalid', domain: 'properties', action: 'update', autonomyLevel, message: 'A área construída deve ser um número válido e não negativo.' };
        }
        if (payload.landArea !== undefined && nextLandArea === undefined) {
          return { status: 'invalid', domain: 'properties', action: 'update', autonomyLevel, message: 'A área do terreno deve ser um número válido e não negativo.' };
        }
        const next: Omit<Property, 'id' | 'createdBy' | 'createdAt' | 'updatedAt'> = {
          ...current,
          title: strOpt(payload.title, 180) ?? current.title,
          category: payload.category === 'rural' ? 'rural' : payload.category === 'urbano' ? 'urbano' : current.category,
          propertyType: strOpt(payload.propertyType, 80) ?? current.propertyType,
          address: payload.address !== undefined ? strOpt(payload.address, 240) : current.address,
          neighborhood: payload.neighborhood !== undefined ? strOpt(payload.neighborhood, 120) : current.neighborhood,
          city: strOpt(payload.city, 100) ?? current.city,
          state: strOpt(payload.state, 10)?.toUpperCase() ?? current.state,
          ownerName: payload.ownerName !== undefined ? strOpt(payload.ownerName, 160) : current.ownerName,
          clientId: payload.clientId !== undefined ? strOpt(payload.clientId, 128) : current.clientId,
          purpose: payload.purpose !== undefined ? strOpt(payload.purpose, 160) : current.purpose,
          matricula: payload.matricula !== undefined ? strOpt(payload.matricula, 80) : current.matricula,
          builtArea: nextBuiltArea,
          landArea: nextLandArea,
          bedrooms: payload.bedrooms !== undefined ? numOpt(payload.bedrooms) : current.bedrooms,
          bathrooms: payload.bathrooms !== undefined ? numOpt(payload.bathrooms) : current.bathrooms,
          parkingSpaces: payload.parkingSpaces !== undefined ? numOpt(payload.parkingSpaces) : current.parkingSpaces,
          notes: payload.notes !== undefined ? strOpt(payload.notes, 2000) : current.notes,
        };
        delete (next as Record<string, unknown>).id;
        delete (next as Record<string, unknown>).createdBy;
        delete (next as Record<string, unknown>).createdAt;
        delete (next as Record<string, unknown>).updatedAt;

        const diff = pickDiff(current as unknown as Record<string, unknown>, next as unknown as Record<string, unknown>);
        if (diff.changedFields.length === 0) {
          return { status: 'invalid', domain: 'properties', action: 'update', autonomyLevel, message: 'O imóvel já possui esses mesmos valores.' };
        }
        await deps.saveProperty(request.orgId, next, current.id);
        return await finalizeMutation({
          entityType: 'property',
          entityId: current.id,
          entityLabel: next.title,
          auditAction: 'agent_update',
          description: `Imóvel "${next.title}" atualizado (${diff.changedFields.map((f) => `${f}: ${String(diff.after[f])}`).join(', ')}).`,
          changedFields: diff.changedFields,
          before: diff.before,
          after: diff.after,
          data: { ...current, ...next },
        });
      }

      if (request.action === 'delete') {
        const found = resolveTarget(
          properties,
          request.targetId,
          request.targetQuery,
          (p) => `${p.title} ${p.code ?? ''} ${p.ownerName ?? ''}`,
          (p) => ({ id: p.id, label: p.title, detail: `${p.city}/${p.state}` }),
        );
        if (found.status === 'not_found') {
          return { status: 'not_found', domain: 'properties', action: 'delete', autonomyLevel, message: 'Imóvel não encontrado.' };
        }
        if (found.status === 'ambiguous') {
          return {
            status: 'ambiguous',
            domain: 'properties',
            action: 'delete',
            autonomyLevel,
            message: 'Selecione qual imóvel deseja excluir:',
            candidates: found.candidates,
          };
        }
        if (!request.confirmed) {
          return {
            status: 'needs_confirmation',
            domain: 'properties',
            action: 'delete',
            autonomyLevel: 3,
            entityId: found.item.id,
            entityLabel: found.item.title,
            message: `Confirmar exclusão do imóvel "${found.item.title}"? Essa ação é crítica e irreversível.`,
            confirmationSummary: `Excluir permanentemente o imóvel "${found.item.title}" (${found.item.city}/${found.item.state}).`,
          };
        }
        await deps.deleteProperty(request.orgId, found.item.id);
        return await finalizeMutation({
          entityType: 'property',
          entityId: found.item.id,
          entityLabel: found.item.title,
          auditAction: 'agent_delete',
          description: `Imóvel "${found.item.title}" excluído após confirmação.`,
          before: { title: found.item.title, city: found.item.city, state: found.item.state },
        });
      }
    }

    // ======================== JOBS (Avaliações e Vistorias) ========================
    if (request.domain === 'jobs') {
      const jobs = await deps.listJobs(request.orgId);

      if (request.action === 'list' || request.action === 'search') {
        const q = norm(request.targetQuery ?? strOpt(payload.query, 120));
        const filtered = q
          ? jobs.filter((j) => norm(`${j.title} ${j.modality} ${j.status} ${j.purpose ?? ''}`).includes(q))
          : jobs;
        return {
          status: 'executed',
          domain: 'jobs',
          action: request.action,
          autonomyLevel,
          message:
            filtered.length === 0
              ? 'Nenhum trabalho técnico encontrado.'
              : `${filtered.length} trabalho(s): ${filtered.slice(0, 6).map((j) => `${j.title} (${j.status})`).join(', ')}.`,
          data: filtered,
        };
      }

      if (request.action === 'get') {
        const found = resolveTarget(
          jobs,
          request.targetId,
          request.targetQuery,
          (j) => `${j.title} ${j.modality} ${j.purpose ?? ''}`,
          (j) => ({ id: j.id, label: j.title, detail: `${j.modality} · ${j.status}` }),
        );
        if (found.status === 'not_found') {
          return { status: 'not_found', domain: 'jobs', action: 'get', autonomyLevel, message: 'Trabalho técnico não encontrado.' };
        }
        if (found.status === 'ambiguous') {
          return { status: 'ambiguous', domain: 'jobs', action: 'get', autonomyLevel, message: 'Selecione o trabalho desejado:', candidates: found.candidates };
        }
        return {
          status: 'executed',
          domain: 'jobs',
          action: 'get',
          autonomyLevel,
          message: `Trabalho "${found.item.title}" está em status "${found.item.status}".`,
          entityId: found.item.id,
          entityLabel: found.item.title,
          data: found.item,
        };
      }

      if (request.action === 'create') {
        const rawModality = strOpt(payload.modality, 60) as JobModality | undefined;
        const modality: JobModality = rawModality && VALID_MODALITIES.has(rawModality) ? rawModality : 'avaliacao_urbana';
        const title = strOpt(payload.title, 200);
        if (!title || title.length < 2) {
          return {
            status: 'invalid',
            domain: 'jobs',
            action: 'create',
            autonomyLevel,
            message: 'Informe um título claro para criar a avaliação ou vistoria.',
          };
        }
        const rawMethod = strOpt(payload.valuationMethod, 100) as ValuationMethod | undefined;
        const valuationMethod: ValuationMethod | undefined =
          rawMethod && VALID_VALUATION_METHODS.has(rawMethod) ? rawMethod : undefined;
        const data: Omit<TechnicalJob, 'id' | 'createdBy' | 'createdAt' | 'updatedAt'> = {
          title,
          modality,
          status: 'planejamento',
          clientId: strOpt(payload.clientId, 128),
          propertyId: strOpt(payload.propertyId, 128),
          purpose: strOpt(payload.purpose, 200),
          objective: strOpt(payload.objective, 300),
          referenceDate: strOpt(payload.referenceDate, 20) ?? new Date().toISOString().slice(0, 10),
          valuationMethod,
          notes: strOpt(payload.notes, 2000),
        };
        const jobId = await deps.saveJob(request.orgId, data);
        return await finalizeMutation({
          entityType: 'job',
          entityId: jobId,
          entityLabel: title,
          auditAction: 'agent_create',
          description: `Trabalho técnico "${title}" (${modality.replace(/_/g, ' ')}) criado.`,
          changedFields: ['title', 'modality', 'status'],
          after: { title, modality, status: 'planejamento' },
          data: { id: jobId, ...data, createdBy: actor.userId },
        });
      }

      if (request.action === 'update') {
        const found = resolveTarget(
          jobs,
          request.targetId,
          request.targetQuery,
          (j) => `${j.title} ${j.purpose ?? ''}`,
          (j) => ({ id: j.id, label: j.title, detail: `${j.modality} · ${j.status}` }),
        );
        if (found.status === 'not_found') {
          return { status: 'not_found', domain: 'jobs', action: 'update', autonomyLevel, message: 'Trabalho técnico não encontrado para edição.' };
        }
        if (found.status === 'ambiguous') {
          return { status: 'ambiguous', domain: 'jobs', action: 'update', autonomyLevel, message: 'Selecione qual trabalho deseja atualizar:', candidates: found.candidates };
        }
        const current = found.item;
        const next: Omit<TechnicalJob, 'id' | 'createdBy' | 'createdAt' | 'updatedAt'> = {
          ...current,
          title: strOpt(payload.title, 200) ?? current.title,
          purpose: payload.purpose !== undefined ? strOpt(payload.purpose, 200) : current.purpose,
          objective: payload.objective !== undefined ? strOpt(payload.objective, 300) : current.objective,
          notes: payload.notes !== undefined ? strOpt(payload.notes, 2000) : current.notes,
        };
        delete (next as Record<string, unknown>).id;
        delete (next as Record<string, unknown>).createdBy;
        delete (next as Record<string, unknown>).createdAt;
        delete (next as Record<string, unknown>).updatedAt;
        const diff = pickDiff(current as unknown as Record<string, unknown>, next as unknown as Record<string, unknown>);
        if (diff.changedFields.length === 0) {
          return { status: 'invalid', domain: 'jobs', action: 'update', autonomyLevel, message: 'Nenhuma alteração diferente dos dados atuais do trabalho.' };
        }
        await deps.saveJob(request.orgId, next, current.id);
        return await finalizeMutation({
          entityType: 'job',
          entityId: current.id,
          entityLabel: next.title,
          auditAction: 'agent_update',
          description: `Trabalho "${next.title}" atualizado (${diff.changedFields.join(', ')}).`,
          changedFields: diff.changedFields,
          before: diff.before,
          after: diff.after,
          data: { ...current, ...next },
        });
      }

      if (request.action === 'close_or_emit') {
        const found = resolveTarget(
          jobs,
          request.targetId,
          request.targetQuery,
          (j) => j.title,
          (j) => ({ id: j.id, label: j.title, detail: j.status }),
        );
        if (found.status !== 'found') {
          return {
            status: found.status === 'ambiguous' ? 'ambiguous' : 'not_found',
            domain: 'jobs',
            action: 'close_or_emit',
            autonomyLevel: 3,
            message: found.status === 'ambiguous' ? 'Selecione qual trabalho deseja encerrar:' : 'Trabalho não encontrado.',
            candidates: found.status === 'ambiguous' ? found.candidates : undefined,
          };
        }
        if (!request.confirmed) {
          return {
            status: 'needs_confirmation',
            domain: 'jobs',
            action: 'close_or_emit',
            autonomyLevel: 3,
            entityId: found.item.id,
            entityLabel: found.item.title,
            message: `Encerrar ou emitir o trabalho "${found.item.title}" exige confirmação explícita do responsável técnico.`,
            confirmationSummary: `Alterar status do trabalho "${found.item.title}" para "emitido".`,
          };
        }
        const current = found.item;
        const next: Omit<TechnicalJob, 'id' | 'createdBy' | 'createdAt' | 'updatedAt'> = {
          ...current,
          status: 'emitido',
        };
        delete (next as Record<string, unknown>).id;
        delete (next as Record<string, unknown>).createdBy;
        delete (next as Record<string, unknown>).createdAt;
        delete (next as Record<string, unknown>).updatedAt;
        await deps.saveJob(request.orgId, next, current.id);
        return await finalizeMutation({
          entityType: 'job',
          entityId: current.id,
          entityLabel: current.title,
          auditAction: 'agent_emit_confirm',
          description: `Status do trabalho "${current.title}" alterado para "emitido" após confirmação humana.`,
          changedFields: ['status'],
          before: { status: current.status },
          after: { status: 'emitido' },
          data: { ...current, ...next },
        });
      }
    }

    // ======================== DOCUMENTS ========================
    if (request.domain === 'documents') {
      const properties = await deps.listProperties(request.orgId);
      const docs = await deps.listAllOrgDocuments(request.orgId, properties);

      if (request.action === 'list') {
        const propertyId = strOpt(payload.propertyId, 128);
        const filtered = propertyId ? docs.filter((d) => d.propertyId === propertyId) : docs;
        return {
          status: 'executed',
          domain: 'documents',
          action: 'list',
          autonomyLevel,
          message:
            filtered.length === 0
              ? 'Nenhum documento registrado neste contexto.'
              : `${filtered.length} documento(s) encontrado(s): ${filtered.slice(0, 6).map((d) => d.name).join(', ')}.`,
          data: filtered,
        };
      }

      if (request.action === 'identify_missing') {
        const propertyId = strOpt(payload.propertyId, 128);
        const scopedDocs = propertyId ? docs.filter((d) => d.propertyId === propertyId) : docs;
        const categories = new Set(scopedDocs.map((d) => d.category));
        const recommended: Array<{ category: string; label: string }> = [
          { category: 'matricula_registro', label: 'Matrícula / Registro de imóveis' },
          { category: 'documento_municipal', label: 'IPTU / Documento municipal' },
          { category: 'planta', label: 'Planta / Projeto arquitetônico' },
        ];
        const missing = recommended.filter((r) => !categories.has(r.category as PropertyDocument['category']));
        return {
          status: 'executed',
          domain: 'documents',
          action: 'identify_missing',
          autonomyLevel,
          message:
            missing.length === 0
              ? 'Os documentos essenciais básicos (matrícula, IPTU e planta) já estão registrados.'
              : `Documentos essenciais ausentes (${missing.length}): ${missing.map((m) => m.label).join(', ')}.`,
          data: { presentCount: scopedDocs.length, missing },
        };
      }

      if (request.action === 'update_meta') {
        const docId = request.targetId;
        const target = docId ? docs.find((d) => d.id === docId) : undefined;
        if (!target) {
          return { status: 'not_found', domain: 'documents', action: 'update_meta', autonomyLevel, message: 'Documento não encontrado para atualização.' };
        }
        const patch: Partial<PropertyDocument> = {};
        if (strOpt(payload.name, 200)) patch.name = strOpt(payload.name, 200);
        if (payload.notes !== undefined) patch.notes = strOpt(payload.notes, 1000);
        if (payload.category !== undefined) patch.category = strOpt(payload.category, 60) as PropertyDocument['category'];
        const diff = pickDiff(target as unknown as Record<string, unknown>, patch as Record<string, unknown>);
        if (diff.changedFields.length === 0) {
          return { status: 'invalid', domain: 'documents', action: 'update_meta', autonomyLevel, message: 'Nenhuma alteração de metadado informada.' };
        }
        await deps.updatePropertyDocumentMeta(request.orgId, target.propertyId, target.id, patch);
        return await finalizeMutation({
          entityType: 'property_document',
          entityId: target.id,
          entityLabel: patch.name ?? target.name,
          auditAction: 'agent_update',
          description: `Metadados do documento "${target.name}" atualizados.`,
          changedFields: diff.changedFields,
          before: diff.before,
          after: diff.after,
          data: { ...target, ...patch },
        });
      }

      if (request.action === 'replace_official') {
        if (!request.confirmed) {
          return {
            status: 'needs_confirmation',
            domain: 'documents',
            action: 'replace_official',
            autonomyLevel: 3,
            entityId: request.targetId,
            message: 'Substituir um documento oficial requer confirmação explícita para preservar a cadeia de custódia.',
            confirmationSummary: 'Substituição de arquivo/classificação de documento oficial.',
          };
        }
        return {
          status: 'invalid',
          domain: 'documents',
          action: 'replace_official',
          autonomyLevel: 3,
          message: 'Use o seletor de anexo no dossiê do imóvel para enviar o novo arquivo com registro de integridade SHA-256.',
        };
      }
    }

    // ======================== TRACKING ========================
    if (request.domain === 'tracking') {
      const [clients, properties, jobs] = await Promise.all([
        deps.listClients(request.orgId),
        deps.listProperties(request.orgId),
        deps.listJobs(request.orgId),
      ]);
      const docs = await deps.listAllOrgDocuments(request.orgId, properties);
      const pendingItems: string[] = [];
      if (clients.length === 0) pendingItems.push('Cadastrar pelo menos um cliente/contratante');
      if (properties.length === 0) pendingItems.push('Cadastrar pelo menos um imóvel');
      if (jobs.length === 0) pendingItems.push('Criar a primeira avaliação ou vistoria');
      const propsWithoutDocs = properties.filter((p) => !docs.some((d) => d.propertyId === p.id));
      if (propsWithoutDocs.length > 0) {
        pendingItems.push(`${propsWithoutDocs.length} imóvel(is) sem documentos anexados`);
      }
      const draftJobs = jobs.filter(
        (j) =>
          j.status === 'planejamento' ||
          j.status === 'campo' ||
          j.status === 'analise' ||
          j.status === 'revisao',
      );
      const nextStep =
        pendingItems[0] ??
        (draftJobs.length > 0
          ? `Avançar o trabalho "${draftJobs[0].title}"`
          : 'Revisar os laudos e iniciar nova operação quando necessário.');

      const message =
        request.action === 'pendings'
          ? pendingItems.length === 0
            ? 'Nenhuma pendência estrutural encontrada no momento.'
            : `Pendências identificadas (${pendingItems.length}): ${pendingItems.join('; ')}.`
          : request.action === 'next_steps'
            ? `Próximo passo recomendado: ${nextStep}.`
            : `Resumo atual: ${clients.length} cliente(s), ${properties.length} imóvel(is), ${jobs.length} trabalho(s) e ${docs.length} documento(s). ${pendingItems.length > 0 ? `Pendências: ${pendingItems.join('; ')}.` : 'Estrutura principal completa.'}`;

      return {
        status: 'executed',
        domain: 'tracking',
        action: request.action,
        autonomyLevel: 1,
        message,
        data: {
          counts: {
            clients: clients.length,
            properties: properties.length,
            jobs: jobs.length,
            documents: docs.length,
            activeJobs: draftJobs.length,
          },
          pendingItems,
          nextStep,
        },
      };
    }

    return {
      status: 'invalid',
      domain: request.domain,
      action: request.action,
      autonomyLevel,
      message: `Operação "${request.domain}.${request.action}" não suportada.`,
    };
  } catch (err) {
    return {
      status: 'error',
      domain: request.domain,
      action: request.action,
      autonomyLevel,
      message: err instanceof Error ? err.message : 'Erro ao executar a operação solicitada.',
    };
  }
}
