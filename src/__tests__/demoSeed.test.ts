import { describe, expect, it, beforeEach, vi } from 'vitest';

vi.mock('../lib/demoPropertyClient.ts', () => ({
  fetchRandomRealDemoProperty: vi.fn(async () => ({
    title: 'Apartamento real anunciado — Centro Histórico',
    propertyType: 'Apartamento',
    category: 'urbano',
    address: 'Rua dos Andradas, 100',
    neighborhood: 'Centro Histórico',
    city: 'Porto Alegre',
    state: 'RS',
    zipCode: '90020-000',
    area: 72,
    totalPrice: 450000,
    bedrooms: 2,
    bathrooms: 1,
    parkingSpaces: 1,
    images: [],
    source: {
      providerId: 'internet_anuncios',
      name: 'portal-teste.example',
      url: 'https://portal-teste.example/imovel/123',
      dataNature: 'anuncio',
      transactionType: 'oferta',
      collectedAt: '2026-12-24T00:00:00.000Z',
      limitations: 'Preço anunciado, não preço de transação.',
    },
    candidateCount: 1,
  })),
  buildRealDemoPropertyProvenance: vi.fn(() => 'Fonte: https://portal-teste.example/imovel/123'),
}));

const fromMock = vi.fn();
const getUserMock = vi.fn();

vi.mock('../lib/supabase.ts', () => ({
  getSupabaseClient: () => ({
    auth: { getUser: getUserMock },
    from: fromMock,
  }),
  handleSupabaseError: (err: unknown) => {
    throw err;
  },
  OperationType: {
    CREATE: 'create',
    UPDATE: 'update',
    DELETE: 'delete',
    LIST: 'list',
    GET: 'get',
    WRITE: 'write',
  },
}));

import { clearDemoData, seedExplicitDemoData } from '../lib/dataService';
import { DEMO_IDS } from '../data/demoFixtures';

const ORG_ID = 'org_teste';

function buildChain(overrides: {
  maybeSingle?: () => Promise<{ data: unknown; error: unknown }>;
  upsert?: () => Promise<{ data: unknown; error: unknown }>;
  insert?: () => Promise<{ data: unknown; error: unknown }>;
  deleteSelect?: () => Promise<{ data: unknown; error: unknown }>;
}) {
  const chain: Record<string, unknown> = {
    select: vi.fn(() => chain),
    eq: vi.fn(() => chain),
    is: vi.fn(() => chain),
    order: vi.fn(() => chain),
    limit: vi.fn(() => chain),
    maybeSingle: vi.fn(() => overrides.maybeSingle?.() ?? Promise.resolve({ data: null, error: null })),
    upsert: vi.fn(() => overrides.upsert?.() ?? Promise.resolve({ data: null, error: null })),
    insert: vi.fn(() => overrides.insert?.() ?? Promise.resolve({ data: null, error: null })),
    delete: vi.fn(() => ({
      eq: vi.fn(() => ({
        eq: vi.fn(() => ({
          select: vi.fn(() => overrides.deleteSelect?.() ?? Promise.resolve({ data: [{ id: 'x' }], error: null })),
        })),
      })),
    })),
  };
  return chain;
}

