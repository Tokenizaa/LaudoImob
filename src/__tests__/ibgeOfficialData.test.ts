import { afterEach, describe, expect, it, vi } from 'vitest';
import { getIbgeAggregateVariable, getIbgeAggregateMetadata, listIbgeAggregatePeriods } from '../server/ibgeOfficialData';

describe('IBGE SIDRA aggregate adapter', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('reads metadata, periods and values using the documented aggregate API', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ id: '1705', nome: 'Tabela teste' }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify([{ id: '2025', nome: '2025' }]), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ id: '1705', nome: 'Agregado teste', variaveis: [{ id: '93', nome: 'Valor médio', unidade: 'R
    vi.stubGlobal('fetch', fetchMock);

    const metadata = await getIbgeAggregateMetadata('1705');
    const periods = await listIbgeAggregatePeriods('1705');
    const observation = await getIbgeAggregateVariable({
      aggregateId: '1705', variableId: '93', period: '2025', municipalityCode: '4314902',
    });

    expect(metadata).toMatchObject({ id: '1705' });
    expect(periods).toHaveLength(1);
    expect(observation).toMatchObject({
      providerId: 'ibge_sidra_agregados',
      dataNature: 'estatistica_agregada',
      individualComparable: false,
      localityCode: '4314902',
      geographicLevel: 'N6',
      aggregation: 'municipality',
      unitLabel: 'R
    expect(String(fetchMock.mock.calls[3][0])).toContain('/1705/periodos/2025/variaveis/93?localidades=N6%5B4314902%5D');
  });

  it('rejects malformed identifiers, periods and municipality codes before network access', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    await expect(getIbgeAggregateMetadata('../1705')).rejects.toMatchObject({ code: 'IBGE_INVALID_ID' });
    await expect(getIbgeAggregateVariable({
      aggregateId: '1705', variableId: '93', period: 'latest-ish', municipalityCode: '4314902',
    })).rejects.toMatchObject({ code: 'IBGE_INVALID_PERIOD' });
    await expect(getIbgeAggregateVariable({
      aggregateId: '1705', variableId: '93', period: '2025', municipalityCode: '123',
    })).rejects.toMatchObject({ code: 'IBGE_INVALID_MUNICIPALITY' });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
 }] }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify([{ D1N: 'Porto Alegre', V: '100' }]), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    const metadata = await getIbgeAggregateMetadata('1705');
    const periods = await listIbgeAggregatePeriods('1705');
    const observation = await getIbgeAggregateVariable({
      aggregateId: '1705', variableId: '93', period: '2025', municipalityCode: '4314902',
    });

    expect(metadata).toMatchObject({ id: '1705' });
    expect(periods).toHaveLength(1);
    expect(observation).toMatchObject({
      providerId: 'ibge_sidra_agregados',
      dataNature: 'estatistica_agregada',
      individualComparable: false,
      localityCode: '4314902',
    });
    expect(String(fetchMock.mock.calls[2][0])).toContain('/1705/periodos/2025/variaveis/93?localidades=N6%5B4314902%5D');
  });

  it('rejects malformed identifiers, periods and municipality codes before network access', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    await expect(getIbgeAggregateMetadata('../1705')).rejects.toMatchObject({ code: 'IBGE_INVALID_ID' });
    await expect(getIbgeAggregateVariable({
      aggregateId: '1705', variableId: '93', period: 'latest-ish', municipalityCode: '4314902',
    })).rejects.toMatchObject({ code: 'IBGE_INVALID_PERIOD' });
    await expect(getIbgeAggregateVariable({
      aggregateId: '1705', variableId: '93', period: '2025', municipalityCode: '123',
    })).rejects.toMatchObject({ code: 'IBGE_INVALID_MUNICIPALITY' });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
,
      aggregateName: 'Agregado teste',
      variableName: 'Valor médio',
    });
    expect(String(fetchMock.mock.calls[2][0])).toContain('/1705/periodos/2025/variaveis/93?localidades=N6%5B4314902%5D');
  });

  it('rejects malformed identifiers, periods and municipality codes before network access', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    await expect(getIbgeAggregateMetadata('../1705')).rejects.toMatchObject({ code: 'IBGE_INVALID_ID' });
    await expect(getIbgeAggregateVariable({
      aggregateId: '1705', variableId: '93', period: 'latest-ish', municipalityCode: '4314902',
    })).rejects.toMatchObject({ code: 'IBGE_INVALID_PERIOD' });
    await expect(getIbgeAggregateVariable({
      aggregateId: '1705', variableId: '93', period: '2025', municipalityCode: '123',
    })).rejects.toMatchObject({ code: 'IBGE_INVALID_MUNICIPALITY' });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
 }] }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify([{ D1N: 'Porto Alegre', V: '100' }]), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    const metadata = await getIbgeAggregateMetadata('1705');
    const periods = await listIbgeAggregatePeriods('1705');
    const observation = await getIbgeAggregateVariable({
      aggregateId: '1705', variableId: '93', period: '2025', municipalityCode: '4314902',
    });

    expect(metadata).toMatchObject({ id: '1705' });
    expect(periods).toHaveLength(1);
    expect(observation).toMatchObject({
      providerId: 'ibge_sidra_agregados',
      dataNature: 'estatistica_agregada',
      individualComparable: false,
      localityCode: '4314902',
    });
    expect(String(fetchMock.mock.calls[2][0])).toContain('/1705/periodos/2025/variaveis/93?localidades=N6%5B4314902%5D');
  });

  it('rejects malformed identifiers, periods and municipality codes before network access', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    await expect(getIbgeAggregateMetadata('../1705')).rejects.toMatchObject({ code: 'IBGE_INVALID_ID' });
    await expect(getIbgeAggregateVariable({
      aggregateId: '1705', variableId: '93', period: 'latest-ish', municipalityCode: '4314902',
    })).rejects.toMatchObject({ code: 'IBGE_INVALID_PERIOD' });
    await expect(getIbgeAggregateVariable({
      aggregateId: '1705', variableId: '93', period: '2025', municipalityCode: '123',
    })).rejects.toMatchObject({ code: 'IBGE_INVALID_MUNICIPALITY' });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
