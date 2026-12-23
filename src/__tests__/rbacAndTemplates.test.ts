import { describe, expect, it } from 'vitest';
import { NATIVE_TEMPLATES, getDefaultTemplateForModality } from '../data/nativeTemplates';
import { canAccessOrgResource, hasPermission } from '../lib/rbac';

describe('RBAC, multi-tenant isolation, and native templates', () => {
  it('isolates resources across organizations', () => {
    expect(canAccessOrgResource('org_a', 'org_a')).toBe(true);
    expect(canAccessOrgResource('org_a', 'org_b')).toBe(false);
    expect(canAccessOrgResource(null, 'org_a')).toBe(false);
  });

  it('enforces role boundaries accurately', () => {
    expect(hasPermission('admin', 'members.manage')).toBe(true);
    expect(hasPermission('admin', 'reports.approve_issue')).toBe(true);
    expect(hasPermission('revisor', 'reports.approve_issue')).toBe(true);
    expect(hasPermission('avaliador', 'valuation.execute')).toBe(true);
    expect(hasPermission('avaliador', 'reports.approve_issue')).toBe(false);
    expect(hasPermission('perito', 'inspection.record')).toBe(true);
    expect(hasPermission('colaborador', 'members.manage')).toBe(false);
    expect(hasPermission('colaborador', 'jobs.delete')).toBe(false);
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
