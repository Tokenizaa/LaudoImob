import { afterEach, describe, expect, it, vi } from 'vitest';
import { discoverDadosGovDatasets } from '../server/dadosGovCatalog';

describe('Dados.gov unified REST + CKAN catalog', () => {
  const original = {
    apiKey: process.env.DADOS_GOV_API_KEY,
    supabaseUrl: process.env.SUPABASE_URL,
    serviceKey: process.env.SUPABASE_SERVICE_ROLE_KEY,
  };
  afterEach(() => {
    if (original.apiKey === undefined) delete process.env.DADOS_GOV_API_KEY; else process.env.DADOS_GOV_API_KEY = original.apiKey;
    if (original.supabaseUrl === undefined) delete process.env.SUPABASE_URL; else process.env.SUPABASE_URL = original.supabaseUrl;
    if (original.serviceKey === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY; else process.env.SUPABASE_SERVICE_ROLE_KEY = original.serviceKey;
    vi.unstubAllGlobals();
  });

  it('unifies REST and CKAN datasets while preserving separate resources and never returning comparable candidates', async () => {
    process.env.DADOS_GOV_API_KEY = 'test-key';
    delete process.env.SUPABASE_URL;
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/dados/api/publico/conjuntos-dados?')) {
        return new Response(JSON.stringify([{ id: 'rest-itbi', title: 'ITBI municipal', nomeOrganizacao: 'Prefeitura' }]), { status: 200 });
      }
      if (url.includes('/dados/api/publico/conjuntos-dados/rest-itbi')) {
        return new Response(JSON.stringify({
          id: 'rest-itbi', titulo: 'ITBI municipal', descricao: 'Dataset de transmissões',
          licenca: 'CC-BY', recursos: [{ id: 'r1', titulo: 'dados.csv', link: 'https://dados.example.gov.br/itbi.csv', formato: 'CSV' }],
        }), { status: 200 });
      }
      if (url.includes('/api/3/action/package_search')) {
        return new Response(JSON.stringify({ success: true, result: { results: [{ id: 'ckan-itbi', title: 'ITBI aberto', notes: 'Transmissões municipais' }] } }), { status: 200 });
      }
      if (url.includes('/api/3/action/package_show')) {
        return new Response(JSON.stringify({ success: true, result: {
          id: 'ckan-itbi', title: 'ITBI aberto', notes: 'Transmissões municipais',
          organization: { title: 'Prefeitura' },
          resources: [{ id: 'r2', name: 'itbi.csv', format: 'CSV', url: 'https://dados.example.gov.br/itbi-ckan.csv' }],
        } }), { status: 200 });
      }
      throw new Error('Unexpected URL ' + url);
    });
    vi.stubGlobal('fetch', fetchMock);

    const result = await discoverDadosGovDatasets(['ITBI']);

    expect(result.datasets.map((dataset) => dataset.catalogProvider).sort()).toEqual(['dados_gov_ckan', 'dados_gov_rest']);
    expect(result.datasets.every((dataset) => dataset.dataNature === 'outra_referencia')).toBe(true);
    expect(result.datasets.every((dataset) => dataset.resources.length === 1)).toBe(true);
    expect(result.datasets.find((dataset) => dataset.catalogProvider === 'dados_gov_rest')?.licenseLabel).toBe('CC-BY');
    expect(fetchMock.mock.calls.some(([input]) => String(input).includes('pagina=2'))).toBe(true);
    expect(result.persisted).toEqual({ datasets: 0, resources: 0 });
    expect(result.warnings.join(' ')).toContain('não persistido');
  });

  it('does not accept non-HTTPS or arbitrary resource URLs', async () => {
    process.env.DADOS_GOV_API_KEY = 'test-key';
    delete process.env.SUPABASE_URL;
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/dados/api/publico/conjuntos-dados?')) return new Response(JSON.stringify([{ id: 'rest-x', title: 'IPTU' }]), { status: 200 });
      if (url.includes('/dados/api/publico/conjuntos-dados/rest-x')) return new Response(JSON.stringify({ id: 'rest-x', titulo: 'IPTU', recursos: [{ link: 'http://127.0.0.1/private.csv' }, { link: 'https://dados.example.gov.br/public.csv', titulo: 'CSV' }] }), { status: 200 });
      if (url.includes('/api/3/action/package_search')) return new Response(JSON.stringify({ success: true, result: { results: [] } }), { status: 200 });
      throw new Error('Unexpected URL ' + url);
    });
    vi.stubGlobal('fetch', fetchMock);
    const result = await discoverDadosGovDatasets(['IPTU']);
    expect(result.datasets[0].resources).toHaveLength(1);
    expect(result.datasets[0].resources[0].downloadUrl).toBe('https://dados.example.gov.br/public.csv');
  });
});
