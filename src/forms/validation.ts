import { getFormDefinition } from './registry';
import type { FormId } from './types';

export interface FormValidationIssue {
  field: string;
  message: string;
}

export function validateFormValues(
  formId: FormId,
  values: Record<string, unknown>,
): FormValidationIssue[] {
  const definition = getFormDefinition(formId);
  const issues: FormValidationIssue[] = [];

  for (const field of definition.fields) {
    const raw = values[field.name];
    const value = typeof raw === 'string' ? raw.trim() : raw;
    const empty = value === undefined || value === null || value === '';

    if (field.required && empty) {
      issues.push({ field: field.name, message: `Informe ${field.label.toLowerCase()}.` });
      continue;
    }
    if (empty) continue;

    if (field.kind === 'email' && typeof value === 'string' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
      issues.push({ field: field.name, message: 'Informe um endereço de e-mail válido.' });
    }
    if (field.name === 'state' && typeof value === 'string' && !/^[A-Za-z]{2}$/.test(value)) {
      issues.push({ field: field.name, message: 'A UF deve conter exatamente duas letras.' });
    }
    if (field.kind === 'number' && (typeof value !== 'number' || !Number.isFinite(value)) && typeof value !== 'string') {
      issues.push({ field: field.name, message: `${field.label} deve ser um número válido.` });
    }
    if (field.kind === 'number' && typeof value === 'string' && value !== '' && !Number.isFinite(Number(value.replace(',', '.')))) {
      issues.push({ field: field.name, message: `${field.label} deve ser um número válido.` });
    }
  }

  return issues;
}

export function validateForm(
  formId: FormId,
  values: Record<string, unknown>,
): string | null {
  return validateFormValues(formId, values)[0]?.message ?? null;
}
