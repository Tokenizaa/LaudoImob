import { describe, expect, it } from 'vitest';
import { listFormDefinitions } from './registry';

describe('central form registry', () => {
  it('registers every canonical form with fields and surfaces', () => {
    const forms = listFormDefinitions();
    expect(forms).toHaveLength(17);
    for (const form of forms) {
      expect(form.fields.length, form.id).toBeGreaterThan(0);
      expect(form.allowedSurfaces.length, form.id).toBeGreaterThan(0);
      expect(new Set(form.fields.map((field) => field.name)).size, form.id).toBe(form.fields.length);
    }
  });

  it('exposes onboarding as a supported surface for every form that can be used there', () => {
    const forms = listFormDefinitions();
    expect(forms.find((form) => form.id === 'client')?.allowedSurfaces).toContain('onboarding');
    expect(forms.find((form) => form.id === 'property')?.allowedSurfaces).toContain('onboarding');
    expect(forms.find((form) => form.id === 'technical_job')?.allowedSurfaces).toContain('onboarding');
  });
});
