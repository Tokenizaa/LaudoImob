import { useCallback, useState } from 'react';
import { validateFormValues, type FormValidationIssue } from './validation';
import type { FormId } from './types';

export interface CentralFormState<T extends Record<string, unknown>> {
  values: T;
  issues: FormValidationIssue[];
  setField: <K extends keyof T>(field: K, value: T[K]) => void;
  setValues: (values: T) => void;
  reset: (values: T) => void;
  validate: () => FormValidationIssue[];
}

export function useCentralForm<T extends Record<string, unknown>>(
  formId: FormId,
  initialValues: T,
): CentralFormState<T> {
  const [values, setCurrentValues] = useState<T>(initialValues);
  const [issues, setIssues] = useState<FormValidationIssue[]>([]);

  const setField = useCallback(<K extends keyof T>(field: K, value: T[K]) => {
    setCurrentValues((current) => ({ ...current, [field]: value }));
    setIssues((current) => current.filter((issue) => issue.field !== String(field)));
  }, []);

  const setValues = useCallback((next: T) => {
    setCurrentValues(next);
    setIssues([]);
  }, []);

  const reset = useCallback((next: T) => {
    setCurrentValues(next);
    setIssues([]);
  }, []);

  const validate = useCallback(() => {
    const next = validateFormValues(formId, values);
    setIssues(next);
    return next;
  }, [formId, values]);

  return { values, issues, setField, setValues, reset, validate };
}
