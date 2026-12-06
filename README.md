# LongTail Pulse — Solana Pre-Swap Risk Check

**Live Demo:** https://craftcamp1.github.io/coingecko-longtail-web/

Plain-English pre-swap risk checks and live long-tail Solana pool discovery, **Powered by CoinGecko API**. Built for the **Long Tail: A CoinGecko API Hackathon on Solana (Consumer Apps Track)**.

## What It Does

Everyday Solana users often paste a memecoin or newly launched token mint into a swap screen with no quick way to tell if a pool is safe to enter or exit. LongTail Pulse translates live CoinGecko on-chain Solana pool data and read-only Solana mainnet RPC mint checks into an instant **0–100 Long-Tail Risk Score**:

- **Live Solana Discovery Feeds:** Real-time Trending Solana Pools, New Pools, and a persistent local Watchlist.
- **Instant Mint & Symbol Lookup:** Paste any Solana SPL mint address or symbol (`BONK`, `JUP`, `WIF`, etc.) to inspect its top pools immediately.
- **Deterministic 5-Factor Risk Score (0–100):**
  1. **Liquidity Depth** — flags thin pools where small retail swaps suffer severe slippage.
  2. **Pool Age** — highlights brand-new pools (<6h / <24h) where sudden liquidity drains concentrate.
  3. **FDV / Liquidity Ratio** — detects stretched valuations backed by shallow reserves.
  4. **24h Volume / Liquidity Wash-Trade Flag** — spots bot churn (>50x turnover) or dead pools (<$1K 24h volume).
  5. **Buy / Sell Order-Flow Imbalance** — flags heavy sell pressure or suspiciously few sells (potential freeze/honeypot pattern).
- **On-Chain Solana Safety Check:** Direct read-only `getAccountInfo` JSON-RPC check for live SPL **Mint Authority** and **Freeze Authority** status, paired with CoinGecko's GeckoTerminal trust score and top-10 holder concentration.
- **Optional Read-Only Wallet Check:** Connect Phantom/Solflare (zero signing, zero transactions) to surface SPL holdings for 1-click pre-swap checks.
- **Shareable URL State:** All active tabs, risk tiers, liquidity floors, DEX filters, sort order, and inspected pool links sync cleanly into the URL.
- **BYO CoinGecko API Key (Local Only):** Works out of the box on CoinGecko's free public Solana on-chain API (`$0`), or add your own CoinGecko Demo (`x-cg-demo-api-key`) or Analyst/Pro (`x-cg-pro-api-key`) key in the in-app **API Settings** modal (stored strictly in browser `localStorage`).

## Screenshots

| Trending Solana Pools Feed | Pre-Swap Risk & Solana RPC Check | New Pools Discovery |
| --- | --- | --- |
| ![Trending Solana Pools](docs/screenshots/01-trending-feed.png) | ![BONK Pre-Swap Risk & Solana RPC Modal](docs/screenshots/02-preswap-risk-modal.png) | ![New Solana Pools Feed](docs/screenshots/03-new-pools-feed.png) |

## How CoinGecko API Is Used

CoinGecko's Solana on-chain market data powers every pool feed, mint search, risk calculation, and token safety indicator in `src/lib/coingeckoApi.ts` and `src/lib/riskScore.ts`, with "Powered by CoinGecko API" attribution in the header and footer:

- `GET /networks/solana/trending_pools?include=base_token,quote_token,dex&page=1` — populates the live Trending Solana feed
- `GET /networks/solana/new_pools?include=base_token,quote_token,dex&page=1` — surfaces newly launched pools for rug/liquidity risk checks
- `GET /networks/solana/tokens/{address}/pools?include=base_token,quote_token,dex&page=1` — looks up all pools for a pasted SPL mint
- `GET /networks/solana/tokens/{address}/info` — enriches the inspection modal with GeckoTerminal trust score and top-10 holder concentration
- `GET /networks/solana/pools/multi/{addresses}?include=base_token,quote_token,dex` — refreshes saved Watchlist pools in a single batch call
- `GET /search/pools?query={q}&network=solana&include=base_token,quote_token,dex` — resolves token symbols (`BONK`, `JUP`, `WIF`, etc.) to Solana pools

Base URL routing in `src/lib/coingeckoApi.ts`:
- **Public tier (default, `$0`):** `https://api.geckoterminal.com/api/v2`
- **Demo tier:** `https://api.coingecko.com/api/v3/onchain` (`x-cg-demo-api-key`)
- **Analyst / Pro tier:** `https://pro-api.coingecko.com/api/v3/onchain` (`x-cg-pro-api-key`)

## How Solana Is Used

- **Live On-Chain SPL Mint Safety (`src/lib/solanaRpc.ts`):** When inspecting any pool, LongTail Pulse queries Solana mainnet JSON-RPC (`getAccountInfo` with `jsonParsed` encoding against `VITE_SOLANA_RPC_URL`, defaulting to `https://solana-rpc.publicnode.com`) to verify live SPL **Mint Authority** (fixed vs mintable supply) and **Freeze Authority** (whether an authority can freeze user token accounts).
- **Read-Only Solana Wallet Scan (`src/lib/solanaRpc.ts`):** Users can optionally connect Phantom or Solflare (`window.solana`) with zero signing and zero transactions; the app calls `getTokenAccountsByOwner` for SPL Token and Token-2022 accounts to surface held mints for one-click pre-swap checks.
- **Solana DEX Coverage:** Filters and compares pools across Solana DEX venues (Raydium, Raydium CLMM, Meteora, Orca, PumpSwap, etc.) with direct links to Solscan and GeckoTerminal.

## Local Development & Verification

Copy `.env.example` to `.env` if you want build-time defaults (no API key is required for the public tier; never commit real keys):

```bash
cp .env.example .env
npm install
npm test             # Vitest unit tests (risk scoring, normalization, API client, URL state, Solana RPC)
npm run build        # TypeScript strict check + Vite production bundle
npm run verify:live  # Live check against public CoinGecko Solana endpoints + Solana mainnet RPC
npm run dev          # Local dev server
```

## Related Developer Tools (Hosted MCP for Crypto & Trading Agents)

- **[Polymarket & Kalshi Prediction Markets MCP](https://apify.com/salmon_chaparral/prediction-markets-mcp)** (`$0` start / `$5` free monthly Apify credits) — Live cross-venue odds, orderbook depth, arbitrage spreads, and top movers directly in Claude Code, Cursor, VS Code, or Windsurf:
  ```bash
  claude mcp add --transport http prediction-markets "https://mcp.apify.com/?tools=salmon_chaparral/prediction-markets-mcp"
  ```
  - [Setup Guide & Arbitrage Starter](https://craftcamp1.github.io/apify-mcp-servers/templates/polymarket-kalshi-prediction-markets-mcp-starter.html)
- **[Remote MCP Servers Hub (10 Hosted Servers)](https://craftcamp1.github.io/apify-mcp-servers/)** — Browse all 10 hosted data extraction and market intelligence MCP servers (`prediction-markets-mcp`, `sec-edgar-filings-mcp`, `news-rss-article-mcp`, `seo-llms-auditor`, and more).

## Disclaimer

LongTail Pulse provides informational pre-swap risk indicators derived from public on-chain and CoinGecko API data. It is not financial advice.
