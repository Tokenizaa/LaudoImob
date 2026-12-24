import { describe, expect, it } from 'vitest';
import { assertPrefillTenant, mergePrefillValues, projectPrefillFields } from './autoFill';

describe('central form prefill', () => {
  it('fills only empty fields by default', () => {
    expect(mergePrefillValues(
      { name: 'Typed by user', email: '', city: undefined } as Record<string, unknown>,
      { name: 'Registered name', email: 'client@example.com', city: 'Porto Alegre' },
    )).toEqual({ name: 'Typed by user', email: 'client@example.com', city: 'Porto Alegre' });
  });

  it('overwrites only when explicitly requested', () => {
    expect(mergePrefillValues(
      { name: 'Old' },
      { name: 'New' },
      { overwrite: true },
    )).toEqual({ name: 'New' });
  });

  it('projects only explicitly mapped fields', () => {
    expect(projectPrefillFields(
      { id: 'client-1', organizationId: 'org-1', name: 'Client', email: 'a@b.com' },
      { displayName: 'name', contactEmail: 'email' },
    )).toEqual({ displayName: 'Client', contactEmail: 'a@b.com' });
  });

  it('rejects cross-organization prefill', () => {
    expect(() => assertPrefillTenant('org-1', 'org-2')).toThrow(/empresa ativa/);
    expect(() => assertPrefillTenant('org-1', 'org-1')).not.toThrow();
  });
});
