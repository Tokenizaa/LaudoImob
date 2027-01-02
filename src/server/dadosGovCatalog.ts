import { createHash } from 'node:crypto';
import { getSupabaseAdminClient, isSupabaseAdminConfigured } from './supabaseAdmin.ts';
import {
  getDadosGovDataset,
  listDadosGovDatasets,
  type DadosGovDataset,
  type DadosGovDatasetResource,
  type DadosGovDatasetListItem,
} from './dadosGovApi.ts';
import { validateSafeOutboundHttpsUrl, validateSafeOutboundHttpsUrlResolved } from './marketResearchSafety.ts';

const CKAN_ACTION_BASE = 'https://dados.gov.br/api/3/action';
const MAX_DATASETS = 12;
const MAX_DATASETS_PER_PROVIDER = 6;
const MAX_DETAILS_PER_PROVIDER = 6;
const MAX_RESOURCES_PER_DATASET = 40;
const MAX_CKAN_ROWS = 50;
const USER_AGENT = 'LaudoImob/2.0 (+https://laudoimob.vercel.app)';

export interface PublicDatasetResource {
  externalId?: string;
  title: string;
  description?: string;
  format?: string;
  downloadUrl: string;
  licenseLabel?: string;
  sizeBytes?: number;
  sourceUpdatedAt?: string;
  metadata: Record<string, unknown>;
}

export interface PublicDatasetMetadata {
  catalogProvider: 'dados_gov_rest' | 'dados_gov_ckan';
  externalId: string;
  title: string;
  publisher?: string;
  description?: string;
  landingUrl: string;
  licenseLabel?: string;
  licenseUrl?: string;
  temporalCoverageStart?: string;
  temporalCoverageEnd?: string;
  spatialCoverage?: string;
  dataNature: 'cadastro_imobiliario' | 'estatistica_agregada' | 'outra_referencia';
  topicTags: string[];
  sourceUpdatedAt?: string;
  metadata: Record<string, unknown>;
  resources: PublicDatasetResource[];
}

export interface DownloadedPublicDatasetResource {
  url: string;
  contentType: string;
  byteLength: number;
  sha256: string;
  bytes: Uint8Array;
  downloadedAt: string;
}

export async function downloadDadosGovResource(params: {
  url: string;
  maxBytes?: number;
  resourceId?: string;
}): Promise<DownloadedPublicDatasetResource> {
  const maxBytes = Math.max(1024, Math.min(50 * 1024 * 1024, params.maxBytes ?? 25 * 1024 * 1024));
  const persistDownloadState = async (patch: Record<string, unknown>) => {
    if (!params.resourceId || !isSupabaseAdminConfigured()) return;
    const { error } = await getSupabaseAdminClient().from('market_data_resources')
      .update(patch).eq('id', params.resourceId);
    if (error) throw new Error('Não foi possível registrar o estado do recurso: ' + error.message);
  };
  const safeUrl = await validateSafeOutboundHttpsUrlResolved(params.url);
  if (!safeUrl) {
    await persistDownloadState({ download_status: 'blocked', last_download_error: 'URL bloqueada pela política HTTPS/DNS.' });
    throw new Error('URL do recurso bloqueada pela política HTTPS/DNS.');
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 30_000);
  try {
    const response = await fetch(safeUrl.toString(), {
      headers: { Accept: '*/*', 'User-Agent': USER_AGENT },
      redirect: 'error',
      signal: controller.signal,
    });
    if (!response.ok) throw new Error(`Download do recurso respondeu HTTP ${response.status}.`);
    const declaredLength = Number(response.headers.get('content-length') || 0);
    if (declaredLength > maxBytes) throw new Error('Recurso excede o limite de bytes permitido.');
    const chunks: Uint8Array[] = [];
    let byteLength = 0;
    if (response.body) {
      const reader = response.body.getReader();
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          byteLength += value.byteLength;
          if (byteLength > maxBytes) {
            await reader.cancel();
            throw new Error('Resposta excede o limite de bytes permitido.');
          }
          chunks.push(value);
        }
      }
    }
    const bytes = new Uint8Array(byteLength);
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.byteLength;
    }
    const downloadedAt = new Date().toISOString();
    const sha256 = createHash('sha256').update(bytes).digest('hex');
    await persistDownloadState({
      download_status: 'downloaded',
      content_sha256: sha256,
      downloaded_at: downloadedAt,
      last_download_error: null,
    });
    if (params.resourceId && isSupabaseAdminConfigured()) {
      const { error: dictionaryHashError } = await getSupabaseAdminClient()
        .from('market_data_dictionary_versions')
        .update({ source_sha256: sha256 })
        .eq('resource_id', params.resourceId);
      if (dictionaryHashError) throw new Error('Não foi possível vincular o hash do dicionário original: ' + dictionaryHashError.message);
    }
    return {
      url: safeUrl.toString(),
      contentType: response.headers.get('content-type') || 'application/octet-stream',
      byteLength,
      sha256,
      bytes,
      downloadedAt,
    };
  } catch (error) {
    const message = error instanceof Error && error.name === 'AbortError'
      ? 'Download do recurso excedeu o tempo limite.'
      : error instanceof Error ? error.message.slice(0, 500) : 'Falha no download do recurso.';
    try {
      await persistDownloadState({ download_status: 'failed', last_download_error: message });
    } catch {
      // Preserve the original download failure; the caller receives the state-write issue on a retry.
    }
    throw new Error(message);
  } finally {
    clearTimeout(timer);
  }
}

