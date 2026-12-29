import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { NATIVE_TEMPLATES, getDefaultTemplateForModality } from '../data/nativeTemplates';
import { canAccessNavigation, canAccessOrgResource, hasPermission } from '../lib/rbac';
import { evaluateMemberChange } from '../lib/governance';

describe('RBAC, multi-tenant isolation, and native templates', () => {
  it('isolates resources across organizations', () => {
    expect(canAccessOrgResource('org_a', 'org_a')).toBe(true);
    expect(canAccessOrgResource('org_a', 'org_b')).toBe(false);
    expect(canAccessOrgResource(null, 'org_a')).toBe(false);
  });

  it('enforces role boundaries accurately', () => {
    expect(hasPermission('owner', 'members.manage')).toBe(true);
    expect(hasPermission('owner', 'reports.approve_issue')).toBe(true);
    expect(hasPermission('admin', 'members.manage')).toBe(true);
    expect(hasPermission('admin', 'reports.approve_issue')).toBe(true);
    expect(hasPermission('revisor', 'reports.approve_issue')).toBe(true);
    expect(hasPermission('avaliador', 'valuation.execute')).toBe(true);
    expect(hasPermission('avaliador', 'reports.approve_issue')).toBe(false);
    expect(hasPermission('perito', 'inspection.record')).toBe(true);
    expect(hasPermission('colaborador', 'members.manage')).toBe(false);
    expect(hasPermission('colaborador', 'jobs.delete')).toBe(false);
  });

  it('aligns navigation with each role permission set', () => {
    expect(canAccessNavigation('owner', 'settings')).toBe(true);
    expect(canAccessNavigation('admin', 'team')).toBe(true);
    expect(canAccessNavigation('gestor', 'team')).toBe(true);
    expect(canAccessNavigation('revisor', 'team')).toBe(true);
    expect(canAccessNavigation('colaborador', 'field')).toBe(true);
    expect(canAccessNavigation('consulta', 'field')).toBe(false);
    expect(canAccessNavigation('consulta', 'team')).toBe(false);
    expect(canAccessNavigation('consulta', 'settings')).toBe(false);
    expect(canAccessNavigation('colaborador', 'settings')).toBe(false);
  });
  it('keeps the client workspace as the entry point for every project resource', () => {
    for (const role of ['owner', 'admin', 'gestor', 'revisor', 'profissional', 'avaliador', 'perito', 'colaborador', 'consulta'] as const) {
      if (hasPermission(role, 'jobs.read')) {
        expect(canAccessNavigation(role, 'clients')).toBe(true);
        expect(canAccessNavigation(role, 'jobs')).toBe(false);
      }
      if (hasPermission(role, 'documents.read')) expect(canAccessNavigation(role, 'documents')).toBe(false);
    }
  });

  it('requires formal ownership transfer instead of a role dropdown change', () => {
    const members = [
      { uid: 'owner-1', displayName: 'Owner', email: 'owner@example.com', role: 'owner' as const, status: 'ativo' as const },
      { uid: 'admin-1', displayName: 'Admin', email: 'admin@example.com', role: 'admin' as const, status: 'ativo' as const },
    ];
    expect(evaluateMemberChange(members, 'owner-1', 'admin-1', 'owner', 'ativo').allowed).toBe(false);
    expect(evaluateMemberChange(members, 'admin-1', 'owner-1', 'admin', 'ativo').allowed).toBe(false);
  });
  it('binds the urban master template to the downloaded official source and its checksum', () => {
    const urban = NATIVE_TEMPLATES.find((template) => template.code === 'MOD-AV-URB');
    expect(urban?.version).toBe('1.2.0');
    expect(urban?.sourceInstitution).toContain('SEPLAG');
    expect(urban?.sourceReference).toContain('modelo_de_laudo_completo.docx');
    expect(urban?.sourceSha256).toMatch(/^[a-f0-9]{64}$/);
    expect(urban?.sections.some((section) => section.autoSource === 'market_diagnosis')).toBe(true);
    expect(urban?.sections.some((section) => section.title.includes('Justificativa Técnica'))).toBe(true);
  });

  it('persists native templates per organization and keeps immutable template history in the database', () => {
    const dataService = fs.readFileSync(path.resolve(process.cwd(), 'src/lib/dataService.ts'), 'utf8');
    const migration = fs.readFileSync(path.resolve(process.cwd(), 'supabase/migrations/20261227160000_versioned_report_template_history.sql'), 'utf8');
    expect(dataService).toContain('templatesToSync');
    expect(dataService).toContain('saved.version !== template.version');
    expect(dataService).toContain('organization_id: orgId');
    expect(migration).toContain('CREATE TABLE IF NOT EXISTS public.report_template_versions');
    expect(migration).toContain('report_template_version_history');
    expect(migration).toContain('to_jsonb(OLD)');
  });

  it('ships all 6 native templates ready for immediate operation', () => {
    expect(NATIVE_TEMPLATES.length).toBe(6);
    expect(NATIVE_TEMPLATES.every((t) => t.sourceType === 'nativo')).toBe(true);
    expect(NATIVE_TEMPLATES.every((t) => t.sections.length >= 4)).toBe(true);
    expect(getDefaultTemplateForModality('avaliacao_urbana').code).toBe('MOD-AV-URB');
    expect(getDefaultTemplateForModality('avaliacao_rural').code).toBe('MOD-AV-RUR');
    expect(getDefaultTemplateForModality('pericia').code).toBe('MOD-PER-ENG');
    expect(getDefaultTemplateForModality('vistoria_causalidade').code).toBe('MOD-ANA-CAU');
  });
});
