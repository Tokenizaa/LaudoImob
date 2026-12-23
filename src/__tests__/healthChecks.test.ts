import { describe, expect, it } from 'vitest';
import type { DependencyHealth } from '../lib/healthChecks';
import {
  integrationsHealth,
  livenessHealth,
  readinessHealth,
} from '../lib/healthChecks';

const configuredSupabase = {
  configured: true,
  adminConfigured: true,
  host: 'exemplo.supabase.co',
};

const defaultNvidiaInfo = {
  configured: false,
  primaryModel: 'nvidia/nemotron-3.5-super-vl-120b-a12b',
};

function findDep(
  deps: DependencyHealth[],
  name: string,
): DependencyHealth | undefined {
  return deps.find((d) => d.name === name);
}

describe('Health check — liveness (sem Supabase e NVIDIA)', () => {
  it('responde ok independente de dependencias externas', () => {
    const h = livenessHealth();
    expect(h.status).toBe('ok');
    expect(h.service).toBe('basetecnica');
    expect(h.timestamp).toBeDefined();
    expect(new Date(h.timestamp).getTime()).toBeGreaterThan(0);
  });

  it('nao expoe credenciais', () => {
    const h = livenessHealth();
    const json = JSON.stringify(h);
    expect(json).not.toContain('API_KEY');
    expect(json).not.toContain('SERVICE_ROLE');
    expect(json).not.toContain('credential');
  });
});

describe('Health check — readiness com dependencias indisponíveis', () => {
  it('supabase indisponível quando credenciais ausentes', async () => {
    const ready = await readinessHealth(() => ({ configured: false, adminConfigured: false }));
    const supabase = findDep(ready.dependencies, 'supabase');
    expect(supabase?.status).toBe('unavailable');
    expect(supabase?.code).toBe('SUPABASE_CONFIG_MISSING');
  });

  it('supabase degradado quando service_role ausente', async () => {
    const ready = await readinessHealth(() => ({
      configured: true,
      adminConfigured: false,
      host: 'exemplo.supabase.co',
    }));
    const supabase = findDep(ready.dependencies, 'supabase');
    expect(supabase?.status).toBe('degraded');
    expect(supabase?.code).toBe('SUPABASE_SERVICE_ROLE_MISSING');
  });

  it('nvidia degradada quando chave ausente', async () => {
    const ready = await readinessHealth(
      undefined,
      () => ({ configured: false, primaryModel: 'model-x' }),
    );
    const nvidia = findDep(ready.dependencies, 'nvidia_nim');
    expect(nvidia?.status).toBe('degraded');
    expect(nvidia?.code).toBe('NVIDIA_CREDENTIAL_MISSING');
  });

  it('nao expoe segredos nas dependencias', async () => {
    const ready = await readinessHealth();
    const json = JSON.stringify(ready);
    expect(json).not.toContain('API_KEY');
    expect(json).not.toContain('SERVICE_ROLE_KEY');
    expect(json).not.toContain('credential');
  });
});

describe('Health check — readiness com dependencias disponíveis', () => {
  it('status ok quando supabase e nvidia estao configurados', async () => {
    const ready = await readinessHealth(
      () => configuredSupabase,
      () => ({ ...defaultNvidiaInfo, configured: true }),
    );
    expect(ready.status).toBe('ok');
    const supabase = findDep(ready.dependencies, 'supabase');
    const nvidia = findDep(ready.dependencies, 'nvidia_nim');
    expect(supabase?.status).toBe('ok');
    expect(nvidia?.status).toBe('ok');
  });
});

describe('Health check — integracoes individuais', () => {
  it('informa estado individual de supabase e nvidia sem segredos', async () => {
    const int = await integrationsHealth();
    expect(int.supabase.name).toBe('supabase');
    expect(int.nvidia.name).toBe('nvidia_nim');
    expect(['ok', 'degraded', 'unavailable']).toContain(int.supabase.status);
    expect(['ok', 'degraded', 'unavailable']).toContain(int.nvidia.status);
    const json = JSON.stringify(int);
    expect(json).not.toContain('API_KEY');
    expect(json).not.toContain('SERVICE_ROLE_KEY');
  });
});
