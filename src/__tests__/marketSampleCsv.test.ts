import { describe, expect, it } from 'vitest';
import { parseMarketSampleCsv } from '../lib/marketSampleCsv';

describe('market sample CSV parser', () => {
  it('parses Brazilian semicolon CSV, quoted sources and locale-formatted numbers', () => {
    const result = parseMarketSampleCsv([
      'codigo;fonte;preco_total;area_m2;tipo;fator_oferta;justificativa_fator_oferta',
      'AM-01;"Imobiliária, Unidade Centro";1.250.000,00;125,50;oferta;0,92;"Ajuste verificado em pesquisa local"',
    ].join('\n'));

    expect(result.errors).toEqual([]);
    expect(result.rows).toHaveLength(1);
    expect(result.rows[0]).toMatchObject({
      code: 'AM-01',
      source: 'Imobiliária, Unidade Centro',
      totalPrice: 1250000,
      area: 125.5,
      transactionType: 'oferta',
      factorOffer: 0.92,
      factorOfferJustification: 'Ajuste verificado em pesquisa local',
    });
  });

  it('parses comma-delimited files without splitting quoted values', () => {
    const result = parseMarketSampleCsv([
      'code,source,total_price,area,transaction_type,factor_offer,factor_offer_justification',
      'AM-02,"Portal, região sul",950000,95,offer,0.95,"Ajuste respaldado por evidência"',
    ].join('\n'));

    expect(result.errors).toEqual([]);
    expect(result.rows[0].source).toBe('Portal, região sul');
    expect(result.rows[0].factorOffer).toBe(0.95);
  });

  it('rejects offers without an explicit factor and technical justification', () => {
    const result = parseMarketSampleCsv('AM-03;Portal X;950000;95;oferta');
    expect(result.rows).toHaveLength(0);
    expect(result.errors.join(' ')).toContain('fator de oferta ausente ou inválido');
    expect(result.errors.join(' ')).toContain('justificativa do fator de oferta ausente');
  });

  it('forces transaction factor to 1.00 and rejects a discount on a transaction', () => {
    const result = parseMarketSampleCsv('AM-04;Cartório;950000;95;transacao;;;1;');
    expect(result.errors).toEqual([]);
    expect(result.rows[0].factorOffer).toBe(1);

    const invalid = parseMarketSampleCsv('AM-05;Cartório;950000;95;transacao;;;0.9;');
    expect(invalid.errors.join(' ')).toContain('transações devem usar fator de oferta 1,00');
  });

  it('reports invalid rows instead of silently skipping them', () => {
    const result = parseMarketSampleCsv([
      'codigo;fonte;preco_total;area;tipo;fator_oferta;justificativa_fator_oferta',
      'AM-06;Portal;abc;0;oferta;0,9;Ajuste documentado',
    ].join('\n'));
    expect(result.totalRows).toBe(1);
    expect(result.errors[0]).toContain('Linha 2');
    expect(result.errors[0]).toContain('preço total inválido');
    expect(result.errors[0]).toContain('área inválida');
  });
});
