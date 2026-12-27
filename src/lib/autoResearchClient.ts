import {
  computeProgressiveRadiusPlan,
  computePropertyResearchFingerprint,
  hasSufficientLocationForSearch,
} from '../engine/dossierIntelligence.ts';
import { buildSearchCriteriaFromProperty, summarizeCandidatesCounts } from '../engine/marketResearchEngine.ts';
import type {
  GeocodeResult,
  MarketListingCandidate,
  MarketProviderExecutionResult,
  MarketResearchLifecycleStatus,
  MarketSearchCriteria,
  Property,
  PropertyResearchRun,
} from '../types/domain.ts';
import {
  logPropertyHistory,
  savePropertyResearchCandidatesBatch,
  savePropertyResearchRun,
  updatePropertyResearchState,
} from './dataService.ts';
import { getAccessToken } from './supabase.ts';

interface AutoSearchResponse {
  runId: string;
  propertyId: string;
  status: MarketResearchLifecycleStatus;
  startedAtIso: string;
  finishedAtIso?: string;
  result?: {
    searchId: string;
    executedAtIso: string;
    criteriaUsed: MarketSearchCriteria;
    adjustmentsApplied: string[];
    providersQueried: MarketProviderExecutionResult[];
    candidates: MarketListingCandidate[];
    counts: PropertyResearchRun['counts'];
    warnings: string[];
    lifecycleStatus: MarketResearchLifecycleStatus;
    coverageNote: string;
  };
  errorMessage?: string;
  error?: string;
}

export async function lookupAddressFree(
  orgId: string,
  input: {
    zipCode?: string;
    street?: string;
    streetNumber?: string;
    neighborhood?: string;
    city?: string;
    state?: string;
  },
): Promise<GeocodeResult> {
  const token = await getAccessToken();
  if (!token) {
    throw new Error('Sessão expirada. Faça login novamente para consultar o endereço.');
  }
  const res = await fetch('/api/geocode/lookup', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ orgId, ...input }),
  });
  const data = (await res.json()) as GeocodeResult & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || `Falha ao normalizar endereço (HTTP ${res.status}).`);
  }
  return data;
}

export function buildInitialResearchCriteria(
  property: Partial<Property>,
  overrides?: Partial<MarketSearchCriteria>,
): MarketSearchCriteria {
  const built = buildSearchCriteriaFromProperty(property as Property);
  const plan = computeProgressiveRadiusPlan(
    property.category || 'urbano',
    property.propertyType,
  );
  return {
    ...built.criteria,
    radiusKm: overrides?.radiusKm ?? plan.initialKm,
    ...overrides,
  };
}

/**
 * Executa a pesquisa no backend e persiste a execução e os candidatos retornados no Supabase PostgreSQL.
 */
export async function triggerPropertyAutoResearch(params: {
  orgId: string;
  property: Property;
  triggerReason: PropertyResearchRun['triggerReason'];
  criteriaOverrides?: Partial<MarketSearchCriteria>;
  force?: boolean;
}): Promise<{
    started: boolean;
    runId?: string;
    criteria?: MarketSearchCriteria;
    fingerprint?: string;
    reason?: string;
    status?: MarketResearchLifecycleStatus;
    candidateCount?: number;
    coverageNote?: string;
  }> {
  const { orgId, property, triggerReason, criteriaOverrides, force } = params;
  const locCheck = hasSufficientLocationForSearch(property);
  if (!locCheck.sufficient) {
    try {
      await updatePropertyResearchState(orgId, property.id, {
        marketResearchStatus: 'aguardando_pesquisa',
        marketResearchCoverageNote: `Aguardando localização mínima (${locCheck.missing.join(', ')}).`,
      });
    } catch {
      // non-fatal
    }
    return { started: false, reason: `Localização insuficiente: ${locCheck.missing.join(', ')}.` };
  }

  const token = await getAccessToken();
  if (!token) {
    return { started: false, reason: 'Sessão não autenticada.' };
  }

  const criteria = buildInitialResearchCriteria(property, criteriaOverrides);
  const fingerprint = computePropertyResearchFingerprint(property);

  const res = await fetch('/api/market/auto-search', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      orgId,
      propertyId: property.id,
      criteria,
      propertyFingerprint: fingerprint,
      triggerReason,
      force: Boolean(force),
    }),
  });

  const body = (await res.json()) as AutoSearchResponse;
  if (!res.ok || !body.runId) {
    const errMsg = body.error || `Não foi possível iniciar pesquisa (HTTP ${res.status}).`;
    try {
      await updatePropertyResearchState(orgId, property.id, {
        marketResearchStatus: 'falha_temporaria',
        marketResearchError: errMsg,
        marketResearchFingerprint: fingerprint,
      });
    } catch {
      // non-fatal
    }
    return { started: false, reason: errMsg };
  }

  if (!body.result) {
    const errMsg = 'A API de pesquisa não retornou o resultado final da execução.';
    await updatePropertyResearchState(orgId, property.id, {
      marketResearchStatus: 'falha_temporaria',
      marketResearchError: errMsg,
      marketResearchFingerprint: fingerprint,
    });
    return { started: false, reason: errMsg };
  }

  await persistCompletedAutoResearch(orgId, property.id, body, fingerprint, triggerReason);

  return {
    started: true,
    runId: body.runId,
    criteria,
    fingerprint,
    status: body.status,
    candidateCount: body.result.candidates.length,
    coverageNote: body.result.coverageNote,
  };
}

