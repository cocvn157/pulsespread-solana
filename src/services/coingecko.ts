import type {
  CoinGeckoSpotRef,
  DexPool,
  OhlcvBar,
  TrendingPoolItem,
} from '../types/market';

export const GT_MIN_SPACING_MS = 1100;
export const GT_BACKOFF_MS = 2600;
export const CACHE_TTL_MS = 180_000;

const GT_BASE = 'https://api.geckoterminal.com/api/v2/networks/solana';
const CG_SIMPLE_URL = 'https://api.coingecko.com/api/v3/simple/token_price/solana';

interface CacheEnvelope<T> {
  ts: number;
  data: T;
}

const memoryCache = new Map<string, CacheEnvelope<unknown>>();

function readCache<T>(key: string): T | null {
  const now = Date.now();
  const mem = memoryCache.get(key);
  if (mem && now - mem.ts < CACHE_TTL_MS) {
    return mem.data as T;
  }

  try {
    if (typeof sessionStorage !== 'undefined') {
      const raw = sessionStorage.getItem(`ps_cg_${key}`);
      if (raw) {
        const parsed = JSON.parse(raw) as CacheEnvelope<T>;
        if (parsed && typeof parsed.ts === 'number' && now - parsed.ts < CACHE_TTL_MS) {
          memoryCache.set(key, parsed);
          return parsed.data;
        }
      }
    }
  } catch {
    // Ignore storage quota or SSR errors
  }

  return null;
}

