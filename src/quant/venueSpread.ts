import type { DexPool } from '../types/market';

export interface VenueRow {
  pool: DexPool;
  dislocationBps: number;
  reserveSharePct: number;
  turnover24h: number;
  buySellRatio24h: number;
  isCheapestBuy: boolean;
  isBestSell: boolean;
}

export interface VenueSpreadSummary {
  vwapPriceUsd: number;
  minPriceUsd: number;
  maxPriceUsd: number;
  grossSpreadBps: number;
  roundTripCostBps: number;
  netArbSpreadBps: number;
  hasPositiveArb: boolean;
  totalReserveUsd: number;
  totalVolume24hUsd: number;
  cheapestBuyVenue: DexPool | null;
  bestSellVenue: DexPool | null;
  venues: VenueRow[];
}

export const DEFAULT_LP_FEE_BPS = 25;

export function computeVenueSpread(
  pools: DexPool[],
  transferFeeBps = 0,
  lpFeeBps = DEFAULT_LP_FEE_BPS,
): VenueSpreadSummary {
  const validPools = pools
    .filter((p) => Number.isFinite(p.basePriceUsd) && p.basePriceUsd > 0 && Number.isFinite(p.reserveUsd) && p.reserveUsd > 0)
    .slice()
    .sort((a, b) => b.reserveUsd - a.reserveUsd);

  if (validPools.length === 0) {
    return {
      vwapPriceUsd: 0,
      minPriceUsd: 0,
      maxPriceUsd: 0,
      grossSpreadBps: 0,
      roundTripCostBps: 2 * lpFeeBps + 2 * transferFeeBps,
      netArbSpreadBps: -(2 * lpFeeBps + 2 * transferFeeBps),
      hasPositiveArb: false,
      totalReserveUsd: 0,
      totalVolume24hUsd: 0,
      cheapestBuyVenue: null,
      bestSellVenue: null,
      venues: [],
    };
  }

  const totalReserveUsd = validPools.reduce((acc, p) => acc + p.reserveUsd, 0);
  const totalVolume24hUsd = validPools.reduce((acc, p) => acc + Math.max(0, p.volume24hUsd), 0);

  const weightedSum = validPools.reduce(
    (acc, p) => acc + p.basePriceUsd * p.reserveUsd,
    0,
  );
  const vwapPriceUsd = totalReserveUsd > 0 ? weightedSum / totalReserveUsd : validPools[0].basePriceUsd;

  let cheapestBuyVenue = validPools[0];
  let bestSellVenue = validPools[0];

  for (const pool of validPools) {
    if (pool.basePriceUsd < cheapestBuyVenue.basePriceUsd) {
      cheapestBuyVenue = pool;
    }
    if (pool.basePriceUsd > bestSellVenue.basePriceUsd) {
      bestSellVenue = pool;
    }
  }

  const minPriceUsd = cheapestBuyVenue.basePriceUsd;
  const maxPriceUsd = bestSellVenue.basePriceUsd;
  const grossSpreadBps =
    validPools.length >= 2 && minPriceUsd > 0
      ? ((maxPriceUsd - minPriceUsd) / minPriceUsd) * 10000
      : 0;

  const safeTransferBps = Math.max(0, transferFeeBps);
  const safeLpBps = Math.max(0, lpFeeBps);
  const roundTripCostBps = 2 * safeLpBps + 2 * safeTransferBps;
  const netArbSpreadBps = grossSpreadBps - roundTripCostBps;

  const venues: VenueRow[] = validPools.map((pool) => {
    const dislocationBps =
      vwapPriceUsd > 0 ? ((pool.basePriceUsd - vwapPriceUsd) / vwapPriceUsd) * 10000 : 0;
    const reserveSharePct = totalReserveUsd > 0 ? (pool.reserveUsd / totalReserveUsd) * 100 : 0;
    const turnover24h = pool.reserveUsd > 0 ? Math.max(0, pool.volume24hUsd) / pool.reserveUsd : 0;
    const buySellRatio24h =
      pool.sells24h > 0
        ? pool.buys24h / pool.sells24h
        : pool.buys24h > 0
          ? pool.buys24h
          : 1;

    return {
      pool,
      dislocationBps,
      reserveSharePct,
      turnover24h,
      buySellRatio24h,
      isCheapestBuy: pool.address === cheapestBuyVenue.address,
      isBestSell: pool.address === bestSellVenue.address,
    };
  });

  return {
    vwapPriceUsd,
    minPriceUsd,
    maxPriceUsd,
    grossSpreadBps,
    roundTripCostBps,
    netArbSpreadBps,
    hasPositiveArb: netArbSpreadBps > 0 && validPools.length >= 2,
    totalReserveUsd,
    totalVolume24hUsd,
    cheapestBuyVenue,
    bestSellVenue,
    venues,
  };
}
