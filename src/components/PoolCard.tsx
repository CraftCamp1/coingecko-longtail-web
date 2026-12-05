import type { NormalizedPool } from '../types';
import { formatAge, formatCompactUsd, formatPct, formatUsdPrice, shortenAddress } from '../lib/format';

interface PoolCardProps {
  pool: NormalizedPool;
  isWatched: boolean;
  onToggleWatch: (pool: NormalizedPool) => void;
  onInspect: (pool: NormalizedPool) => void;
}

export function PoolCard({ pool, isWatched, onToggleWatch, onInspect }: PoolCardProps) {
  const { risk } = pool;
  const change = pool.priceChange24h;
  const changeClass =
    change === null ? 'neutral' : change > 0 ? 'positive' : change < 0 ? 'negative' : 'neutral';

  const topFlag =
    risk.signals.find((s) => s.severity === 'danger') ??
    risk.signals.find((s) => s.severity === 'warn') ??
    risk.signals[0];

  return (
    <article className="pool-card" data-risk-level={risk.level}>
      <div className="pool-card-head">
        <div className="token-identity">
          {pool.baseImageUrl ? (
            <img
              src={pool.baseImageUrl}
              alt={`${pool.baseSymbol} icon`}
              className="token-avatar"
              loading="lazy"
            />
          ) : (
            <div className="token-avatar token-avatar-fallback" aria-hidden="true">
              {pool.baseSymbol.slice(0, 2).toUpperCase()}
            </div>
          )}
          <div className="token-title-wrap">
            <div className="token-title-row">
              <h3 className="token-symbol">{pool.baseSymbol}</h3>
              <span className="token-quote">/ {pool.quoteSymbol}</span>
              <span className="dex-pill">{pool.dexName}</span>
            </div>
            <div className="token-meta-row">
              <span className="mono-muted">{shortenAddress(pool.baseMint)}</span>
              <span className="dot-sep" aria-hidden="true">
                ·
              </span>
              <span className="mono-muted">Age {formatAge(risk.ageHours)}</span>
            </div>
          </div>
        </div>

        <div className="card-head-right">
          <div className={`risk-badge risk-${risk.level}`} title={`Risk score ${risk.score} out of 100`}>
            <span className="risk-score-num">{risk.score}</span>
            <span className="risk-label">{risk.verdict}</span>
          </div>
          <button
            type="button"
            className={`icon-btn star-btn ${isWatched ? 'is-watched' : ''}`}
            aria-label={isWatched ? `Remove ${pool.baseSymbol} from watchlist` : `Add ${pool.baseSymbol} to watchlist`}
            aria-pressed={isWatched}
            onClick={() => onToggleWatch(pool)}
          >
            {isWatched ? '★' : '☆'}
          </button>
        </div>
      </div>

      <p className="plain-verdict">
        {topFlag ? (
          <>
            <strong>{topFlag.label}:</strong> {topFlag.detail}
          </>
        ) : (
          risk.summary
        )}
      </p>

      <dl className="metrics-grid">
        <div>
          <dt>Price</dt>
          <dd className="mono">
            {formatUsdPrice(pool.priceUsd)}{' '}
            <span className={`pct ${changeClass}`}>{formatPct(change)}</span>
          </dd>
        </div>
        <div>
          <dt>Liquidity</dt>
          <dd className="mono">{formatCompactUsd(pool.reserveUsd)}</dd>
        </div>
        <div>
          <dt>24h Volume</dt>
          <dd className="mono">{formatCompactUsd(pool.volume24hUsd)}</dd>
        </div>
        <div>
          <dt>FDV</dt>
          <dd className="mono">{formatCompactUsd(pool.fdvUsd)}</dd>
        </div>
      </dl>

      <div className="pool-card-footer">
        <div className="flow-strip">
          <span className="flow-buys">
            {pool.buys1h} buys
          </span>
          <span className="dot-sep" aria-hidden="true">
            /
          </span>
          <span className="flow-sells">
            {pool.sells1h} sells (1h)
          </span>
        </div>
        <button
          type="button"
          className="btn-secondary btn-sm"
          onClick={() => onInspect(pool)}
        >
          Pre-Swap Check
        </button>
      </div>
    </article>
  );
}
