import { createHash } from 'node:crypto';
import { getSupabaseAdminClient, isSupabaseAdminConfigured } from './supabaseAdmin.ts';

/**
 * Adaptadores versionados para interpretar datasets ITBI a partir do dicionário
 * publicado pelo órgão responsável. Este módulo nunca produz MarketSample.
 * Registros só podem virar evidência individual após validar a semântica do dataset,
 * a unidade integral transacionada e a licença do recurso.
 */
export type ItbiDatasetKey = 'porto_alegre_itbi' | 'belo_horizonte_itbi_reports';

export interface ItbiDictionaryAdapter {
  datasetKey: ItbiDatasetKey;
  publisher: string;
  datasetId: string;
  dictionaryVersion: string;
  dictionaryUrl: string;
  fieldMapping: Record<string, string>;
  semanticRules: Record<string, string>;
  comparablePolicy: {
    eligible: false;
    reason: string;
  };
}

export interface ItbiRecordInterpretation {
  datasetKey: ItbiDatasetKey;
  dictionaryVersion: string;
  sourceRowKey?: string;
  sourceRowNumber?: number;
  canonicalRowSha256?: string;
  transactionDate?: string;
  declaredPrice?: number;
  taxBaseValue?: number;
  landAreaTotal?: number;
  acquiredBuiltArea?: number;
  acquiredUnitsAreaSum?: number;
  neighborhood?: string;
  address?: string;
  propertyTypeCode?: string;
  status?: string;
  sourceFields: Record<string, unknown>;
  eligibleForComparable: false;
  exclusionReasons: string[];
}

export const ITBI_DICTIONARY_ADAPTERS: Record<ItbiDatasetKey, ItbiDictionaryAdapter> = {
  porto_alegre_itbi: {
    datasetKey: 'porto_alegre_itbi',
    publisher: 'Prefeitura de Porto Alegre — Receita Municipal',
    datasetId: 'dd8ee5be-06f4-4107-a3bf-5e15aebba6c1',
    dictionaryVersion: 'published-current',
    dictionaryUrl: 'https://dadosabertos.poa.br/dataset/dd8ee5be-06f4-4107-a3bf-5e15aebba6c1/resource/b0fe9643-82bb-4b91-be26-b6292b7aeac7/download/dicionario-de-dados.pdf',
    fieldMapping: {
      sourceRowKey: 'numero_guia',
      paymentDate: 'data_pagamento',
      taxBaseValue: 'base_de_calculo',
      transferredPercentage: 'perc_transmitido',
      totalLandArea: 'area_total_terreno',
      totalBuiltArea: 'area_constr_total',
      privateBuiltArea: 'area_constr_privativa',
      constructionYear: 'ano_construcao',
      registryNumber: 'n_matricula_reg_imoveis',
      neighborhood: 'bairro',
      address: 'logradouro+n_endereco+n_unidade+complemento_endereco',
      postalCode: 'cep',
      status: 'situacao',
    },
    semanticRules: {
      base_de_calculo: 'Base de cálculo da guia de ITBI; não é preço declarado da transação.',
      data_pagamento: 'Data de pagamento da guia; não assumir como data do negócio sem confirmação documental.',
      area_constr_privativa: 'Área construída privativa constante no documento de propriedade; guia pode representar mais de uma unidade.',
      multipleUnits: 'Guias com mais de uma unidade podem repetir o número da guia e apresentar base_de_calculo apenas na primeira linha.',
    },
    comparablePolicy: {
      eligible: false,
      reason: 'O dicionário não fornece preço de aquisição declarado. base_de_calculo não pode ser usado como preço de transação.',
    },
  },
  belo_horizonte_itbi_reports: {
    datasetKey: 'belo_horizonte_itbi_reports',
    publisher: 'Prefeitura de Belo Horizonte — Secretaria Municipal de Fazenda',
    datasetId: '0e13bf71-5355-47ce-8607-966413b08c0a',
    dictionaryVersion: '2025-01',
    dictionaryUrl: 'https://ckan.pbh.gov.br/dataset/0e13bf71-5355-47ce-8607-966413b08c0a/resource/2e0419d2-068b-43a7-8b3b-ad3b4f3fefd9/download/dicionario_de_dados_itbi_relatorios_atualizado_2025_01.pdf',
    fieldMapping: {
      address: 'Endereço',
      neighborhood: 'Bairro',
      constructionYear: 'Ano Construção Unidade',
      totalLandArea: 'Área Terreno Total',
      acquiredBuiltArea: 'Área Construída Adquirida',
      acquiredUnitsAreaSum: 'Área Adquirida Unidades Somadas',
      declaredPrice: 'Valor Declarado',
      taxBaseValue: 'Valor Base Cálculo',
      constructionType: 'Tipo Construtivo Preponderante',
      occupancyType: 'Descrição Tipo Ocupação Unidade',
      transactionDate: 'Data Quitação Transação',
      zoning: 'Zona Uso ITBI',
    },
    semanticRules: {
      declaredPrice: 'Valor de aquisição declarado pelo contribuinte; não confundir com Valor Base Cálculo.',
      taxBaseValue: 'Valor venal dos bens ou direitos transmitidos em condições normais de mercado; não substituir o preço declarado.',
      acquiredBuiltArea: 'Resultado da aplicação do percentual adquirido pela área de construção da unidade; não representa necessariamente a área integral.',
      acquiredUnitsAreaSum: 'Somatório de áreas de unidades nos casos descritos no dicionário; não assumir uma única unidade autônoma.',
      transactionDate: 'Data em que o ITBI foi quitado.',
    },
    comparablePolicy: {
      eligible: false,
      reason: 'A área publicada é proporcionalmente adquirida ou agregada entre unidades; o dicionário não prova a área integral da unidade transacionada.',
    },
  },
};

function stableStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value) ?? 'null';
  if (Array.isArray(value)) return `[${value.map((entry) => stableStringify(entry)).join(',')}]`;
  const record = value as Record<string, unknown>;
  return `{${Object.keys(record).sort().map((key) => `${JSON.stringify(key)}:${stableStringify(record[key])}`).join(',')}}`;
}

function normalizedKey(value: string): string {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

function getField(row: Record<string, unknown>, ...names: string[]): unknown {
  const entries = new Map(Object.entries(row).map(([key, value]) => [normalizedKey(key), value]));
  for (const name of names) {
    const value = entries.get(normalizedKey(name));
    if (value !== undefined && value !== null && String(value).trim() !== '') return value;
  }
  return undefined;
}

function parsePositiveNumber(value: unknown): number | undefined {
  if (typeof value === 'number') return Number.isFinite(value) && value > 0 ? value : undefined;
  if (typeof value !== 'string') return undefined;
  const cleaned = value.trim().replace(/[^\d,.-]/g, '');
  if (!cleaned) return undefined;
  const normalized = cleaned.includes(',') && cleaned.includes('.')
    ? cleaned.lastIndexOf(',') > cleaned.lastIndexOf('.') ? cleaned.replace(/\./g, '').replace(',', '.') : cleaned.replace(/,/g, '')
    : cleaned.includes(',') ? cleaned.replace(',', '.') : cleaned;
  const parsed = Number(normalized);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : undefined;
}

function parseDate(value: unknown): string | undefined {
  if (typeof value !== 'string' || !value.trim()) return undefined;
  const raw = value.trim();
  const br = raw.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (br) return `${br[3]}-${br[2]}-${br[1]}`;
  const date = new Date(raw);
  return Number.isFinite(date.getTime()) ? date.toISOString().slice(0, 10) : undefined;
}

function stringValue(value: unknown): string | undefined {
  return typeof value === 'string' || typeof value === 'number' ? String(value).trim() || undefined : undefined;
}

export function interpretItbiRecord(datasetKey: ItbiDatasetKey, row: Record<string, unknown>): ItbiRecordInterpretation {
  const adapter = ITBI_DICTIONARY_ADAPTERS[datasetKey];
  const sourceRowKey = stringValue(getField(row, 'numero_guia', 'Número da guia', 'id', 'codigo'));
  const isPoa = datasetKey === 'porto_alegre_itbi';
  const declaredPrice = isPoa ? undefined : parsePositiveNumber(getField(row, 'Valor Declarado'));
  const taxBaseValue = isPoa
    ? parsePositiveNumber(getField(row, 'base_de_calculo'))
    : parsePositiveNumber(getField(row, 'Valor Base Cálculo'));
  const transactionDate = isPoa
    ? parseDate(getField(row, 'data_pagamento'))
    : parseDate(getField(row, 'Data Quitação Transação'));
  const landAreaTotal = parsePositiveNumber(getField(row, isPoa ? 'area_total_terreno' : 'Área Terreno Total'));
  const acquiredBuiltArea = parsePositiveNumber(getField(row, isPoa ? 'area_constr_privativa' : 'Área Construída Adquirida'));
  const acquiredUnitsAreaSum = isPoa ? undefined : parsePositiveNumber(getField(row, 'Área Adquirida Unidades Somadas'));
  const neighborhood = stringValue(getField(row, isPoa ? 'bairro' : 'Bairro'));
  const address = isPoa
    ? [getField(row, 'logradouro'), getField(row, 'n_endereco'), getField(row, 'n_unidade'), getField(row, 'complemento_endereco')].map(stringValue).filter(Boolean).join(', ') || undefined
    : stringValue(getField(row, 'Endereço'));
  const status = stringValue(getField(row, isPoa ? 'situacao' : 'Situação'));
  const propertyTypeCode = stringValue(getField(row, 'Tipo Construtivo Preponderante'));
  const exclusionReasons = [adapter.comparablePolicy.reason];
  if (!transactionDate) exclusionReasons.push('Data de quitação/transação ausente ou inválida.');
  if (!declaredPrice) exclusionReasons.push('Preço de aquisição declarado não disponível com semântica confirmada.');
  if (status && /cancelad/i.test(status)) exclusionReasons.push('Guia consta como cancelada.');
  return {
    datasetKey,
    dictionaryVersion: adapter.dictionaryVersion,
    sourceRowKey,
    transactionDate,
    declaredPrice,
    taxBaseValue,
    landAreaTotal,
    acquiredBuiltArea,
    acquiredUnitsAreaSum,
    neighborhood,
    address,
    propertyTypeCode,
    status,
    sourceFields: { ...row },
    eligibleForComparable: false,
    exclusionReasons: Array.from(new Set(exclusionReasons)),
  };
}

function parseDelimitedRows(content: string): Record<string, unknown>[] {
  const text = content.replace(/^\uFEFF/, '');
  const firstLine = text.split(/\r?\n/, 1)[0] || '';
  const delimiter = (firstLine.match(/;/g) || []).length > (firstLine.match(/,/g) || []).length ? ';' : ',';
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let index = 0; index < text.length; index++) {
    const character = text[index];
    if (character === '"' && quoted && text[index + 1] === '"') {
      cell += '"';
      index++;
    } else if (character === '"') {
      quoted = !quoted;
    } else if (character === delimiter && !quoted) {
      row.push(cell);
      cell = '';
    } else if ((character === '\n' || character === '\r') && !quoted) {
      if (character === '\r' && text[index + 1] === '\n') index++;
      row.push(cell);
      if (row.some((value) => value.trim())) rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += character;
    }
  }
  row.push(cell);
  if (row.some((value) => value.trim())) rows.push(row);
  const headers = rows.shift()?.map((header) => header.trim()) || [];
  return rows.map((values) => Object.fromEntries(headers.map((header, index) => [header, values[index] ?? ''])));
}

