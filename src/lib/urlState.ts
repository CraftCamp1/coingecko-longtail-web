import type { FeedTab, FilterState, RiskFilter, SortOption } from '../types';

export const DEFAULT_FILTERS: FilterState = {
  tab: 'trending',
  query: '',
  risk: 'all',
  minLiq: 0,
  dex: 'all',
  sort: 'risk',
  token: '',
};

export function parseFiltersFromSearch(search: string): FilterState {
  const params = new URLSearchParams(search);
  const tabRaw = params.get('tab');
  const tab: FeedTab =
    tabRaw === 'new' || tabRaw === 'watchlist' || tabRaw === 'trending' ? tabRaw : 'trending';

  const riskRaw = params.get('risk');
  const risk: RiskFilter =
    riskRaw === 'low' || riskRaw === 'moderate' || riskRaw === 'high' || riskRaw === 'all'
      ? riskRaw
      : 'all';

  const sortRaw = params.get('sort');
  const sort: SortOption =
    sortRaw === 'liquidity' ||
    sortRaw === 'volume' ||
    sortRaw === 'change' ||
    sortRaw === 'age' ||
    sortRaw === 'risk'
      ? sortRaw
      : 'risk';

  const minLiqRaw = Number(params.get('minLiq'));
  const minLiq = Number.isFinite(minLiqRaw) && minLiqRaw >= 0 ? minLiqRaw : 0;

  return {
    tab,
    query: (params.get('q') ?? '').trim(),
    risk,
    minLiq,
    dex: (params.get('dex') ?? 'all').trim() || 'all',
    sort,
    token: (params.get('token') ?? '').trim(),
  };
}

export function serializeFiltersToSearch(filters: FilterState): string {
  const params = new URLSearchParams();
  if (filters.tab !== DEFAULT_FILTERS.tab) params.set('tab', filters.tab);
  if (filters.query) params.set('q', filters.query);
  if (filters.risk !== DEFAULT_FILTERS.risk) params.set('risk', filters.risk);
  if (filters.minLiq > 0) params.set('minLiq', String(filters.minLiq));
  if (filters.dex && filters.dex !== 'all') params.set('dex', filters.dex);
  if (filters.sort !== DEFAULT_FILTERS.sort) params.set('sort', filters.sort);
  if (filters.token) params.set('token', filters.token);
  const qs = params.toString();
  return qs ? `?${qs}` : '';
}