describe('seedExplicitDemoData & clearDemoData (Supabase)', () => {
  const upsertCalls: Array<{ table: string; payload: unknown }> = [];

  beforeEach(() => {
    upsertCalls.length = 0;
    vi.clearAllMocks();
    getUserMock.mockResolvedValue({
      data: {
        user: {
          id: 'usuario_teste',
          email: 'teste@exemplo.local',
          user_metadata: { display_name: 'Usuário Teste' },
        },
      },
      error: null,
    });
  });

  it('grava registros demo com IDs escopados por organização e is_demo: true', async () => {
    fromMock.mockImplementation((table: string) => {
      if (table === 'organization_members') {
        return buildChain({
          maybeSingle: async () => ({ data: { role: 'owner', status: 'ativo' }, error: null }),
        });
      }
      if (table === 'organizations') {
        return buildChain({
          maybeSingle: async () => ({ data: { city: 'Porto Alegre', state: 'RS' }, error: null }),
        });
      }
      return {
        ...buildChain({}),
        upsert: vi.fn(async (payload: unknown) => {
          upsertCalls.push({ table, payload });
          return { data: null, error: null };
        }),
      };
    });

    const result = await seedExplicitDemoData(ORG_ID);
    expect(result.created.clients).toBe(1);
    expect(result.created.properties).toBe(1);
    expect(result.created.jobs).toBe(1);
    expect(result.created.documents).toBe(5);
    expect(result.created.evidence).toBe(2);
    expect(result.created.samples).toBe(6);
    expect(result.failures).toEqual([]);

    const clientCall = upsertCalls.find((c) => c.table === 'clients');
    expect((clientCall?.payload as Record<string, unknown>)?.id).toBe(`${ORG_ID}_${DEMO_IDS.client}`);
    expect((clientCall?.payload as Record<string, unknown>)?.is_demo).toBe(true);

    const propertyCall = upsertCalls.find((c) => c.table === 'properties');
    const propertyPayload = propertyCall?.payload as Record<string, unknown>;
    expect(propertyPayload?.title).toContain('Apartamento real anunciado');
    expect(propertyPayload?.address).toBe('Rua dos Andradas, 100');
    expect(propertyPayload?.street_number).toBeUndefined();
    expect(propertyPayload?.complement).toBeUndefined();
    expect(propertyPayload?.region_characteristics).toBeUndefined();
    expect(propertyPayload?.city).toBe('Porto Alegre');
    expect(propertyPayload?.useful_area).toBe(72);
    expect(propertyPayload?.notes).toContain('portal-teste.example');
    expect(propertyPayload?.built_area).toBeUndefined();
    expect(propertyPayload?.land_area).toBeUndefined();
    expect(propertyPayload?.bedrooms).toBe(2);
    expect(propertyPayload?.bathrooms).toBe(1);
    expect(propertyPayload?.parking_spaces).toBe(1);
    expect(propertyPayload?.apparent_age).toBeUndefined();
    expect(propertyPayload?.constructive_standard).toBeUndefined();
  });

  it('bloqueia execução quando usuário não possui vínculo ativo', async () => {
    fromMock.mockImplementation((table: string) => {
      if (table === 'organization_members') {
        return buildChain({
          maybeSingle: async () => ({ data: null, error: null }),
        });
      }
      return buildChain({});
    });

    const result = await seedExplicitDemoData(ORG_ID);
    expect(result.created.clients).toBe(0);
    expect(result.failures.length).toBeGreaterThan(0);
  });

  it('bloqueia execução quando usuário está suspenso', async () => {
    fromMock.mockImplementation((table: string) => {
      if (table === 'organization_members') {
        return buildChain({
          maybeSingle: async () => ({ data: { role: 'admin', status: 'suspenso' }, error: null }),
        });
      }
      return buildChain({});
    });

    const result = await seedExplicitDemoData(ORG_ID);
    expect(result.created.clients).toBe(0);
    expect(result.failures[0]).toMatch(/suspenso/i);
  });

  it('clearDemoData remove registros filtrando is_demo = true', async () => {
    fromMock.mockImplementation((table: string) =>
      buildChain({
        deleteSelect: async () => {
          if (table === 'clients' || table === 'properties' || table === 'jobs') {
            return { data: [{ id: `${ORG_ID}_demo` }], error: null };
          }
          return { data: [], error: null };
        },
      }),
    );

    const result = await clearDemoData(ORG_ID);
    expect(result.removed.clients).toBe(1);
    expect(result.removed.properties).toBe(1);
    expect(result.removed.jobs).toBe(1);
    expect(result.failures).toEqual([]);
  });
});
