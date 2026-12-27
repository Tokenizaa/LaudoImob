import { describe, expect, it } from 'vitest';
import { parseNationalMarketNumber } from '../server/nationalMarketCollectors';

describe('nationalMarketCollectors number parsing', () => {
  it('parses Brazilian currency and area formats without shifting thousands', () => {
    expect(parseNationalMarketNumber('R$ 550.000,00')).toBe(550000);
    expect(parseNationalMarketNumber('550.000')).toBe(550000);
    expect(parseNationalMarketNumber('550000.00')).toBe(550000);
    expect(parseNationalMarketNumber('82,50')).toBe(82.5);
    expect(parseNationalMarketNumber('82.50')).toBe(82.5);
  });

  it('rejects empty, zero and non-numeric values', () => {
    expect(parseNationalMarketNumber('')).toBeUndefined();
    expect(parseNationalMarketNumber('0')).toBeUndefined();
    expect(parseNationalMarketNumber('sem informação')).toBeUndefined();
  });
});