async function persistCompletedAutoResearch(
  orgId: string,
  propertyId: string,
  body: AutoSearchResponse,
  fingerprint?: string,
  triggerReason: PropertyResearchRun['triggerReason'] = 'manual',
): Promise<void> {
  const result = body.result;
  const counts = result?.counts ?? summarizeCandidatesCounts(result?.candidates ?? []);
  // The API executes the search synchronously and does not create the database row.
  // Upsert is therefore required here; UPDATE-only silently succeeds with zero affected rows.
  await savePropertyResearchRun(
    orgId,
    propertyId,
    body.runId,
    {
      status: body.status,
      triggerReason,
      propertyFingerprint: fingerprint,
      startedAtIso: body.startedAtIso,
      finishedAtIso: body.finishedAtIso || new Date().toISOString(),
      criteria: result?.criteriaUsed ?? {
        propertyCategory: 'urbano',
        propertyType: '',
        city: '',
        state: '',
        radiusKm: 2,
        minSamples: 6,
        transactionFilter: 'todos',
      },
      adjustmentsApplied: result?.adjustmentsApplied ?? [],
      providersQueried: result?.providersQueried ?? [],
      counts,
      warnings: result?.warnings ?? [],
      coverageNote: result?.coverageNote,
      errorMessage: body.errorMessage,
    },
    false,
  );

  if (result?.candidates && result.candidates.length > 0) {
    await savePropertyResearchCandidatesBatch(orgId, propertyId, result.candidates);
  }

  await updatePropertyResearchState(orgId, propertyId, {
    marketResearchStatus: body.status,
    marketResearchLastRunId: body.runId,
    marketResearchLastRunAt: body.finishedAtIso || body.startedAtIso,
    marketResearchFingerprint: fingerprint,
    marketResearchCount: result?.candidates.length ?? 0,
    marketResearchError: body.errorMessage ?? '',
    marketResearchCoverageNote:
      result?.coverageNote ??
      (body.status === 'falha_temporaria' ? body.errorMessage || 'Falha temporária.' : undefined),
  });

  await logPropertyHistory(orgId, propertyId, {
    eventType: 'atualizacao_tecnica',
    title:
      body.status === 'concluida'
        ? 'Pesquisa de mercado concluída'
        : body.status === 'parcial'
          ? 'Pesquisa de mercado parcial'
          : body.status === 'sem_referencias'
            ? 'Pesquisa sem referências disponíveis'
            : 'Falha temporária na pesquisa de mercado',
    summary:
      result?.coverageNote ||
      body.errorMessage ||
      `${result?.candidates.length ?? 0} referência(s) pública(s) analisada(s).`,
    entityType: 'research_run',
    entityId: body.runId,
  });
}

/**
 * Recupera estados antigos de pesquisas em memória que não sobreviveram à migração para Vercel.
 */
export async function pollPropertyAutoResearch(params: {
  orgId: string;
  propertyId: string;
  runId: string;
  propertyFingerprint?: string;
  maxAttempts?: number;
  intervalMs?: number;
  signal?: AbortSignal;
  onUpdate?: (status: MarketResearchLifecycleStatus, finished: boolean) => void;
}): Promise<AutoSearchResponse | null> {
  const {
    orgId,
    propertyId,
    runId,
    propertyFingerprint,
    maxAttempts = 18,
    intervalMs = 2000,
    signal,
    onUpdate,
  } = params;

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    if (signal?.aborted) return null;
    const token = await getAccessToken();
    if (!token) return null;

    const res = await fetch('/api/market/auto-search/status', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ orgId, runId }),
      signal,
    });

    if (res.status === 404) {
      // Server restarted or job evicted from memory: mark as temporary failure ready to resume
      await updatePropertyResearchState(orgId, propertyId, {
        marketResearchStatus: 'falha_temporaria',
        marketResearchError: 'Execução em segundo plano expirada ou interrompida. Clique em Retomar pesquisa.',
        marketResearchLastRunId: runId,
      });
      onUpdate?.('falha_temporaria', true);
      return null;
    }

    if (!res.ok) {
      await new Promise((r) => setTimeout(r, intervalMs));
      continue;
    }

    const body = (await res.json()) as AutoSearchResponse;
    if (body.status !== 'pesquisando') {
      await persistCompletedAutoResearch(orgId, propertyId, body, propertyFingerprint, 'manual');
      onUpdate?.(body.status, true);
      return body;
    }

    onUpdate?.('pesquisando', false);
    await new Promise((r) => setTimeout(r, intervalMs));
  }

  // Timeout gracefully without leaving UI stuck
  await updatePropertyResearchState(orgId, propertyId, {
    marketResearchStatus: 'falha_temporaria',
    marketResearchError: 'Tempo limite de acompanhamento atingido. Use Retomar pesquisa para verificar novamente.',
  });
  onUpdate?.('falha_temporaria', true);
  return null;
}
