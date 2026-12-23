import { normalizeText } from '../engine/marketResearchEngine.ts';
import type { GeocodeResult } from '../types/domain.ts';
import { validateSafeOutboundHttpsUrl } from './marketResearch.ts';

const TIMEOUT_MS = 8_000;
const USER_AGENT = 'BaseTecnica/1.0 (plataforma-avaliacao-imobiliaria; contato: suporte)';

interface CacheEntry {
  expiresAt: number;
  value: GeocodeResult;
}

const geocodeCache = new Map<string, CacheEntry>();
const ibgeCityCache = new Map<string, { expiresAt: number; cities: Array<{ id: number; nome: string }> }>();

const CACHE_TTL_MS = 1000 * 60 * 60 * 6; // 6 horas

async function fetchJsonSafe(url: URL, timeoutMs = TIMEOUT_MS): Promise<unknown> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url.toString(), {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        'User-Agent': USER_AGENT,
      },
      redirect: 'error',
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

export function cleanCep(raw?: string): string {
  return (raw ?? '').replace(/\D/g, '').slice(0, 8);
}

/** Valida qualquer um dos 5.570 municípios brasileiros via API oficial gratuita do IBGE. */
export async function findIbgeMunicipality(
  city: string,
  state: string,
): Promise<{ id: number; nome: string; uf: string } | null> {
  const uf = state.trim().toUpperCase();
  const cityNorm = normalizeText(city);
  if (!/^[A-Z]{2}$/.test(uf) || cityNorm.length < 2) return null;

  const now = Date.now();
  let cached = ibgeCityCache.get(uf);
  if (!cached || cached.expiresAt < now) {
    const url = validateSafeOutboundHttpsUrl(
      `https://servicodados.ibge.gov.br/api/v1/localidades/estados/${uf}/municipios`,
      ['servicodados.ibge.gov.br'],
    );
    if (!url) return null;
    try {
      const data = (await fetchJsonSafe(url)) as Array<{ id?: number; nome?: string }>;
      const cities = Array.isArray(data)
        ? data
            .filter((c): c is { id: number; nome: string } => typeof c?.id === 'number' && typeof c?.nome === 'string')
            .map((c) => ({ id: c.id, nome: c.nome }))
        : [];
      cached = { expiresAt: now + CACHE_TTL_MS * 4, cities };
      ibgeCityCache.set(uf, cached);
    } catch {
      return null;
    }
  }

  const found = cached.cities.find((c) => normalizeText(c.nome) === cityNorm);
  return found ? { id: found.id, nome: found.nome, uf } : null;
}

export interface LookupAddressInput {
  zipCode?: string;
  street?: string;
  streetNumber?: string;
  neighborhood?: string;
  city?: string;
  state?: string;
}

/**
 * Normaliza endereço brasileiro e realiza georreferenciamento gratuito:
 * 1. ViaCEP (primário para CEP) / BrasilAPI CEP v2 (fallback)
 * 2. IBGE Localidades (validação municipal oficial para qualquer UF/município)
 * 3. Nominatim OpenStreetMap (coordenadas geográficas gratuitas)
 *
 * Zero chaves comerciais. Falha em uma fonte não interrompe as demais.
 */
