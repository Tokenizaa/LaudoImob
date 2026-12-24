import { describe, expect, it } from 'vitest';
import { validateFormValues } from './validation';

describe('central form validation', () => {
  it('requires the canonical client name and validates optional email and state', () => {
    expect(validateFormValues('client', { name: '', type: 'PF' })).toEqual([
      { field: 'name', message: 'Informe nome ou razão social.' },
    ]);
    expect(validateFormValues('client', {
      name: 'Maria Silva',
      type: 'PF',
      email: 'not-an-email',
      state: 'RSX',
    })).toEqual([
      { field: 'email', message: 'Informe um endereço de e-mail válido.' },
      { field: 'state', message: 'A UF deve conter exatamente duas letras.' },
    ]);
  });
});
