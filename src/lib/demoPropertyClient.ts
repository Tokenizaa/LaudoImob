import { getAccessToken } from './supabase.ts';

export interface RealDemoProperty {
  title: string;
  propertyType: string;
  category: 'urbano' | 'rural';
  address?: string;
  neighborhood?: string;
  city: string;
  state: string;
  zipCode?: string;
  area: number;
  totalPrice: number;
  bedrooms?: number;
  bathrooms?: number;
  parkingSpaces?: number;
  latitude?: number;
  longitude?: number;
  images: Array<{ url: string; isMain?: boolean; position?: number }>;
  source: {
    providerId: string;
    name: string;
    url: string;
    dataNature: 'anuncio';
    transactionType: 'oferta';
    publishedAt?: string;
    collectedAt: string;
    limitations: string;
  };
  candidateCount: number;
}

interface DemoPropertyApiResponse {
  property: Omit<RealDemoProperty, 'source' | 'candidateCount'>;
  source: RealDemoProperty['source'];
  selection: { candidateCount: number; strategy: 'random' };
  isDemo: true;
  demoPurpose: 'afericao_da_plataforma';
  error?: string;
}

export async function fetchRandomRealDemoProperty(input: {
  orgId: string;
  city: string;
  state: string;
  propertyType: string;
  category?: 'urbano' | 'rural';
}): Promise<RealDemoProperty> {
  const token = await getAccessToken();
  if (!token) throw new Error('Sessão expirada. Faça login novamente para buscar um imóvel real de teste.');

  const response = await fetch('/api/demo/random-property', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      orgId: input.orgId,
      criteria: {
        city: input.city,
        state: input.state,
        propertyType: input.propertyType,
        propertyCategory: input.category || 'urbano',
        transactionFilter: 'oferta',
        minSamples: 3,
      },
    }),
  });

  const payload = (await response.json()) as DemoPropertyApiResponse;
  if (!response.ok || !payload.property || !payload.source?.url) {
    throw new Error(payload.error || 'Nenhum anúncio real verificável foi encontrado. Os campos não foram preenchidos com dados inventados.');
  }

  return {
    ...payload.property,
    source: payload.source,
    candidateCount: payload.selection?.candidateCount ?? 1,
  };
}

export function buildRealDemoPropertyProvenance(property: RealDemoProperty): string {
  const price = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(property.totalPrice);
  const area = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 }).format(property.area);
  return [
    '[DEMO] IMÓVEL REAL — DADO DE AFERIÇÃO DA PLATAFORMA.',
    `Anúncio público: ${property.source.name}.`,
    `Fonte original: ${property.source.url}`,
    `Preço anunciado: ${price} (oferta; não é preço de transação).`,
    `Área publicada: ${area} m² (conferir a definição da área no anúncio original).`,
    `Coletado em: ${property.source.collectedAt}.`,
    property.source.publishedAt ? `Data de publicação informada pela fonte: ${property.source.publishedAt}.` : '',
    property.source.limitations,
    'Dados usados exclusivamente para aferição da plataforma; não representam cliente, vistoria, medição, matrícula ou avaliação técnica real. Conferir todos os campos na fonte antes de qualquer uso profissional.',
  ].filter(Boolean).join(' ');
}


export interface DemoCatalogProperty {
  id: string;
  title: string;
  propertyType: string;
  category: 'urbano' | 'rural';
  address?: string;
  neighborhood?: string;
  city: string;
  state: string;
  zipCode?: string;
  landArea?: number;
  builtArea?: number;
  usefulArea?: number;
  area: number;
  totalPrice: number;
  bedrooms?: number;
  bathrooms?: number;
  parkingSpaces?: number;
  images: Array<{ id?: string; storagePath?: string }>;
  catalog: { name: string; datasetVersion: string; notes: string };
  candidateCount: number;
}

interface DemoCatalogApiResponse {
  property?: Omit<DemoCatalogProperty, 'catalog' | 'candidateCount'>;
  catalog?: DemoCatalogProperty['catalog'];
  selection?: { candidateCount: number; strategy: 'random' | 'location_then_type' };
  isDemo?: true;
  demoPurpose?: 'afericao_da_plataforma';
  error?: string;
}

/** Seleciona um imóvel sintético previamente cadastrado no catálogo persistente do Supabase. */
export async function fetchRandomDemoCatalogProperty(input: {
  orgId: string;
  city: string;
  state: string;
  propertyType: string;
  category?: 'urbano' | 'rural';
}): Promise<DemoCatalogProperty> {
  const token = await getAccessToken();
  if (!token) throw new Error('Sessão expirada. Faça login novamente para carregar os dados de demonstração.');

  const response = await fetch('/api/demo/catalog-property', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      orgId: input.orgId,
      criteria: {
        city: input.city,
        state: input.state,
        propertyType: input.propertyType,
        propertyCategory: input.category || 'urbano',
      },
    }),
  });

  const payload = (await response.json()) as DemoCatalogApiResponse;
  if (!response.ok || !payload.property || !payload.catalog) {
    throw new Error(payload.error || 'Não foi possível carregar um imóvel do catálogo de demonstração.');
  }

  return {
    ...payload.property,
    catalog: payload.catalog,
    candidateCount: payload.selection?.candidateCount ?? 1,
  };
}

export function buildDemoCatalogPropertyProvenance(property: DemoCatalogProperty): string {
  const value = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(property.totalPrice);
  const area = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 }).format(property.area);
  return [
    '[DEMO] IMÓVEL SINTÉTICO DO CATÁLOGO INTERNO DE TESTES.',
    `Conjunto: ${property.catalog.name} (${property.catalog.datasetVersion}).`,
    `Valor meramente ilustrativo: ${value}; não representa preço anunciado ou transação.`,
    `Área ilustrativa: ${area} m².`,
    property.catalog.notes,
    'Endereço, características, valores e imagens são dados fictícios preparados para testar o preenchimento e a interface. Não usar como amostra de mercado, evidência, dado de pesquisa, cálculo ou laudo profissional.',
  ].join(' ');
}


export interface RealDemoPropertyTestAreas {
  landArea: number;
  builtArea: number;
  usefulArea: number;
  matricula: string;
}

/** Gera caracterização complementar exclusivamente para testes; nunca é dado registral ou medição. */
export function buildRealDemoPropertyTestAreas(property: Pick<RealDemoProperty, 'area' | 'propertyType' | 'category' | 'source'>): RealDemoPropertyTestAreas {
  const usefulArea = Math.round(property.area * 100) / 100;
  const normalizedType = property.propertyType.toLocaleLowerCase('pt-BR');
  const isApartment = /apart|studio|kitnet|flat/.test(normalizedType);
  const isLandOnly = /terreno|lote/.test(normalizedType);
  const landFactor = property.category === 'rural' ? 5 : isApartment ? 1.8 : 2.5;
  const builtFactor = isLandOnly ? 0 : isApartment ? 1.12 : 0.85;
  const stableSeed = property.source.url.replace(/[^a-z0-9]/gi, '').slice(-8).toUpperCase().padStart(8, '0');

  return {
    landArea: Math.round(usefulArea * landFactor * 100) / 100,
    builtArea: Math.round(usefulArea * builtFactor * 100) / 100,
    usefulArea,
    matricula: `DEMO-MAT-${stableSeed}`,
  };
}
