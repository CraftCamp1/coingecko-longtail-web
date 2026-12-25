import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  PUBLIC_MIN_GAP_MS,
  RateLimitError,
  buildEndpointRequest,
  clearApiCache,
  fetchCoinGeckoJson,
  loadApiSettings,
  looksLikeSolanaAddress,
  saveApiSettings,
} from './coingeckoApi';
import type { ApiSettings } from '../types';

const PUBLIC_SETTINGS: ApiSettings = {
  tier: 'public',
  apiKey: '',
  solanaRpcUrl: 'https://api.mainnet-beta.solana.com',
};

describe('coingeckoApi', () => {
  beforeEach(() => {
    clearApiCache();
  });

  it('builds correct endpoint URL and auth headers for public, demo, and pro tiers', () => {
    const pub = buildEndpointRequest('/networks/solana/trending_pools', PUBLIC_SETTINGS);
    expect(pub.url).toBe('https://api.geckoterminal.com/api/v2/networks/solana/trending_pools');
    expect(pub.headers['x-cg-demo-api-key']).toBeUndefined();
    expect(pub.headers['x-cg-pro-api-key']).toBeUndefined();

    const demo = buildEndpointRequest('/networks/solana/trending_pools', {
      ...PUBLIC_SETTINGS,
      tier: 'demo',
      apiKey: 'CG-demo-123',
    });
    expect(demo.url).toBe('https://api.coingecko.com/api/v3/onchain/networks/solana/trending_pools');
    expect(demo.headers['x-cg-demo-api-key']).toBe('CG-demo-123');

    const pro = buildEndpointRequest('/networks/solana/trending_pools', {
      ...PUBLIC_SETTINGS,
      tier: 'pro',
      apiKey: 'CG-pro-456',
    });
    expect(pro.url).toBe('https://pro-api.coingecko.com/api/v3/onchain/networks/solana/trending_pools');
    expect(pro.headers['x-cg-pro-api-key']).toBe('CG-pro-456');
  });

  it('detects valid base58 Solana addresses vs ticker symbols', () => {
    expect(looksLikeSolanaAddress('DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263')).toBe(true);
    expect(looksLikeSolanaAddress('BONK')).toBe(false);
    expect(looksLikeSolanaAddress('0x1234567890abcdef1234567890abcdef12345678')).toBe(false);
  });

  it('throws RateLimitError with retryAfterSeconds on HTTP 429', async () => {
    const mockFetch = vi.fn(async () =>
      new Response(JSON.stringify({ error: 'Too many requests' }), {
        status: 429,
        headers: { 'retry-after': '20' },
      }),
    ) as unknown as typeof fetch;

    await expect(
      fetchCoinGeckoJson('/networks/solana/trending_pools', PUBLIC_SETTINGS, {
        fetchImpl: mockFetch,
        maxRetries: 0,
      }),
    ).rejects.toThrow(RateLimitError);
  });

  it('respects a public Retry-After date across queued requests and recovers', async () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date('2025-01-01T00:00:00Z'));
      const fetchImpl = vi.fn<typeof fetch>()
        .mockResolvedValueOnce(new Response(null, {
          status: 429,
          headers: { 'Retry-After': new Date(Date.now() + 10_000).toUTCString() },
        }))
        .mockResolvedValueOnce(Response.json({ data: [] }));
      const options = { fetchImpl, pace: true };
      const first = fetchCoinGeckoJson('/trending', PUBLIC_SETTINGS, options);
      const queued = fetchCoinGeckoJson('/new', PUBLIC_SETTINGS, options);
      const results = Promise.allSettled([first, queued]);
      await vi.advanceTimersByTimeAsync(10_000);
      expect(await results).toMatchObject([
        { status: 'rejected', reason: { retryAfterSeconds: 10 } },
        { status: 'rejected', reason: { name: 'RateLimitError' } },
      ]);
      expect(fetchImpl).toHaveBeenCalledTimes(1);
      await expect(fetchCoinGeckoJson('/new', PUBLIC_SETTINGS, options)).resolves.toEqual({ data: [] });
    } finally {
      vi.useRealTimers();
    }
  });

  it('keeps fetching and caching in memory when storage access is denied', async () => {
    vi.stubGlobal('window', {
      get localStorage() { throw new DOMException('Denied', 'SecurityError'); },
      get sessionStorage() { throw new DOMException('Denied', 'SecurityError'); },
    });
    try {
      expect(loadApiSettings().solanaRpcUrl).toBeTruthy();
      expect(saveApiSettings(PUBLIC_SETTINGS)).toBe(false);
      const fetchImpl = vi.fn(async () => Response.json({ data: [] }));
      await fetchCoinGeckoJson('/feed', PUBLIC_SETTINGS, { fetchImpl });
      await fetchCoinGeckoJson('/feed', PUBLIC_SETTINGS, { fetchImpl });
      expect(fetchImpl).toHaveBeenCalledTimes(1);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('does not restore stale data when a request completes after settings change', async () => {
    let finish!: (value: Response) => void;
    const pending = new Promise<Response>((resolve) => { finish = resolve; });
    const fetchImpl = vi.fn<typeof fetch>()
      .mockReturnValueOnce(pending)
      .mockResolvedValueOnce(Response.json('fresh'));
    const request = () => fetchCoinGeckoJson('/feed', PUBLIC_SETTINGS, { fetchImpl });
    const old = request();
    clearApiCache();
    await expect(request()).resolves.toBe('fresh');
    finish(Response.json('stale'));
    await old;
    await expect(request()).resolves.toBe('fresh');
  });

  it('caches successful JSON payloads and avoids duplicate fetches', async () => {
    const mockFetch = vi.fn(async () =>
      new Response(JSON.stringify({ data: [{ id: 'solana_pool1' }] }), { status: 200 }),
    ) as unknown as typeof fetch;

    const first = await fetchCoinGeckoJson<{ data: Array<{ id: string }> }>(
      '/networks/solana/new_pools',
      PUBLIC_SETTINGS,
      { fetchImpl: mockFetch },
    );
    const second = await fetchCoinGeckoJson<{ data: Array<{ id: string }> }>(
      '/networks/solana/new_pools',
      PUBLIC_SETTINGS,
      { fetchImpl: mockFetch },
    );

    expect(first.data[0].id).toBe('solana_pool1');
    expect(second.data[0].id).toBe('solana_pool1');
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it('throws a clear HTTP error on non-OK status codes', async () => {
    const mockFetch = vi.fn(async () => new Response('Server error', { status: 502 })) as unknown as typeof fetch;

    await expect(
      fetchCoinGeckoJson('/networks/solana/trending_pools', PUBLIC_SETTINGS, {
        fetchImpl: mockFetch,
      }),
    ).rejects.toThrow('HTTP 502');
  });

  it('bypasses cache when bypassCache is true', async () => {
    let calls = 0;
    const mockFetch = vi.fn(async () => {
      calls += 1;
      return new Response(JSON.stringify({ data: [{ id: `solana_pool_${calls}` }] }), { status: 200 });
    }) as unknown as typeof fetch;

    const first = await fetchCoinGeckoJson<{ data: Array<{ id: string }> }>(
      '/networks/solana/trending_pools',
      PUBLIC_SETTINGS,
      { fetchImpl: mockFetch },
    );
    const refreshed = await fetchCoinGeckoJson<{ data: Array<{ id: string }> }>(
      '/networks/solana/trending_pools',
      PUBLIC_SETTINGS,
      { fetchImpl: mockFetch, bypassCache: true },
    );

    expect(first.data[0].id).toBe('solana_pool_1');
    expect(refreshed.data[0].id).toBe('solana_pool_2');
    expect(mockFetch).toHaveBeenCalledTimes(2);
  });

  it('spaces consecutive public requests by at least PUBLIC_MIN_GAP_MS', async () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date('2026-12-07T00:00:00Z'));
      const timestamps: number[] = [];
      const mockFetch = vi.fn(async () => {
        timestamps.push(Date.now());
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      }) as unknown as typeof fetch;

      const p1 = fetchCoinGeckoJson('/networks/solana/trending_pools', PUBLIC_SETTINGS, {
        fetchImpl: mockFetch,
        pace: true,
      });
      const p2 = fetchCoinGeckoJson('/networks/solana/new_pools', PUBLIC_SETTINGS, {
        fetchImpl: mockFetch,
        pace: true,
      });

      await vi.advanceTimersByTimeAsync(PUBLIC_MIN_GAP_MS + 100);
      await Promise.all([p1, p2]);

      expect(timestamps).toHaveLength(2);
      expect(timestamps[1] - timestamps[0]).toBeGreaterThanOrEqual(PUBLIC_MIN_GAP_MS);
    } finally {
      vi.useRealTimers();
    }
  });

  it('retries once on public network TypeError and throws RateLimitError if blocked again', async () => {
    const failingFetch = vi.fn(async () => {
      throw new TypeError('Failed to fetch');
    }) as unknown as typeof fetch;

    await expect(
      fetchCoinGeckoJson('/networks/solana/trending_pools', PUBLIC_SETTINGS, {
        fetchImpl: failingFetch,
        maxRetries: 1,
      }),
    ).rejects.toThrow(RateLimitError);
    expect(failingFetch).toHaveBeenCalledTimes(2);
  });
});
