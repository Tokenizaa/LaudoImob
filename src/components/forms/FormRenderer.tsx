import type { ReactNode } from 'react';
import type { FormFieldDefinition, FormId } from '../../forms/types';
import { getFormDefinition } from '../../forms/registry';

export interface FormRendererProps {
  formId: FormId;
  value: Record<string, unknown>;
  onChange: (next: Record<string, unknown>) => void;
  readOnly?: boolean;
  disabledFields?: readonly string[];
  renderCustomField?: (field: FormFieldDefinition, value: unknown, setValue: (value: unknown) => void ) => ReactNode;
}

const controlClass = 'w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2 text-[15px] text-[var(--text-primary)] focus:border-[var(--focus-ring)] focus:outline-none disabled:opacity-60';

export function FormRenderer({
  formId,
  value,
  onChange,
  readOnly = false,
  disabledFields = [],
  renderCustomField,
}: FormRendererProps) {
  const definition = getFormDefinition(formId);
  const sections = new Map<string, FormFieldDefinition[]>();
  for (const field of definition.fields) {
    const current = sections.get(field.section) ?? [];
    current.push(field);
    sections.set(field.section, current);
  }

  const update = (name: string, nextValue: unknown) => onChange({ ...value, [name]: nextValue });

  return (
    <div className="space-y-6" data-form-id={formId}>
      {Array.from(sections.entries()).map(([section, fields]) => (
        <section key={section} className="space-y-3">
          <div className="grid gap-4 sm:grid-cols-2">
            {fields.map((field) => {
              const current = value[field.name] ?? '';
              const disabled = readOnly || disabledFields.includes(field.name);
              const setValue = (next: unknown) => update(field.name, next);
              const custom = renderCustomField?.(field, current, setValue);
              if (custom !== undefined) return <div key={field.name}>{custom}</div>;

              return (
                <label key={field.name} className={field.kind === 'textarea' ? 'block sm:col-span-2' : 'block'}>
                  <span className="mb-1 block text-[14px] font-medium text-[var(--text-secondary)]">
                    {field.label}{field.required ? ' *' : ''}
                  </span>
                  {field.kind === 'textarea' ? (
                    <textarea
                      value={String(current)}
                      required={field.required}
                      disabled={disabled}
                      onChange={(event) => setValue(event.target.value)}
                      className={controlClass + ' min-h-24 resize-y'}
                    />
                  ) : field.kind === 'select' ? (
                    <select
                      value={String(current)}
                      required={field.required}
                      disabled={disabled}
                      onChange={(event) => setValue(event.target.value)}
                      className={controlClass}
                    >
                      <option value="">Selecione...</option>
                      {(field.options ?? []).map((option) => (
                        <option key={option.value} value={option.value}>{option.label}</option>
                      ))}
                    </select>
                  ) : field.kind === 'checkbox' ? (
                    <input
                      type="checkbox"
                      checked={Boolean(current)}
                      disabled={disabled}
                      onChange={(event) => setValue(event.target.checked)}
                      className="h-4 w-4"
                    />
                  ) : field.kind === 'file' ? (
                    <input
                      type="file"
                      required={field.required}
                      disabled={disabled}
                      onChange={(event) => setValue(event.target.files?.[0] ?? null)}
                      className={controlClass}
                    />
                  ) : field.kind === 'relationship' ? (
                    <input
                      value={String(current)}
                      disabled={disabled}
                      onChange={(event) => setValue(event.target.value)}
                      placeholder="Selecione um registro relacionado"
                      className={controlClass}
                    />
                  ) : (
                    <input
                      type={field.kind === 'email' ? 'email' : field.kind === 'number' ? 'number' : field.kind === 'date' ? 'date' : field.kind === 'phone' ? 'tel' : 'text'}
                      value={String(current)}
                      required={field.required}
                      disabled={disabled}
                      autoComplete={field.autocomplete}
                      onChange={(event) => setValue(field.kind === 'number' ? event.target.value : event.target.value)}
                      className={controlClass}
                    />
                  )}
                  {field.description && <span className="mt-1 block text-xs text-[var(--text-muted)]">{field.description}</span>}
                </label>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}
