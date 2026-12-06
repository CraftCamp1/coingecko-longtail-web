import { useEffect, useState } from 'react';
import type {
  ApiSettings,
  NormalizedPool,
  SolanaMintAuthorities,
  TokenSecurityInfo,
} from '../types';
import { fetchTokenSecurityInfo } from '../lib/coingeckoApi';
import { fetchSolanaMintAuthorities } from '../lib/solanaRpc';
import { formatAge, formatCompactUsd, formatPct, formatUsdPrice, shortenAddress } from '../lib/format';

interface TokenInspectModalProps {
  pool: NormalizedPool;
  settings: ApiSettings;
  isWatched: boolean;
  onToggleWatch: (pool: NormalizedPool) => void;
  onClose: () => void;
}

export function TokenInspectModal({
  pool,
  settings,
  isWatched,
  onToggleWatch,
  onClose,
}: TokenInspectModalProps) {
  const [tokenInfo, setTokenInfo] = useState<TokenSecurityInfo | null>(null);
  const [mintAuth, setMintAuth] = useState<SolanaMintAuthorities | null>(null);
  const [loadingExtra, setLoadingExtra] = useState(true);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let active = true;
    setLoadingExtra(true);
    setTokenInfo(null);
    setMintAuth(null);

    Promise.allSettled([
      fetchTokenSecurityInfo(pool.baseMint, settings),
      fetchSolanaMintAuthorities(pool.baseMint, settings.solanaRpcUrl),
    ]).then(([infoRes, rpcRes]) => {
      if (!active) return;
      if (infoRes.status === 'fulfilled') setTokenInfo(infoRes.value);
      if (rpcRes.status === 'fulfilled') setMintAuth(rpcRes.value);
      setLoadingExtra(false);
    });

    return () => {
      active = false;
    };
  }, [pool.baseMint, settings]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [onClose]);

  const handleCopyMint = async () => {
    try {
      await navigator.clipboard.writeText(pool.baseMint);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard failures in restricted contexts
    }
  };

  return (
    <div className="modal-backdrop" role="presentation" onClick={onClose}>
      <div
        className="modal-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="inspect-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <div className="token-identity">
            {(tokenInfo?.imageUrl ?? pool.baseImageUrl) ? (
              <img
                src={tokenInfo?.imageUrl ?? pool.baseImageUrl ?? ''}
                alt={`${pool.baseSymbol} icon`}
                className="token-avatar token-avatar-lg"
              />
            ) : (
              <div className="token-avatar token-avatar-lg token-avatar-fallback">
                {pool.baseSymbol.slice(0, 2).toUpperCase()}
              </div>
            )}
            <div>
              <h2 id="inspect-title" className="modal-title">
                {tokenInfo?.name ? `${tokenInfo.name} (${pool.baseSymbol})` : pool.name}
              </h2>
              <div className="token-meta-row">
                <button type="button" className="copy-chip mono" onClick={handleCopyMint}>
                  {shortenAddress(pool.baseMint)} · {copied ? 'Copied' : 'Copy mint'}
                </button>
                <span className="dex-pill">{pool.dexName}</span>
              </div>
            </div>
          </div>
          <button type="button" className="icon-btn" aria-label="Close report" onClick={onClose}>
            ✕
          </button>
        </div>

        <div className={`verdict-banner risk-${pool.risk.level}`}>
          <div className="verdict-score-col">
            <span className="verdict-score-num">{pool.risk.score}</span>
            <span className="verdict-score-cap">/ 100</span>
          </div>
          <div>
            <div className="verdict-heading">Pre-Swap Verdict: {pool.risk.verdict}</div>
            <p className="verdict-sub">{pool.risk.summary}</p>
          </div>
        </div>

        <section className="modal-section">
          <h3 className="section-label">Why this score?</h3>
          <ul className="signal-list">
            {pool.risk.signals.map((sig) => (
              <li key={sig.id} className={`signal-item signal-${sig.severity}`}>
                <span className="signal-dot" aria-hidden="true" />
                <div>
                  <div className="signal-title">
                    {sig.label}
                    {sig.points > 0 ? <span className="signal-pts">+{sig.points}</span> : null}
                  </div>
                  <div className="signal-detail">{sig.detail}</div>
                </div>
              </li>
            ))}
          </ul>
        </section>

        <section className="modal-section">
          <h3 className="section-label">On-Chain Solana Safety & CoinGecko Token Info</h3>
          {loadingExtra ? (
            <p className="muted-note">Checking Solana mainnet mint authorities and CoinGecko token info…</p>
          ) : (
            <div className="checks-grid">
              <div className="check-box">
                <span className="check-label">Mint Authority (Solana RPC)</span>
                <strong
                  className={
                    mintAuth?.source === 'solana-rpc'
                      ? mintAuth.mintAuthority
                        ? 'text-danger'
                        : 'text-ok'
                      : 'text-muted'
                  }
                >
                  {mintAuth?.source === 'solana-rpc'
                    ? mintAuth.mintAuthority
                      ? `Active (${shortenAddress(mintAuth.mintAuthority)})`
                      : 'Revoked (supply fixed)'
                    : 'RPC rate-limited / unavailable'}
                </strong>
              </div>
              <div className="check-box">
                <span className="check-label">Freeze Authority (Solana RPC)</span>
                <strong
                  className={
                    mintAuth?.source === 'solana-rpc'
                      ? mintAuth.freezeAuthority
                        ? 'text-danger'
                        : 'text-ok'
                      : 'text-muted'
                  }
                >
                  {mintAuth?.source === 'solana-rpc'
                    ? mintAuth.freezeAuthority
                      ? `Active (${shortenAddress(mintAuth.freezeAuthority)})`
                      : 'Revoked (cannot freeze)'
                    : 'RPC rate-limited / unavailable'}
                </strong>
              </div>
              <div className="check-box">
                <span className="check-label">GeckoTerminal Trust Score</span>
                <strong className="mono">
                  {tokenInfo?.gtScore !== null && tokenInfo?.gtScore !== undefined
                    ? `${tokenInfo.gtScore.toFixed(1)} / 100`
                    : 'Not scored yet'}
                </strong>
              </div>
              <div className="check-box">
                <span className="check-label">Top-10 Holder Share</span>
                <strong className="mono">
                  {tokenInfo?.top10HolderPercent !== null &&
                  tokenInfo?.top10HolderPercent !== undefined
                    ? `${tokenInfo.top10HolderPercent.toFixed(1)}%`
                    : 'Unavailable'}
                </strong>
              </div>
            </div>
          )}
        </section>

        <section className="modal-section">
          <h3 className="section-label">Live Pool Numbers</h3>
          <dl className="metrics-grid metrics-grid-modal">
            <div>
              <dt>Price (USD)</dt>
              <dd className="mono">{formatUsdPrice(pool.priceUsd)}</dd>
            </div>
            <div>
              <dt>1h / 24h Change</dt>
              <dd className="mono">
                {formatPct(pool.priceChange1h)} / {formatPct(pool.priceChange24h)}
              </dd>
            </div>
            <div>
              <dt>Pool Liquidity</dt>
              <dd className="mono">{formatCompactUsd(pool.reserveUsd)}</dd>
            </div>
            <div>
              <dt>24h Volume</dt>
              <dd className="mono">{formatCompactUsd(pool.volume24hUsd)}</dd>
            </div>
            <div>
              <dt>FDV / Market Cap</dt>
              <dd className="mono">
                {formatCompactUsd(pool.fdvUsd)} / {formatCompactUsd(pool.marketCapUsd)}
              </dd>
            </div>
            <div>
              <dt>Pool Age</dt>
              <dd className="mono">{formatAge(pool.risk.ageHours)}</dd>
            </div>
          </dl>
        </section>

        <div className="modal-footer">
          <div className="modal-links">
            <a
              href={`https://www.geckoterminal.com/solana/pools/${pool.address}`}
              target="_blank"
              rel="noopener noreferrer"
              className="btn-link"
            >
              View on GeckoTerminal ↗
            </a>
            <a
              href={`https://solscan.io/token/${pool.baseMint}`}
              target="_blank"
              rel="noopener noreferrer"
              className="btn-link"
            >
              Solscan ↗
            </a>
          </div>
          <div className="modal-actions">
            <button
              type="button"
              className="btn-secondary"
              onClick={() => onToggleWatch(pool)}
            >
              {isWatched ? '★ Saved' : '☆ Watchlist'}
            </button>
            <button type="button" className="btn-primary" onClick={onClose}>
              Done
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
