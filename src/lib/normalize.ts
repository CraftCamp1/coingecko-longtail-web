import type { NormalizedPool, TokenSecurityInfo } from '../types';
import { assessPoolRisk } from './riskScore';

interface JsonApiResource {
  id: string;
  type: string;
  attributes?: Record<string, unknown>;
  relationships?: Record<string, { data?: { id: string; type: string } }>;
}

export interface GeckoPoolListPayload {
  data?: JsonApiResource[];
  included?: JsonApiResource[];
}

export interface GeckoTokenInfoPayload {
  data?: JsonApiResource;
}

function parseNum(v: unknown): number | null {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string' && v.trim() !== '') {
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

function parseIntOrZero(v: unknown): number {
  const n = parseNum(v);
  return n !== null && n >= 0 ? Math.floor(n) : 0;
}

function stripNetworkPrefix(id: string | undefined): string {
  if (!id) return '';
  const idx = id.indexOf('_');
  return idx >= 0 ? id.slice(idx + 1) : id;
}

export function normalizePoolsPayload(
  payload: GeckoPoolListPayload,
  nowMs: number = Date.now(),
): NormalizedPool[] {
  const includedMap = new Map<string, JsonApiResource>();
  for (const item of payload.included ?? []) {
    includedMap.set(`${item.type}:${item.id}`, item);
  }

  const pools: NormalizedPool[] = [];
  for (const raw of payload.data ?? []) {
    const attrs = raw.attributes ?? {};
    const rels = raw.relationships ?? {};

    const baseTokenId = rels.base_token?.data?.id ?? '';
    const quoteTokenId = rels.quote_token?.data?.id ?? '';
    const dexId = rels.dex?.data?.id ?? 'unknown';

    const baseToken = includedMap.get(`token:${baseTokenId}`);
    const quoteToken = includedMap.get(`token:${quoteTokenId}`);
    const dexRes = includedMap.get(`dex:${dexId}`);

    const name = typeof attrs.name === 'string' ? attrs.name : 'Unknown / SOL';
    const [fallbackBase, fallbackQuote] = name.split('/').map((s) => s.trim());

    const baseSymbol =
      (typeof baseToken?.attributes?.symbol === 'string' && baseToken.attributes.symbol) ||
      fallbackBase ||
      'TOKEN';
    const quoteSymbol =
      (typeof quoteToken?.attributes?.symbol === 'string' && quoteToken.attributes.symbol) ||
      fallbackQuote ||
      'SOL';

    const baseMint =
      (typeof baseToken?.attributes?.address === 'string' && baseToken.attributes.address) ||
      stripNetworkPrefix(baseTokenId);
    const quoteMint =
      (typeof quoteToken?.attributes?.address === 'string' && quoteToken.attributes.address) ||
      stripNetworkPrefix(quoteTokenId);

    const rawImg = baseToken?.attributes?.image_url;
    const baseImageUrl =
      typeof rawImg === 'string' && rawImg.startsWith('http') && !rawImg.includes('missing.png')
        ? rawImg
        : null;

    const dexName =
      (typeof dexRes?.attributes?.name === 'string' && dexRes.attributes.name) || dexId;

    const reserveUsd = parseNum(attrs.reserve_in_usd);
    const fdvUsd = parseNum(attrs.fdv_usd);
    const marketCapUsd = parseNum(attrs.market_cap_usd);
    const priceUsd = parseNum(attrs.base_token_price_usd);

    const vol = (attrs.volume_usd as Record<string, unknown> | undefined) ?? {};
    const volume24hUsd = parseNum(vol.h24);
    const volume1hUsd = parseNum(vol.h1);

    const pct = (attrs.price_change_percentage as Record<string, unknown> | undefined) ?? {};
    const priceChange5m = parseNum(pct.m5);
    const priceChange1h = parseNum(pct.h1);
    const priceChange24h = parseNum(pct.h24);

    const tx = (attrs.transactions as Record<string, Record<string, unknown>> | undefined) ?? {};
    const h1Tx = tx.h1 ?? {};
    const h24Tx = tx.h24 ?? {};

    const buys1h = parseIntOrZero(h1Tx.buys);
    const sells1h = parseIntOrZero(h1Tx.sells);
    const buys24h = parseIntOrZero(h24Tx.buys);
    const sells24h = parseIntOrZero(h24Tx.sells);
    const uniqueTraders24h = parseNum(h24Tx.unique_traders);

    const poolCreatedAt = typeof attrs.pool_created_at === 'string' ? attrs.pool_created_at : null;
    const address =
      (typeof attrs.address === 'string' && attrs.address) || stripNetworkPrefix(raw.id);

    const risk = assessPoolRisk(
      {
        reserveUsd,
        fdvUsd,
        volume24hUsd,
        buys1h,
        sells1h,
        buys24h,
        sells24h,
        priceChange24h,
        poolCreatedAt,
      },
      nowMs,
    );

    pools.push({
      id: raw.id || `solana_${address}`,
      address,
      name,
      baseSymbol,
      quoteSymbol,
      baseMint,
      quoteMint,
      baseImageUrl,
      dexId,
      dexName,
      priceUsd,
      reserveUsd,
      fdvUsd,
      marketCapUsd,
      volume24hUsd,
      volume1hUsd,
      priceChange5m,
      priceChange1h,
      priceChange24h,
      buys1h,
      sells1h,
      buys24h,
      sells24h,
      uniqueTraders24h,
      poolCreatedAt,
      risk,
    });
  }

  return pools;
}

export function normalizeTokenInfoPayload(payload: GeckoTokenInfoPayload): TokenSecurityInfo | null {
  const attrs = payload.data?.attributes;
  if (!attrs) return null;

  const holders = (attrs.holders as Record<string, unknown> | undefined) ?? {};
  const dist = (holders.distribution_percentage as Record<string, unknown> | undefined) ?? {};
  const top10 = parseNum(dist.top_10);

  const rawImg = attrs.image_url;
  const imageUrl =
    typeof rawImg === 'string' && rawImg.startsWith('http') && !rawImg.includes('missing.png')
      ? rawImg
      : null;

  const websites = Array.isArray(attrs.websites)
    ? attrs.websites.filter((w): w is string => typeof w === 'string' && w.startsWith('http'))
    : [];

  return {
    address:
      (typeof attrs.address === 'string' && attrs.address) ||
      stripNetworkPrefix(payload.data?.id),
    name: typeof attrs.name === 'string' ? attrs.name : null,
    symbol: typeof attrs.symbol === 'string' ? attrs.symbol : null,
    imageUrl,
    gtScore: parseNum(attrs.gt_score),
    holdersCount: parseNum(holders.count),
    top10HolderPercent: top10,
    websites,
    twitterHandle:
      typeof attrs.twitter_handle === 'string' && attrs.twitter_handle.trim()
        ? attrs.twitter_handle.trim()
        : null,
    description:
      typeof attrs.description === 'string' && attrs.description.trim()
        ? attrs.description.trim()
        : null,
  };
}
