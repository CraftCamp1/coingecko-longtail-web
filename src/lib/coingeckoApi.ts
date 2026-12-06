import type { ApiSettings, NormalizedPool, TokenSecurityInfo } from '../types';
import {
  normalizePoolsPayload,
  normalizeTokenInfoPayload,
  type GeckoPoolListPayload,
  type GeckoTokenInfoPayload,
} from './normalize';

const CACHE_TTL_MS = 90_000;
export const PUBLIC_MIN_GAP_MS = 2_300;
const DEFAULT_SOLANA_RPC =
  (import.meta.env?.VITE_SOLANA_RPC_URL as string | undefined) ||
  'https://solana-rpc.publicnode.com';

const STORAGE_KEY_SETTINGS = 'longtail_pulse_api_settings_v1';

interface CacheEntry<T> {
  data: T;
  expiresAt: number;
}

const memoryCache = new Map<string, CacheEntry<unknown>>();
const inflight = new Map<string, Promise<unknown>>();
let publicQueueTail: Promise<void> = Promise.resolve();
let lastPublicDispatchMs = 0;

function pacePublicRequest(tier: ApiSettings['tier'], skipPacing: boolean): Promise<void> {
  if (tier !== 'public' || skipPacing) return Promise.resolve();
  const prev = publicQueueTail;
  let release!: () => void;
  publicQueueTail = new Promise<void>((resolve) => {
    release = resolve;
  });
  return prev.then(async () => {
    const elapsed = Date.now() - lastPublicDispatchMs;
    if (elapsed < PUBLIC_MIN_GAP_MS) {
      await sleep(PUBLIC_MIN_GAP_MS - elapsed);
    }
    lastPublicDispatchMs = Date.now();
    release();
  });
}

export class RateLimitError extends Error {
  readonly retryAfterSeconds: number;
  constructor(retryAfterSeconds: number, message?: string) {
    super(message ?? `CoinGecko API rate limit reached. Retry in ${retryAfterSeconds}s or add a free CoinGecko Demo/Analyst API key.`);
    this.name = 'RateLimitError';
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

export function loadApiSettings(): ApiSettings {
  const envKey = (import.meta.env?.VITE_COINGECKO_API_KEY as string | undefined) ?? '';
  const envTierRaw = (import.meta.env?.VITE_COINGECKO_API_TIER as string | undefined) ?? 'public';
  const envTier = envTierRaw === 'pro' || envTierRaw === 'demo' ? envTierRaw : 'public';

  const fallback: ApiSettings = {
    tier: envKey ? envTier : 'public',
    apiKey: envKey,
    solanaRpcUrl: DEFAULT_SOLANA_RPC,
  };

  if (typeof window === 'undefined' || !window.localStorage) return fallback;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY_SETTINGS);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<ApiSettings>;
    const tier = parsed.tier === 'pro' || parsed.tier === 'demo' || parsed.tier === 'public'
      ? parsed.tier
      : fallback.tier;
    return {
      tier,
      apiKey: typeof parsed.apiKey === 'string' ? parsed.apiKey.trim() : fallback.apiKey,
      solanaRpcUrl:
        typeof parsed.solanaRpcUrl === 'string' && parsed.solanaRpcUrl.startsWith('http')
          ? parsed.solanaRpcUrl.trim()
          : fallback.solanaRpcUrl,
    };
  } catch {
    return fallback;
  }
}

export function saveApiSettings(settings: ApiSettings): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  window.localStorage.setItem(STORAGE_KEY_SETTINGS, JSON.stringify(settings));
  clearApiCache();
}

export function clearApiCache(): void {
  memoryCache.clear();
  lastPublicDispatchMs = 0;
  if (typeof window !== 'undefined' && window.sessionStorage) {
    for (let i = window.sessionStorage.length - 1; i >= 0; i--) {
      const k = window.sessionStorage.key(i);
      if (k && k.startsWith('ltp_cache:')) {
        window.sessionStorage.removeItem(k);
      }
    }
  }
}

