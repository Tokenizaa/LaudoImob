import { describe, expect, it } from 'vitest';
import {
  DESKTOP_SIDEBAR_ITEMS,
  MOBILE_BOTTOM_ITEMS,
  scopeDocumentCenterData,
  scopeRecordsToProperty,
} from '../lib/navigation';
import type { PropertyDocument, PropertyEvidence } from '../types/domain';
import { DOSSIER_TABS } from '../components/PropertyDossierView';

const makeDoc = (id: string, propertyId: string): PropertyDocument =>
  ({
    id,
    orgId: 'org-1',
    propertyId,
    name: `Doc ${id}`,
    category: 'matricula',
    conferenceStatus: 'pendente',
    storageBackend: 'metadata_only',
    includedDate: '2026-01-01',
    createdAt: null,
    updatedAt: null,
  }) as unknown as PropertyDocument;

const makeEvidence = (id: string, propertyId: string): PropertyEvidence =>
  ({
    id,
    orgId: 'org-1',
    propertyId,
    title: `Evidência ${id}`,
    kind: 'fotografia',
    storageBackend: 'metadata_only',
    recordedDate: '2026-01-01',
    createdAt: null,
    updatedAt: null,
  }) as unknown as PropertyEvidence;

describe('Arquitetura de navegação BaseTécnica', () => {
  it('define exatamente as 11 seções obrigatórias do dossiê na ordem esperada', () => {
    expect(DOSSIER_TABS.map((s) => s.label)).toEqual([
      'Visão geral',
      'Identificação',
      'Caracterização',
      'Documentação',
      'Evidências',
      'Pesquisa de mercado',
      'Vistorias',
      'Avaliações',
      'Perícias',
      'Histórico',
    ]);
    expect(DOSSIER_TABS.map((s) => s.key)).not.toContain('gestao_documental');
  });

  it('mantém uma única entrada operacional e remove destinos legados duplicados da sidebar desktop', () => {
    expect(DESKTOP_SIDEBAR_ITEMS.map((i) => i.key)).toEqual([
      'operacao',
      'intelligence',
      'tutorials',
      'configuracoes',
    ]);
    expect(DESKTOP_SIDEBAR_ITEMS.map((i) => i.key)).not.toContain('clients');
    expect(DESKTOP_SIDEBAR_ITEMS.map((i) => i.key)).not.toContain('properties');
    expect(DESKTOP_SIDEBAR_ITEMS.map((i) => i.key)).not.toContain('jobs');
    expect(DESKTOP_SIDEBAR_ITEMS.map((i) => i.key)).not.toContain('documents');
  });

  it('preserva exatamente 5 destinos principais no menu inferior mobile', () => {
    expect(MOBILE_BOTTOM_ITEMS).toHaveLength(5);
    expect(MOBILE_BOTTOM_ITEMS.map((i) => i.shortLabel)).toEqual([
      'Painel',
      'Clientes',
      'Inteligência',
      'Equipe',
      'Ajustes',
    ]);
  });

  it('garante isolamento estrito de documentos e evidências por imóvel no contexto do dossiê', () => {
    const docs = [makeDoc('d1', 'prop-a'), makeDoc('d2', 'prop-b'), makeDoc('d3', 'prop-a')];
    const evidence = [makeEvidence('e1', 'prop-b'), makeEvidence('e2', 'prop-a')];

    const scoped = scopeDocumentCenterData({
      documents: docs,
      evidence,
      lockedPropertyId: 'prop-a',
    });

    expect(scoped.documents.map((d) => d.id)).toEqual(['d1', 'd3']);
    expect(scoped.evidence.map((e) => e.id)).toEqual(['e2']);
    expect(scoped.documents.every((d) => d.propertyId === 'prop-a')).toBe(true);
    expect(scoped.evidence.every((e) => e.propertyId === 'prop-a')).toBe(true);
  });

  it('mantém todos os itens quando nenhum imóvel está travado (modo mobile)', () => {
    const docs = [makeDoc('d1', 'prop-a'), makeDoc('d2', 'prop-b')];
    expect(scopeRecordsToProperty(docs, null)).toHaveLength(2);
    expect(scopeRecordsToProperty(docs, undefined)).toHaveLength(2);
  });
});