export interface DadosGovCatalogSearchResult {
  datasets: PublicDatasetMetadata[];
  providers: Array<{ providerId: string; status: 'sucesso' | 'vazio' | 'erro' | 'nao_configurado'; returnedCount: number; message: string }>;
  persisted: { datasets: number; resources: number };
  warnings: string[];
}

function stableStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value) ?? 'null';
  if (Array.isArray(value)) return `[${value.map((entry) => stableStringify(entry)).join(',')}]`;
  const record = value as Record<string, unknown>;
  return `{${Object.keys(record).sort().map((key) => `${JSON.stringify(key)}:${stableStringify(record[key])}`).join(',')}}`;
}

function text(value: unknown, max = 2000): string | undefined {
  if (typeof value !== 'string') return undefined;
  const result = value.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
  return result || undefined;
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function dateOnly(value: unknown): string | undefined {
  const raw = text(value, 40);
  if (!raw) return undefined;
  const date = new Date(raw);
  return Number.isFinite(date.getTime()) ? date.toISOString().slice(0, 10) : undefined;
}

function classifyDatasetNature(title: string, description = '', tags: string[] = []): PublicDatasetMetadata['dataNature'] {
  const value = normalizeText([title, description, ...tags].join(' '));
  if (/\b(iptu|cadastro imobiliario|planta generica|valor venal|cadastro tecnico)\b/.test(value)) return 'cadastro_imobiliario';
  if (/\b(ibge|sidra|censo|indice|estatistica|indicador|agregado|populacao)\b/.test(value)) return 'estatistica_agregada';
  return 'outra_referencia';
}

async function allSettledLimited<T, R>(
  items: T[],
  concurrency: number,
  mapper: (item: T) => Promise<R>,
): Promise<PromiseSettledResult<R>[]> {
  const results = new Array<PromiseSettledResult<R>>(items.length);
  let nextIndex = 0;
  const workers = Math.min(Math.max(1, concurrency), items.length);
  await Promise.all(Array.from({ length: workers }, async () => {
    while (true) {
      const index = nextIndex++;
      if (index >= items.length) return;
      try {
        results[index] = { status: 'fulfilled', value: await mapper(items[index]) };
      } catch (reason) {
        results[index] = { status: 'rejected', reason };
      }
    }
  }));
  return results;
}

function normalizeText(value: string): string {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
}

function normalizeRestDataset(item: DadosGovDatasetListItem, detail?: DadosGovDataset): PublicDatasetMetadata | null {
  const id = text(detail?.id || item.id, 180);
  const title = text(detail?.titulo || detail?.nome || item.title || item.nome, 240);
  if (!id || !title) return null;
  const tags = asArray(detail?.temas).concat(asArray(detail?.tags)).map((entry) => {
    if (typeof entry === 'string') return text(entry, 100);
    const record = asRecord(entry);
    return text(record.title || record.name || record.nome, 100);
  }).filter((value): value is string => Boolean(value));
  const rawResources = asArray(detail?.recursos) as DadosGovDatasetResource[];
  const resources = rawResources.slice(0, MAX_RESOURCES_PER_DATASET).flatMap((resource) => {
    const downloadUrl = text(resource.link || resource.url, 1800);
    if (!downloadUrl || !validateSafeOutboundHttpsUrl(downloadUrl)) return [];
    return [{
      externalId: text(resource.id, 180),
      title: text(resource.titulo || resource.title || resource.nomeArquivo, 240) || 'Recurso sem título',
      description: text(resource.descricao, 1200),
      format: text(resource.formato || resource.format || resource.tipo, 80),
      downloadUrl,
      licenseLabel: text(detail?.licenca, 240) || text(asRecord(detail?.licenca).nome || asRecord(detail?.licenca).titulo, 240),
      sizeBytes: typeof resource.tamanho === 'number' && resource.tamanho >= 0 ? resource.tamanho : undefined,
      sourceUpdatedAt: text(resource.dataUltimaAtualizacaoArquivo, 80),
      metadata: asRecord(resource),
    }];
  });
  const description = text(detail?.descricao, 5000);
  const organization = asRecord(detail?.organizacao);
  const publisher = text(detail?.organizacao, 240) || text(organization.nome || organization.name || organization.titulo, 240) || text(item.nomeOrganizacao, 240);
  return {
    catalogProvider: 'dados_gov_rest',
    externalId: id,
    title,
    publisher,
    description,
    landingUrl: `https://dados.gov.br/dados/conjuntos-dados/${encodeURIComponent(id)}`,
    licenseLabel: text(detail?.licenca, 240),
    temporalCoverageStart: dateOnly(detail?.coberturaTemporalInicio),
    temporalCoverageEnd: dateOnly(detail?.coberturaTemporalFim),
    spatialCoverage: text(detail?.valorCoberturaEspacial || detail?.coberturaEspacial, 500),
    dataNature: classifyDatasetNature(title, description, tags),
    topicTags: tags,
    sourceUpdatedAt: dateOnly(item.ultimaAlteracaoMetadados || item.ultimaAtualizacaoDados),
    metadata: { apiDetailUrl: `https://dados.gov.br/dados/api/publico/conjuntos-dados/${encodeURIComponent(id)}`, listItem: item, detail: detail || null, resourcesTruncated: rawResources.length > MAX_RESOURCES_PER_DATASET },
    resources,
  };
}

async function ckanRequest<T>(action: string, params: Record<string, string>): Promise<T> {
  const endpoint = validateSafeOutboundHttpsUrl(`${CKAN_ACTION_BASE}/${action}`, ['dados.gov.br']);
  if (!endpoint) throw new Error('Endpoint CKAN rejeitado pela política de segurança.');
  for (const [key, value] of Object.entries(params)) endpoint.searchParams.set(key, value);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12_000);
  try {
    const response = await fetch(endpoint.toString(), {
      method: 'GET',
      headers: { Accept: 'application/json', 'User-Agent': USER_AGENT },
      redirect: 'error',
      signal: controller.signal,
    });
    if (!response.ok) throw new Error(`CKAN respondeu HTTP ${response.status}.`);
    const payload = asRecord(await response.json());
    if (payload.success !== true) throw new Error('CKAN retornou success=false.');
    return payload.result as T;
  } finally {
    clearTimeout(timer);
  }
}

