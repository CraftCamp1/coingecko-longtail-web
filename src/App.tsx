import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ApiSettings, FeedTab, FilterState, NormalizedPool, RiskFilter, SortOption } from './types';
import {
  RateLimitError,
  fetchMultiPools,
  fetchNewSolanaPools,
  fetchTrendingSolanaPools,
  loadApiSettings,
  saveApiSettings,
  searchSolanaPools,
} from './lib/coingeckoApi';
import { fetchWalletSplHoldings, type WalletHolding } from './lib/solanaRpc';
import { DEFAULT_FILTERS, parseFiltersFromSearch, serializeFiltersToSearch } from './lib/urlState';
import { shortenAddress } from './lib/format';
import { PoolCard } from './components/PoolCard';
import { TokenInspectModal } from './components/TokenInspectModal';
import { ApiKeyModal } from './components/ApiKeyModal';

const WATCHLIST_KEY = 'longtail_pulse_watchlist_v1';

const QUICK_CHECKS = [
  { label: 'BONK', query: 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263' },
  { label: 'JUP', query: 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN' },
  { label: 'WIF', query: 'EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm' },
];

function loadWatchlist(): string[] {
  try {
    const raw = window.localStorage.getItem(WATCHLIST_KEY);
    if (!raw) return [];
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? arr.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export function App() {
  const [settings, setSettings] = useState<ApiSettings>(() => loadApiSettings());
  const [filters, setFilters] = useState<FilterState>(() =>
    typeof window !== 'undefined' ? parseFiltersFromSearch(window.location.search) : DEFAULT_FILTERS,
  );
  const [searchInput, setSearchInput] = useState(() => filters.query);
  const [pools, setPools] = useState<NormalizedPool[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isRateLimited, setIsRateLimited] = useState(false);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);

  const [watchlist, setWatchlist] = useState<string[]>(() => loadWatchlist());
  const [inspectedPool, setInspectedPool] = useState<NormalizedPool | null>(null);
  const [settingsSaved, setSettingsSaved] = useState(true);
  const [showSettings, setShowSettings] = useState(false);
  const [shareCopied, setShareCopied] = useState(false);
  const [mcpCmdCopied, setMcpCmdCopied] = useState(false);

  const [walletAddr, setWalletAddr] = useState<string | null>(null);
  const [walletHoldings, setWalletHoldings] = useState<WalletHolding[]>([]);
  const [walletError, setWalletError] = useState<string | null>(null);

  // Sync URL query params cleanly without reloading
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const nextSearch = serializeFiltersToSearch(filters);
    if (window.location.search !== nextSearch) {
      const nextUrl = `${window.location.pathname}${nextSearch}${window.location.hash}`;
      window.history.replaceState(null, '', nextUrl);
    }
  }, [filters]);

  // Only trigger a watchlist feed reload when actively viewing the Watchlist tab
  const activeWatchlistKey =
    !filters.query && filters.tab === 'watchlist' ? watchlist.join(',') : '';

  const latestRequest = useRef(0);
  const loadFeed = useCallback(
    async (bypassCache = false) => {
      const request = ++latestRequest.current;
      setLoading(true);
      setPools([]);
      setLastUpdated(null);
      setErrorMsg(null);
      setIsRateLimited(false);

      try {
        let data: NormalizedPool[] = [];
        if (filters.query) {
          data = await searchSolanaPools(filters.query, settings, bypassCache);
        } else if (filters.tab === 'trending') {
          data = await fetchTrendingSolanaPools(settings, bypassCache);
        } else if (filters.tab === 'new') {
          data = await fetchNewSolanaPools(settings, bypassCache);
        } else {
          const list = activeWatchlistKey ? activeWatchlistKey.split(',') : [];
          data = list.length > 0 ? await fetchMultiPools(list, settings, bypassCache) : [];
        }
        if (request !== latestRequest.current) return;
        setPools(data);
        setLastUpdated(new Date());
      } catch (err) {
        if (request !== latestRequest.current) return;
        if (err instanceof RateLimitError) {
          setIsRateLimited(true);
          setErrorMsg(err.message);
        } else {
          setErrorMsg(
            err instanceof Error ? err.message : 'Unable to reach CoinGecko API right now.',
          );
        }
      } finally {
        if (request === latestRequest.current) setLoading(false);
      }
    },
    [filters.query, filters.tab, settings, activeWatchlistKey],
  );

  useEffect(() => {
    void loadFeed(false);
  }, [loadFeed]);

  // Hydrate deep-linked ?token=... modal once pools load without re-fetching on open/close
  useEffect(() => {
    if (!filters.token || inspectedPool || pools.length === 0) return;
    const match = pools.find(
      (p) => p.address === filters.token || p.baseMint === filters.token,
    );
    if (match) setInspectedPool(match);
  }, [filters.token, inspectedPool, pools]);

  const toggleWatch = useCallback((pool: NormalizedPool) => {
    setWatchlist((prev) => {
      const exists = prev.includes(pool.address);
      const next = exists ? prev.filter((a) => a !== pool.address) : [pool.address, ...prev];
      try {
        window.localStorage.setItem(WATCHLIST_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  }, []);

  const availableDexes = useMemo(() => {
    const map = new Map<string, string>();
    for (const p of pools) {
      if (p.dexId) map.set(p.dexId, p.dexName);
    }
    return Array.from(map.entries()).sort((a, b) => a[1].localeCompare(b[1]));
  }, [pools]);

  const filteredPools = useMemo(() => {
    const out = pools.filter((p) => {
      if (filters.minLiq > 0 && (p.reserveUsd ?? 0) < filters.minLiq) return false;
      if (filters.dex !== 'all' && p.dexId !== filters.dex) return false;
      if (filters.risk === 'low' && p.risk.score > 25) return false;
      if (filters.risk === 'moderate' && p.risk.score > 50) return false;
      if (filters.risk === 'high' && p.risk.score <= 50) return false;
      return true;
    });

    const sorted = [...out];
    sorted.sort((a, b) => {
      switch (filters.sort) {
        case 'risk':
          return a.risk.score - b.risk.score;
        case 'liquidity':
          return (b.reserveUsd ?? 0) - (a.reserveUsd ?? 0);
        case 'volume':
          return (b.volume24hUsd ?? 0) - (a.volume24hUsd ?? 0);
        case 'change':
          return (b.priceChange24h ?? -9999) - (a.priceChange24h ?? -9999);
        case 'age':
          return (a.risk.ageHours ?? 999999) - (b.risk.ageHours ?? 999999);
      }
    });
    return sorted;
  }, [pools, filters.minLiq, filters.dex, filters.risk, filters.sort]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFilters((prev) => ({ ...prev, query: searchInput.trim(), token: '' }));
  };

  const handleClearSearch = () => {
    setSearchInput('');
    setFilters((prev) => ({ ...prev, query: '', token: '' }));
  };

  const handleCopyShareLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setShareCopied(true);
      setTimeout(() => setShareCopied(false), 1800);
    } catch {
      // Ignore clipboard failures
    }
  };

  const mcpInstallCommand =
    'claude mcp add --transport http prediction-markets "https://mcp.apify.com/?tools=salmon_chaparral/prediction-markets-mcp"';

  const handleCopyMcpCommand = async () => {
    try {
      await navigator.clipboard.writeText(mcpInstallCommand);
      setMcpCmdCopied(true);
      setTimeout(() => setMcpCmdCopied(false), 1800);
    } catch {
      // Ignore clipboard failures
    }
  };

  const handleConnectWallet = async () => {
    setWalletError(null);
    if (walletAddr) {
      try {
        await window.solana?.disconnect();
      } catch {
        // Ignore disconnect error
      }
      setWalletAddr(null);
      setWalletHoldings([]);
      return;
    }

    if (!window.solana) {
      setWalletError('No Solana browser wallet detected (Phantom / Solflare). Paste any mint address above instead.');
      return;
    }

    try {
      const resp = await window.solana.connect();
      const addr = resp.publicKey.toString();
      setWalletAddr(addr);
      const holdings = await fetchWalletSplHoldings(addr, settings.solanaRpcUrl);
      setWalletHoldings(holdings);
    } catch (err) {
      setWalletError(err instanceof Error ? err.message : 'Wallet connection canceled.');
    }
  };

  const handleInspectPool = useCallback((pool: NormalizedPool) => {
    setInspectedPool(pool);
    setFilters((prev) => ({ ...prev, token: pool.address }));
  }, []);

  const handleCloseInspect = useCallback(() => {
    setInspectedPool(null);
    setFilters((prev) => ({ ...prev, token: '' }));
  }, []);

  const handleSaveSettings = (next: ApiSettings) => {
    setSettingsSaved(saveApiSettings(next));
    setSettings(next);
  };

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="topbar-inner">
          <div className="brand-block">
            <span className="brand-mark" aria-hidden="true">
              ◎
            </span>
            <div>
              <div className="brand-name">LongTail Pulse</div>
              <a
                href="https://www.coingecko.com/en/api"
                target="_blank"
                rel="noopener noreferrer"
                className="cg-attribution"
              >
                Powered by CoinGecko API
              </a>
            </div>
          </div>

          <div className="topbar-actions">
            <button type="button" className="btn-secondary btn-sm" onClick={handleConnectWallet}>
              {walletAddr ? `Wallet ${shortenAddress(walletAddr)}` : 'Check Wallet'}
            </button>
            <button
              type="button"
              className="btn-secondary btn-sm"
              onClick={() => setShowSettings(true)}
            >
              API: {settings.tier === 'public' ? 'Public' : settings.tier.toUpperCase()}
            </button>
          </div>
        </div>
      </header>

      <main className="main-container">
        <section className="hero-panel">
          <div className="hero-copy">
            <h1>Check any Solana token before you swap.</h1>
            <p className="hero-sub">
              Plain-English liquidity, pool age, wash-trade, and on-chain mint authority checks for
              long-tail Solana pools.
            </p>
          </div>

          <form className="search-bar" onSubmit={handleSearchSubmit}>
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Paste a Solana token mint or search symbol (e.g. BONK, JUP)..."
              aria-label="Solana token address or symbol"
              className="search-input"
            />
            {(searchInput || filters.query) && (
              <button
                type="button"
                className="btn-ghost"
                onClick={handleClearSearch}
                aria-label="Clear search"
              >
                Clear
              </button>
            )}
            <button type="submit" className="btn-primary">
              Check Token
            </button>
          </form>

          <div className="quick-row">
            <span className="quick-label">Try live check:</span>
            {QUICK_CHECKS.map((item) => (
              <button
                key={item.label}
                type="button"
                className="chip-btn"
                onClick={() => {
                  setSearchInput(item.query);
                  setFilters((prev) => ({ ...prev, query: item.query, token: '' }));
                }}
              >
                {item.label}
              </button>
            ))}
          </div>

          {!settingsSaved && (
            <p className="inline-notice" role="alert">
              Browser storage is unavailable. Settings apply until you reload this page.
            </p>
          )}
          {walletError && <p className="inline-notice">{walletError}</p>}

          {walletAddr && walletHoldings.length > 0 && (
            <div className="wallet-strip">
              <span className="quick-label">Your wallet SPL tokens:</span>
              {walletHoldings.map((h) => (
                <button
                  key={h.mint}
                  type="button"
                  className="chip-btn mono"
                  onClick={() => {
                    setSearchInput(h.mint);
                    setFilters((prev) => ({ ...prev, query: h.mint, token: '' }));
                  }}
                >
                  {shortenAddress(h.mint)} ({h.uiAmount.toLocaleString('en-US', { maximumFractionDigits: 2 })})
                </button>
              ))}
            </div>
          )}
        </section>

        <section className="toolbar" aria-label="Feed tabs and filters">
          <div className="tabs-group" role="group" aria-label="Pool feed">
            {(['trending', 'new', 'watchlist'] as FeedTab[]).map((tab) => (
              <button
                key={tab}
                type="button"
                aria-pressed={!filters.query && filters.tab === tab}
                className={`tab-btn ${!filters.query && filters.tab === tab ? 'is-active' : ''}`}
                onClick={() => {
                  setSearchInput('');
                  setFilters((prev) => ({ ...prev, tab, query: '', token: '' }));
                }}
              >
                {tab === 'trending'
                  ? 'Trending'
                  : tab === 'new'
                    ? 'New Pools'
                    : `Watchlist (${watchlist.length})`}
              </button>
            ))}
          </div>

          <div className="filter-controls">
            <select
              aria-label="Filter by risk"
              value={filters.risk}
              onChange={(e) => setFilters((prev) => ({ ...prev, risk: e.target.value as RiskFilter }))}
              className="select-sm"
            >
              <option value="all">All Risk Tiers</option>
              <option value="low">Lower Risk (≤ 25)</option>
              <option value="moderate">Moderate or Safer (≤ 50)</option>
              <option value="high">High Risk (&gt; 50)</option>
            </select>

            <select
              aria-label="Filter by minimum liquidity"
              value={filters.minLiq}
              onChange={(e) => setFilters((prev) => ({ ...prev, minLiq: Number(e.target.value) }))}
              className="select-sm"
            >
              <option value={0}>Any Liquidity</option>
              <option value={10000}>Liq ≥ $10K</option>
              <option value={50000}>Liq ≥ $50K</option>
              <option value={250000}>Liq ≥ $250K</option>
            </select>

            <select
              aria-label="Filter by DEX"
              value={filters.dex}
              onChange={(e) => setFilters((prev) => ({ ...prev, dex: e.target.value }))}
              className="select-sm"
            >
              <option value="all">All DEXes</option>
              {filters.dex !== 'all' && !availableDexes.some(([id]) => id === filters.dex) && (
                <option value={filters.dex}>{filters.dex}</option>
              )}
              {availableDexes.map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>

            <select
              aria-label="Sort pools"
              value={filters.sort}
              onChange={(e) => setFilters((prev) => ({ ...prev, sort: e.target.value as SortOption }))}
              className="select-sm"
            >
              <option value="risk">Sort: Safest First</option>
              <option value="liquidity">Sort: Liquidity</option>
              <option value="volume">Sort: 24h Volume</option>
              <option value="change">Sort: 24h Change</option>
              <option value="age">Sort: Newest</option>
            </select>

            <button type="button" className="btn-secondary btn-sm" onClick={handleCopyShareLink}>
              {shareCopied ? 'Link Copied' : 'Share View'}
            </button>
            <button
              type="button"
              className="btn-secondary btn-sm"
              onClick={() => void loadFeed(true)}
              disabled={loading}
            >
              Refresh
            </button>
          </div>
        </section>

        <div className="status-row" role="status">
          <span>
            {filters.query
              ? `Search results for "${filters.query}"`
              : filters.tab === 'trending'
                ? 'Live trending Solana pools'
                : filters.tab === 'new'
                  ? 'Live newly created Solana pools'
                  : 'Your saved Solana pools'}
            {' · '}
            {loading ? 'Loading...' : errorMsg ? 'Unavailable' : (
              <><strong>{filteredPools.length}</strong> shown</>
            )}
          </span>
          {lastUpdated && (
            <span className="mono-muted">
              Updated {lastUpdated.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
            </span>
          )}
        </div>

        {errorMsg ? (
          <div className="error-banner" role="alert">
            <div>
              <strong>{isRateLimited ? 'Rate limit reached' : 'Live data error'}</strong>
              <p>{errorMsg}</p>
            </div>
            <div className="error-actions">
              <button type="button" className="btn-secondary btn-sm" onClick={() => setShowSettings(true)}>
                Add CoinGecko Key
              </button>
              <button type="button" className="btn-primary btn-sm" onClick={() => void loadFeed(true)}>
                Retry Now
              </button>
            </div>
          </div>
        ) : loading ? (
          <div className="pool-grid" aria-busy="true" aria-label="Loading live Solana pools">
            {Array.from({ length: 6 }).map((_, idx) => (
              <div key={idx} className="pool-card skeleton-card">
                <div className="skel skel-title" />
                <div className="skel skel-line" />
                <div className="skel skel-grid" />
              </div>
            ))}
          </div>
        ) : filteredPools.length === 0 ? (
          <div className="empty-state">
            <h2>
              {filters.tab === 'watchlist' && !filters.query && watchlist.length === 0
                ? 'Your watchlist is empty'
                : 'No live Solana pools match these filters'}
            </h2>
            <p>
              {filters.tab === 'watchlist' && !filters.query && watchlist.length === 0
                ? 'Star any token card in Trending or New Pools to track its liquidity and risk score here.'
                : 'Try relaxing your minimum liquidity or risk tier filter, or search another Solana mint.'}
            </p>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => {
                setSearchInput('');
                setFilters(DEFAULT_FILTERS);
              }}
            >
              Reset Filters
            </button>
          </div>
        ) : (
          <section className="pool-grid" aria-label="Solana pools">
            {filteredPools.map((pool) => (
              <PoolCard
                key={pool.id}
                pool={pool}
                isWatched={watchlist.includes(pool.address)}
                onToggleWatch={toggleWatch}
                onInspect={handleInspectPool}
              />
            ))}
          </section>
        )}

        <section className="mcp-funnel" aria-label="AI agent market data tools">
          <div className="mcp-funnel-copy">
            <span className="mcp-badge">LIVE MCP · $0 START</span>
            <h2>Stream live Polymarket &amp; Kalshi odds into Claude or Cursor</h2>
            <p>
              Building DeFi or trading agents? Pair on-chain Solana checks with{' '}
              <strong>prediction-markets-mcp</strong> for cross-venue odds, orderbooks, and volume
              movers — or explore 10 hosted Apify MCP servers ($5 free monthly credits).
            </p>
            <div className="mcp-cmd-row">
              <code className="mcp-cmd mono">{mcpInstallCommand}</code>
              <button
                type="button"
                className="btn-secondary btn-sm"
                onClick={handleCopyMcpCommand}
              >
                {mcpCmdCopied ? 'Copied' : 'Copy CLI'}
              </button>
            </div>
          </div>
          <div className="mcp-funnel-actions">
            <a
              href="https://apify.com/salmon_chaparral/prediction-markets-mcp"
              target="_blank"
              rel="noopener noreferrer"
              className="btn-primary btn-sm mcp-cta-link"
            >
              Try Prediction Markets MCP
            </a>
            <a
              href="https://craftcamp1.github.io/apify-mcp-servers/templates/polymarket-kalshi-prediction-markets-mcp-starter.html"
              target="_blank"
              rel="noopener noreferrer"
              className="btn-secondary btn-sm mcp-cta-link"
            >
              Starter &amp; Arb Recipe
            </a>
            <a
              href="https://craftcamp1.github.io/apify-mcp-servers/"
              target="_blank"
              rel="noopener noreferrer"
              className="btn-ghost btn-sm mcp-cta-link"
            >
              Browse 10 MCP Servers →
            </a>
            <a
              href="https://craftcamp1.github.io/mcp-config-guard/"
              target="_blank"
              rel="noopener noreferrer"
              className="btn-ghost btn-sm mcp-cta-link"
            >
              Audit MCP Configs (CLI)
            </a>
          </div>
        </section>
      </main>

      <footer className="footer">
        <div className="footer-inner">
          <span>
            Live Solana DEX data{' '}
            <a
              href="https://www.coingecko.com/en/api"
              target="_blank"
              rel="noopener noreferrer"
            >
              Powered by CoinGecko API
            </a>
            . Informational pre-swap risk indicators — not financial advice.
          </span>
          <div className="footer-links">
            <a
              href="https://craftcamp1.github.io/apify-mcp-servers/servers/prediction-markets-mcp.html"
              target="_blank"
              rel="noopener noreferrer"
            >
              Prediction Markets MCP
            </a>
            <a
              href="https://craftcamp1.github.io/apify-mcp-servers/"
              target="_blank"
              rel="noopener noreferrer"
            >
              MCP Data Tools
            </a>
            <a
              href="https://craftcamp1.github.io/mcp-config-guard/"
              target="_blank"
              rel="noopener noreferrer"
            >
              MCP Config Guard
            </a>
            <a
              href="https://github.com/CraftCamp1/coingecko-longtail-web"
              target="_blank"
              rel="noopener noreferrer"
            >
              GitHub Source
            </a>
          </div>
        </div>
      </footer>

      {inspectedPool && (
        <TokenInspectModal
          pool={inspectedPool}
          settings={settings}
          isWatched={watchlist.includes(inspectedPool.address)}
          onToggleWatch={toggleWatch}
          onClose={handleCloseInspect}
        />
      )}

      {showSettings && (
        <ApiKeyModal
          settings={settings}
          onSave={handleSaveSettings}
          onClose={() => setShowSettings(false)}
        />
      )}
    </div>
  );
}
export default App;
