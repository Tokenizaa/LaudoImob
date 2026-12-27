import { describe, expect, it } from 'vitest';
import { PLATFORM_MOBILE_PRIMARY_KEYS, PLATFORM_NAV_ITEMS } from '../lib/platformNavigation';

describe('Super Admin navigation contract', () => {
  const keys = PLATFORM_NAV_ITEMS.map((item) => item.key);

  it('keeps every administrative destination unique', () => {
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('keeps platform management focused on SaaS administration', () => {
    expect(keys).toContain('platformChat');
    expect(keys).toContain('platformCompanies');
    expect(keys).not.toContain('platformClients');
    expect(keys).not.toContain('platformProjects');
    expect(keys).not.toContain('platformJobs');
    expect(keys).not.toContain('platformRecords');
  });

  it('keeps agent executions in the intelligence administration domain', () => {
    expect(keys).toContain('platformExecutions');
    expect(PLATFORM_NAV_ITEMS.find((item) => item.key === 'platformExecutions')?.group).toBe('INTELIGÊNCIA ARTIFICIAL');
  });

  it('provides the core mobile destinations from the same navigation source', () => {
    for (const key of PLATFORM_MOBILE_PRIMARY_KEYS) expect(keys).toContain(key);
  });
});
