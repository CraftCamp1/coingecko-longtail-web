import type { RiskAssessment, RiskLevel, RiskSignal } from '../types';

export interface PoolMetricsInput {
  reserveUsd: number | null;
  fdvUsd: number | null;
  volume24hUsd: number | null;
  buys1h: number;
  sells1h: number;
  buys24h: number;
  sells24h: number;
  priceChange24h: number | null;
  poolCreatedAt: string | null;
}

function formatCompact(n: number): string {
  if (n >= 1_000_000) return `$${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 1_000) return `$${(n / 1_000).toFixed(1)}k`;
  return `$${n.toFixed(0)}`;
}

/**
 * Deterministic 0-100 Long-Tail Risk Score for Solana DEX pools.
 * Higher score = higher risk for a retail buyer swapping into this pool.
 */
export function assessPoolRisk(
  input: PoolMetricsInput,
  nowMs: number = Date.now(),
): RiskAssessment {
  const signals: RiskSignal[] = [];
  let score = 0;

  // 1. Liquidity depth (0-32 pts)
  const liq = input.reserveUsd;
  if (liq === null || !Number.isFinite(liq) || liq <= 0) {
    score += 32;
    signals.push({
      id: 'liquidity',
      label: 'Unknown liquidity',
      detail: 'No verified pool reserve reported; swapping may fail or suffer severe slippage.',
      severity: 'danger',
      points: 32,
    });
  } else if (liq < 5_000) {
    score += 32;
    signals.push({
      id: 'liquidity',
      label: `Very thin liquidity (${formatCompact(liq)})`,
      detail: 'Even a $100 swap can move this price sharply or fail to exit cleanly.',
      severity: 'danger',
      points: 32,
    });
  } else if (liq < 25_000) {
    score += 22;
    signals.push({
      id: 'liquidity',
      label: `Thin liquidity (${formatCompact(liq)})`,
      detail: 'A $500+ swap will face noticeable price impact; exit liquidity is tight.',
      severity: 'warn',
      points: 22,
    });
  } else if (liq < 100_000) {
    score += 10;
    signals.push({
      id: 'liquidity',
      label: `Moderate liquidity (${formatCompact(liq)})`,
      detail: 'Suitable for small swaps, but watch slippage on larger orders.',
      severity: 'warn',
      points: 10,
    });
  } else {
    signals.push({
      id: 'liquidity',
      label: `Healthy liquidity (${formatCompact(liq)})`,
      detail: 'Pool holds over $100k in reserves to cushion normal retail swaps.',
      severity: 'ok',
      points: 0,
    });
  }

  // 2. Pool age (0-20 pts)
  let ageHours: number | null = null;
  if (input.poolCreatedAt) {
    const created = Date.parse(input.poolCreatedAt);
    if (Number.isFinite(created)) {
      ageHours = Math.max(0, (nowMs - created) / 3_600_000);
    }
  }
  if (ageHours === null) {
    score += 8;
    signals.push({
      id: 'age',
      label: 'Pool age unavailable',
      detail: 'Creation timestamp is missing; treat as unproven.',
      severity: 'warn',
      points: 8,
    });
  } else if (ageHours < 6) {
    score += 20;
    signals.push({
      id: 'age',
      label: `Brand-new pool (${ageHours < 1 ? `${Math.max(1, Math.round(ageHours * 60))}m` : `${ageHours.toFixed(1)}h`} old)`,
      detail: 'Most rug pulls and sudden liquidity drains happen in the first 6 hours.',
      severity: 'danger',
      points: 20,
    });
  } else if (ageHours < 24) {
    score += 14;
    signals.push({
      id: 'age',
      label: `Very new pool (${Math.round(ageHours)}h old)`,
      detail: 'Less than a day of live trading history on Solana.',
      severity: 'warn',
      points: 14,
    });
  } else if (ageHours < 168) {
    score += 6;
    signals.push({
      id: 'age',
      label: `Young pool (${Math.floor(ageHours / 24)}d old)`,
      detail: 'Less than 7 days old; still proving staying power.',
      severity: 'warn',
      points: 6,
    });
  } else {
    signals.push({
      id: 'age',
      label: `Established pool (${Math.floor(ageHours / 24)}d old)`,
      detail: 'Has traded on-chain for over a week.',
      severity: 'ok',
      points: 0,
    });
  }

  // 3. FDV / Liquidity ratio (0-18 pts)
  let fdvToLiqRatio: number | null = null;
  if (liq && liq > 0 && input.fdvUsd !== null && Number.isFinite(input.fdvUsd) && input.fdvUsd > 0) {
    fdvToLiqRatio = input.fdvUsd / liq;
    if (fdvToLiqRatio > 100) {
      score += 18;
      signals.push({
        id: 'fdv_liq',
        label: `Extreme FDV/Liquidity (${fdvToLiqRatio.toFixed(0)}x)`,
        detail: 'Valuation towers over pool cash; a tiny sell-off can collapse price.',
        severity: 'danger',
        points: 18,
      });
    } else if (fdvToLiqRatio > 30) {
      score += 11;
      signals.push({
        id: 'fdv_liq',
        label: `High FDV/Liquidity (${fdvToLiqRatio.toFixed(0)}x)`,
        detail: 'Pool depth is small relative to full token valuation.',
        severity: 'warn',
        points: 11,
      });
    } else if (fdvToLiqRatio > 12) {
      score += 4;
      signals.push({
        id: 'fdv_liq',
        label: `Elevated FDV/Liquidity (${fdvToLiqRatio.toFixed(1)}x)`,
        detail: 'Typical for mid-cap long-tail tokens; keep position size modest.',
        severity: 'ok',
        points: 4,
      });
    } else {
      signals.push({
        id: 'fdv_liq',
        label: `Balanced FDV/Liquidity (${fdvToLiqRatio.toFixed(1)}x)`,
        detail: 'Pool liquidity backs a solid share of token valuation.',
        severity: 'ok',
        points: 0,
      });
    }
  }

  // 4. 24h Volume / Liquidity wash-trade or frenzy flag (0-15 pts)
  let volToLiqRatio: number | null = null;
  if (liq && liq > 0 && input.volume24hUsd !== null && Number.isFinite(input.volume24hUsd)) {
    volToLiqRatio = input.volume24hUsd / liq;
    if (volToLiqRatio > 50) {
      score += 15;
      signals.push({
        id: 'wash_flag',
        label: `Wash-trade / bot churn (${volToLiqRatio.toFixed(0)}x vol/liq)`,
        detail: '24h volume exceeds 50x pool depth — often bot volume or extreme whiplash.',
        severity: 'danger',
        points: 15,
      });
    } else if (volToLiqRatio > 20) {
      score += 8;
      signals.push({
        id: 'wash_flag',
        label: `Very high turnover (${volToLiqRatio.toFixed(1)}x vol/liq)`,
        detail: 'Heavy speculative churn relative to available liquidity.',
        severity: 'warn',
        points: 8,
      });
    } else if (input.volume24hUsd < 1_000) {
      score += 6;
      signals.push({
        id: 'wash_flag',
        label: `Near-zero 24h volume (${formatCompact(input.volume24hUsd)})`,
        detail: 'Almost nobody is actively trading this pool right now.',
        severity: 'warn',
        points: 6,
      });
    }
  }

  // 5. Recent buy/sell imbalance (0-15 pts)
  const total1h = input.buys1h + input.sells1h;
  const total24h = input.buys24h + input.sells24h;
  const sellRatio1h = total1h >= 10 ? input.sells1h / total1h : total24h >= 20 ? input.sells24h / total24h : null;
  const windowLabel = total1h >= 10 ? '1h' : '24h';

  if (sellRatio1h !== null) {
    const sellPct = Math.round(sellRatio1h * 100);
    if (sellRatio1h >= 0.72) {
      score += 15;
      signals.push({
        id: 'imbalance',
        label: `Heavy sell pressure (${sellPct}% sells in ${windowLabel})`,
        detail: 'Sellers strongly outnumber buyers in recent transactions.',
        severity: 'danger',
        points: 15,
      });
    } else if (sellRatio1h >= 0.6) {
      score += 8;
      signals.push({
        id: 'imbalance',
        label: `Sell-leaning flow (${sellPct}% sells in ${windowLabel})`,
        detail: 'More sellers than buyers recently.',
        severity: 'warn',
        points: 8,
      });
    } else if (sellRatio1h <= 0.12 && (total1h >= 25 || total24h >= 50)) {
      // Near-zero sells with many buys can indicate a honeypot / frozen token
      score += 12;
      signals.push({
        id: 'imbalance',
        label: `Suspiciously few sells (${sellPct}% sells in ${windowLabel})`,
        detail: 'Almost all transactions are buys — double-check freeze/transfer restrictions.',
        severity: 'danger',
        points: 12,
      });
    } else {
      signals.push({
        id: 'imbalance',
        label: `Two-sided order flow (${100 - sellPct}% buys / ${sellPct}% sells)`,
        detail: `Active both-way trading over the last ${windowLabel}.`,
        severity: 'ok',
        points: 0,
      });
    }
  }

  const clamped = Math.max(0, Math.min(100, Math.round(score)));
  let level: RiskLevel;
  let verdict: string;
  if (clamped <= 25) {
    level = 'low';
    verdict = 'Lower Risk';
  } else if (clamped <= 50) {
    level = 'moderate';
    verdict = 'Use Caution';
  } else if (clamped <= 75) {
    level = 'high';
    verdict = 'High Risk';
  } else {
    level = 'extreme';
    verdict = 'Extreme Risk';
  }

  const topDanger = signals.find((s) => s.severity === 'danger') ?? signals.find((s) => s.severity === 'warn');
  const summary = topDanger
    ? topDanger.detail
    : 'Liquidity, pool age, and recent order flow look balanced for a long-tail Solana pool.';

  return {
    score: clamped,
    level,
    verdict,
    summary,
    signals,
    volToLiqRatio,
    fdvToLiqRatio,
    sellRatio1h,
    ageHours,
  };
}
