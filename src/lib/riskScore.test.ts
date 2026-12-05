import { describe, expect, it } from 'vitest';
import { assessPoolRisk } from './riskScore';

const NOW = Date.parse('2026-12-05T12:00:00Z');

describe('assessPoolRisk', () => {
  it('scores an established, liquid, balanced pool as low risk', () => {
    const res = assessPoolRisk(
      {
        reserveUsd: 450_000,
        fdvUsd: 3_600_000,
        volume24hUsd: 820_000,
        buys1h: 48,
        sells1h: 42,
        buys24h: 820,
        sells24h: 790,
        priceChange24h: 6.4,
        poolCreatedAt: '2026-08-01T00:00:00Z',
      },
      NOW,
    );

    expect(res.score).toBe(0);
    expect(res.level).toBe('low');
    expect(res.verdict).toBe('Lower Risk');
    expect(res.fdvToLiqRatio).toBeCloseTo(8, 2);
    expect(res.volToLiqRatio).toBeCloseTo(820_000 / 450_000, 4);
    expect(res.signals.every((s) => s.severity === 'ok')).toBe(true);
  });

  it('flags thin liquidity, brand-new age, extreme FDV/liq, wash-trade churn, and heavy sell pressure as extreme risk', () => {
    const res = assessPoolRisk(
      {
        reserveUsd: 1_800,
        fdvUsd: 500_000,
        volume24hUsd: 140_000,
        buys1h: 10,
        sells1h: 40,
        buys24h: 30,
        sells24h: 90,
        priceChange24h: -68,
        poolCreatedAt: '2026-12-05T10:30:00Z',
      },
      NOW,
    );

    expect(res.score).toBe(100);
    expect(res.level).toBe('extreme');
    expect(res.verdict).toBe('Extreme Risk');
    expect(res.signals.some((s) => s.id === 'liquidity' && s.severity === 'danger')).toBe(true);
    expect(res.signals.some((s) => s.id === 'age' && s.severity === 'danger')).toBe(true);
    expect(res.signals.some((s) => s.id === 'fdv_liq' && s.severity === 'danger')).toBe(true);
    expect(res.signals.some((s) => s.id === 'wash_flag' && s.severity === 'danger')).toBe(true);
    expect(res.signals.some((s) => s.id === 'imbalance' && s.severity === 'danger')).toBe(true);
  });

  it('flags suspiciously few sells (potential freeze/honeypot pattern)', () => {
    const res = assessPoolRisk(
      {
        reserveUsd: 120_000,
        fdvUsd: 900_000,
        volume24hUsd: 50_000,
        buys1h: 38,
        sells1h: 2,
        buys24h: 120,
        sells24h: 4,
        priceChange24h: 95,
        poolCreatedAt: '2026-11-01T00:00:00Z',
      },
      NOW,
    );

    const imb = res.signals.find((s) => s.id === 'imbalance');
    expect(imb?.severity).toBe('danger');
    expect(imb?.label).toContain('Suspiciously few sells');
    expect(res.score).toBe(12);
  });

  it('handles null/missing metrics without NaN and penalizes unknown liquidity and age', () => {
    const res = assessPoolRisk(
      {
        reserveUsd: null,
        fdvUsd: null,
        volume24hUsd: null,
        buys1h: 0,
        sells1h: 0,
        buys24h: 0,
        sells24h: 0,
        priceChange24h: null,
        poolCreatedAt: null,
      },
      NOW,
    );

    expect(Number.isFinite(res.score)).toBe(true);
    expect(res.score).toBe(40);
    expect(res.level).toBe('moderate');
    expect(res.ageHours).toBeNull();
    expect(res.fdvToLiqRatio).toBeNull();
    expect(res.volToLiqRatio).toBeNull();
  });
});