function writeCache<T>(key: string, data: T): void {
  const envelope: CacheEnvelope<T> = { ts: Date.now(), data };
  memoryCache.set(key, envelope);
  try {
    if (typeof sessionStorage !== 'undefined') {
      sessionStorage.setItem(`ps_cg_${key}`, JSON.stringify(envelope));
    }
  } catch {
    // Ignore storage quota errors
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// Serialized pacing queue for GeckoTerminal endpoints (1100ms minimum spacing)
let gtQueueTail: Promise<void> = Promise.resolve();
let lastGtRequestAt = 0;

function enqueueGeckoTerminal<T>(task: () => Promise<T>): Promise<T> {
  const run = gtQueueTail.then(async () => {
    const elapsed = Date.now() - lastGtRequestAt;
    if (lastGtRequestAt > 0 && elapsed < GT_MIN_SPACING_MS) {
      await sleep(GT_MIN_SPACING_MS - elapsed);
    }
    lastGtRequestAt = Date.now();
    return task();
  });

  gtQueueTail = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

async function fetchJsonWithRetry(url: string, isGt: boolean): Promise<unknown> {
  const backoffs = [GT_BACKOFF_MS, 5200, 8500];

  const execute = async (): Promise<unknown> => {
    let lastError: unknown;
    for (let attempt = 0; attempt <= backoffs.length; attempt++) {
      let res: Response;
      try {
        res = await fetch(url, {
          headers: { Accept: 'application/json' },
        });
      } catch (err) {
        // Browsers surface CORS-masked 429 rate-limits as TypeError: Failed to fetch
        lastError = err;
        if (attempt === backoffs.length) {
          throw err;
        }
        await sleep(backoffs[attempt]);
        continue;
      }

      if (res.ok) {
        return await res.json();
      }
      const retryable = res.status === 429 || res.status >= 500;
      lastError = new Error(`HTTP ${res.status}`);
      if (!retryable || attempt === backoffs.length) {
        throw lastError;
      }
      await sleep(backoffs[attempt]);
    }
    throw lastError instanceof Error ? lastError : new Error('Request failed');
  };

  return isGt ? enqueueGeckoTerminal(execute) : execute();
}

function formatDexLabel(dexId: string): string {
  const normalized = dexId.toLowerCase();
  if (normalized.includes('meteora') && normalized.includes('dlmm')) return 'Meteora DLMM';
  if (normalized.includes('meteora')) return 'Meteora';
  if (normalized.includes('whirlpool') || normalized.includes('orca')) return 'Orca';
  if (normalized.includes('raydium') && normalized.includes('clmm')) return 'Raydium CLMM';
  if (normalized.includes('raydium') && normalized.includes('cpmm')) return 'Raydium CPMM';
  if (normalized.includes('raydium')) return 'Raydium';
  if (normalized.includes('pumpswap') || normalized.includes('pump-swap')) return 'PumpSwap';
  if (normalized.includes('pump')) return 'Pump.fun';
  if (normalized.includes('zerofi')) return 'ZeroFi';
  if (normalized.includes('phoenix')) return 'Phoenix';
  if (normalized.includes('lifinity')) return 'Lifinity';
  if (normalized.includes('stabble')) return 'Stabble';
  if (normalized.includes('saros')) return 'Saros';

  return dexId
    .split(/[-_]/g)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

function toFiniteNumber(value: unknown, fallback = 0): number {
  if (typeof value === 'number') return Number.isFinite(value) ? value : fallback;
  if (typeof value === 'string') {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : fallback;
  }
  return fallback;
}

export interface TokenPoolsResult {
  mint: string;
  symbol: string;
  name: string;
  gtPriceUsd: number;
  pools: DexPool[];
}

interface GtRawPool {
  id?: string;
  type?: string;
  attributes?: {
    address?: string;
    name?: string;
    base_token_price_usd?: string;
    reserve_in_usd?: string;
    volume_usd?: { h24?: string };
    price_change_percentage?: { h24?: string };
    pool_created_at?: string | null;
    transactions?: {
      h24?: {
        buys?: number;
        sells?: number;
      };
    };
  };
  relationships?: {
    dex?: { data?: { id?: string } };
    base_token?: { data?: { id?: string } };
    quote_token?: { data?: { id?: string } };
  };
}

interface GtRawToken {
  id?: string;
  type?: string;
  attributes?: {
    address?: string;
    name?: string;
    symbol?: string;
    price_usd?: string;
  };
}

export async function fetchTokenPools(mint: string): Promise<TokenPoolsResult> {
  const cacheKey = `token_pools_${mint}`;
  const cached = readCache<TokenPoolsResult>(cacheKey);
  if (cached) return cached;

  const url = `${GT_BASE}/tokens/${encodeURIComponent(mint)}?include=top_pools`;
  const json = (await fetchJsonWithRetry(url, true)) as {
    data?: {
      attributes?: {
        symbol?: string;
        name?: string;
        price_usd?: string;
      };
    };
    included?: GtRawPool[];
  };

  const attrs = json.data?.attributes ?? {};
  const symbol = (attrs.symbol ?? 'TOKEN').trim() || 'TOKEN';
  const name = (attrs.name ?? symbol).trim() || symbol;
  const gtPriceUsd = toFiniteNumber(attrs.price_usd, 0);

  const included = Array.isArray(json.included) ? json.included : [];
  const pools: DexPool[] = [];

  for (const item of included) {
    if (item.type !== 'pool' || !item.attributes) continue;
    const pAttrs = item.attributes;
    const address = pAttrs.address ?? item.id?.replace(/^solana_/, '') ?? '';
    if (!address) continue;

    const dexId = item.relationships?.dex?.data?.id ?? 'solana-dex';
    const basePriceUsd = toFiniteNumber(pAttrs.base_token_price_usd, 0);
    const reserveUsd = toFiniteNumber(pAttrs.reserve_in_usd, 0);
    if (basePriceUsd <= 0 || reserveUsd <= 0) continue;

    const poolName = pAttrs.name ?? `${symbol} Pool`;
    const quotePart = poolName.includes('/') ? poolName.split('/')[1].trim() : 'USDC';

    pools.push({
      address,
      name: poolName,
      dexId,
      dexLabel: formatDexLabel(dexId),
      basePriceUsd,
      reserveUsd,
      volume24hUsd: toFiniteNumber(pAttrs.volume_usd?.h24, 0),
      buys24h: toFiniteNumber(pAttrs.transactions?.h24?.buys, 0),
      sells24h: toFiniteNumber(pAttrs.transactions?.h24?.sells, 0),
      poolCreatedAt: pAttrs.pool_created_at ?? null,
      priceChange24hPct:
        pAttrs.price_change_percentage?.h24 !== undefined
          ? toFiniteNumber(pAttrs.price_change_percentage.h24, 0)
          : null,
      quoteSymbol: quotePart,
      lpFeeBps: 25,
    });
  }

  pools.sort((a, b) => b.reserveUsd - a.reserveUsd);

  const result: TokenPoolsResult = {
    mint,
    symbol,
    name,
    gtPriceUsd: gtPriceUsd > 0 ? gtPriceUsd : pools[0]?.basePriceUsd ?? 0,
    pools,
  };

  writeCache(cacheKey, result);
  return result;
}

export interface OhlcvFetchResult {
  bars: OhlcvBar[];
  source: 'live' | 'fallback';
}

function buildFallbackBars(referencePriceUsd: number): OhlcvBar[] {
  const safePrice = referencePriceUsd > 0 ? referencePriceUsd : 1;
  const nowSec = Math.floor(Date.now() / 1000);
  const alignedHour = nowSec - (nowSec % 3600);
  const bars: OhlcvBar[] = [];

  for (let i = 23; i >= 0; i--) {
    const ts = alignedHour - i * 3600;
    bars.push({
      timestamp: ts,
      open: safePrice,
      high: safePrice,
      low: safePrice,
      close: safePrice,
      volume: 0,
    });
  }
  return bars;
}

export async function fetchPoolOhlcv24h(
  topPoolAddress: string,
  fallbackPriceUsd: number,
): Promise<OhlcvFetchResult> {
  if (!topPoolAddress) {
    return { bars: buildFallbackBars(fallbackPriceUsd), source: 'fallback' };
  }

  const cacheKey = `ohlcv_${topPoolAddress}`;
  const cached = readCache<OhlcvBar[]>(cacheKey);
  if (cached && cached.length > 0) {
    return { bars: cached, source: 'live' };
  }

  try {
    const url = `${GT_BASE}/pools/${encodeURIComponent(topPoolAddress)}/ohlcv/hour?aggregate=1&limit=24`;
    const json = (await fetchJsonWithRetry(url, true)) as {
      data?: {
        attributes?: {
          ohlcv_list?: unknown[][];
        };
      };
    };

    const rawList = json.data?.attributes?.ohlcv_list;
    if (!Array.isArray(rawList) || rawList.length === 0) {
      return { bars: buildFallbackBars(fallbackPriceUsd), source: 'fallback' };
    }

    const bars: OhlcvBar[] = rawList
      .map((row) => ({
        timestamp: toFiniteNumber(row[0], 0),
        open: toFiniteNumber(row[1], 0),
        high: toFiniteNumber(row[2], 0),
        low: toFiniteNumber(row[3], 0),
        close: toFiniteNumber(row[4], 0),
        volume: toFiniteNumber(row[5], 0),
      }))
      .filter((b) => b.timestamp > 0 && b.open > 0 && b.high > 0 && b.low > 0 && b.close > 0)
      .sort((a, b) => a.timestamp - b.timestamp);

    if (bars.length === 0) {
      return { bars: buildFallbackBars(fallbackPriceUsd), source: 'fallback' };
    }

    writeCache(cacheKey, bars);
    return { bars, source: 'live' };
  } catch {
    return { bars: buildFallbackBars(fallbackPriceUsd), source: 'fallback' };
  }
}

export async function fetchTrendingSolanaPools(): Promise<TrendingPoolItem[]> {
  const cacheKey = 'trending_solana_pools';
  const cached = readCache<TrendingPoolItem[]>(cacheKey);
  if (cached) return cached;

  const url = `${GT_BASE}/trending_pools?page=1&include=base_token`;
  const json = (await fetchJsonWithRetry(url, true)) as {
    data?: GtRawPool[];
    included?: GtRawToken[];
  };

  const tokenById = new Map<string, { address: string; symbol: string; name: string }>();
  for (const item of json.included ?? []) {
    if (item.type === 'token' && item.id && item.attributes) {
      tokenById.set(item.id, {
        address: item.attributes.address ?? item.id.replace(/^solana_/, ''),
        symbol: (item.attributes.symbol ?? 'TOKEN').trim(),
        name: (item.attributes.name ?? 'Token').trim(),
      });
    }
  }

  const results: TrendingPoolItem[] = [];
  const seenMints = new Set<string>();

  for (const pool of json.data ?? []) {
    if (!pool.attributes) continue;
    const poolAddress = pool.attributes.address ?? pool.id?.replace(/^solana_/, '') ?? '';
    const baseId = pool.relationships?.base_token?.data?.id ?? '';
    const tokenInfo = tokenById.get(baseId);
    const mint = tokenInfo?.address ?? baseId.replace(/^solana_/, '');
    if (!poolAddress || !mint || seenMints.has(mint)) continue;

    const priceUsd = toFiniteNumber(pool.attributes.base_token_price_usd, 0);
    const reserveUsd = toFiniteNumber(pool.attributes.reserve_in_usd, 0);
    if (priceUsd <= 0 || reserveUsd <= 0) continue;

    seenMints.add(mint);
    const dexId = pool.relationships?.dex?.data?.id ?? 'solana-dex';
    const rawName = pool.attributes.name ?? 'PAIR';
    const symbolFallback = rawName.split('/')[0]?.trim() || 'TOKEN';

    results.push({
      poolAddress,
      mint,
      symbol: tokenInfo?.symbol || symbolFallback,
      name: tokenInfo?.name || symbolFallback,
      dexLabel: formatDexLabel(dexId),
      priceUsd,
      priceChange24hPct: toFiniteNumber(pool.attributes.price_change_percentage?.h24, 0),
      volume24hUsd: toFiniteNumber(pool.attributes.volume_usd?.h24, 0),
      reserveUsd,
    });

    if (results.length >= 20) break;
  }

  writeCache(cacheKey, results);
  return results;
}

export async function fetchCoinGeckoSpotPrice(mint: string): Promise<CoinGeckoSpotRef> {
  const cacheKey = `cg_simple_${mint}`;
  const cached = readCache<CoinGeckoSpotRef>(cacheKey);
  if (cached) return cached;

  try {
    const url = `${CG_SIMPLE_URL}?contract_addresses=${encodeURIComponent(mint)}&vs_currencies=usd&include_24hr_change=true`;
    const json = (await fetchJsonWithRetry(url, false)) as Record<
      string,
      { usd?: number; usd_24h_change?: number }
    >;

    const entry =
      json[mint] ??
      json[mint.toLowerCase()] ??
      Object.values(json)[0];

    const ref: CoinGeckoSpotRef = {
      usd: typeof entry?.usd === 'number' && Number.isFinite(entry.usd) ? entry.usd : null,
      usd24hChangePct:
        typeof entry?.usd_24h_change === 'number' && Number.isFinite(entry.usd_24h_change)
          ? entry.usd_24h_change
          : null,
    };

    writeCache(cacheKey, ref);
    return ref;
  } catch {
    return { usd: null, usd24hChangePct: null };
  }
}