/**
 * Resolve base URL and auth header for CoinGecko onchain endpoints:
 * - public: https://api.geckoterminal.com/api/v2 (no key, $0)
 * - demo:   https://api.coingecko.com/api/v3/onchain + x-cg-demo-api-key
 * - pro:    https://pro-api.coingecko.com/api/v3/onchain + x-cg-pro-api-key (Analyst/Lite/Pro)
 */
export function buildEndpointRequest(
  path: string,
  settings: ApiSettings,
): { url: string; headers: Record<string, string> } {
  const cleanPath = path.startsWith('/') ? path : `/${path}`;
  const headers: Record<string, string> = {
    Accept: 'application/json',
  };

  if (settings.apiKey && settings.tier === 'pro') {
    headers['x-cg-pro-api-key'] = settings.apiKey;
    return {
      url: `https://pro-api.coingecko.com/api/v3/onchain${cleanPath}`,
      headers,
    };
  }

  if (settings.apiKey && settings.tier === 'demo') {
    headers['x-cg-demo-api-key'] = settings.apiKey;
    return {
      url: `https://api.coingecko.com/api/v3/onchain${cleanPath}`,
      headers,
    };
  }

  return {
    url: `https://api.geckoterminal.com/api/v2${cleanPath}`,
    headers,
  };
}

function readCache<T>(key: string): T | null {
  const now = Date.now();
  const mem = memoryCache.get(key);
  if (mem && mem.expiresAt > now) {
    return mem.data as T;
  }
  if (typeof window !== 'undefined' && window.sessionStorage) {
    try {
      const raw = window.sessionStorage.getItem(`ltp_cache:${key}`);
      if (raw) {
        const parsed = JSON.parse(raw) as CacheEntry<T>;
        if (parsed.expiresAt > now) {
          memoryCache.set(key, parsed);
          return parsed.data;
        }
        window.sessionStorage.removeItem(`ltp_cache:${key}`);
      }
    } catch {
      // Ignore storage quota or serialization errors
    }
  }
  return null;
}

function writeCache<T>(key: string, data: T): void {
  const entry: CacheEntry<T> = { data, expiresAt: Date.now() + CACHE_TTL_MS };
  memoryCache.set(key, entry);
  if (typeof window !== 'undefined' && window.sessionStorage) {
    try {
      window.sessionStorage.setItem(`ltp_cache:${key}`, JSON.stringify(entry));
    } catch {
      // Ignore storage quota errors
    }
  }
}

async function sleep(ms: number): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

export async function fetchCoinGeckoJson<T>(
  path: string,
  settings: ApiSettings,
  options: { bypassCache?: boolean; fetchImpl?: typeof fetch; maxRetries?: number; pace?: boolean } = {},
): Promise<T> {
  const { url, headers } = buildEndpointRequest(path, settings);
  const cacheKey = `${settings.tier}:${path}`;

  if (!options.bypassCache) {
    const cached = readCache<T>(cacheKey);
    if (cached !== null) return cached;
  }

  const existing = inflight.get(cacheKey);
  if (existing && !options.bypassCache) {
    return existing as Promise<T>;
  }

  const fetchFn = options.fetchImpl ?? fetch;
  const maxRetries = options.maxRetries ?? 1;
  const skipPacing = options.fetchImpl !== undefined && !options.pace;

  const task = (async () => {
    let attempt = 0;
    while (true) {
      await pacePublicRequest(settings.tier, skipPacing);
      let response: Response;
      try {
        response = await fetchFn(url, { headers });
      } catch (err) {
        // Browser surfaces CORS-stripped HTTP 429 or transient network blocks as TypeError
        if (settings.tier === 'public' && attempt < maxRetries) {
          attempt += 1;
          if (!skipPacing) await sleep(PUBLIC_MIN_GAP_MS);
          continue;
        }
        if (settings.tier === 'public' && err instanceof TypeError) {
          throw new RateLimitError(
            20,
            'CoinGecko public API is temporarily rate-limited or unreachable. Retry shortly or add a free CoinGecko Demo/Analyst API key.',
          );
        }
        throw err;
      }
      if (response.status === 429) {
        const retryHeader = Number(response.headers.get('retry-after'));
        const retrySec = Number.isFinite(retryHeader) && retryHeader > 0 ? retryHeader : 20;
        if (attempt < maxRetries && retrySec <= 4) {
          attempt += 1;
          if (!skipPacing) await sleep(Math.max(retrySec * 1000, PUBLIC_MIN_GAP_MS));
          continue;
        }
        throw new RateLimitError(retrySec);
      }
      if (!response.ok) {
        throw new Error(`CoinGecko API error (HTTP ${response.status})`);
      }
      const json = (await response.json()) as T;
      writeCache(cacheKey, json);
      return json;
    }
  })();

  inflight.set(cacheKey, task);
  try {
    return await task;
  } finally {
    inflight.delete(cacheKey);
  }
}

