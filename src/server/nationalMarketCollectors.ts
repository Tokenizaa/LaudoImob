import type { MarketProviderExecutionResult, MarketSearchCriteria } from '../types/domain.ts';
import type { RawMarketListing } from '../engine/marketResearchEngine.ts';
import { collectNationalPortalListings } from './portalCollectors.ts';

/** Parser numérico mantido para fixtures e adaptadores de fonte com dicionário explícito. */
export function parseNationalMarketNumber(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) return value > 0 ? value : undefined;
  if (typeof value !== 'string') return undefined;
  let normalized = value.replace(/[^\d,.-]/g, '').trim();
  if (!normalized) return undefined;
  if (normalized.includes(',') && normalized.includes('.')) {
    normalized = normalized.lastIndexOf(',') > normalized.lastIndexOf('.')
      ? normalized.replace(/\./g, '').replace(',', '.')
      : normalized.replace(/,/g, '');
  } else if (normalized.includes(',')) {
    normalized = normalized.replace(',', '.');
  } else if (/^\d{1,3}(?:\.\d{3})+$/.test(normalized)) {
    normalized = normalized.replace(/\./g, '');
  }
  const number = Number(normalized);
  return Number.isFinite(number) && number > 0 ? number : undefined;
}

/**
 * Demo uses the same allowlisted portal collectors as ordinary research.
 * Generic web-search results are intentionally not promoted as sources.
 */
export async function collectPublicDemoPropertyListings(criteria: MarketSearchCriteria): Promise<RawMarketListing[]> {
  const { listings } = await collectNationalPortalListings(criteria);
  return listings.filter((item) =>
    item.dataNature === 'anuncio' && item.transactionType === 'oferta' &&
    Boolean(item.listingUrl && item.sourceName && item.city && item.state && item.totalPrice && item.area),
  );
}

/**
 * ITBI discovery is handled by the separate dataset/resource catalog. A dataset
 * is not an individual transaction, and no generic header heuristic is allowed
 * to convert arbitrary municipal CSV rows into comparables. Until a reviewed,
 * dataset-specific adapter proves a full-unit price/area mapping, this provider
 * remains explicitly unavailable for individual sample creation.
 */
export async function collectNationalMarketEvidence(criteria: MarketSearchCriteria): Promise<{
  listings: RawMarketListing[];
  providers: MarketProviderExecutionResult[];
  warnings: string[];
}> {
  const portal = await collectNationalPortalListings(criteria);
  const itbiStatus: MarketProviderExecutionResult = {
    providerId: 'itbi_nacional_aberto',
    name: 'ITBI — datasets e dicionários municipais',
    kind: 'dados_abertos_publicos',
    dataNature: 'outra_referencia',
    status: 'nao_configurado',
    returnedCount: 0,
    elapsedMs: 0,
    message: 'Datasets e recursos são descobertos no catálogo público separado. Nenhuma linha ITBI é promovida a comparável sem adaptador de dicionário aprovado, semântica de preço declarado e confirmação de área integral da unidade.',
  };
  return {
    listings: portal.listings,
    providers: [itbiStatus, ...portal.providers],
    warnings: [
      'Catálogos e recursos ITBI não são candidatos individuais; a leitura de registros permanece bloqueada até a homologação do dicionário e da semântica de cada dataset.',
      'A pesquisa imobiliária consulta somente os portais autorizados e habilitados no catálogo. Não há fallback genérico para outros domínios da internet.',
    ],
  };
}
