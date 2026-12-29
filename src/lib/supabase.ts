import { createClient, type AuthChangeEvent, type Session, type SupabaseClient, type User } from '@supabase/supabase-js';
import { normalizeEmail } from './authValidation.ts';

/**
 * Normalized authenticated user model used across the React UI.
 * Compatible with Supabase Auth while keeping clean camelCase fields.
 */
export interface AuthUser {
  uid: string;
  email: string | null;
  displayName: string | null;
  emailVerified: boolean;
  email_confirmed_at: string | null;
  photoURL: string | null;
  providerData: Array<{ providerId: string; email?: string | null }>;
  app_metadata?: { provider?: string; providers?: string[] };
  identities?: Array<{ provider?: string }>;
  raw: User;
}

export type GoogleSignInResult = { requiresStandalone: boolean; user?: AuthUser };

export type EmailVerificationResult =
  | { status: 'sent'; email: string }
  | { status: 'already-verified'; email: string }
  | { status: 'error'; message: string };

export interface EmailSignUpInput {
  fullName: string;
  email: string;
  password: string;
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface SupabaseErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  userId?: string | null;
}

// The browser receives public Supabase settings from /api/config at runtime.
// No VITE_* values or server secrets are read or embedded in the frontend bundle.
let supabaseUrl = '';
let supabaseAnonKey = '';
let cachedClient: SupabaseClient | null = null;
let configPromise: Promise<boolean> | null = null;

export let supabase: SupabaseClient | null = null;

export function isSupabaseConfigured(): boolean {
  return Boolean(supabaseUrl && supabaseAnonKey && (supabaseUrl.startsWith('https://') || supabaseUrl.startsWith('http://')));
}

export async function initializeSupabaseConfig(): Promise<boolean> {
  if (isSupabaseConfigured()) return true;
  if (configPromise) return configPromise;

  configPromise = (async () => {
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 10000);
    try {
      const response = await fetch('/api/config', {
        method: 'GET',
        headers: { Accept: 'application/json' },
        cache: 'no-store',
        signal: controller.signal,
      });
      if (!response.ok) {
        throw new Error(`Configuração pública indisponível (HTTP ${response.status}).`);
      }
      const payload = await response.json() as {
        supabase?: { url?: unknown; anonKey?: unknown };
      };
      const url = typeof payload.supabase?.url === 'string' ? payload.supabase.url.trim() : '';
      const key = typeof payload.supabase?.anonKey === 'string' ? payload.supabase.anonKey.trim() : '';
      if (!url || !key || !(url.startsWith('https://') || url.startsWith('http://'))) {
        throw new Error('A API não retornou uma configuração Supabase pública válida.');
      }

      supabaseUrl = url;
      supabaseAnonKey = key;
      cachedClient = createClient(supabaseUrl, supabaseAnonKey, {
        auth: {
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: true,
          flowType: 'pkce',
        },
      });
      supabase = cachedClient;
      return true;
    } catch (error) {
      // Do not log configuration values or credentials.
      console.error('Falha ao inicializar a configuração do Supabase:', error instanceof Error ? error.message : 'erro desconhecido');
      return false;
    } finally {
      window.clearTimeout(timeoutId);
      configPromise = null;
    }
  })();

  return configPromise;
}
let lastAuthUser: AuthUser | null = null;
let lastSession: Session | null = null;

export function getSupabaseClient(): SupabaseClient {
  if (!isSupabaseConfigured() || !cachedClient) {
    throw new Error(
      'A configuração do Supabase ainda não foi carregada. Verifique a disponibilidade de /api/config e as variáveis SUPABASE_URL e SUPABASE_ANON_KEY na Vercel.',
    );
  }
  return cachedClient;
}