export function parseItbiDelimitedResource(datasetKey: ItbiDatasetKey, content: string): ItbiRecordInterpretation[] {
  return parseDelimitedRows(content).map((row, index) => ({
    ...interpretItbiRecord(datasetKey, row),
    sourceRowNumber: index + 2,
    canonicalRowSha256: createHash('sha256').update(JSON.stringify(row)).digest('hex'),
  }));
}

export async function persistKnownItbiDictionaries(): Promise<{
  available: boolean;
  datasets: number;
  resources: number;
  dictionaries: number;
  error?: string;
}> {
  if (!isSupabaseAdminConfigured()) return { available: false, datasets: 0, resources: 0, dictionaries: 0 };
  const db = getSupabaseAdminClient();
  const records = [
    {
      key: 'porto_alegre_itbi' as const,
      title: 'Dados Abertos ITBI — Porto Alegre',
      publisher: 'Prefeitura de Porto Alegre — Receita Municipal',
      description: 'Conjunto municipal de guias de ITBI. O dicionário descreve base_de_calculo como base de cálculo da guia, não preço declarado de aquisição.',
      landingUrl: 'https://dadosabertos.poa.br/dataset/dd8ee5be-06f4-4107-a3bf-5e15aebba6c1',
      resources: [{
        id: 'b0fe9643-82bb-4b91-be26-b6292b7aeac7',
        title: 'Dicionário de Dados — ITBI Porto Alegre',
        format: 'PDF',
        url: 'https://dadosabertos.poa.br/dataset/dd8ee5be-06f4-4107-a3bf-5e15aebba6c1/resource/b0fe9643-82bb-4b91-be26-b6292b7aeac7/download/dicionario-de-dados.pdf',
        kind: 'dictionary',
      }],
    },
    {
      key: 'belo_horizonte_itbi_reports' as const,
      title: 'ITBI Relatórios — Belo Horizonte',
      publisher: 'Prefeitura de Belo Horizonte — Secretaria Municipal de Fazenda',
      description: 'Relatórios mensais de ITBI quitado. O dicionário separa Valor Declarado, Valor Base Cálculo e áreas adquiridas.',
      landingUrl: 'https://dados.pbh.gov.br/dataset/itbi-relatorios',
      resources: [
        {
          id: '2e0419d2-068b-43a7-8b3b-ad3b4f3fefd9',
          title: 'Dicionário de Dados ITBI Relatórios atualizado em 01/2025',
          format: 'PDF',
          url: 'https://ckan.pbh.gov.br/dataset/0e13bf71-5355-47ce-8607-966413b08c0a/resource/2e0419d2-068b-43a7-8b3b-ad3b4f3fefd9/download/dicionario_de_dados_itbi_relatorios_atualizado_2025_01.pdf',
          kind: 'dictionary',
        },
        {
          id: '7f8955aa-0b30-4157-bbc2-7dd444941728',
          title: 'ITBI Relatórios — 01/2008 a 05/2024',
          format: 'CSV',
          url: 'https://dados.pbh.gov.br/dataset/itbi-relatorios/resource/7f8955aa-0b30-4157-bbc2-7dd444941728/download/pda_itbi_relatorio_200801_a_202405.csv',
          kind: 'data_resource',
        },
      ],
    },
  ];
  let datasetCount = 0;
  let resourceCount = 0;
  let dictionaryCount = 0;
  try {
    for (const record of records) {
      const adapter = ITBI_DICTIONARY_ADAPTERS[record.key];
      const sourceMetadata = {
        datasetKey: record.key,
        dictionaryUrl: adapter.dictionaryUrl,
        dictionaryVersion: adapter.dictionaryVersion,
        semanticRules: adapter.semanticRules,
        comparabilityPolicy: adapter.comparablePolicy,
      };
      const metadataHash = createHash('sha256').update(stableStringify(sourceMetadata)).digest('hex');
      const { data: existingDataset } = await db.from('market_data_datasets')
        .select('id,metadata_sha256,license_review_status')
        .eq('catalog_provider', 'municipal_ckan')
        .eq('external_dataset_id', adapter.datasetId)
        .maybeSingle();
      const sameDatasetMetadata = existingDataset?.metadata_sha256 === metadataHash;
      const licenseReviewStatus = sameDatasetMetadata
        ? existingDataset?.license_review_status || 'unknown'
        : 'unknown';
      const { data: dataset, error: datasetError } = await db.from('market_data_datasets').upsert({
        catalog_provider: 'municipal_ckan',
        external_dataset_id: adapter.datasetId,
        title: record.title,
        publisher: record.publisher,
        description: record.description,
        landing_url: record.landingUrl,
        license_review_status: licenseReviewStatus,
        data_nature: 'outra_referencia',
        topic_tags: ['ITBI', 'transações imobiliárias'],
        metadata_sha256: metadataHash,
        source_metadata: sourceMetadata,
        last_seen_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      }, { onConflict: 'catalog_provider,external_dataset_id' }).select('id').single();
      if (datasetError || !dataset?.id) throw new Error(datasetError?.message || 'Dataset ITBI não persistido.');
      datasetCount++;
      let dictionaryResourceId: string | undefined;
      for (const resource of record.resources) {
        const resourceMetadata = { kind: resource.kind, datasetKey: record.key };
        const { data: existingResource } = await db.from('market_data_resources')
          .select('resource_metadata,download_status,parse_status,content_sha256,downloaded_at,parsed_at,last_download_error,parse_summary')
          .eq('dataset_id', dataset.id)
          .eq('download_url', resource.url)
          .maybeSingle();
        const sameResourceMetadata = stableStringify(existingResource?.resource_metadata ?? null) === stableStringify(resourceMetadata);
        const { data: savedResource, error: resourceError } = await db.from('market_data_resources').upsert({
          dataset_id: dataset.id,
          external_resource_id: resource.id,
          title: resource.title,
          format: resource.format,
          download_url: resource.url,
          resource_metadata: resourceMetadata,
          download_status: sameResourceMetadata ? existingResource?.download_status || 'not_started' : 'not_started',
          parse_status: sameResourceMetadata ? existingResource?.parse_status || 'not_started' : 'not_started',
          content_sha256: sameResourceMetadata ? existingResource?.content_sha256 ?? null : null,
          downloaded_at: sameResourceMetadata ? existingResource?.downloaded_at ?? null : null,
          parsed_at: sameResourceMetadata ? existingResource?.parsed_at ?? null : null,
          last_download_error: sameResourceMetadata ? existingResource?.last_download_error ?? null : null,
          parse_summary: sameResourceMetadata ? existingResource?.parse_summary ?? {} : {},
          last_seen_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        }, { onConflict: 'dataset_id,download_url' }).select('id').single();
        if (resourceError || !savedResource?.id) throw new Error(resourceError?.message || 'Recurso ITBI não persistido.');
        resourceCount++;
        if (resource.kind === 'dictionary') dictionaryResourceId = savedResource.id;
      }
      const mappingPayload = {
        fieldMapping: adapter.fieldMapping,
        semanticRules: adapter.semanticRules,
        comparabilityPolicy: adapter.comparablePolicy,
      };
      const mappingHash = createHash('sha256').update(stableStringify(mappingPayload)).digest('hex');
      const { data: existingDictionary } = await db.from('market_data_dictionary_versions')
        .select('mapping_sha256,source_sha256,review_status,reviewed_by,reviewed_at')
        .eq('dataset_id', dataset.id)
        .eq('version', adapter.dictionaryVersion)
        .maybeSingle();
      const sameDictionaryMapping = existingDictionary?.mapping_sha256 === mappingHash;
      const { error: dictionaryError } = await db.from('market_data_dictionary_versions').upsert({
        dataset_id: dataset.id,
        resource_id: dictionaryResourceId || null,
        version: adapter.dictionaryVersion,
        source_url: adapter.dictionaryUrl,
        source_sha256: existingDictionary?.source_sha256 ?? null,
        mapping_sha256: mappingHash,
        field_mapping: adapter.fieldMapping,
        semantic_rules: adapter.semanticRules,
        comparability_policy: adapter.comparablePolicy,
        review_status: sameDictionaryMapping ? existingDictionary?.review_status || 'pending' : 'pending',
        reviewed_by: sameDictionaryMapping ? existingDictionary?.reviewed_by ?? null : null,
        reviewed_at: sameDictionaryMapping ? existingDictionary?.reviewed_at ?? null : null,
      }, { onConflict: 'dataset_id,version' });
      if (dictionaryError) throw new Error(dictionaryError.message);
      dictionaryCount++;
    }
    return { available: true, datasets: datasetCount, resources: resourceCount, dictionaries: dictionaryCount };
  } catch (error) {
    return {
      available: true,
      datasets: datasetCount,
      resources: resourceCount,
      dictionaries: dictionaryCount,
      error: error instanceof Error ? error.message : 'Falha ao persistir dicionários ITBI.',
    };
  }
}

