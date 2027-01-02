import { describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_NVIDIA_EMBED_DIMENSIONS,
  DEFAULT_NVIDIA_EMBED_MODEL,
  embedTextsWithNvidia,
  getKnowledgeEmbeddingModel,
} from '../server/ragEngine.ts';

describe('NVIDIA knowledge embedding provider', () => {
  it('uses the supported Nemotron model and requests the PGVector dimension', async () => {
    vi.stubEnv('KNOWLEDGE_EMBED_MODEL', DEFAULT_NVIDIA_EMBED_MODEL);
    const embedding = Array.from({ length: DEFAULT_NVIDIA_EMBED_DIMENSIONS }, () => 0.01);
    const fetchMock = vi.fn<typeof fetch>(async () =>
      new Response(
        JSON.stringify({ data: [{ index: 0, embedding }] }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );
    vi.stubGlobal('fetch', fetchMock);

    try {
      const result = await embedTextsWithNvidia({
        texts: ['passage: avaliação imobiliária'],
        inputType: 'passage',
        apiKey: 'test-nvidia-api-key-123456',
      });

      const requestBody = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body)) as Record<string, unknown>;
      expect(requestBody).toMatchObject({
        model: DEFAULT_NVIDIA_EMBED_MODEL,
        dimensions: DEFAULT_NVIDIA_EMBED_DIMENSIONS,
        input_type: 'passage',
        encoding_format: 'float',
      });
      expect(result.model).toBe(DEFAULT_NVIDIA_EMBED_MODEL);
      expect(result.vectors[0]).toHaveLength(DEFAULT_NVIDIA_EMBED_DIMENSIONS);
    } finally {
      vi.unstubAllGlobals();
      vi.unstubAllEnvs();
    }
  });

  it('fails closed when an environment override conflicts with the 384D database schema', () => {
    vi.stubEnv('KNOWLEDGE_EMBED_MODEL', 'intfloat/multilingual-e5-small');
    try {
      expect(() => getKnowledgeEmbeddingModel()).toThrow(/must remain/);
    } finally {
      vi.unstubAllEnvs();
    }
  });
});