export function toAuthUser(user: User | null | undefined): AuthUser | null {
  if (!user) return null;
  const meta = (user.user_metadata ?? {}) as Record<string, unknown>;
  const displayName =
    (typeof meta.display_name === 'string' && meta.display_name.trim()) ||
    (typeof meta.full_name === 'string' && meta.full_name.trim()) ||
    (typeof meta.name === 'string' && meta.name.trim()) ||
    (user.email ? user.email.split('@')[0] : null);
  const photoURL =
    (typeof meta.avatar_url === 'string' && meta.avatar_url) ||
    (typeof meta.picture === 'string' && meta.picture) ||
    null;

  const providerSet = new Set<string>();
  if (typeof user.app_metadata?.provider === 'string') {
    providerSet.add(user.app_metadata.provider);
  }
  if (Array.isArray(user.app_metadata?.providers)) {
    for (const p of user.app_metadata.providers) {
      if (typeof p === 'string' && p) providerSet.add(p);
    }
  }
  if (Array.isArray(user.identities)) {
    for (const i of user.identities) {
      if (typeof i?.provider === 'string' && i.provider) providerSet.add(i.provider);
    }
  }
  if (providerSet.size === 0) providerSet.add('email');

  const providerData = Array.from(providerSet).map((p) => ({
    providerId: p === 'email' ? 'password' : p === 'google' ? 'google.com' : p,
    email: user.email ?? null,
  }));

  const emailConfirmed = Boolean(user.email_confirmed_at || user.confirmed_at);

  return {
    uid: user.id,
    email: user.email ?? null,
    displayName,
    emailVerified: emailConfirmed,
    email_confirmed_at: user.email_confirmed_at ?? user.confirmed_at ?? null,
    photoURL,
    providerData,
    app_metadata: user.app_metadata as { provider?: string; providers?: string[] } | undefined,
    identities: user.identities?.map((i) => ({ provider: i.provider })),
    raw: user,
  };
}

function getRedirectUrl(path = ''): string {
  if (typeof window === 'undefined') return path;
  return `${window.location.origin}${path}`;
}

export function getCurrentAuthUserSync(): AuthUser | null {
  return lastAuthUser;
}

export async function getAccessToken(): Promise<string | null> {
  if (!isSupabaseConfigured()) return null;
  try {
    const client = getSupabaseClient();
    const { data, error } = await client.auth.getSession();
    if (error) return lastSession?.access_token ?? null;
    lastSession = data.session;
    lastAuthUser = toAuthUser(data.session?.user);
    return data.session?.access_token ?? null;
  } catch {
    return null;
  }
}

export function onAuthChange(
  callback: (user: AuthUser | null, event: AuthChangeEvent | 'INITIAL_SESSION') => void,
): () => void {
  if (!isSupabaseConfigured()) {
    callback(null, 'INITIAL_SESSION');
    return () => {};
  }
  const client = getSupabaseClient();
  let active = true;

  client.auth
    .getSession()
    .then(({ data }) => {
      if (!active) return;
      lastSession = data.session;
      lastAuthUser = toAuthUser(data.session?.user);
      callback(lastAuthUser, 'INITIAL_SESSION');
    })
    .catch(() => {
      if (!active) return;
      lastSession = null;
      lastAuthUser = null;
      callback(null, 'INITIAL_SESSION');
    });

  const { data: subscription } = client.auth.onAuthStateChange((event, session) => {
    lastSession = session;
    lastAuthUser = toAuthUser(session?.user);
    if (active) callback(lastAuthUser, event);
  });

  return () => {
    active = false;
    subscription.subscription.unsubscribe();
  };
}

export async function signInWithGoogle(): Promise<GoogleSignInResult> {
  const client = getSupabaseClient();
  const { error } = await client.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo: getRedirectUrl('/app'),
      queryParams: { prompt: 'select_account' },
    },
  });
  if (error) throw error;
  return { requiresStandalone: true };
}

export async function signUpWithEmail({
  fullName,
  email,
  password,
}: EmailSignUpInput): Promise<{ user: AuthUser | null; verificationEmailSent: boolean; sessionActive: boolean }> {
  const client = getSupabaseClient();
  const cleanEmail = normalizeEmail(email);
  const cleanName = fullName.trim().slice(0, 120);

  const { data, error } = await client.auth.signUp({
    email: cleanEmail,
    password,
    options: {
      data: { display_name: cleanName, full_name: cleanName },
      emailRedirectTo: getRedirectUrl('/app'),
    },
  });
  if (error) throw error;

  lastSession = data.session;
  lastAuthUser = toAuthUser(data.user);
  const sessionActive = Boolean(data.session);
  const verificationEmailSent = Boolean(data.user && !data.user.email_confirmed_at);

  return {
    user: lastAuthUser,
    verificationEmailSent,
    sessionActive,
  };
}

