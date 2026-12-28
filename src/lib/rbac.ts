import type { MemberRole } from '../types/domain.ts';

export type PermissionAction =
  | 'org.manage'
  | 'settings.manage'
  | 'members.manage'
  | 'professionals.manage'
  | 'templates.manage'
  | 'clients.read'
  | 'clients.write'
  | 'properties.read'
  | 'properties.write'
  | 'jobs.read'
  | 'jobs.create'
  | 'jobs.write'
  | 'jobs.assign'
  | 'jobs.delete'
  | 'valuation.execute'
  | 'inspection.record'
  | 'documents.read'
  | 'documents.write'
  | 'documents.delete'
  | 'reports.read'
  | 'reports.edit_draft'
  | 'reports.approve_issue'
  | 'reports.rectify'
  | 'exports.create'
  | 'audit.view'
  | 'integrations.manage';

const FULL_ORG_PERMISSIONS: ReadonlyArray<PermissionAction> = [
  'org.manage',
  'settings.manage',
  'members.manage',
  'professionals.manage',
  'templates.manage',
  'clients.read',
  'clients.write',
  'properties.read',
  'properties.write',
  'jobs.read',
  'jobs.create',
  'jobs.write',
  'jobs.assign',
  'jobs.delete',
  'valuation.execute',
  'inspection.record',
  'documents.read',
  'documents.write',
  'documents.delete',
  'reports.read',
  'reports.edit_draft',
  'reports.approve_issue',
  'reports.rectify',
  'exports.create',
  'audit.view',
  'integrations.manage',
];

const ROLE_PERMISSIONS: Record<MemberRole, ReadonlySet<PermissionAction>> = {
  owner: new Set<PermissionAction>(FULL_ORG_PERMISSIONS),
  admin: new Set<PermissionAction>(FULL_ORG_PERMISSIONS),
  gestor: new Set<PermissionAction>([
    'clients.read',
    'clients.write',
    'properties.read',
    'properties.write',
    'jobs.read',
    'jobs.create',
    'jobs.write',
    'jobs.assign',
    'valuation.execute',
    'inspection.record',
    'documents.read',
    'documents.write',
    'reports.read',
    'reports.edit_draft',
    'exports.create',
    'audit.view',
  ]),
  revisor: new Set<PermissionAction>([
    'clients.read',
    'clients.write',
    'properties.read',
    'properties.write',
    'jobs.read',
    'jobs.create',
    'jobs.write',
    'valuation.execute',
    'inspection.record',
    'documents.read',
    'documents.write',
    'reports.read',
    'reports.edit_draft',
    'reports.approve_issue',
    'reports.rectify',
    'exports.create',
    'audit.view',
  ]),
  profissional: new Set<PermissionAction>([
    'clients.read',
    'clients.write',
    'properties.read',
    'properties.write',
    'jobs.read',
    'jobs.create',
    'jobs.write',
    'valuation.execute',
    'inspection.record',
    'documents.read',
    'documents.write',
    'reports.read',
    'reports.edit_draft',
    'exports.create',
  ]),
  avaliador: new Set<PermissionAction>([
    'clients.read',
    'clients.write',
    'properties.read',
    'properties.write',
    'jobs.read',
    'jobs.create',
    'jobs.write',
    'valuation.execute',
    'inspection.record',
    'documents.read',
    'documents.write',
    'reports.read',
    'reports.edit_draft',
    'exports.create',
  ]),
  perito: new Set<PermissionAction>([
    'clients.read',
    'clients.write',
    'properties.read',
    'properties.write',
    'jobs.read',
    'jobs.create',
    'jobs.write',
    'inspection.record',
    'documents.read',
    'documents.write',
    'reports.read',
    'reports.edit_draft',
    'exports.create',
  ]),
  colaborador: new Set<PermissionAction>([
    'clients.read',
    'properties.read',
    'jobs.read',
    'inspection.record',
    'documents.read',
    'reports.read',
  ]),
  consulta: new Set<PermissionAction>([
    'clients.read',
    'properties.read',
    'jobs.read',
    'documents.read',
    'reports.read',
  ]),
};

export const ALL_MEMBER_ROLES: ReadonlyArray<MemberRole> = [
  'owner',
  'admin',
  'gestor',
  'revisor',
  'profissional',
  'avaliador',
  'perito',
  'colaborador',
  'consulta',
];

export function isOrgAdminRole(role: MemberRole | undefined): boolean {
  return role === 'owner' || role === 'admin';
}

export function hasPermission(role: MemberRole | undefined, action: PermissionAction): boolean {
  if (!role) return false;
  return ROLE_PERMISSIONS[role]?.has(action) ?? false;
}

export function canAccessNavigation(role: MemberRole | undefined, key: string): boolean {
  if (!role) return false;
  switch (key) {
    case 'dashboard':
    case 'intelligence':
    case 'tutorials': return true;
    case 'operacao': return hasPermission(role, 'clients.read');
    case 'configuracoes': return hasPermission(role, 'org.manage') || hasPermission(role, 'settings.manage') || hasPermission(role, 'templates.manage');
    case 'admin': return hasPermission(role, 'org.manage');
    case 'properties': return hasPermission(role, 'properties.read');
    case 'clients': return hasPermission(role, 'clients.read');
    case 'jobs': return hasPermission(role, 'jobs.read');
    case 'documents': return hasPermission(role, 'documents.read');
    case 'field': return hasPermission(role, 'inspection.record');
    case 'team':
      return hasPermission(role, 'members.manage') || hasPermission(role, 'audit.view') || hasPermission(role, 'professionals.manage') || hasPermission(role, 'org.manage');
    case 'settings':
      return hasPermission(role, 'org.manage') || hasPermission(role, 'settings.manage') || hasPermission(role, 'templates.manage');
    default: return false;
  }
}

export function canAccessOrgResource(userOrgId: string | null, targetOrgId: string | null): boolean {
  if (!userOrgId || !targetOrgId) return false;
  return userOrgId === targetOrgId;
}

export function getAllowedActions(role: MemberRole): PermissionAction[] {
  return Array.from(ROLE_PERMISSIONS[role] ?? []);
}
