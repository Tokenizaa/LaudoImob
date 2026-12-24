/**
 * Shared form-prefill rules.
 *
 * Existing records are the source of truth. Prefill only fills empty inputs by
 * default, so changing a selected relationship never silently overwrites data
 * the user has already entered in the current form.
 */

export interface PrefillOptions {
  overwrite?: boolean;
  fields?: readonly string[];
}

function isEmptyPrefillTarget(value: unknown): boolean {
  return value === undefined || value === null || (typeof value === 'string' && value.trim() === '');
}

export function mergePrefillValues<T extends Record<string, unknown>>(
  current: T,
  source: Partial<T>,
  options: PrefillOptions = {},
): T {
  const allowed = options.fields ? new Set(options.fields) : null;
  const next = { ...current };

  for (const [key, value] of Object.entries(source)) {
    if (value === undefined || value === null) continue;
    if (allowed && !allowed.has(key)) continue;
    if (options.overwrite || isEmptyPrefillTarget(next[key])) {
      next[key as keyof T] = value as T[keyof T];
    }
  }

  return next;
}

/**
 * Builds a safe field projection from an existing record. Only explicitly
 * mapped fields are copied; IDs and tenant ownership are never copied as
 * ordinary form values.
 */
export function projectPrefillFields<TSource extends Record<string, unknown>, TTarget extends Record<string, unknown>>(
  source: TSource,
  fieldMap: Readonly<Record<keyof TTarget & string, keyof TSource & string>>,
): Partial<TTarget> {
  const result: Partial<TTarget> = {};

  for (const [targetKey, sourceKey] of Object.entries(fieldMap)) {
    const value = source[sourceKey as keyof TSource];
    if (value !== undefined && value !== null) {
      result[targetKey as keyof TTarget] = value as TTarget[keyof TTarget];
    }
  }

  return result;
}

/**
 * A relationship can only be used to prefill data when it belongs to the
 * active organization. Callers must fetch the record under RLS and still pass
 * its organizationId for this explicit guard.
 */
export function assertPrefillTenant(
  activeOrganizationId: string,
  sourceOrganizationId: string | undefined,
): void {
  if (!activeOrganizationId || !sourceOrganizationId || activeOrganizationId !== sourceOrganizationId) {
    throw new Error('Não foi possível reaproveitar os dados: o registro não pertence à empresa ativa.');
  }
}
