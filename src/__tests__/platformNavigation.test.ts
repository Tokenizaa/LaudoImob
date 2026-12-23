import { describe, expect, it } from 'vitest';
import { PLATFORM_MOBILE_PRIMARY_KEYS, PLATFORM_NAV_ITEMS } from '../lib/platformNavigation';

describe('Super Admin navigation contract', () => {
  const keys = PLATFORM_NAV_ITEMS.map((item) => item.key);

  it('keeps every administrative destination unique', () => {
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('exposes the platform chat and dedicated clients module', () => {
    expect(keys).toContain('platformChat');
    expect(keys).toContain('platformClients');
  });

  it('keeps agent executions separate from business projects', () => {
    expect(keys).toContain('platformProjects');
    expect(keys).toContain('platformExecutions');
    expect(PLATFORM_NAV_ITEMS.find((item) => item.key === 'platformProjects')?.group).toBe('OPERAÇÃO');
    expect(PLATFORM_NAV_ITEMS.find((item) => item.key === 'platformExecutions')?.group).toBe('INTELIGÊNCIA ARTIFICIAL');
  });

  it('provides the core mobile destinations from the same navigation source', () => {
    for (const key of PLATFORM_MOBILE_PRIMARY_KEYS) expect(keys).toContain(key);
  });
});
