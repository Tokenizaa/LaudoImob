import type { NextFunction, Request, Response } from 'express';
import type { MemberRole } from '../types/domain.ts';
import {
  fetchActiveMemberRole,
  getSupabasePublicConfigSummary,
  verifySupabaseAccessToken,
} from './supabaseAdmin.ts';

const VALID_ROLES: ReadonlySet<string> = new Set<MemberRole>([
  'owner',
  'admin',
  'gestor',
  'revisor',
  'profissional',
  'avaliador',
  'perito',
  'colaborador',
  'consulta',
]);

const VALID_ID_REGEX = /^[a-zA-Z0-9_-]{1,128}$/;

export interface SupabaseServerConfigSummary {
  configured: boolean;
  adminConfigured: boolean;
  host?: string;
}

export interface VerifiedCaller {
  uid: string;
  email: string;
  emailVerified: boolean;
  idToken: string;
}

export type MemberLookupResult =
  | { ok: true; role: MemberRole }
  | { ok: false; status: number; error: string };

export interface AiAuthContext {
  uid: string;
  email: string;
  orgId: string;
  role: MemberRole;
}

export interface RateLimitResult {
  allowed: boolean;
  retryAfterSeconds: number;
}

export interface SlidingWindowRateLimiter {
  check(key: string, now?: number): RateLimitResult;
}

export function getSupabaseServerConfigSummary(): SupabaseServerConfigSummary {
  return getSupabasePublicConfigSummary();
}

export function isValidEntityId(value: unknown): value is string {
  return typeof value === 'string' && VALID_ID_REGEX.test(value);
}

export function extractBearerToken(authorizationHeader: string | undefined): string | null {
  if (!authorizationHeader || typeof authorizationHeader !== 'string') return null;
  const match = /^Bearer\s+(.+)$/i.exec(authorizationHeader.trim());
  if (!match) return null;
  const token = match[1].trim();
  return token.length > 0 && token.length <= 8192 ? token : null;
}

/**
 * Verifies a Supabase Auth access token (JWT) against the configured Supabase Auth server.
 */
export async function defaultVerifySupabaseToken(accessToken: string): Promise<VerifiedCaller> {
  const verified = await verifySupabaseAccessToken(accessToken);
  return {
    uid: verified.uid,
    email: verified.email ?? '',
    emailVerified: verified.emailVerified,
    idToken: accessToken,
  };
}

/**
 * Validates active organization membership and profile status in PostgreSQL (Supabase).
 * Uses service_role when available or the caller's own RLS-scoped JWT otherwise.
 */
export async function defaultFetchActiveMemberRole(params: {
  orgId: string;
  uid: string;
  idToken: string;
}): Promise<MemberLookupResult> {
  const result = await fetchActiveMemberRole({
    orgId: params.orgId,
    uid: params.uid,
    accessToken: params.idToken,
  });

  if (result.error) {
    return {
      ok: false,
      status: 502,
      error: 'Não foi possível validar o vínculo com a organização no momento.',
    };
  }

  if (!result.exists) {
    return {
      ok: false,
      status: 403,
      error: 'Acesso negado: usuário sem vínculo ativo com esta organização.',
    };
  }

  if (!result.active) {
    return {
      ok: false,
      status: 403,
      error: 'Acesso negado: vínculo do usuário com a organização está suspenso ou inativo.',
    };
  }

  if (!result.role || !VALID_ROLES.has(result.role)) {
    return {
      ok: false,
      status: 403,
      error: 'Acesso negado: papel do usuário não autorizado.',
    };
  }

  return { ok: true, role: result.role as MemberRole };
}

export function createSlidingWindowRateLimiter(options: {
  maxRequests: number;
  windowMs: number;
}): SlidingWindowRateLimiter {
  const hits = new Map<string, number[]>();
  let lastCleanup = 0;

  return {
    check(key: string, now = Date.now()): RateLimitResult {
      const windowStart = now - options.windowMs;

      // Bound memory growth for long-running servers
      if (now - lastCleanup > options.windowMs) {
        for (const [entryKey, timestamps] of hits.entries()) {
          const active = timestamps.filter((ts) => ts > windowStart);
          if (active.length === 0) {
            hits.delete(entryKey);
          } else {
            hits.set(entryKey, active);
          }
        }
        lastCleanup = now;
      }

      const existing = hits.get(key) ?? [];
      const recent = existing.filter((ts) => ts > windowStart);

      if (recent.length >= options.maxRequests) {
        const oldestInWindow = recent[0] ?? now;
        const retryAfterMs = Math.max(1000, oldestInWindow + options.windowMs - now);
        hits.set(key, recent);
        return {
          allowed: false,
          retryAfterSeconds: Math.ceil(retryAfterMs / 1000),
        };
      }

      recent.push(now);
      hits.set(key, recent);
      return { allowed: true, retryAfterSeconds: 0 };
    },
  };
}

