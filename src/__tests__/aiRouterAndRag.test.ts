import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import {
  AiProviderError,
  DEFAULT_NVIDIA_FAST_MODEL,
  DEFAULT_NVIDIA_PRIMARY_MODEL,
  listAiProviderStatuses,
  runAiModelRouter,
  safeParseJsonObjectStrict,
  validateGroundedResponse,
  type AiRouterConfig,
} from '../server/aiRouter';
import {
  computeCosineSimilarity,
  retrieveGroundedEvidence,
  type RagInputRecord,
} from '../server/ragEngine';

const fullConfig: AiRouterConfig = {
  nvidiaApiKey: 'test-nvidia-key',
  nvidiaBaseUrl: 'https://integrate.api.nvidia.com/v1',
  nvidiaPrimaryModel: DEFAULT_NVIDIA_PRIMARY_MODEL,
  nvidiaFastModel: DEFAULT_NVIDIA_FAST_MODEL,
  geminiApiKey: 'test-gemini-key',
  geminiModel: 'gemini-helium',
  customBaseUrl: 'https://fallback.example.com/v1',
  customApiKey: 'test-custom-key',
  customModel: 'custom-model-v1',
  timeoutMs: 5000,
};

describe('AI Model Router — sequential fallback, grounding & evidence rules', () => {
  it('stops on primary NVIDIA NIM Nemotron Super VL success without calling fallbacks', async () => {
    const called: string[] = [];
    const res = await runAiModelRouter(
      {
        task: 'verificar_lacunas',
        systemInstruction: 'sys',
        userPrompt: 'analise',
        evidenceCount: 2,
      },
      {
        config: fullConfig,
        executor: async (providerId) => {
          called.push(providerId);
          return { text: 'Análise válida baseada nas evidências.' };
        },
      },
    );

    expect(res.status).toBe('success');
    expect(res.selectedProviderId).toBe('nvidia_nim_primary');
    expect(res.selectedModel).toBe('nvidia/nemotron-3.5-super-vl-120b-a12b');
    expect(res.usedFallback).toBe(false);
    expect(called).toEqual(['nvidia_nim_primary']);
    expect(res.attempts).toHaveLength(1);
  });

  it('never calls any model when requireEvidence is true and evidenceCount is 0', async () => {
    const executor = vi.fn();
    const res = await runAiModelRouter(
      {
        task: 'organizar_amostras',
        systemInstruction: 'sys',
        userPrompt: 'analise amostras',
        requireEvidence: true,
        evidenceCount: 0,
      },
      { config: fullConfig, executor },
    );

    expect(res.status).toBe('insufficient_evidence');
    expect(res.usedFallback).toBe(false);
    expect(res.attempts).toEqual([]);
    expect(executor).not.toHaveBeenCalled();
  });

  it('falls back sequentially on timeout, empty response, invalid JSON, and missing fields', async () => {
    const called: string[] = [];
    const res = await runAiModelRouter(
      {
        task: 'analyze_template',
        systemInstruction: 'sys',
        userPrompt: 'extrair',
        requireEvidence: true,
        evidenceCount: 1,
        expectJson: true,
        requiredJsonFields: ['suggestedName', 'sections', 'notes'],
      },
      {
        config: fullConfig,
        executor: async (providerId) => {
          called.push(providerId);
          if (providerId === 'nvidia_nim_primary') {
            throw new AiProviderError('timeout', 'Timeout simulado');
          }
          if (providerId === 'nvidia_nim_fast') {
            return { text: '{"suggestedName":"Modelo"}' }; // missing sections & notes
          }
          if (providerId === 'gemini_secondary') {
            return { text: JSON.stringify({ suggestedName: 'Laudo', sections: [{ number: '1', title: 'Obj', content: 'x' }], notes: 'ok' }) };
          }
          return { text: '' };
        },
      },
    );

    expect(res.status).toBe('success');
    expect(res.selectedProviderId).toBe('gemini_secondary');
    expect(res.usedFallback).toBe(true);
    expect(called).toEqual(['nvidia_nim_primary', 'nvidia_nim_fast', 'gemini_secondary']);
    expect(res.attempts.map((a) => a.failureReason)).toEqual([
      'timeout',
      'missing_required_fields',
      undefined,
    ]);
  });

  it('rejects fabricated currency values and unknown sample codes during grounding validation', async () => {
    const badText = 'A amostra AM-99 sugere valor de R$ 999.999,00 para o imóvel.';
    const check = validateGroundedResponse(badText, {
      authorizedSourceText: 'Amostra A1: R$ 450.000,00 em 100 m2.',
      allowedSampleCodes: ['A1'],
      rejectUnlistedCurrency: true,
    });
    expect(check.valid).toBe(false);
    expect(check.issues.length).toBeGreaterThanOrEqual(2);

    const goodText = 'A amostra A1 apresenta oferta de R$ 450.000,00 em 100 m2.';
    const ok = validateGroundedResponse(goodText, {
      authorizedSourceText: 'Amostra A1: R$ 450.000,00 em 100 m2.',
      allowedSampleCodes: ['A1'],
      rejectUnlistedCurrency: true,
    });
    expect(ok.valid).toBe(true);
  });

  it('returns all_models_failed without losing data when every provider rejects or errors', async () => {
    const res = await runAiModelRouter(
      {
        task: 'organizar_amostras',
        systemInstruction: 'sys',
        userPrompt: 'analise',
        requireEvidence: true,
        evidenceCount: 1,
        groundingValidation: {
          authorizedSourceText: 'Amostra A1: R$ 300.000,00',
          allowedSampleCodes: ['A1'],
          rejectUnlistedCurrency: true,
        },
      },
      {
        config: fullConfig,
        executor: async () => ({ text: 'Estimativa inventada de R$ 888.000,00.' }),
      },
    );

    expect(res.status).toBe('all_models_failed');
    expect(res.attempts).toHaveLength(4);
    expect(res.attempts.every((a) => a.failureReason === 'validation_failed')).toBe(true);
  });

  it('parses fenced JSON strictly and never exposes API keys in provider statuses', () => {
    expect(safeParseJsonObjectStrict('```json\n{"ok":true}\n```')).toEqual({ ok: true });
    expect(safeParseJsonObjectStrict('texto invalido')).toBeNull();
    expect(safeParseJsonObjectStrict('[1,2,3]')).toBeNull();

    const statuses = listAiProviderStatuses(fullConfig);
    const serialized = JSON.stringify(statuses);
    expect(serialized).not.toContain('test-nvidia-key');
    expect(serialized).not.toContain('test-gemini-key');
    expect(serialized).not.toContain('test-custom-key');
  });
});

