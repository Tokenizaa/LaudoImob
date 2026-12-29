import type { PropertyDocument, PropertyEvidence } from '../types/domain.ts';

export type SidebarKey = 'operacao' | 'configuracoes' | 'admin' | 'intelligence';

export type DesktopNavKey = SidebarKey;

export type MobileNavKey = SidebarKey | 'clients';

export type NavKey = DesktopNavKey | MobileNavKey | 'clients' | 'projects' | 'properties' | 'jobs';

export const DESKTOP_SIDEBAR_ITEMS: ReadonlyArray<{ key: DesktopNavKey; label: string; group?: string }> = [
  { key: 'operacao', label: 'Operação' },
  { key: 'intelligence', label: 'Central de Inteligência' },
  { key: 'configuracoes', label: 'Configurações' },
  { key: 'admin', label: 'Administração', group: 'ADMIN' },
];

export const MOBILE_BOTTOM_ITEMS: ReadonlyArray<{ key: MobileNavKey; shortLabel: string; group?: string }> = [
  { key: 'operacao', shortLabel: 'Operação' },
  { key: 'clients', shortLabel: 'Clientes' },
  { key: 'intelligence', shortLabel: 'IA' },
  { key: 'configuracoes', shortLabel: 'Configurações' },
  { key: 'admin', shortLabel: 'Admin', group: 'ADMIN' },
];

/**
 * Strictly scopes documents or evidence to a single property when a contextual
 * property ID is locked, preventing cross-property mixing in queries or batch exports.
 */
export function scopeRecordsToProperty<T extends { propertyId: string }>(
  records: ReadonlyArray<T>,
  lockedPropertyId?: string | null,
): T[] {
  if (!lockedPropertyId) return [...records];
  return records.filter((item) => item.propertyId === lockedPropertyId);
}

export function scopeDocumentCenterData(input: {
  documents: ReadonlyArray<PropertyDocument>;
  evidence: ReadonlyArray<PropertyEvidence>;
  lockedPropertyId?: string | null;
}): {
  documents: PropertyDocument[];
  evidence: PropertyEvidence[];
} {
  return {
    documents: scopeRecordsToProperty(input.documents, input.lockedPropertyId),
    evidence: scopeRecordsToProperty(input.evidence, input.lockedPropertyId),
  };
}
