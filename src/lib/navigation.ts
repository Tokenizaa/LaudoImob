import type { PropertyDocument, PropertyEvidence } from '../types/domain.ts';

export type DesktopNavKey = 'operacao' | 'configuracoes';

export type SidebarKey = DesktopNavKey;

export type MobileNavKey = 'operacao' | 'configuracoes';

export type NavKey = DesktopNavKey | MobileNavKey | 'clients' | 'projects' | 'properties' | 'jobs';

// A navegação principal segue a hierarquia Cliente → Projeto → Imóvel → Trabalho Técnico.
// Documentos e trabalhos técnicos permanecem acessíveis dentro do contexto operacional,
// sem ocupar destinos independentes no menu lateral.
export const DESKTOP_SIDEBAR_ITEMS: ReadonlyArray<{ key: DesktopNavKey; label: string }> = [
  { key: 'operacao', label: 'Operação' },
  { key: 'configuracoes', label: 'Configurações' },
];

export const MOBILE_BOTTOM_ITEMS: ReadonlyArray<{ key: MobileNavKey; shortLabel: string }> = [
  { key: 'operacao', shortLabel: 'Operação' },
  { key: 'configuracoes', shortLabel: 'Configurações' },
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
