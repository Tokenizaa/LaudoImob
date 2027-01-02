/**
 * Cliente servidor para a API REST oficial do Portal Brasileiro de Dados Abertos.
 * Contrato: https://dados.gov.br/v3/api-docs
 * A chave é enviada somente no header documentado "chave-api-dados-abertos".
 */
export const DADOS_GOV_API_BASE_URL = 'https://dados.gov.br';
export const DADOS_GOV_OPENAPI_URL = 'https://dados.gov.br/v3/api-docs';
export const DADOS_GOV_AUTH_HEADER = 'chave-api-dados-abertos';

export class DadosGovApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(message: string, status: number, code: string) {
    super(message);
    this.name = 'DadosGovApiError';
    this.status = status;
    this.code = code;
  }
}

export interface DadosGovDatasetListItem {
  id?: string;
  title?: string;
  nome?: string;
  catalogacao?: string;
  nomeOrganizacao?: string;
  ultimaAlteracaoMetadados?: string;
  ultimaAtualizacaoDados?: string;
  isAtualizado?: boolean;
}

export interface DadosGovDatasetResource {
  id?: string;
  link?: string;
  url?: string;
  titulo?: string;
  title?: string;
  nomeArquivo?: string;
  formato?: string;
  format?: string;
  tipo?: string;
  descricao?: string;
  tamanho?: number;
  dataUltimaAtualizacaoArquivo?: string;
}

export interface DadosGovDataset {
  id?: string;
  titulo?: string;
  nome?: string;
  organizacao?: string;
  descricao?: string;
  licenca?: string;
  periodicidade?: string;
  coberturaTemporalInicio?: string;
  coberturaTemporalFim?: string;
  coberturaEspacial?: string;
  valorCoberturaEspacial?: string;
  dadosAbertos?: string | boolean;
  recursos?: DadosGovDatasetResource[];
  [key: string]: unknown;
}

export interface DadosGovListOptions {
  query?: string;
  page?: number;
  openDataOnly?: boolean;
}

function requireApiKey(): string {
  const key = process.env.DADOS_GOV_API_KEY?.trim();
  if (!key) {
    throw new DadosGovApiError(
      'Integração com o Portal de Dados Abertos não configurada no servidor.',
      503,
      'DADOS_GOV_API_KEY_MISSING',
    );
  }
  return key;
}

function normalizePage(page: number | undefined): number {
  const value = page ?? 1;
  if (!Number.isInteger(value) || value < 1 || value > 1000) {
    throw new DadosGovApiError('O número da página deve ser um inteiro entre 1 e 1000.', 400, 'INVALID_PAGE');
  }
  return value;
}

function encodeId(id: string): string {
  const value = id.trim();
  if (!value || value.length > 180 || /[\\/?#]/.test(value)) {
    throw new DadosGovApiError('Identificador de conjunto inválido.', 400, 'INVALID_DATASET_ID');
  }
  return encodeURIComponent(value);
}

async function request<T>(pathname: string, params?: URLSearchParams): Promise<T> {
  const apiKey = requireApiKey();
  const url = new URL(pathname, DADOS_GOV_API_BASE_URL);
  if (params) url.search = params.toString();

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12_000);
  try {
    const response = await fetch(url.toString(), {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        [DADOS_GOV_AUTH_HEADER]: apiKey,
      },
      redirect: 'error',
      signal: controller.signal,
    });

    if (!response.ok) {
      const status = response.status;
      if (status === 401) {
        throw new DadosGovApiError('O Portal de Dados Abertos rejeitou a chave configurada.', 502, 'DADOS_GOV_AUTH_REJECTED');
      }
      if (status === 403) {
        throw new DadosGovApiError('A chave configurada não possui acesso a esta consulta no Portal de Dados Abertos.', 502, 'DADOS_GOV_ACCESS_FORBIDDEN');
      }
      if (status === 429) {
        throw new DadosGovApiError('O Portal de Dados Abertos limitou temporariamente as consultas. Tente novamente mais tarde.', 429, 'DADOS_GOV_RATE_LIMITED');
      }
      throw new DadosGovApiError(
        `O Portal de Dados Abertos respondeu com HTTP ${status}.`,
        status >= 500 ? 502 : status,
        'DADOS_GOV_UPSTREAM_ERROR',
      );
    }

    return await response.json() as T;
  } catch (error) {
    if (error instanceof DadosGovApiError) throw error;
    if (error instanceof Error && error.name === 'AbortError') {
      throw new DadosGovApiError('A consulta ao Portal de Dados Abertos excedeu o tempo limite.', 504, 'DADOS_GOV_TIMEOUT');
    }
    throw new DadosGovApiError('Não foi possível conectar ao Portal de Dados Abertos.', 502, 'DADOS_GOV_NETWORK_ERROR');
  } finally {
    clearTimeout(timeout);
  }
}

