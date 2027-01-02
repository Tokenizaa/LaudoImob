import { describe, expect, it } from 'vitest';
import { getItbiDictionaryAdapter, interpretItbiRecord, parseItbiDelimitedResource } from '../server/itbiDictionaryAdapters';

describe('ITBI dictionary adapters', () => {
  it('does not confuse Porto Alegre guide tax base with declared transaction price', () => {
    const adapter = getItbiDictionaryAdapter('porto_alegre_itbi');
    expect(adapter.dictionaryUrl).toContain('dadosabertos.poa.br');
    const interpreted = interpretItbiRecord('porto_alegre_itbi', {
      numero_guia: 123,
      data_pagamento: '2026-03-10',
      base_de_calculo: '650000.00',
      area_constr_privativa: '90.00',
      bairro: 'Centro Histórico',
      situacao: 'Pago',
    });
    expect(interpreted.taxBaseValue).toBe(650000);
    expect(interpreted.declaredPrice).toBeUndefined();
    expect(interpreted.eligibleForComparable).toBe(false);
    expect(interpreted.exclusionReasons.join(' ')).toContain('não pode ser usado como preço de transação');
  });

  it('keeps Belo Horizonte declared price separate from tax base and acquired area', () => {
    const interpreted = interpretItbiRecord('belo_horizonte_itbi_reports', {
      Endereço: 'Rua Exemplo, 10',
      Bairro: 'Centro',
      'Área Construída Adquirida': '54,00',
      'Área Adquirida Unidades Somadas': '54,00',
      'Valor Declarado': 'R$ 720.000,00',
      'Valor Base Cálculo': 'R$ 760.000,00',
      'Data Quitação Transação': '15/01/2026',
      'Tipo Construtivo Preponderante': 'AP',
    });
    expect(interpreted.declaredPrice).toBe(720000);
    expect(interpreted.taxBaseValue).toBe(760000);
    expect(interpreted.acquiredBuiltArea).toBe(54);
    expect(interpreted.transactionDate).toBe('2026-01-15');
    expect(interpreted.eligibleForComparable).toBe(false);
    expect(interpreted.exclusionReasons.join(' ')).toContain('proporcionalmente adquirida');
  });

  it('parses CSV rows using the selected dataset dictionary without generic column guessing', () => {
    const rows = parseItbiDelimitedResource('belo_horizonte_itbi_reports', [
      'Endereço;Bairro;Valor Declarado;Valor Base Cálculo;Área Construída Adquirida;Data Quitação Transação',
      '"Rua A, 10";Centro;720000;760000;54;15/01/2026',
    ].join('\n'));
    expect(rows).toHaveLength(1);
    expect(rows[0].declaredPrice).toBe(720000);
    expect(rows[0].taxBaseValue).toBe(760000);
    expect(rows[0].eligibleForComparable).toBe(false);
    expect(rows[0].sourceRowNumber).toBe(2);
    expect(rows[0].canonicalRowSha256).toMatch(/^[0-9a-f]{64}$/);
  });

  it('does not infer price or area when source fields are absent', () => {
    const interpreted = interpretItbiRecord('belo_horizonte_itbi_reports', { Bairro: 'Centro' });
    expect(interpreted.declaredPrice).toBeUndefined();
    expect(interpreted.acquiredBuiltArea).toBeUndefined();
    expect(interpreted.eligibleForComparable).toBe(false);
    expect(interpreted.exclusionReasons.length).toBeGreaterThan(1);
  });
});