export async function parseAndRecordItbiResource(params: {
  datasetKey: ItbiDatasetKey;
  resourceId: string;
  content: string;
}): Promise<ItbiRecordInterpretation[]> {
  if (!isSupabaseAdminConfigured()) throw new Error('Parsing de recursos oficiais exige Supabase server-side configurado.');
  const db = getSupabaseAdminClient();
  const { data: resource, error: resourceError } = await db.from('market_data_resources')
    .select('download_status,content_sha256,format,resource_metadata')
    .eq('id', params.resourceId)
    .maybeSingle();
  if (resourceError || !resource) throw new Error(resourceError?.message || 'Recurso de dados não encontrado no catálogo.');
  if (resource.download_status !== 'downloaded' || !resource.content_sha256) {
    throw new Error('O recurso precisa concluir o download e registrar seu SHA-256 antes do parsing.');
  }
  if (String(resource.format || '').toLowerCase() !== 'csv') {
    throw new Error('O adaptador ITBI atual aceita somente recursos CSV.');
  }
  const resourceMetadata = resource.resource_metadata && typeof resource.resource_metadata === 'object'
    ? resource.resource_metadata as Record<string, unknown>
    : {};
  if (resourceMetadata.datasetKey !== params.datasetKey || resourceMetadata.kind !== 'data_resource') {
    throw new Error('O recurso não pertence ao adaptador/dataset ITBI solicitado.');
  }

  try {
    const records = parseItbiDelimitedResource(params.datasetKey, params.content);
    const parsedAt = new Date().toISOString();
    const summary = {
      parser: 'itbi_dictionary_adapter',
      datasetKey: params.datasetKey,
      dictionaryVersion: ITBI_DICTIONARY_ADAPTERS[params.datasetKey].dictionaryVersion,
      resourceSha256: resource.content_sha256,
      recordCount: records.length,
      eligibleForComparable: records.filter((record) => record.eligibleForComparable).length,
      excludedForComparability: records.filter((record) => !record.eligibleForComparable).length,
      missingDeclaredPrice: records.filter((record) => !record.declaredPrice).length,
      missingTransactionDate: records.filter((record) => !record.transactionDate).length,
      parsedAt,
    };
    const { error } = await db.from('market_data_resources').update({
      parse_status: 'parsed',
      parsed_at: parsedAt,
      parse_summary: summary,
    }).eq('id', params.resourceId);
    if (error) throw new Error('Não foi possível registrar o parsing do recurso ITBI: ' + error.message);
    return records;
  } catch (error) {
    const message = error instanceof Error ? error.message.slice(0, 500) : 'Falha no parsing ITBI.';
    await db.from('market_data_resources').update({
      parse_status: 'failed',
      parsed_at: new Date().toISOString(),
      parse_summary: { datasetKey: params.datasetKey, error: message },
    }).eq('id', params.resourceId);
    throw error;
  }
}

export function getItbiDictionaryAdapter(datasetKey: ItbiDatasetKey): ItbiDictionaryAdapter {
  return ITBI_DICTIONARY_ADAPTERS[datasetKey];
}