describe('Hybrid RAG engine — comparability filters, embeddings & reranking', () => {
  const sampleRecords: RagInputRecord[] = [
    {
      id: 'cand_apto_1',
      sourceType: 'research_candidate',
      sourceName: 'ITBI Porto Alegre',
      title: 'Apartamento 2 dorms Moinhos de Vento',
      content: 'Transação registrada apartamento residencial 90 m2 bairro Moinhos de Vento',
      dataNature: 'transacao',
      propertyCategory: 'urbano',
      propertyType: 'Apartamento',
      city: 'Porto Alegre',
      state: 'RS',
      neighborhood: 'Moinhos de Vento',
      totalPrice: 720000,
      area: 90,
      distanceKm: 0.8,
      comparabilityScore: 88,
      embeddingVector: [0.9, 0.1, 0],
      embeddingModel: 'nvidia/nemotron-3.5-embed-1b',
    },
    {
      id: 'cand_doc_sem_preco',
      sourceType: 'research_candidate',
      sourceName: 'dados.gov.br',
      title: 'Conjunto cadastral IPTU',
      content: 'Metadado cadastral sem valor de transação ou oferta individual',
      dataNature: 'cadastro_imobiliario',
      propertyCategory: 'urbano',
      propertyType: 'Apartamento',
      city: 'Porto Alegre',
      state: 'RS',
    },
    {
      id: 'cand_rural_incompat',
      sourceType: 'research_candidate',
      sourceName: 'Portal rural',
      title: 'Fazenda 120 ha',
      content: 'Imóvel rural com pastagem',
      dataNature: 'anuncio',
      propertyCategory: 'rural',
      propertyType: 'Fazenda',
      city: 'Porto Alegre',
      state: 'RS',
      totalPrice: 3000000,
      area: 1200000,
      distanceKm: 12,
    },
    {
      id: 'cand_demo',
      sourceType: 'market_sample',
      sourceName: '[DEMO] Amostra ilustrativa',
      title: 'Apartamento DEMO',
      content: 'Amostra fictícia marcada para exclusão',
      dataNature: 'anuncio',
      propertyCategory: 'urbano',
      propertyType: 'Apartamento',
      city: 'Porto Alegre',
      state: 'RS',
      totalPrice: 500000,
      area: 80,
      isDemo: true,
    },
  ];

  it('enforces comparability filters before RAG ranking (excludes unpriced, incompatible & demo records)', async () => {
    const res = await retrieveGroundedEvidence(sampleRecords, {
      query: 'apartamento Moinhos de Vento',
      subjectCategory: 'urbano',
      subjectType: 'Apartamento',
      subjectCity: 'Porto Alegre',
      subjectState: 'RS',
      subjectNeighborhood: 'Moinhos de Vento',
      maxDistanceKm: 5,
      pricedComparablesOnly: true,
      excludeDemo: true,
      nvidiaApiKey: '',
    });

    expect(res.mode).toBe('lexical_spatial_fallback');
    expect(res.filteredOutByComparability).toBe(3);
    expect(res.chunks.map((c) => c.sourceId)).toEqual(['cand_apto_1']);
  });

  it('uses NVIDIA-compatible hybrid embeddings + reranking and reuses persisted vectors', async () => {
    const embedFn = vi.fn(async (texts: string[], inputType: 'query' | 'passage') => {
      if (inputType === 'query') {
        return { model: 'nvidia/nemotron-3.5-embed-1b', vectors: [[0.92, 0.08, 0]] };
      }
      return {
        model: 'nvidia/nemotron-3.5-embed-1b',
        vectors: texts.map(() => [0.2, 0.8, 0]),
      };
    });
    const rerankFn = vi.fn(async () => ({
      model: 'nvidia/nemotron-3.5-rerank-8b',
      scores: [0.95, 0.3],
    }));

    const twoValid: RagInputRecord[] = [
      sampleRecords[0],
      {
        ...sampleRecords[0],
        id: 'cand_apto_2',
        title: 'Apartamento cobertura bairro distante',
        neighborhood: 'Restinga',
        embeddingVector: undefined,
      },
    ];

    const res = await retrieveGroundedEvidence(twoValid, {
      query: 'apartamento Moinhos de Vento',
      subjectCategory: 'urbano',
      subjectType: 'Apartamento',
      subjectCity: 'Porto Alegre',
      embedFn,
      rerankFn,
    });

    expect(res.mode).toBe('nvidia_hybrid');
    expect(res.embeddingModel).toBe('nvidia/nemotron-3.5-embed-1b');
    expect(res.rerankModel).toBe('nvidia/nemotron-3.5-rerank-8b');
    // Only cand_apto_2 lacked a persisted vector
    const passageCall = embedFn.mock.calls.find((c) => c[1] === 'passage');
    expect(passageCall?.[0]).toHaveLength(1);
    expect(res.chunks[0].sourceId).toBe('cand_apto_1');
    expect(computeCosineSimilarity([1, 0], [1, 0])).toBeCloseTo(1);
    expect(computeCosineSimilarity([1, 0], [0, 1])).toBeCloseTo(0);
  });

  it('degrades cleanly to lexical/spatial fallback when embedding service fails', async () => {
    const res = await retrieveGroundedEvidence([sampleRecords[0]], {
      query: 'apartamento Moinhos de Vento',
      subjectCity: 'Porto Alegre',
      embedFn: async () => {
        throw new Error('NIM offline');
      },
    });
    expect(res.mode).toBe('lexical_spatial_fallback');
    expect(res.chunks).toHaveLength(1);
    expect(res.warnings.length).toBeGreaterThan(0);
  });

  it('declares append-only AI logs and immutable valuation evidence with RLS in Supabase SQL', () => {
    const schema = fs.readFileSync(
      path.resolve(process.cwd(), 'supabase/migrations/20261223060635_20261222000001_initial_schema.sql'),
      'utf8',
    );
    const rls = fs.readFileSync(
      path.resolve(process.cwd(), 'supabase/migrations/20261223060642_20261222000002_rls_and_rbac.sql'),
      'utf8',
    );
    expect(schema).toContain('CREATE TABLE IF NOT EXISTS public.ai_execution_logs');
    expect(schema).toContain('CREATE TABLE IF NOT EXISTS public.valuation_evidence_links');
    expect(rls).toContain('ALTER TABLE public.ai_execution_logs ENABLE ROW LEVEL SECURITY');
    expect(rls).toContain('ALTER TABLE public.valuation_evidence_links ENABLE ROW LEVEL SECURITY');
    expect(rls).toContain('ai_execution_logs_insert');
    expect(rls).toContain('valuation_evidence_insert');
    expect(rls).not.toContain('ON public.ai_execution_logs\n  FOR UPDATE');
    expect(rls).not.toContain('ON public.valuation_evidence_links\n  FOR UPDATE');
  });
});
