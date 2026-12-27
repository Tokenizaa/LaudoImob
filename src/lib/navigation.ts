import type { PropertyDocument, PropertyEvidence } from '../types/domain.ts';

export type DesktopNavKey =
  | 'dashboard'
  | 'clients'
  | 'documents'
  | 'field'
  | 'jobs'
  | 'intelligence'
  | 'properties'
  | 'team'
  | 'tutorials'
  | 'settings';

export type MobileNavKey =
  | 'dashboard'
  | 'clients'
  | 'documents'
  | 'field'
  | 'jobs'
  | 'intelligence'
  | 'properties'
  | 'team'
  | 'settings';

export type NavKey = DesktopNavKey | MobileNavKey;

export const DESKTOP_SIDEBAR_ITEMS: ReadonlyArray<{ key: DesktopNavKey; label: string }> = [
  { key: 'dashboard', label: 'Visão geral' },
  { key: 'clients', label: 'Operação' },
  { key: 'intelligence', label: 'Central de Inteligência' },
  { key: 'team', label: 'Equipe e acessos' },
  { key: 'tutorials', label: 'Academia' },
  { key: 'settings', label: 'Configurações' },
];

export const MOBILE_BOTTOM_ITEMS: ReadonlyArray<{ key: MobileNavKey; shortLabel: string }> = [
  { key: 'dashboard', shortLabel: 'Painel' },
  { key: 'clients', shortLabel: 'Operação' },
  { key: 'intelligence', shortLabel: 'Inteligência' },
  { key: 'team', shortLabel: 'Equipe' },
  { key: 'settings', shortLabel: 'Ajustes' },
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
