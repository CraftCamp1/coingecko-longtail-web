export type ApiTier = 'public' | 'demo' | 'pro';

export interface ApiSettings {
  tier: ApiTier;
  apiKey: string;
  solanaRpcUrl: string;
}

export type RiskLevel = 'low' | 'moderate' | 'high' | 'extreme';

export interface RiskSignal {
  id: string;
  label: string;
  detail: string;
  severity: 'ok' | 'warn' | 'danger';
  points: number;
}

export interface RiskAssessment {
  score: number; // 0 (lowest risk) to 100 (highest risk)
  level: RiskLevel;
  verdict: string;
  summary: string;
  signals: RiskSignal[];
  volToLiqRatio: number | null;
  fdvToLiqRatio: number | null;
  sellRatio1h: number | null;
  ageHours: number | null;
}

export interface NormalizedPool {
  id: string;
  address: string;
  name: string;
  baseSymbol: string;
  quoteSymbol: string;
  baseMint: string;
  quoteMint: string;
  baseImageUrl: string | null;
  dexId: string;
  dexName: string;
  priceUsd: number | null;
  reserveUsd: number | null;
  fdvUsd: number | null;
  marketCapUsd: number | null;
  volume24hUsd: number | null;
  volume1hUsd: number | null;
  priceChange5m: number | null;
  priceChange1h: number | null;
  priceChange24h: number | null;
  buys1h: number;
  sells1h: number;
  buys24h: number;
  sells24h: number;
  uniqueTraders24h: number | null;
  poolCreatedAt: string | null;
  risk: RiskAssessment;
}

export interface TokenSecurityInfo {
  address: string;
  name: string | null;
  symbol: string | null;
  imageUrl: string | null;
  gtScore: number | null;
  holdersCount: number | null;
  top10HolderPercent: number | null;
  websites: string[];
  twitterHandle: string | null;
  description: string | null;
}

export interface SolanaMintAuthorities {
  mintAddress: string;
  mintAuthority: string | null; // null means revoked (safe)
  freezeAuthority: string | null; // null means revoked (safe)
  decimals: number | null;
  supply: string | null;
  source: 'solana-rpc' | 'unavailable';
  error?: string;
}

export type FeedTab = 'trending' | 'new' | 'watchlist';
export type RiskFilter = 'all' | 'low' | 'moderate' | 'high';
export type SortOption = 'risk' | 'liquidity' | 'volume' | 'change' | 'age';

export interface FilterState {
  tab: FeedTab;
  query: string;
  risk: RiskFilter;
  minLiq: number;
  dex: string;
  sort: SortOption;
  token: string;
}