export async function lookupAndGeocodeBrazilianAddress(
  input: LookupAddressInput,
): Promise<GeocodeResult> {
  const cep = cleanCep(input.zipCode);
  const cacheKey = `${cep}|${normalizeText(input.street)}|${normalizeText(input.streetNumber)}|${normalizeText(input.neighborhood)}|${normalizeText(input.city)}|${(input.state || '').toUpperCase()}`;
  const cached = geocodeCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.value;
  }

  const sources: string[] = [];
  const warnings: string[] = [];
  let street = input.street?.trim() || undefined;
  const streetNumber = input.streetNumber?.trim() || undefined;
  let neighborhood = input.neighborhood?.trim() || undefined;
  let city = input.city?.trim() || '';
  let state = (input.state || '').trim().toUpperCase();
  let ibgeCode: string | undefined;
  let latitude: number | undefined;
  let longitude: number | undefined;
  let precision: GeocodeResult['precision'] = 'nenhuma';

  // 1. Consulta CEP gratuita (ViaCEP -> fallback BrasilAPI)
  if (cep.length === 8) {
    let cepResolved = false;
    const viaCepUrl = validateSafeOutboundHttpsUrl(
      `https://viacep.com.br/ws/${cep}/json/`,
      ['viacep.com.br'],
    );
    if (viaCepUrl) {
      try {
        const data = (await fetchJsonSafe(viaCepUrl)) as {
          erro?: boolean;
          logradouro?: string;
          bairro?: string;
          localidade?: string;
          uf?: string;
          ibge?: string;
        };
        if (data && !data.erro && data.localidade && data.uf) {
          street = street || data.logradouro?.trim() || undefined;
          neighborhood = neighborhood || data.bairro?.trim() || undefined;
          city = city || data.localidade.trim();
          state = state || data.uf.trim().toUpperCase();
          ibgeCode = data.ibge?.trim() || undefined;
          sources.push('ViaCEP');
          cepResolved = true;
        }
      } catch {
        warnings.push('ViaCEP indisponível no momento; tentando fallback gratuito.');
      }
    }

    if (!cepResolved) {
      const brasilApiUrl = validateSafeOutboundHttpsUrl(
        `https://brasilapi.com.br/api/cep/v2/${cep}`,
        ['brasilapi.com.br'],
      );
      if (brasilApiUrl) {
        try {
          const data = (await fetchJsonSafe(brasilApiUrl)) as {
            street?: string;
            neighborhood?: string;
            city?: string;
            state?: string;
            location?: { coordinates?: { latitude?: string | number; longitude?: string | number } };
          };
          if (data?.city && data?.state) {
            street = street || data.street?.trim() || undefined;
            neighborhood = neighborhood || data.neighborhood?.trim() || undefined;
            city = city || data.city.trim();
            state = state || data.state.trim().toUpperCase();
            const lat = Number(data.location?.coordinates?.latitude);
            const lng = Number(data.location?.coordinates?.longitude);
            if (Number.isFinite(lat) && Number.isFinite(lng) && (lat !== 0 || lng !== 0)) {
              latitude = lat;
              longitude = lng;
              precision = street ? 'logradouro' : 'bairro';
            }
            sources.push('BrasilAPI CEP v2');
            cepResolved = true;
          }
        } catch {
          warnings.push('Não foi possível resolver o CEP nas bases gratuitas (ViaCEP/BrasilAPI).');
        }
      }
    }
  }

  // 2. Validação municipal oficial via IBGE (5.570 municípios)
  if (!ibgeCode && city && state) {
    const mun = await findIbgeMunicipality(city, state);
    if (mun) {
      ibgeCode = String(mun.id);
      city = mun.nome;
      state = mun.uf;
      sources.push('IBGE Localidades');
    } else {
      warnings.push(`Município "${city}/${state}" não confirmado na base IBGE — verifique a grafia.`);
    }
  }

  // 3. Georreferenciamento gratuito via Nominatim (OpenStreetMap)
  if (latitude === undefined && city && state) {
    const queryParts = [
      street ? `${street}${streetNumber ? `, ${streetNumber}` : ''}` : '',
      neighborhood || '',
      city,
      state,
      'Brasil',
    ].filter(Boolean);

    const nomUrl = validateSafeOutboundHttpsUrl(
      'https://nominatim.openstreetmap.org/search',
      ['nominatim.openstreetmap.org'],
    );
    if (nomUrl) {
      nomUrl.searchParams.set('format', 'jsonv2');
      nomUrl.searchParams.set('limit', '1');
      nomUrl.searchParams.set('countrycodes', 'br');
      nomUrl.searchParams.set('q', queryParts.join(', '));
      try {
        const items = (await fetchJsonSafe(nomUrl)) as Array<{
          lat?: string;
          lon?: string;
          addresstype?: string;
          type?: string;
        }>;
        const first = Array.isArray(items) ? items[0] : undefined;
        const lat = Number(first?.lat);
        const lon = Number(first?.lon);
        if (first && Number.isFinite(lat) && Number.isFinite(lon)) {
          latitude = Number(lat.toFixed(6));
          longitude = Number(lon.toFixed(6));
          if (streetNumber && (first.addresstype === 'building' || first.addresstype === 'house' || first.type === 'house')) {
            precision = 'exata';
          } else if (street) {
            precision = 'logradouro';
          } else if (neighborhood) {
            precision = 'bairro';
          } else {
            precision = 'municipio';
          }
          sources.push('OpenStreetMap Nominatim');
        } else {
          warnings.push('Endereço não localizado automaticamente no OpenStreetMap; você pode informar coordenadas manualmente.');
        }
      } catch {
        warnings.push('Serviço gratuito de geocodificação (Nominatim) temporariamente indisponível.');
      }
    }
  }

  const normalizedParts = [
    street ? `${street}${streetNumber ? `, ${streetNumber}` : ''}` : '',
    neighborhood || '',
    city && state ? `${city}/${state}` : city,
    cep.length === 8 ? `CEP ${cep.slice(0, 5)}-${cep.slice(5)}` : '',
  ].filter(Boolean);

  const result: GeocodeResult = {
    normalizedAddress: normalizedParts.join(' · '),
    street,
    streetNumber,
    neighborhood,
    city,
    state,
    zipCode: cep.length === 8 ? `${cep.slice(0, 5)}-${cep.slice(5)}` : input.zipCode?.trim() || undefined,
    ibgeCode,
    latitude,
    longitude,
    precision,
    sources,
    warnings,
    queriedAtIso: new Date().toISOString(),
  };

  if (sources.length > 0) {
    geocodeCache.set(cacheKey, { expiresAt: Date.now() + CACHE_TTL_MS, value: result });
  }
  return result;
}