export async function signInWithEmail(email: string, password: string): Promise<AuthUser> {
  const client = getSupabaseClient();
  const { data, error } = await client.auth.signInWithPassword({
    email: normalizeEmail(email),
    password,
  });
  if (error) throw error;
  lastSession = data.session;
  const user = toAuthUser(data.user);
  if (!user) throw new Error('Não foi possível obter os dados do usuário autenticado.');
  lastAuthUser = user;
  return user;
}

export async function sendPasswordReset(email: string): Promise<void> {
  const client = getSupabaseClient();
  const { error } = await client.auth.resetPasswordForEmail(normalizeEmail(email), {
    redirectTo: getRedirectUrl('/app?auth_mode=reset_confirm'),
  });
  if (error) throw error;
}

export async function updateUserPassword(newPassword: string): Promise<void> {
  const client = getSupabaseClient();
  const { error } = await client.auth.updateUser({ password: newPassword });
  if (error) throw error;
}

export async function resendVerificationEmail(user?: AuthUser | null): Promise<EmailVerificationResult> {
  const email = user?.email ?? lastAuthUser?.email;
  if (!email) {
    return { status: 'error', message: 'Nenhum usuário autenticado.' };
  }
  if (user?.emailVerified || lastAuthUser?.emailVerified) {
    return { status: 'already-verified', email };
  }
  try {
    const client = getSupabaseClient();
    const { error } = await client.auth.resend({
      type: 'signup',
      email: normalizeEmail(email),
      options: { emailRedirectTo: getRedirectUrl('/app') },
    });
    if (error) throw error;
    return { status: 'sent', email };
  } catch {
    return {
      status: 'error',
      message: 'Não foi possível reenviar o e-mail de confirmação. Tente novamente em instantes.',
    };
  }
}

export async function resendVerificationEmailForUser(user?: AuthUser | null): Promise<void> {
  const result = await resendVerificationEmail(user);
  if (result.status === 'error') {
    throw new Error(result.message);
  }
}

export async function refreshCurrentUser(): Promise<AuthUser | null> {
  if (!isSupabaseConfigured()) return null;
  const client = getSupabaseClient();
  try {
    await client.auth.refreshSession();
  } catch {
    // Continue to fetch latest user state from server
  }
  const { data, error } = await client.auth.getUser();
  if (error) return null;
  lastAuthUser = toAuthUser(data.user);
  return lastAuthUser;
}

export const refreshVerifiedUser = refreshCurrentUser;

export async function logOutUser(): Promise<void> {
  lastAuthUser = null;
  lastSession = null;
  if (!isSupabaseConfigured()) return;
  const client = getSupabaseClient();
  const { error } = await client.auth.signOut();
  if (error) throw error;
}

export function handleSupabaseError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): never {
  const message =
    error instanceof Error
      ? error.message
      : typeof error === 'object' && error !== null && 'message' in error
        ? String((error as { message: unknown }).message)
        : String(error);
  const errInfo: SupabaseErrorInfo = {
    error: message,
    operationType,
    path,
    userId: lastAuthUser?.uid ?? null,
  };
  console.error('Supabase Error:', JSON.stringify(errInfo));
  throw new Error(message || 'Falha ao acessar o banco de dados Supabase.');
}

export async function testSupabaseConnection(): Promise<boolean> {
  if (!isSupabaseConfigured()) return false;
  try {
    const client = getSupabaseClient();
    const { error } = await client.from('agent_departments').select('id').limit(1);
    if (!error) return true;
    // RLS/permission error still proves connectivity to Supabase PostgREST
    const code = (error as { code?: string }).code ?? '';
    if (code === '42501' || code === 'PGRST301') return true;
    return false;
  } catch {
    return false;
  }
}
