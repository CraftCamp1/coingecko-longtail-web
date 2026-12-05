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

## CoinGecko Endpoints Used

- `GET /networks/solana/trending_pools?include=base_token,quote_token,dex&page=1`
- `GET /networks/solana/new_pools?include=base_token,quote_token,dex&page=1`
- `GET /networks/solana/tokens/{address}/pools?include=base_token,quote_token,dex&page=1`
- `GET /networks/solana/tokens/{address}/info`
- `GET /networks/solana/pools/multi/{addresses}?include=base_token,quote_token,dex`
- `GET /search/pools?query={q}&network=solana&include=base_token,quote_token,dex`

Base URL routing in `src/lib/coingeckoApi.ts`:
- **Public tier (default):** `https://api.geckoterminal.com/api/v2`
- **Demo tier:** `https://api.coingecko.com/api/v3/onchain` (`x-cg-demo-api-key`)
- **Analyst / Pro tier:** `https://pro-api.coingecko.com/api/v3/onchain` (`x-cg-pro-api-key`)

## Local Development & Verification

```bash
npm install
npm test          # Vitest unit tests (risk scoring, normalization, API client, URL state, Solana RPC)
npm run build     # TypeScript strict check + Vite production bundle
npm run verify:live  # Live check against public CoinGecko Solana endpoints + Solana mainnet RPC
npm run dev       # Local dev server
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
