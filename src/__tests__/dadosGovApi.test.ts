import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DadosGovApiError,
  DADOS_GOV_AUTH_HEADER,
  getDadosGovIntegrationStatus,
  getDadosGovDataset,
  getDadosGovDatasetTags,
  isDadosGovApiConfigured,
  listDadosGovDatasets,
  listDadosGovOrganizations,
} from '../server/dadosGovApi';

describe('dadosGovApi — integração REST oficial', () => {
  const originalKey = process.env.DADOS_GOV_API_KEY;

  beforeEach(() => {
    process.env.DADOS_GOV_API_KEY = 'test-api-key-not-real';
  });

  afterEach(() => {
    if (originalKey === undefined) delete process.env.DADOS_GOV_API_KEY;
    else process.env.DADOS_GOV_API_KEY = originalKey;
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('expõe status sem revelar a chave e identifica o header oficial', () => {
    const status = getDadosGovIntegrationStatus();
    expect(status.configured).toBe(true);
    expect(status.authHeader).toBe('chave-api-dados-abertos');
    expect(JSON.stringify(status)).not.toContain('test-api-key-not-real');
  });

  it('lista conjuntos públicos usando a API REST oficial e a chave no header documentado', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify([{ id: 'dataset-1', title: 'ITBI' }]), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    }));
    vi.stubGlobal('fetch', fetchMock);

    const result = await listDadosGovDatasets({ query: 'ITBI', page: 2 });

    expect(result).toEqual([{ id: 'dataset-1', title: 'ITBI' }]);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toContain('/dados/api/publico/conjuntos-dados?');
    expect(url).toContain('pagina=2');
    expect(url).toContain('nomeConjuntoDados=ITBI');
    expect(url).toContain('dadosAbertos=true');
    expect((init.headers as Record<string, string>)[DADOS_GOV_AUTH_HEADER]).toBe('test-api-key-not-real');
    expect(init.redirect).toBe('error');
  });

  it('consulta detalhes e tags por identificador codificado', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ id: 'id com espaço', titulo: 'Base ITBI', recursos: [] }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify([{ name: 'ITBI' }]), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    const detail = await getDadosGovDataset('id com espaço');
    const tags = await getDadosGovDatasetTags('id com espaço');

    expect(detail.titulo).toBe('Base ITBI');
    expect(tags).toEqual([{ name: 'ITBI' }]);
    expect(fetchMock.mock.calls[0][0]).toContain('id%20com%20espa%C3%A7o');
    expect(fetchMock.mock.calls[1][0]).toContain('/tag');
  });

  it('lista organizações com paginação e filtro por nome', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify([{ id: 'org-1' }]), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    const result = await listDadosGovOrganizations({ query: 'IBGE', page: 3 });

    expect(result).toEqual([{ id: 'org-1' }]);
    expect(fetchMock.mock.calls[0][0]).toContain('pagina=3');
    expect(fetchMock.mock.calls[0][0]).toContain('nome=IBGE');
  });

  it('falha de forma explícita quando a chave não está configurada', async () => {
    delete process.env.DADOS_GOV_API_KEY;
    expect(isDadosGovApiConfigured()).toBe(false);
    await expect(listDadosGovDatasets()).rejects.toMatchObject({
      status: 503,
      code: 'DADOS_GOV_API_KEY_MISSING',
    });
  });

  it('não propaga o corpo da resposta nem a chave quando o Portal rejeita a autenticação', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response('sensitive upstream body', { status: 401 }));
    vi.stubGlobal('fetch', fetchMock);

    try {
      await listDadosGovDatasets();
      throw new Error('Era esperada uma falha de autenticação.');
    } catch (error) {
      expect(error).toBeInstanceOf(DadosGovApiError);
      expect(error).toMatchObject({ status: 502, code: 'DADOS_GOV_AUTH_REJECTED' });
      expect((error as Error).message).not.toContain('sensitive upstream body');
      expect((error as Error).message).not.toContain('test-api-key-not-real');
    }
  });

  it('classifica limitação upstream e timeout sem expor corpo ou segredo', async () => {
    const rateLimited = vi.fn().mockResolvedValue(new Response('private body', { status: 429 }));
    vi.stubGlobal('fetch', rateLimited);
    await expect(listDadosGovDatasets()).rejects.toMatchObject({ status: 429, code: 'DADOS_GOV_RATE_LIMITED' });

    const timeout = vi.fn().mockRejectedValue(Object.assign(new Error('aborted'), { name: 'AbortError' }));
    vi.stubGlobal('fetch', timeout);
    await expect(listDadosGovDatasets()).rejects.toMatchObject({ status: 504, code: 'DADOS_GOV_TIMEOUT' });
  });

  it('rejeita paginação inválida antes de chamar a API', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    await expect(listDadosGovDatasets({ page: 0 })).rejects.toMatchObject({ status: 400, code: 'INVALID_PAGE' });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
