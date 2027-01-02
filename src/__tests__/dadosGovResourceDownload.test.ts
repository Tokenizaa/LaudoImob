import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../server/marketResearchSafety', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../server/marketResearchSafety')>();
  return {
    ...actual,
    validateSafeOutboundHttpsUrlResolved: vi.fn(async (value: string) => new URL(value)),
  };
});

import { downloadDadosGovResource } from '../server/dadosGovCatalog';

describe('Dados.gov resource download stage', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('downloads only bounded bytes and returns a content hash before parsing', async () => {
    const bytes = new TextEncoder().encode('id;valor\n1;100');
    const fetchMock = vi.fn().mockResolvedValue(new Response(bytes, {
      status: 200,
      headers: { 'Content-Type': 'text/csv', 'Content-Length': String(bytes.byteLength) },
    }));
    vi.stubGlobal('fetch', fetchMock);
    const result = await downloadDadosGovResource({ url: 'https://dados.gov.br/recurso.csv', maxBytes: 1024 });
    expect(result.byteLength).toBe(bytes.byteLength);
    expect(result.contentType).toContain('text/csv');
    expect(result.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(new TextDecoder().decode(result.bytes)).toContain('valor');
    expect(fetchMock.mock.calls[0][1]).toMatchObject({ redirect: 'error' });
  });

  it('rejects an oversized resource before accepting its content', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response('too large', {
      status: 200,
      headers: { 'Content-Length': '2048' },
    }));
    vi.stubGlobal('fetch', fetchMock);
    await expect(downloadDadosGovResource({ url: 'https://dados.gov.br/recurso.csv', maxBytes: 1024 }))
      .rejects.toThrow('excede o limite');
  });
});
