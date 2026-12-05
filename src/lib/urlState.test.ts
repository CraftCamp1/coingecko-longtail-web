import { describe, expect, it } from 'vitest';
import { DEFAULT_FILTERS, parseFiltersFromSearch, serializeFiltersToSearch } from './urlState';

describe('urlState', () => {
  it('round-trips non-default filters cleanly', () => {
    const qs = serializeFiltersToSearch({
      tab: 'new',
      query: 'BONK',
      risk: 'low',
      minLiq: 50000,
      dex: 'raydium',
      sort: 'liquidity',
      token: 'Pool123',
    });

    expect(qs).toBe('?tab=new&q=BONK&risk=low&minLiq=50000&dex=raydium&sort=liquidity&token=Pool123');
    expect(parseFiltersFromSearch(qs)).toEqual({
      tab: 'new',
      query: 'BONK',
      risk: 'low',
      minLiq: 50000,
      dex: 'raydium',
      sort: 'liquidity',
      token: 'Pool123',
    });
  });

  it('produces an empty query string for default filters and sanitizes invalid query params', () => {
    expect(serializeFiltersToSearch(DEFAULT_FILTERS)).toBe('');
    expect(parseFiltersFromSearch('?tab=bogus&risk=nope&minLiq=-50&sort=bad')).toEqual(DEFAULT_FILTERS);
  });
});
