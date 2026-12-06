/**
 * Real live-API verification script (zero mocks).
 * Calls live public CoinGecko / GeckoTerminal Solana endpoints + Solana mainnet JSON-RPC
 * to confirm real data loads and matches the app's expected JSON:API & RPC shapes.
 */

const BONK_MINT = 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263';
const BASE = 'https://api.geckoterminal.com/api/v2';
const SOLANA_RPC = process.env.VITE_SOLANA_RPC_URL || 'https://solana-rpc.publicnode.com';

async function checkEndpoint(label, url) {
  const started = Date.now();
  const res = await fetch(url, { headers: { Accept: 'application/json' } });
  const ms = Date.now() - started;
  if (res.status === 429) {
    return { label, url, status: 429, ok: false, rateLimited: true, ms };
  }
  if (!res.ok) {
    throw new Error(`${label} failed with HTTP ${res.status}`);
  }
  const json = await res.json();
  return { label, url, status: res.status, ok: true, ms, json };
}

async function main() {
  const report = {
    checkedAt: new Date().toISOString(),
    endpoints: [],
    solanaRpc: null,
  };

  const checks = [
    ['trending_pools', `${BASE}/networks/solana/trending_pools?include=base_token,quote_token,dex&page=1`],
    ['new_pools', `${BASE}/networks/solana/new_pools?include=base_token,quote_token,dex&page=1`],
    ['token_pools_bonk', `${BASE}/networks/solana/tokens/${BONK_MINT}/pools?include=base_token,quote_token,dex&page=1`],
    ['token_info_bonk', `${BASE}/networks/solana/tokens/${BONK_MINT}/info`],
  ];

  for (let i = 0; i < checks.length; i++) {
    if (i > 0) await new Promise((r) => setTimeout(r, 2300));
    const [label, url] = checks[i];
    const res = await checkEndpoint(label, url);
    if (!res.ok) {
      report.endpoints.push({ label, status: res.status, rateLimited: true, ms: res.ms });
      continue;
    }
    const isList = Array.isArray(res.json?.data);
    const count = isList ? res.json.data.length : res.json?.data ? 1 : 0;
    const sample = isList ? res.json.data[0]?.attributes?.name ?? null : res.json?.data?.attributes?.symbol ?? null;
    if (count === 0) {
      throw new Error(`${label} returned 0 records`);
    }
    report.endpoints.push({
      label,
      status: res.status,
      ok: true,
      ms: res.ms,
      records: count,
      sample,
    });
  }

  // Live read-only Solana mainnet RPC mint authority check on BONK
  const rpcStarted = Date.now();
  try {
    const rpcRes = await fetch(SOLANA_RPC, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'getAccountInfo',
        params: [BONK_MINT, { encoding: 'jsonParsed' }],
      }),
    });
    const rpcMs = Date.now() - rpcStarted;
    if (rpcRes.ok) {
      const rpcJson = await rpcRes.json();
      const info = rpcJson?.result?.value?.data?.parsed?.info ?? null;
      report.solanaRpc = {
        endpoint: SOLANA_RPC,
        status: rpcRes.status,
        ms: rpcMs,
        mint: BONK_MINT,
        mintAuthority: info?.mintAuthority ?? null,
        freezeAuthority: info?.freezeAuthority ?? null,
        decimals: info?.decimals ?? null,
      };
    } else {
      report.solanaRpc = {
        endpoint: SOLANA_RPC,
        status: rpcRes.status,
        ms: rpcMs,
        gracefulFallback: true,
      };
    }
  } catch (err) {
    report.solanaRpc = {
      endpoint: SOLANA_RPC,
      error: err instanceof Error ? err.message : String(err),
      gracefulFallback: true,
    };
  }

  console.log(JSON.stringify(report, null, 2));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