async function searchCkan(query: string): Promise<Record<string, unknown>[]> {
  const first = await ckanRequest<Record<string, unknown>>('package_search', { q: query, rows: String(MAX_CKAN_ROWS), start: '0' });
  const firstRows = asArray(first.results).map(asRecord);
  const total = typeof first.count === 'number' ? first.count : firstRows.length;
  if (firstRows.length < MAX_CKAN_ROWS || total <= firstRows.length) return firstRows;
  try {
    const second = await ckanRequest<Record<string, unknown>>('package_search', {
      q: query,
      rows: String(MAX_CKAN_ROWS),
      start: String(MAX_CKAN_ROWS),
    });
    return [...firstRows, ...asArray(second.results).map(asRecord)];
  } catch {
    return firstRows;
  }
}

async function showCkan(id: string): Promise<Record<string, unknown>> {
  const result = await ckanRequest<Record<string, unknown>>('package_show', { id });
  return asRecord(result);
}

function normalizeCkanDataset(raw: Record<string, unknown>, detail?: Record<string, unknown>): PublicDatasetMetadata | null {
  const source = detail || raw;
  const id = text(source.id || raw.id, 180);
  const title = text(source.title || raw.title, 240);
  if (!id || !title) return null;
  const tags = asArray(source.tags).map((tag) => text(asRecord(tag).display_name || asRecord(tag).name, 100))
    .filter((value): value is string => Boolean(value));
  const resources = asArray(source.resources).slice(0, MAX_RESOURCES_PER_DATASET).flatMap((value) => {
    const resource = asRecord(value);
    const downloadUrl = text(resource.url, 1800);
    if (!downloadUrl || !validateSafeOutboundHttpsUrl(downloadUrl)) return [];
    return [{
      externalId: text(resource.id, 180),
      title: text(resource.name || resource.description, 240) || 'Recurso sem título',
      description: text(resource.description, 1200),
      format: text(resource.format, 80),
      downloadUrl,
      licenseLabel: text(source.license_title, 240),
      sizeBytes: typeof resource.size === 'number' && resource.size >= 0 ? resource.size : undefined,
      sourceUpdatedAt: text(resource.last_modified || resource.created, 80),
      metadata: resource,
    }];
  });
  const organization = asRecord(source.organization);
  const description = text(source.notes, 5000);
  const publisher = text(organization.title || organization.name, 240);
  const tagsText = tags.join(' ');
  return {
    catalogProvider: 'dados_gov_ckan',
    externalId: id,
    title,
    publisher,
    description,
    landingUrl: text(source.url, 1800) || `https://dados.gov.br/dataset/${encodeURIComponent(id)}`,
    licenseLabel: text(source.license_title, 240),
    licenseUrl: text(source.license_url, 1800),
    temporalCoverageStart: dateOnly(asRecord(source.extras).temporal_coverage_start),
    temporalCoverageEnd: dateOnly(asRecord(source.extras).temporal_coverage_end),
    spatialCoverage: text(asRecord(source.extras).spatial_coverage, 500),
    dataNature: classifyDatasetNature(title, description, tags),
    topicTags: tags,
    sourceUpdatedAt: dateOnly(source.metadata_modified || source.revision_timestamp),
    metadata: { apiDetailUrl: `https://dados.gov.br/api/3/action/package_show?id=${encodeURIComponent(id)}`, searchResult: raw, detail: detail || null, resourcesTruncated: asArray(source.resources).length > MAX_RESOURCES_PER_DATASET },
    resources,
  };
}

