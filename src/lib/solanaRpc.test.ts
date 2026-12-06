import { describe, expect, it, vi } from 'vitest';
import { fetchSolanaMintAuthorities, fetchWalletSplHoldings } from './solanaRpc';

describe('solanaRpc', () => {
  it('parses revoked mint and freeze authorities from Solana JSON-RPC', async () => {
    const mockFetch = vi.fn(async () =>
      new Response(
        JSON.stringify({
          jsonrpc: '2.0',
          result: {
            value: {
              data: {
                parsed: {
                  info: {
                    mintAuthority: null,
                    freezeAuthority: null,
                    decimals: 5,
                    supply: '93000000000000',
                  },
                },
              },
            },
          },
        }),
        { status: 200 },
      ),
    ) as unknown as typeof fetch;

    const res = await fetchSolanaMintAuthorities(
      'RevokedMintTest11111111111111111111111111111',
      'https://api.mainnet-beta.solana.com',
      mockFetch,
    );

    expect(res.source).toBe('solana-rpc');
    expect(res.mintAuthority).toBeNull();
    expect(res.freezeAuthority).toBeNull();
    expect(res.decimals).toBe(5);
  });

  it('falls back gracefully on RPC HTTP errors without throwing', async () => {
    const mockFetch = vi.fn(async () => new Response('Rate limited', { status: 429 })) as unknown as typeof fetch;

    const res = await fetchSolanaMintAuthorities(
      'RateLimitedMint11111111111111111111111111111',
      'https://api.mainnet-beta.solana.com',
      mockFetch,
    );

    expect(res.source).toBe('unavailable');
    expect(res.error).toContain('429');
  });

  it('filters zero-balance SPL token accounts when reading wallet holdings', async () => {
    const mockFetch = vi.fn(async () =>
      new Response(
        JSON.stringify({
          jsonrpc: '2.0',
          result: {
            value: [
              { account: { data: { parsed: { info: { mint: 'MintA', tokenAmount: { uiAmount: 12.5 } } } } } },
              { account: { data: { parsed: { info: { mint: 'MintEmpty', tokenAmount: { uiAmount: 0 } } } } } },
            ],
          },
        }),
        { status: 200 },
      ),
    ) as unknown as typeof fetch;

    const holdings = await fetchWalletSplHoldings('Wallet111', 'https://api.mainnet-beta.solana.com', mockFetch);
    expect(holdings).toEqual([{ mint: 'MintA', uiAmount: 12.5 }]);
  });

  it('deduplicates concurrent in-flight mint authority RPC calls and scopes cache by RPC URL', async () => {
    const mockFetch = vi.fn(async () =>
      new Response(
        JSON.stringify({
          jsonrpc: '2.0',
          result: {
            value: {
              data: {
                parsed: {
                  info: { mintAuthority: null, freezeAuthority: null, decimals: 6, supply: '1000' },
                },
              },
            },
          },
        }),
        { status: 200 },
      ),
    ) as unknown as typeof fetch;

    const mint = 'DedupMintTest111111111111111111111111111111';
    const [a, b] = await Promise.all([
      fetchSolanaMintAuthorities(mint, 'https://rpc-a.example', mockFetch),
      fetchSolanaMintAuthorities(mint, 'https://rpc-a.example', mockFetch),
    ]);
    expect(a.source).toBe('solana-rpc');
    expect(b.source).toBe('solana-rpc');
    expect(mockFetch).toHaveBeenCalledTimes(1);

    await fetchSolanaMintAuthorities(mint, 'https://rpc-b.example', mockFetch);
    expect(mockFetch).toHaveBeenCalledTimes(2);
  });
});
