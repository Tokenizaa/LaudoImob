/**
 * Adaptador de estatísticas agregadas do IBGE/SIDRA.
 * Separado do IBGE Localidades: resultados são indicadores agregados e nunca
 * registros de imóveis, transações individuais ou comparáveis.
 */
export const IBGE_AGGREGATES_API_BASE = 'https://servicodados.ibge.gov.br/api/v3/agregados';

export class IbgeAggregateApiError extends Error {
  constructor(message: string, readonly status: number, readonly code: string) {
    super(message);
    this.name = 'IbgeAggregateApiError';
  }
}

export interface IbgeAggregateObservation {
  providerId: 'ibge_sidra_agregados';
  dataNature: 'estatistica_agregada';
  aggregateId: string;
  variableId: string;
  period: string;
  localityCode: string;
  geographicLevel: 'N6';
  aggregation: 'municipality';
  unitLabel?: string;
  aggregateName?: string;
  variableName?: string;
  sourceUrl: string;
  retrievedAt: string;
  aggregateMetadata: unknown;
  payload: unknown;
  individualComparable: false;
}

function validateNumericId(value: string, label: string): string {
  const normalized = value.trim();
  if (!/^\d{1,12}$/.test(normalized)) throw new IbgeAggregateApiError(`Identificador de ${label} inválido.`, 400, 'IBGE_INVALID_ID');
  return normalized;
}

function validatePeriod(value: string): string {
  const normalized = value.trim();
  if (!/^(?:all|last|\d{4}|\d{6}|P\d+\[\d{4,6}\])$/i.test(normalized)) {
    throw new IbgeAggregateApiError('Período SIDRA inválido.', 400, 'IBGE_INVALID_PERIOD');
  }
  return normalized;
}

async function getJson<T>(path: string): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10_000);
  try {
    const response = await fetch(`${IBGE_AGGREGATES_API_BASE}${path}`, {
      headers: { Accept: 'application/json' },
      redirect: 'error',
      signal: controller.signal,
    });
    if (!response.ok) throw new IbgeAggregateApiError(`IBGE SIDRA respondeu HTTP ${response.status}.`, response.status, 'IBGE_UPSTREAM_ERROR');
    return await response.json() as T;
  } catch (error) {
    if (error instanceof IbgeAggregateApiError) throw error;
    if (error instanceof Error && error.name === 'AbortError') {
      throw new IbgeAggregateApiError('Consulta ao IBGE SIDRA excedeu o tempo limite.', 504, 'IBGE_TIMEOUT');
    }
    throw new IbgeAggregateApiError('Não foi possível consultar o IBGE SIDRA.', 502, 'IBGE_NETWORK_ERROR');
  } finally {
    clearTimeout(timer);
  }
}

export async function getIbgeAggregateMetadata(aggregateId: string): Promise<unknown> {
  const id = validateNumericId(aggregateId, 'agregado');
  return getJson(`/${id}/metadados`);
}

export async function listIbgeAggregatePeriods(aggregateId: string): Promise<unknown> {
  const id = validateNumericId(aggregateId, 'agregado');
  return getJson(`/${id}/periodos`);
}

export async function getIbgeAggregateVariable(params: {
  aggregateId: string;
  variableId: string;
  period: string;
  municipalityCode: string;
}): Promise<IbgeAggregateObservation> {
  const aggregateId = validateNumericId(params.aggregateId, 'agregado');
  const variableId = validateNumericId(params.variableId, 'variável');
  const period = validatePeriod(params.period);
  const municipalityCode = params.municipalityCode.trim();
  if (!/^\d{7}$/.test(municipalityCode)) {
    throw new IbgeAggregateApiError('Código IBGE municipal deve conter sete dígitos.', 400, 'IBGE_INVALID_MUNICIPALITY');
  }
  const aggregateMetadata = await getIbgeAggregateMetadata(aggregateId);
  const metadataRecord = aggregateMetadata && typeof aggregateMetadata === 'object'
    ? aggregateMetadata as Record<string, unknown>
    : {};
  const variables = Array.isArray(metadataRecord.variaveis) ? metadataRecord.variaveis : [];
  const variableMetadata = variables.find((item) => item && typeof item === 'object' &&
    String((item as Record<string, unknown>).id || (item as Record<string, unknown>).codigo) === variableId) as Record<string, unknown> | undefined;
  const locality = encodeURIComponent(`N6[${municipalityCode}]`);
  const sourceUrl = `${IBGE_AGGREGATES_API_BASE}/${aggregateId}/periodos/${encodeURIComponent(period)}/variaveis/${variableId}?localidades=${locality}`;
  const payload = await getJson<unknown>(
    `/${aggregateId}/periodos/${encodeURIComponent(period)}/variaveis/${variableId}?localidades=${locality}`,
  );
  const unitLabel = typeof variableMetadata?.unidade === 'string'
    ? variableMetadata.unidade
    : typeof variableMetadata?.unidadeMedida === 'string'
      ? variableMetadata.unidadeMedida
      : undefined;
  return {
    providerId: 'ibge_sidra_agregados',
    dataNature: 'estatistica_agregada',
    aggregateId,
    variableId,
    period,
    localityCode: municipalityCode,
    geographicLevel: 'N6',
    aggregation: 'municipality',
    unitLabel,
    aggregateName: typeof metadataRecord.nome === 'string' ? metadataRecord.nome : undefined,
    variableName: typeof variableMetadata?.nome === 'string' ? variableMetadata.nome : undefined,
    sourceUrl,
    retrievedAt: new Date().toISOString(),
    aggregateMetadata,
    payload,
    individualComparable: false,
  };
}