export function isDadosGovApiConfigured(): boolean {
  return Boolean(process.env.DADOS_GOV_API_KEY?.trim());
}

export function getDadosGovIntegrationStatus() {
  return {
    provider: 'dados.gov.br',
    name: 'Portal Brasileiro de Dados Abertos',
    configured: true,
    catalogProtocols: ['rest', 'ckan'],
    restConfigured: isDadosGovApiConfigured(),
    ckanBaseUrl: 'https://dados.gov.br/api/3/action',
    authentication: 'api_key_header_for_rest_ckan_public',
    authHeader: DADOS_GOV_AUTH_HEADER,
    apiBaseUrl: DADOS_GOV_API_BASE_URL,
    openApiUrl: DADOS_GOV_OPENAPI_URL,
    supportedOperations: [
      'GET /dados/api/publico/conjuntos-dados',
      'GET /dados/api/publico/conjuntos-dados/{id}',
      'GET /dados/api/publico/conjuntos-dados/{id}/tag',
      'GET /dados/api/publico/organizacao',
      'GET /dados/api/publico/organizacao/{id}',
      'GET /dados/api/publico/conjuntos-dados/formatos',
    ],
  };
}

export async function listDadosGovDatasets(options: DadosGovListOptions = {}): Promise<DadosGovDatasetListItem[]> {
  const params = new URLSearchParams();
  params.set('pagina', String(normalizePage(options.page)));
  params.set('isPrivado', 'false');
  if (options.openDataOnly !== false) params.set('dadosAbertos', 'true');
  const query = options.query?.trim().slice(0, 180);
  if (query) params.set('nomeConjuntoDados', query);
  const result = await request<unknown>('/dados/api/publico/conjuntos-dados', params);
  if (!Array.isArray(result)) {
    throw new DadosGovApiError('O Portal retornou uma lista de conjuntos em formato inesperado.', 502, 'DADOS_GOV_INVALID_RESPONSE');
  }
  return result as DadosGovDatasetListItem[];
}

export async function getDadosGovDataset(id: string): Promise<DadosGovDataset> {
  const result = await request<unknown>(`/dados/api/publico/conjuntos-dados/${encodeId(id)}`);
  if (!result || typeof result !== 'object' || Array.isArray(result)) {
    throw new DadosGovApiError('O Portal retornou os detalhes do conjunto em formato inesperado.', 502, 'DADOS_GOV_INVALID_RESPONSE');
  }
  return result as DadosGovDataset;
}

export async function getDadosGovDatasetTags(id: string): Promise<unknown> {
  return request(`/dados/api/publico/conjuntos-dados/${encodeId(id)}/tag`);
}

export async function listDadosGovOrganizations(options: { query?: string; page?: number } = {}): Promise<unknown[]> {
  const params = new URLSearchParams();
  params.set('pagina', String(normalizePage(options.page)));
  const query = options.query?.trim().slice(0, 180);
  if (query) params.set('nome', query);
  const result = await request<unknown>('/dados/api/publico/organizacao', params);
  if (!Array.isArray(result)) {
    throw new DadosGovApiError('O Portal retornou organizações em formato inesperado.', 502, 'DADOS_GOV_INVALID_RESPONSE');
  }
  return result;
}

export async function getDadosGovOrganization(id: string): Promise<unknown> {
  return request(`/dados/api/publico/organizacao/${encodeId(id)}`);
}

export async function listDadosGovFormats(): Promise<unknown> {
  return request('/dados/api/publico/conjuntos-dados/formatos');
}
