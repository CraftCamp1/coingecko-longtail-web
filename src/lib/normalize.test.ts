import { describe, expect, it } from 'vitest';
import { normalizePoolsPayload, normalizeTokenInfoPayload } from './normalize';

const NOW = Date.parse('2026-12-05T12:00:00Z');

describe('normalizePoolsPayload', () => {
  it('resolves included base/quote tokens, DEX name, metrics, and risk score', () => {
    const pools = normalizePoolsPayload(
      {
        data: [
          {
            id: 'solana_PoolAddr111111111111111111111111111111111',
            type: 'pool',
            attributes: {
              address: 'PoolAddr111111111111111111111111111111111',
              name: 'BONK / SOL',
              base_token_price_usd: '0.0000321',
              reserve_in_usd: '650000.5',
              fdv_usd: '2500000000',
              market_cap_usd: '2400000000',
              pool_created_at: '2025-01-10T00:00:00Z',
              volume_usd: { h1: '18500', h24: '520000' },
              price_change_percentage: { m5: '0.4', h1: '1.2', h24: '-3.5' },
              transactions: {
                h1: { buys: 40, sells: 35 },
                h24: { buys: 900, sells: 850, unique_traders: 412 },
              },
            },
            relationships: {
              base_token: { data: { id: 'solana_DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263', type: 'token' } },
              quote_token: { data: { id: 'solana_So11111111111111111111111111111111111111112', type: 'token' } },
              dex: { data: { id: 'raydium', type: 'dex' } },
            },
          },
        ],
        included: [
          {
            id: 'solana_DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263',
            type: 'token',
            attributes: {
              address: 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263',
              symbol: 'BONK',
              image_url: 'https://assets.coingecko.com/coins/images/28600/small/bonk.jpg',
            },
          },
          {
            id: 'solana_So11111111111111111111111111111111111111112',
            type: 'token',
            attributes: {
              address: 'So11111111111111111111111111111111111111112',
              symbol: 'SOL',
            },
          },
          {
            id: 'raydium',
            type: 'dex',
            attributes: { name: 'Raydium' },
          },
        ],
      },
      NOW,
    );

    expect(pools).toHaveLength(1);
    const p = pools[0];
    expect(p.baseSymbol).toBe('BONK');
    expect(p.quoteSymbol).toBe('SOL');
    expect(p.dexName).toBe('Raydium');
    expect(p.baseMint).toBe('DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263');
    expect(p.baseImageUrl).toContain('bonk.jpg');
    expect(p.reserveUsd).toBe(650000.5);
    expect(p.buys1h).toBe(40);
    expect(p.sells1h).toBe(35);
    expect(p.uniqueTraders24h).toBe(412);
    expect(p.risk.score).toBeGreaterThanOrEqual(0);
    expect(p.risk.score).toBeLessThanOrEqual(100);
  });

  it('strips missing.png avatars and falls back cleanly when included records are absent', () => {
    const pools = normalizePoolsPayload(
      {
        data: [
          {
            id: 'solana_PoolFallback123',
            type: 'pool',
            attributes: {
              name: 'ALPHA / USDC',
              reserve_in_usd: '12000',
            },
            relationships: {
              base_token: { data: { id: 'solana_MintAlpha123', type: 'token' } },
              quote_token: { data: { id: 'solana_MintUsdc123', type: 'token' } },
            },
          },
        ],
        included: [
          {
            id: 'solana_MintAlpha123',
            type: 'token',
            attributes: {
              image_url: 'https://geckoterminal.com/missing.png',
            },
          },
        ],
      },
      NOW,
    );

    expect(pools[0].baseSymbol).toBe('ALPHA');
    expect(pools[0].quoteSymbol).toBe('USDC');
    expect(pools[0].baseMint).toBe('MintAlpha123');
    expect(pools[0].baseImageUrl).toBeNull();
  });
});

describe('normalizeTokenInfoPayload', () => {
  it('extracts gt_score, holder top-10 share, websites, and twitter handle', () => {
    const info = normalizeTokenInfoPayload({
      data: {
        id: 'solana_DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263',
        type: 'token',
        attributes: {
          address: 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263',
          name: 'Bonk',
          symbol: 'BONK',
          gt_score: 91.4,
          holders: {
            count: 850000,
            distribution_percentage: { top_10: '18.75' },
          },
          websites: ['https://bonkcoin.com', 'not-a-url'],
          twitter_handle: 'bonk_inu',
        },
      },
    });

    expect(info).not.toBeNull();
    expect(info?.gtScore).toBe(91.4);
    expect(info?.top10HolderPercent).toBe(18.75);
    expect(info?.websites).toEqual(['https://bonkcoin.com']);
    expect(info?.twitterHandle).toBe('bonk_inu');
  });
});
