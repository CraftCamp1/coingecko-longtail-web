# Superteam Earn Submission Guide — LongTail Pulse (Consumer Apps Track)

- **Hackathon:** Long Tail: A CoinGecko API Hackathon on Solana
- **Track:** Consumer Apps (`$6,250 USDC` cash pool: 1st `$3,000`, 2nd `$2,000`, 3rd `$1,250` + 1-year CoinGecko API Lite plan)
- **Listing URL:** https://superteam.fun/earn/listing/long-tail-consumer-apps-with-coingecko-data
- **Submission Deadline:** `2026-12-15T23:59:59Z`
- **Free CoinGecko Analyst API Key Claim Deadline:** `2026-12-12` (claim via the hackathon portal, then paste into the in-app **API Settings** modal when recording the demo video so judges see Analyst-tier throughput)

## Submission Form Fields

- **Project Name:** LongTail Pulse — Solana Pre-Swap Risk Check
- **Live Demo URL:** https://craftcamp1.github.io/coingecko-longtail-web/
- **GitHub Repository:** https://github.com/CraftCamp1/coingecko-longtail-web
- **Short Tagline:** Check any long-tail Solana token before you swap — plain-English liquidity, wash-trade, and on-chain mint authority checks powered by CoinGecko API.

## 60-Second Demo Video Script

1. **0:00–0:10 (Hook & Live Feed):** Open https://craftcamp1.github.io/coingecko-longtail-web/. Show live Trending Solana pools loading directly from CoinGecko's Solana on-chain API with color-coded 0–100 risk badges and plain-English top risk flags.
2. **0:10–0:25 (Pre-Swap Check & On-Chain Safety):** Click **BONK** quick check (or paste any live long-tail mint), then click **Pre-Swap Check** to open the inspection modal. Highlight the 5-factor score breakdown (liquidity depth, pool age, FDV/liq, vol/liq wash-trade check, 1h buy/sell order flow) alongside live Solana mainnet RPC **Mint Authority** & **Freeze Authority** status and GeckoTerminal trust score.
3. **0:25–0:40 (Discovery Filters, Watchlist & Shareable Links):** Switch to **New Pools**, filter by `Liq >= $10K` and `Lower Risk (<= 25)`, star a pool to add it to **Watchlist**, and click **Share View** to show the URL query state updates live without a backend.
4. **0:40–0:55 (BYO CoinGecko Analyst Key & Zero-Trust Privacy):** Click **API: Public** in the top bar to show the **CoinGecko API & RPC Settings** modal supporting Public, Demo (`x-cg-demo-api-key`), and Analyst/Pro (`x-cg-pro-api-key`) tiers stored strictly in `localStorage`.
5. **0:55–1:00 (Wrap):** Point out the "Powered by CoinGecko API" attribution, mobile responsiveness, and open-source GitHub repo.
