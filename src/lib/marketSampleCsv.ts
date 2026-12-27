import { parseLocaleNumber } from './brazilianInputMasks';

export interface ParsedMarketSampleCsvRow {
  lineNumber: number;
  code?: string;
  source: string;
  totalPrice: number;
  area: number;
  transactionType: 'oferta' | 'transacao';
  locationIndex?: number;
  ageYears?: number;
  factorOffer: number;
  factorOfferJustification?: string;
  factorLocation: number;
  factorConservation: number;
  factorArea: number;
  listingUrl?: string;
  externalId?: string;
}

export interface MarketSampleCsvParseResult {
  rows: ParsedMarketSampleCsvRow[];
  errors: string[];
  delimiter: ';' | ',' | '\t';
  totalRows: number;
}

function normalizeHeader(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

function detectDelimiter(text: string): ';' | ',' | '\t' {
  const firstLine = text.split(/\r?\n/, 1)[0] ?? '';
  const counts = { ';': 0, ',': 0, '\t': 0 };
  let quoted = false;
  for (let i = 0; i < firstLine.length; i++) {
    const char = firstLine[i];
    if (char === '"') {
      if (quoted && firstLine[i + 1] === '"') i++;
      else quoted = !quoted;
    } else if (!quoted && char in counts) {
      counts[char as keyof typeof counts]++;
    }
  }
  if (counts['\t'] > counts[';'] && counts['\t'] >= counts[',']) return '\t';
  if (counts[','] > counts[';']) return ',';
  return ';';
}

function parseDelimitedRows(text: string, delimiter: string): Array<{ lineNumber: number; values: string[] }> {
  const rows: Array<{ lineNumber: number; values: string[] }> = [];
  let values: string[] = [];
  let cell = '';
  let quoted = false;
  let lineNumber = 1;
  let rowLineNumber = 1;

  const pushCell = () => {
    values.push(cell.trim());
    cell = '';
  };
  const pushRow = () => {
    pushCell();
    if (values.some((value) => value.length > 0)) rows.push({ lineNumber: rowLineNumber, values });
    values = [];
    rowLineNumber = lineNumber + 1;
  };

  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (char === '"') {
      if (quoted && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else {
        quoted = !quoted;
      }
      continue;
    }
    if (!quoted && char === delimiter) {
      pushCell();
      continue;
    }
    if (!quoted && (char === '\n' || char === '\r')) {
      if (char === '\r' && text[i + 1] === '\n') i++;
      pushRow();
      lineNumber++;
      continue;
    }
    cell += char;
    if (char === '\n') lineNumber++;
  }

  if (cell.length > 0 || values.length > 0) pushRow();
  return rows;
}

const HEADER_ALIASES: Record<string, string[]> = {
  code: ['codigo', 'code', 'amostra', 'sample_code'],
  source: ['fonte', 'origem', 'source', 'source_name'],
  totalPrice: ['preco_total', 'preco', 'valor_total', 'total_price', 'price'],
  area: ['area_m2', 'area', 'metragem', 'area_privativa', 'area_construida'],
  transactionType: ['tipo', 'natureza', 'transaction_type', 'tipo_transacao'],
  locationIndex: ['indice_localizacao', 'location_index'],
  ageYears: ['idade', 'idade_anos', 'age_years'],
  factorOffer: ['fator_oferta', 'factor_offer'],
  factorOfferJustification: ['justificativa_fator_oferta', 'justificativa_oferta', 'factor_offer_justification'],
  factorLocation: ['fator_localizacao', 'factor_location'],
  factorConservation: ['fator_conservacao', 'factor_conservation'],
  factorArea: ['fator_area', 'factor_area'],
  listingUrl: ['url', 'url_anuncio', 'link', 'listing_url'],
  externalId: ['id_externo', 'external_id'],
};

function parseTransactionType(value: string): 'oferta' | 'transacao' | undefined {
  const normalized = normalizeHeader(value);
  if (normalized.includes('transac') || normalized === 'venda_realizada' || normalized === 'transaction' || normalized === 'sale') return 'transacao';
  if (normalized.includes('oferta') || normalized.includes('anuncio') || normalized === 'offer') return 'oferta';
  return undefined;
}

export function parseMarketSampleCsv(text: string): MarketSampleCsvParseResult {
  const delimiter = detectDelimiter(text);
  const parsedRows = parseDelimitedRows(text.replace(/^\uFEFF/, ''), delimiter);
  const first = parsedRows[0];
  if (!first) return { rows: [], errors: ['A planilha está vazia.'], delimiter, totalRows: 0 };

  const normalizedHeaders = first.values.map(normalizeHeader);
  const allHeaderAliases = Object.values(HEADER_ALIASES).flat();
  const hasHeader = normalizedHeaders.some((header) => allHeaderAliases.includes(header));
  const headerIndex = new Map<string, number>();
  if (hasHeader) {
    for (const [field, aliases] of Object.entries(HEADER_ALIASES)) {
      const index = normalizedHeaders.findIndex((header) => aliases.includes(header));
      if (index >= 0) headerIndex.set(field, index);
    }
  }

  const dataRows = hasHeader ? parsedRows.slice(1) : parsedRows;
  const rows: ParsedMarketSampleCsvRow[] = [];
  const errors: string[] = [];
  const get = (values: string[], field: string, legacyIndex: number): string => {
    const index = hasHeader ? headerIndex.get(field) : legacyIndex;
    return index === undefined ? '' : values[index] ?? '';
  };

  for (const row of dataRows) {
    const values = row.values;
    const code = get(values, 'code', 0);
    const source = get(values, 'source', 1);
    const priceRaw = get(values, 'totalPrice', 2);
    const areaRaw = get(values, 'area', 3);
    const typeRaw = get(values, 'transactionType', 4);
    const totalPrice = parseLocaleNumber(priceRaw);
    const area = parseLocaleNumber(areaRaw);
    const transactionType = parseTransactionType(typeRaw);
    const locationIndex = parseLocaleNumber(get(values, 'locationIndex', 5));
    const ageYears = parseLocaleNumber(get(values, 'ageYears', 6));
    const suppliedFactorOffer = parseLocaleNumber(get(values, 'factorOffer', 7));
    const factorOfferJustification = get(values, 'factorOfferJustification', 8);
    const factorLocation = parseLocaleNumber(get(values, 'factorLocation', 9)) ?? 1;
    const factorConservation = parseLocaleNumber(get(values, 'factorConservation', 10)) ?? 1;
    const factorArea = parseLocaleNumber(get(values, 'factorArea', 11)) ?? 1;

    const rowErrors: string[] = [];
    if (!source) rowErrors.push('fonte ausente');
    if (totalPrice === undefined || totalPrice <= 0) rowErrors.push('preço total inválido');
    if (area === undefined || area <= 0) rowErrors.push('área inválida');
    if (!transactionType) rowErrors.push('tipo deve ser oferta ou transação');
    if (transactionType === 'oferta' && (suppliedFactorOffer === undefined || suppliedFactorOffer <= 0)) rowErrors.push('fator de oferta ausente ou inválido');
    if (transactionType === 'oferta' && !factorOfferJustification.trim()) rowErrors.push('justificativa do fator de oferta ausente');
    if (transactionType === 'transacao' && suppliedFactorOffer !== undefined && Math.abs(suppliedFactorOffer - 1) > 1e-9) rowErrors.push('transações devem usar fator de oferta 1,00');
    if (factorLocation <= 0 || factorConservation <= 0 || factorArea <= 0) rowErrors.push('fatores de localização, conservação e área devem ser maiores que zero');

    if (rowErrors.length > 0) {
      errors.push('Linha ' + row.lineNumber + ': ' + rowErrors.join('; ') + '.');
      continue;
    }

    rows.push({
      lineNumber: row.lineNumber,
      code: code || undefined,
      source,
      totalPrice: totalPrice!,
      area: area!,
      transactionType: transactionType!,
      locationIndex,
      ageYears,
      factorOffer: transactionType === 'transacao' ? 1 : suppliedFactorOffer!,
      factorOfferJustification: transactionType === 'oferta' ? factorOfferJustification.trim() : undefined,
      factorLocation,
      factorConservation,
      factorArea,
      listingUrl: get(values, 'listingUrl', 12) || undefined,
      externalId: get(values, 'externalId', 13) || undefined,
    });
  }

  if (rows.length === 0 && errors.length === 0) errors.push('Nenhuma linha de dados foi encontrada.');
  return { rows, errors, delimiter, totalRows: dataRows.length };
}