export async function discoverDadosGovDatasets(terms: string[]): Promise<DadosGovCatalogSearchResult> {
  const queries = Array.from(new Set(terms.map((term) => term.trim()).filter(Boolean))).slice(0, 8);
  const datasets = new Map<string, PublicDatasetMetadata>();
  const providers: DadosGovCatalogSearchResult['providers'] = [];
  const warnings: string[] = [];

  const restResults = await allSettledLimited(queries, 3, async (query) => {
    const first = await listDadosGovDatasets({ query, page: 1, openDataOnly: true });
    const second = await listDadosGovDatasets({ query, page: 2, openDataOnly: true }).catch(() => []);
    return [...first, ...second];
  });
  const restItems = new Map<string, DadosGovDatasetListItem>();
  restResults.forEach((result) => {
    if (result.status === 'fulfilled') result.value.forEach((item) => {
      const id = text(item.id, 180);
      if (id) restItems.set(id, item);
    });
  });
  if (restItems.size) {
    const selected = [...restItems.values()].slice(0, MAX_DATASETS_PER_PROVIDER);
    const detailedItems = selected.slice(0, MAX_DETAILS_PER_PROVIDER);
    const details = await allSettledLimited(detailedItems, 4, (item) => getDadosGovDataset(String(item.id)));
    const detailById = new Map<string, DadosGovDataset>();
    details.forEach((detail, index) => {
      if (detail.status === 'fulfilled') detailById.set(String(detailedItems[index].id), detail.value);
      else warnings.push(`Não foi possível detalhar o dataset REST ${detailedItems[index].id || ''}; metadados resumidos preservados.`);
    });
    selected.forEach((item) => {
      const normalized = normalizeRestDataset(item, detailById.get(String(item.id)));
      if (normalized) datasets.set(`${normalized.catalogProvider}:${normalized.externalId}`, normalized);
    });
  }
  providers.push({
    providerId: 'dados_gov_rest',
    status: restResults.some((result) => result.status === 'fulfilled') ? (restItems.size ? 'sucesso' : 'vazio') : 'erro',
    returnedCount: restItems.size,
    message: `${restItems.size} dataset(s) descoberto(s) pela API REST oficial.`,
  });

  const ckanResults = await allSettledLimited(queries, 3, searchCkan);
  const ckanItems = new Map<string, Record<string, unknown>>();
  ckanResults.forEach((result) => {
    if (result.status === 'fulfilled') result.value.forEach((item) => {
      const id = text(item.id, 180);
      if (id) ckanItems.set(id, item);
    });
  });
  const ckanSelected = [...ckanItems.values()].slice(0, MAX_DATASETS_PER_PROVIDER);
  const ckanDetailItems = ckanSelected
    .filter((item) => asArray(item.resources).length === 0)
    .slice(0, MAX_DETAILS_PER_PROVIDER);
  const ckanDetails = await allSettledLimited(ckanDetailItems, 4, (item) => showCkan(String(item.id)));
  const ckanDetailById = new Map<string, Record<string, unknown>>();
  ckanDetails.forEach((detail, index) => {
    if (detail.status === 'fulfilled') ckanDetailById.set(String(ckanDetailItems[index].id), detail.value);
    else warnings.push(`Não foi possível detalhar o dataset CKAN ${ckanDetailItems[index].id || ''}; metadados resumidos preservados.`);
  });
  ckanSelected.forEach((item) => {
    const normalized = normalizeCkanDataset(item, ckanDetailById.get(String(item.id)));
    if (normalized) datasets.set(`${normalized.catalogProvider}:${normalized.externalId}`, normalized);
  });
  providers.push({
    providerId: 'dados_gov_ckan',
    status: ckanResults.some((result) => result.status === 'fulfilled') ? (ckanItems.size ? 'sucesso' : 'vazio') : 'erro',
    returnedCount: ckanItems.size,
    message: `${ckanItems.size} dataset(s) descoberto(s) pelo catálogo CKAN; recursos permanecem separados dos registros individuais.`,
  });

  const normalizedDatasets = [...datasets.values()].slice(0, MAX_DATASETS);
  if (restItems.size > MAX_DATASETS_PER_PROVIDER || ckanItems.size > MAX_DATASETS_PER_PROVIDER) {
    warnings.push(`Catálogo limitado aos primeiros ${MAX_DATASETS_PER_PROVIDER} datasets por catálogo e ${MAX_DATASETS} no total por execução; refinie os termos para ampliar a descoberta.`);
  }
  if (normalizedDatasets.some((dataset) => dataset.metadata.resourcesTruncated === true)) {
    warnings.push(`Recursos limitados a ${MAX_RESOURCES_PER_DATASET} por dataset nesta execução.`);
  }
  const persisted = await persistDadosGovCatalog(normalizedDatasets);
  if (!persisted.available && normalizedDatasets.length) {
    warnings.push('Catálogo descoberto, mas não persistido: Supabase service role não configurado neste ambiente.');
  } else if (persisted.error) {
    warnings.push('Falha ao persistir parte do catálogo público; a descoberta não foi promovida a candidato imobiliário.');
  }
  return { datasets: normalizedDatasets, providers, persisted: { datasets: persisted.datasets, resources: persisted.resources }, warnings };
}