export async function fetchTrendingSolanaPools(
  settings: ApiSettings,
  bypassCache = false,
): Promise<NormalizedPool[]> {
  const payload = await fetchCoinGeckoJson<GeckoPoolListPayload>(
    '/networks/solana/trending_pools?include=base_token,quote_token,dex&page=1',
    settings,
    { bypassCache },
  );
  return normalizePoolsPayload(payload);
}

export async function fetchNewSolanaPools(
  settings: ApiSettings,
  bypassCache = false,
): Promise<NormalizedPool[]> {
  const payload = await fetchCoinGeckoJson<GeckoPoolListPayload>(
    '/networks/solana/new_pools?include=base_token,quote_token,dex&page=1',
    settings,
    { bypassCache },
  );
  return normalizePoolsPayload(payload);
}

export function looksLikeSolanaAddress(input: string): boolean {
  const trimmed = input.trim();
  return /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(trimmed);
}

export async function searchSolanaPools(
  query: string,
  settings: ApiSettings,
  bypassCache = false,
): Promise<NormalizedPool[]> {
  const trimmed = query.trim();
  if (!trimmed) return [];

  if (looksLikeSolanaAddress(trimmed)) {
    // Try direct token top pools first (best pre-swap experience for pasted mints)
    try {
      const payload = await fetchCoinGeckoJson<GeckoPoolListPayload>(
        `/networks/solana/tokens/${encodeURIComponent(trimmed)}/pools?include=base_token,quote_token,dex&page=1`,
        settings,
        { bypassCache },
      );
      const pools = normalizePoolsPayload(payload);
      if (pools.length > 0) return pools;
    } catch (err) {
      if (err instanceof RateLimitError) throw err;
      // Fall back to search endpoint if the pasted address is a pool address
    }
  }

  const payload = await fetchCoinGeckoJson<GeckoPoolListPayload>(
    `/search/pools?query=${encodeURIComponent(trimmed)}&network=solana&include=base_token,quote_token,dex`,
    settings,
    { bypassCache },
  );
  return normalizePoolsPayload(payload);
}

export async function fetchTokenSecurityInfo(
  mintAddress: string,
  settings: ApiSettings,
): Promise<TokenSecurityInfo | null> {
  const payload = await fetchCoinGeckoJson<GeckoTokenInfoPayload>(
    `/networks/solana/tokens/${encodeURIComponent(mintAddress)}/info`,
    settings,
  );
  return normalizeTokenInfoPayload(payload);
}

export async function fetchMultiPools(
  poolAddresses: string[],
  settings: ApiSettings,
  bypassCache = false,
): Promise<NormalizedPool[]> {
  const clean = poolAddresses.filter((a) => looksLikeSolanaAddress(a)).slice(0, 30);
  if (clean.length === 0) return [];
  const payload = await fetchCoinGeckoJson<GeckoPoolListPayload>(
    `/networks/solana/pools/multi/${clean.join(',')}?include=base_token,quote_token,dex`,
    settings,
    { bypassCache },
  );
  return normalizePoolsPayload(payload);
}
