import type { SolanaMintAuthorities } from '../types';

interface RpcAccountResponse {
  result?: {
    value?: {
      data?: {
        parsed?: {
          type?: string;
          info?: {
            mintAuthority?: string | null;
            freezeAuthority?: string | null;
            decimals?: number;
            supply?: string;
          };
        };
      };
    } | null;
  };
  error?: { message?: string };
}

interface RpcTokenAccountsResponse {
  result?: {
    value?: Array<{
      account?: {
        data?: {
          parsed?: {
            info?: {
              mint?: string;
              tokenAmount?: { uiAmount?: number | null };
            };
          };
        };
      };
    }>;
  };
}

const mintCache = new Map<string, { value: SolanaMintAuthorities; expiresAt: number }>();
const inflightMintRequests = new Map<string, Promise<SolanaMintAuthorities>>();

function isAuthority(value: unknown): value is string | null {
  return value === null || (typeof value === 'string' && value.trim().length > 0);
}

/**
 * Direct read-only Solana JSON-RPC check for live on-chain SPL Mint & Freeze authorities.
 * Requires zero wallet signing and $0 spend.
 */
export async function fetchSolanaMintAuthorities(
  mintAddress: string,
  rpcUrl: string,
  fetchImpl: typeof fetch = fetch,
): Promise<SolanaMintAuthorities> {
  const cacheKey = `${rpcUrl}:${mintAddress}`;
  const cached = mintCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) return cached.value;

  const existing = inflightMintRequests.get(cacheKey);
  if (existing) return existing;

  const task = (async (): Promise<SolanaMintAuthorities> => {
    try {
      const response = await fetchImpl(rpcUrl, {
        signal: AbortSignal.timeout(15_000),
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 1,
          method: 'getAccountInfo',
          params: [mintAddress, { encoding: 'jsonParsed' }],
        }),
      });

      if (!response.ok) throw new Error(`Solana RPC HTTP ${response.status}`);

      const payload = (await response.json()) as RpcAccountResponse;
      const parsed = payload.result?.value?.data?.parsed;
      const info = parsed?.info;
      // Only explicit nulls on a parsed mint prove an authority was revoked.
      if (
        payload.error || parsed?.type !== 'mint' || !info ||
        !isAuthority(info.mintAuthority) || !isAuthority(info.freezeAuthority)
      ) {
        throw new Error(payload.error?.message ?? 'Mint metadata unavailable on RPC');
      }

      const result: SolanaMintAuthorities = {
        mintAddress,
        mintAuthority: info.mintAuthority,
        freezeAuthority: info.freezeAuthority,
        decimals: typeof info.decimals === 'number' ? info.decimals : null,
        supply: typeof info.supply === 'string' ? info.supply : null,
        source: 'solana-rpc',
      };
      mintCache.set(cacheKey, { value: result, expiresAt: Date.now() + 90_000 });
      return result;
    } catch (err) {
      return {
        mintAddress,
        mintAuthority: null,
        freezeAuthority: null,
        decimals: null,
        supply: null,
        source: 'unavailable',
        error: err instanceof Error ? err.message : 'Solana RPC request failed',
      };
    }
  })();

  inflightMintRequests.set(cacheKey, task);
  try {
    return await task;
  } finally {
    inflightMintRequests.delete(cacheKey);
  }
}

export interface WalletHolding {
  mint: string;
  uiAmount: number;
}

export interface SolanaWalletProvider {
  isPhantom?: boolean;
  publicKey?: { toString(): string };
  connect: (opts?: { onlyIfTrusted?: boolean }) => Promise<{ publicKey: { toString(): string } }>;
  disconnect: () => Promise<void>;
}

declare global {
  interface Window {
    solana?: SolanaWalletProvider;
  }
}

export async function fetchWalletSplHoldings(
  walletAddress: string,
  rpcUrl: string,
  fetchImpl: typeof fetch = fetch,
): Promise<WalletHolding[]> {
  const response = await fetchImpl(rpcUrl, {
    signal: AbortSignal.timeout(15_000),
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'getTokenAccountsByOwner',
      params: [
        walletAddress,
        { programId: 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA' },
        { encoding: 'jsonParsed' },
      ],
    }),
  });

  if (!response.ok) throw new Error(`Solana RPC HTTP ${response.status}`);
  const payload = (await response.json()) as RpcTokenAccountsResponse;
  if (!Array.isArray(payload.result?.value)) throw new Error('Unable to read wallet balances from Solana RPC.');
  const holdings: WalletHolding[] = [];
  for (const item of payload.result.value) {
    const info = item.account?.data?.parsed?.info;
    const uiAmount = info?.tokenAmount?.uiAmount ?? 0;
    if (info?.mint && uiAmount > 0) {
      holdings.push({ mint: info.mint, uiAmount });
    }
  }
  return holdings.slice(0, 12);
}
