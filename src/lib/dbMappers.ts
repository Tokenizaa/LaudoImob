/**
 * Explicit snake_case <-> camelCase row mappers for Supabase PostgreSQL tables.
 * Avoids dumping domain records into generic JSONB blobs while keeping React types clean.
 */

export function camelToSnakeKey(key: string): string {
  return key.replace(/([A-Z])/g, '_$1').toLowerCase();
}

export function snakeToCamelKey(key: string): string {
  return key.replace(/_([a-z0-9])/g, (_, ch: string) => ch.toUpperCase());
}

/**
 * Shallowly converts object keys from snake_case (Postgres) to camelCase (TypeScript).
 * Preserves nested JSONB fields (like `criteria`, `counts`, `sections`, `parameters`, `results`, `input`, `output`).
 */
export function rowToCamel<T>(row: Record<string, unknown>): T {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(row)) {
    if (v === null) continue;
    out[snakeToCamelKey(k)] = v;
  }
  return out as T;
}

/**
 * Shallowly converts object keys from camelCase (TypeScript) to snake_case (Postgres),
 * dropping `undefined` values and coercing empty date strings (`""`) to `null`.
 */
export function camelToRow(
  obj: Record<string, unknown>,
  options?: { dateKeys?: ReadonlySet<string>; dropKeys?: ReadonlySet<string> },
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined) continue;
    if (options?.dropKeys?.has(k)) continue;
    const snake = camelToSnakeKey(k);
    if (options?.dateKeys?.has(snake) && v === '') {
      out[snake] = null;
      continue;
    }
    out[snake] = v;
  }
  return out;
}

export function timestampToMillis(value: unknown): number {
  if (!value) return 0;
  if (typeof value === 'string') {
    const parsed = Date.parse(value);
    return Number.isFinite(parsed) ? parsed : 0;
  }
  if (typeof value === 'number') return value;
  if (typeof value === 'object' && value !== null && 'seconds' in value) {
    const sec = (value as { seconds?: unknown }).seconds;
    return typeof sec === 'number' ? sec * 1000 : 0;
  }
  return 0;
}

export function numberOrUndefined(val: unknown): number | undefined {
  if (val === null || val === undefined || val === '') return undefined;
  const n = typeof val === 'number' ? val : Number(val);
  return Number.isFinite(n) ? n : undefined;
}
