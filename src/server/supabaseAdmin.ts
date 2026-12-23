import { createClient, type SupabaseClient } from '@supabase/supabase-js';

export interface SupabaseVerifiedUser {
  uid: string;
  email?: string;
  emailVerified: boolean;
  displayName?: string;
}

export interface SupabaseMemberLookupResult {
  exists: boolean;
  active: boolean;
  role?: string;
  isSuperadmin?: boolean;
  error?: string;
}

function env(key: string): string {
  const value = process.env[key];
  return typeof value === 'string' ? value.trim() : '';
}

export function getSupabaseServerUrl(): string {
  // Never fall back to secrets in VITE_*; URL is public and safe as fallback only for server runtime compatibility.
  return env('SUPABASE_URL');
}

export function getSupabaseAnonServerKey(): string {
  return env('SUPABASE_ANON_KEY') || env('SUPABASE_PUBLISHABLE_KEY');
}

export function getSupabaseServiceRoleKey(): string {
  // Strictly server-side only — NEVER read from VITE_*.
  return env('SUPABASE_SERVICE_ROLE_KEY');
}

/**
 * Public, browser-safe configuration for runtime initialization.
 * This intentionally excludes SUPABASE_SERVICE_ROLE_KEY and every other secret.
 */
export function getSupabasePublicRuntimeConfig(): { url: string; anonKey: string } | null {
  const url = getSupabaseServerUrl();
  const anonKey = getSupabaseAnonServerKey();
  if (!url || !anonKey || !(url.startsWith('https://') || url.startsWith('http://'))) return null;
  return { url, anonKey };
}

export function isSupabaseServerConfigured(): boolean {
  const url = getSupabaseServerUrl();
  const key = getSupabaseAnonServerKey() || getSupabaseServiceRoleKey();
  return Boolean(url && key && /^https?:\/\//i.test(url));
}

export function isSupabaseAdminConfigured(): boolean {
  const url = getSupabaseServerUrl();
  const key = getSupabaseServiceRoleKey();
  return Boolean(url && key && /^https?:\/\//i.test(url));
}

export function getSupabasePublicConfigSummary(): {
  configured: boolean;
  adminConfigured: boolean;
  host?: string;
} {
  const url = getSupabaseServerUrl();
  let host: string | undefined;
  try {
    if (url) host = new URL(url).host;
  } catch {
    host = undefined;
  }
  return {
    configured: isSupabaseServerConfigured(),
    adminConfigured: isSupabaseAdminConfigured(),
    ...(host ? { host } : {}),
  };
}

let cachedAdminClient: SupabaseClient | null = null;
let cachedAdminSignature = '';

/**
 * Returns a server-only Supabase client authenticated with SUPABASE_SERVICE_ROLE_KEY.
 * Use ONLY after validating the caller's JWT and RBAC permissions!
 */
export function getSupabaseAdminClient(): SupabaseClient {
  const url = getSupabaseServerUrl();
  const serviceKey = getSupabaseServiceRoleKey();
  if (!url || !serviceKey) {
    throw new Error(
      'SUPABASE_URL ou SUPABASE_SERVICE_ROLE_KEY não configurada no ambiente do servidor.',
    );
  }
  const signature = `${url}|${serviceKey.slice(0, 8)}:${serviceKey.length}`;
  if (!cachedAdminClient || cachedAdminSignature !== signature) {
    cachedAdminClient = createClient(url, serviceKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    });
    cachedAdminSignature = signature;
  }
  return cachedAdminClient;
}

/**
 * Creates a request-scoped Supabase client acting as the authenticated user (RLS enforced).
 */
export function createSupabaseUserClient(accessToken: string): SupabaseClient {
  const url = getSupabaseServerUrl();
  const anonKey = getSupabaseAnonServerKey();
  if (!url || !anonKey) {
    throw new Error(
      'SUPABASE_URL ou SUPABASE_ANON_KEY não configurada no ambiente do servidor.',
    );
  }
  return createClient(url, anonKey, {
    global: {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    },
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}

/**
 * Verifies a Supabase Auth JWT access token directly against Supabase Auth API.
 */
export async function verifySupabaseAccessToken(
  token: string,
): Promise<SupabaseVerifiedUser> {
  const url = getSupabaseServerUrl();
  const apiKey = getSupabaseAnonServerKey() || getSupabaseServiceRoleKey();
  if (!url || !apiKey) {
    throw new Error('SUPABASE_URL não configurada no ambiente do servidor.');
  }

  const client = createClient(url, apiKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });

  const { data, error } = await client.auth.getUser(token);
  if (error || !data.user) {
    throw new Error(error?.message || 'Token de sessão Supabase inválido ou expirado.');
  }

  const user = data.user;
  const meta = (user.user_metadata ?? {}) as Record<string, unknown>;
  const displayName =
    (typeof meta.display_name === 'string' && meta.display_name.trim()) ||
    (typeof meta.full_name === 'string' && meta.full_name.trim()) ||
    undefined;

  return {
    uid: user.id,
    email: user.email,
    emailVerified: Boolean(user.email_confirmed_at || user.confirmed_at),
    displayName,
  };
}

/**
 * Looks up active organization membership and user profile status.
 * Prefers the user's own RLS-scoped JWT when service_role is absent.
 */
export async function fetchActiveMemberRole(params: {
  orgId: string;
  uid: string;
  accessToken: string;
}): Promise<SupabaseMemberLookupResult> {
  const { orgId, uid, accessToken } = params;
  if (!isSupabaseServerConfigured()) {
    return {
      exists: false,
      active: false,
      error: 'SUPABASE_URL/SUPABASE_ANON_KEY não configurada no servidor.',
    };
  }

  try {
    const client = isSupabaseAdminConfigured()
      ? getSupabaseAdminClient()
      : createSupabaseUserClient(accessToken);

    const [memberRes, profileRes] = await Promise.all([
      client
        .from('organization_members')
        .select('role, status')
        .eq('organization_id', orgId)
        .eq('user_id', uid)
        .maybeSingle(),
      client
        .from('user_profiles')
        .select('status, is_superadmin')
        .eq('id', uid)
        .maybeSingle(),
    ]);

    if (memberRes.error) {
      return { exists: false, active: false, error: memberRes.error.message };
    }
    if (!memberRes.data) {
      return { exists: false, active: false };
    }

    const profileSuspended = profileRes.data?.status === 'suspenso';
    const memberActive = memberRes.data.status === 'ativo' && !profileSuspended;
    return {
      exists: true,
      active: memberActive,
      role: typeof memberRes.data.role === 'string' ? memberRes.data.role : undefined,
      isSuperadmin: Boolean(profileRes.data?.is_superadmin),
    };
  } catch (err) {
    return {
      exists: false,
      active: false,
      error: err instanceof Error ? err.message : 'Erro ao validar associação à organização.',
    };
  }
}