export function createAiAuthMiddleware(options: {
  allowedRoles: ReadonlyArray<MemberRole>;
  limiter: SlidingWindowRateLimiter;
  verifyToken?: (idToken: string) => Promise<VerifiedCaller>;
  lookupMember?: (params: {
    orgId: string;
    uid: string;
    idToken: string;
  }) => Promise<MemberLookupResult>;
  requireVerifiedEmail?: boolean;
}) {
  const verifyToken = options.verifyToken ?? defaultVerifySupabaseToken;
  const lookupMember = options.lookupMember ?? defaultFetchActiveMemberRole;
  const allowedRoleSet = new Set<MemberRole>(options.allowedRoles);
  const requireVerifiedEmail = options.requireVerifiedEmail ?? true;

  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const token = extractBearerToken(req.headers.authorization);
    if (!token) {
      res.status(401).json({ error: 'Autenticação obrigatória. Faça login para usar este recurso.' });
      return;
    }

    let caller: VerifiedCaller;
    try {
      caller = await verifyToken(token);
    } catch {
      res.status(401).json({ error: 'Token de autenticação inválido ou expirado.' });
      return;
    }

    if (requireVerifiedEmail && !caller.emailVerified) {
      res.status(403).json({ error: 'E-mail não verificado. Confirme sua conta antes de continuar.' });
      return;
    }

    const rateKey = caller.uid || req.ip || 'anonymous';
    const rate = options.limiter.check(rateKey);
    if (!rate.allowed) {
      res.setHeader('Retry-After', String(rate.retryAfterSeconds));
      res.status(429).json({
        error: `Limite de requisições excedido. Tente novamente em ${rate.retryAfterSeconds}s.`,
      });
      return;
    }

    const body = req.body as Record<string, unknown> | undefined;
    const rawOrgId = body && typeof body === 'object' ? body.orgId : undefined;
    const headerOrgId = req.headers['x-org-id'];
    const queryOrgId =
      req.query && typeof req.query === 'object' ? req.query.orgId : undefined;
    const candidateOrgId =
      rawOrgId ??
      (typeof headerOrgId === 'string' ? headerOrgId : undefined) ??
      (typeof queryOrgId === 'string' ? queryOrgId : undefined);

    if (!isValidEntityId(candidateOrgId)) {
      res.status(400).json({ error: 'Organização ativa inválida ou não informada.' });
      return;
    }

    const membership = await lookupMember({
      orgId: candidateOrgId,
      uid: caller.uid,
      idToken: caller.idToken,
    });

    if (!membership.ok) {
      res.status(membership.status).json({ error: membership.error });
      return;
    }

    if (!allowedRoleSet.has(membership.role)) {
      res.status(403).json({
        error: 'Seu papel na organização não possui permissão para executar esta operação de IA.',
      });
      return;
    }

    const authContext: AiAuthContext = {
      uid: caller.uid,
      email: caller.email,
      orgId: candidateOrgId,
      role: membership.role,
    };
    res.locals.aiAuth = authContext;
    next();
  };
}

export interface VerifiedUserAuthContext {
  uid: string;
  email: string;
  orgId?: string;
  role?: MemberRole;
  mode: 'pre_org' | 'org_verified';
}

/**
 * Authenticates a Supabase Auth user via access token JWT.
 * - When no orgId is provided: enters strict `pre_org` mode (no org data access allowed).
 * - When orgId is provided: validates active membership in PostgreSQL.
 */
export function createSupabaseUserAuthMiddleware(options: {
  limiter: SlidingWindowRateLimiter;
  verifyToken?: (idToken: string) => Promise<VerifiedCaller>;
  lookupMember?: (params: {
    orgId: string;
    uid: string;
    idToken: string;
  }) => Promise<MemberLookupResult>;
}) {
  const verifyToken = options.verifyToken ?? defaultVerifySupabaseToken;
  const lookupMember = options.lookupMember ?? defaultFetchActiveMemberRole;

  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const token = extractBearerToken(req.headers.authorization);
    if (!token) {
      res.status(401).json({ error: 'Autenticação obrigatória. Faça login para usar o assistente.' });
      return;
    }

    let caller: VerifiedCaller;
    try {
      caller = await verifyToken(token);
    } catch {
      res.status(401).json({ error: 'Sessão inválida ou expirada. Faça login novamente.' });
      return;
    }

    const rateKey = caller.uid || req.ip || 'anonymous';
    const rate = options.limiter.check(rateKey);
    if (!rate.allowed) {
      res.setHeader('Retry-After', String(rate.retryAfterSeconds));
      res.status(429).json({
        error: `Limite de requisições excedido. Tente novamente em ${rate.retryAfterSeconds}s.`,
      });
      return;
    }

    const body = req.body as Record<string, unknown> | undefined;
    const rawOrgId = body && typeof body === 'object' ? body.orgId : undefined;

    if (rawOrgId === undefined || rawOrgId === null || rawOrgId === '') {
      const ctx: VerifiedUserAuthContext = {
        uid: caller.uid,
        email: caller.email,
        mode: 'pre_org',
      };
      res.locals.verifiedUser = ctx;
      next();
      return;
    }

    if (!isValidEntityId(rawOrgId)) {
      res.status(400).json({ error: 'Identificador de organização inválido.' });
      return;
    }

    const membership = await lookupMember({
      orgId: rawOrgId,
      uid: caller.uid,
      idToken: caller.idToken,
    });

    if (!membership.ok) {
      res.status(membership.status).json({ error: membership.error });
      return;
    }

    const ctx: VerifiedUserAuthContext = {
      uid: caller.uid,
      email: caller.email,
      orgId: rawOrgId,
      role: membership.role,
      mode: 'org_verified',
    };
    res.locals.verifiedUser = ctx;
    next();
  };
}

export function safeParseJsonObject(raw: string): Record<string, unknown> | null {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
    return null;
  } catch {
    return null;
  }
}