async function persistDadosGovCatalog(datasets: PublicDatasetMetadata[]): Promise<{ available: boolean; datasets: number; resources: number; error?: string }> {
  if (!datasets.length) return { available: isSupabaseAdminConfigured(), datasets: 0, resources: 0 };
  if (!isSupabaseAdminConfigured()) return { available: false, datasets: 0, resources: 0 };
  const db = getSupabaseAdminClient();
  let datasetCount = 0;
  let resourceCount = 0;
  try {
    for (const dataset of datasets) {
      const hash = createHash('sha256').update(stableStringify(dataset.metadata)).digest('hex');
      const { data: existingDataset } = await db.from('market_data_datasets')
        .select('id,metadata_sha256,license_review_status')
        .eq('catalog_provider', dataset.catalogProvider)
        .eq('external_dataset_id', dataset.externalId)
        .maybeSingle();
      const sameMetadata = existingDataset?.metadata_sha256 === hash;
      const licenseReviewStatus = sameMetadata
        ? existingDataset?.license_review_status || 'unknown'
        : dataset.licenseLabel ? 'pending' : 'unknown';
      const row = {
        catalog_provider: dataset.catalogProvider,
        external_dataset_id: dataset.externalId,
        title: dataset.title,
        publisher: dataset.publisher || null,
        description: dataset.description || null,
        landing_url: dataset.landingUrl,
        license_label: dataset.licenseLabel || null,
        license_url: dataset.licenseUrl || null,
        license_review_status: licenseReviewStatus,
        temporal_coverage_start: dataset.temporalCoverageStart || null,
        temporal_coverage_end: dataset.temporalCoverageEnd || null,
        spatial_coverage: dataset.spatialCoverage || null,
        data_nature: dataset.dataNature,
        topic_tags: dataset.topicTags,
        source_updated_at: dataset.sourceUpdatedAt || null,
        metadata_sha256: hash,
        source_metadata: dataset.metadata,
        last_seen_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };
      const { data, error } = await db.from('market_data_datasets').upsert(row, { onConflict: 'catalog_provider,external_dataset_id' }).select('id').single();
      if (error || !data?.id) throw new Error(error?.message || 'Dataset não persistido.');
      datasetCount++;
      for (const resource of dataset.resources) {
        const { data: existingResource } = await db.from('market_data_resources')
          .select('resource_metadata,download_status,parse_status,content_sha256,downloaded_at,parsed_at,last_download_error,parse_summary')
          .eq('dataset_id', data.id)
          .eq('download_url', resource.downloadUrl)
          .maybeSingle();
        const sameResourceMetadata = stableStringify(existingResource?.resource_metadata ?? null) === stableStringify(resource.metadata);
        const { error: resourceError } = await db.from('market_data_resources').upsert({
          dataset_id: data.id,
          external_resource_id: resource.externalId || null,
          title: resource.title,
          description: resource.description || null,
          format: resource.format || null,
          download_url: resource.downloadUrl,
          license_label: resource.licenseLabel || dataset.licenseLabel || null,
          size_bytes: resource.sizeBytes ?? null,
          source_updated_at: dateOnly(resource.sourceUpdatedAt) || null,
          resource_metadata: resource.metadata,
          download_status: sameResourceMetadata ? existingResource?.download_status || 'not_started' : 'not_started',
          parse_status: sameResourceMetadata ? existingResource?.parse_status || 'not_started' : 'not_started',
          content_sha256: sameResourceMetadata ? existingResource?.content_sha256 ?? null : null,
          downloaded_at: sameResourceMetadata ? existingResource?.downloaded_at ?? null : null,
          parsed_at: sameResourceMetadata ? existingResource?.parsed_at ?? null : null,
          last_download_error: sameResourceMetadata ? existingResource?.last_download_error ?? null : null,
          parse_summary: sameResourceMetadata ? existingResource?.parse_summary ?? {} : {},
          last_seen_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        }, { onConflict: 'dataset_id,download_url' });
        if (resourceError) throw new Error(resourceError.message);
        resourceCount++;
      }
    }
    return { available: true, datasets: datasetCount, resources: resourceCount };
  } catch (error) {
    return { available: true, datasets: datasetCount, resources: resourceCount, error: error instanceof Error ? error.message : 'Erro ao persistir catálogo.' };
  }
}
