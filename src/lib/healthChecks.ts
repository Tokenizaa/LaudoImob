/**
 * Health checks do Laudo Fácil V2.
 *
 * Requisitos de segurança:
 * - Nenhum endpoint expõe credenciais, tokens, chaves ou dados sensíveis.
 * - Erros apresentam códigos internos identificáveis, sem revelar segredos.
 * - Uma integração indisponível não derruba todo o servidor.
 * - Liveness (/api/health) não depende de Supabase nem NVIDIA.
 */

import type { AgentDocumentScope } from '../types/agents.ts';

/** Estado de uma dependência individual. */
export interface DependencyHealth {
  name: string;
  status: 'ok' | 'degraded' | 'unavailable';
  code: string;
  detail?: string;
}

/** Resultado da verificação de integração. */
export interface IntegrationHealth {
  supabase: DependencyHealth;
  nvidia: DependencyHealth;
}

/** Resultado de readiness. */
export interface ReadinessHealth {
  status: 'ok' | 'degraded';
  dependencies: DependencyHealth[];
}

export interface SupabaseConfigSummary {
  configured?: boolean;
  adminConfigured?: boolean;
  host?: string;
}

export type SupabaseConfigFn = () => SupabaseConfigSummary | Promise<SupabaseConfigSummary>;

export type NvidiaInfoFn = () =>
  | { configured?: boolean; primaryModel?: string }
  | Promise<{ configured?: boolean; primaryModel?: string }>;

/** Liveness: nunca depende de serviços externos. Sempre responde ok. */
export function livenessHealth(): { status: string; service: string; timestamp: string } {
  return {
    status: 'ok',
    service: 'basetecnica',
    timestamp: new Date().toISOString(),
  };
}

/**
 * Readiness: verifica dependências essenciais sem lançar exceção.
 */
export async function readinessHealth(
  supabaseConfig?: SupabaseConfigFn,
  nvidiaInfo?: NvidiaInfoFn,
): Promise<ReadinessHealth> {
  const dependencies: DependencyHealth[] = [
    await checkSupabaseHealth(supabaseConfig),
    await checkNvidiaHealth(nvidiaInfo),
  ];

  const hasIssue = dependencies.some((d) => d.status === 'degraded' || d.status === 'unavailable');
  return {
    status: hasIssue ? 'degraded' : 'ok',
    dependencies,
  };
}

/** Integrações: estado individual de Supabase e NVIDIA. */
export async function integrationsHealth(
  supabaseConfig?: SupabaseConfigFn,
  nvidiaInfo?: NvidiaInfoFn,
): Promise<IntegrationHealth> {
  return {
    supabase: await checkSupabaseHealth(supabaseConfig),
    nvidia: await checkNvidiaHealth(nvidiaInfo),
  };
}

async function checkSupabaseHealth(
  supabaseConfig?: SupabaseConfigFn,
): Promise<DependencyHealth> {
  try {
    const config = await (supabaseConfig ?? getDefaultSupabaseConfig)();
    if (!config.configured) {
      return {
        name: 'supabase',
        status: 'unavailable',
        code: 'SUPABASE_CONFIG_MISSING',
        detail: 'SUPABASE_URL/SUPABASE_ANON_KEY não configuradas neste ambiente.',
      };
    }
    if (!config.adminConfigured) {
      return {
        name: 'supabase',
        status: 'degraded',
        code: 'SUPABASE_SERVICE_ROLE_MISSING',
        detail: 'Chave administrativa (service_role) ausente; rotas administrativas operarão de forma limitada.',
      };
    }
    return {
      name: 'supabase',
      status: 'ok',
      code: 'SUPABASE_CONFIGURED',
      detail: config.host ? `Projeto Supabase (${config.host}) configurado.` : 'Supabase configurado.',
    };
  } catch (err) {
    return {
      name: 'supabase',
      status: 'unavailable',
      code: 'SUPABASE_HEALTH_CHECK_FAILED',
      detail: err instanceof Error ? err.message.slice(0, 200) : 'Falha desconhecida.',
    };
  }
}

async function checkNvidiaHealth(nvidiaInfo?: NvidiaInfoFn): Promise<DependencyHealth> {
  try {
    const info = await (nvidiaInfo ?? getDefaultNvidiaInfo)();
    if (!info.configured) {
      return {
        name: 'nvidia_nim',
        status: 'degraded',
        code: 'NVIDIA_CREDENTIAL_MISSING',
        detail: 'Credencial de provedor de IA não configurada; síntese de texto indisponível.',
      };
    }
    return {
      name: 'nvidia_nim',
      status: 'ok',
      code: 'NVIDIA_CONFIGURED',
      detail: `Modelo ${info.primaryModel} configurado.`,
    };
  } catch (err) {
    return {
      name: 'nvidia_nim',
      status: 'unavailable',
      code: 'NVIDIA_HEALTH_CHECK_FAILED',
      detail: err instanceof Error ? err.message.slice(0, 200) : 'Falha desconhecida.',
    };
  }
}

async function getDefaultSupabaseConfig(): Promise<SupabaseConfigSummary> {
  const mod = await import('../server/supabaseAdmin.ts');
  return mod.getSupabasePublicConfigSummary();
}

async function getDefaultNvidiaInfo(): Promise<{
  configured?: boolean;
  primaryModel?: string;
}> {
  const mod = await import('../server/agentNvidiaClient.ts');
  return mod.getNvidiaProviderInfo();
}

export type { AgentDocumentScope };
