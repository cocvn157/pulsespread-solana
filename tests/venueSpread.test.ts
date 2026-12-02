import { describe, expect, it } from 'vitest';
import { computeVenueSpread } from '../src/quant/venueSpread';
import type { DexPool } from '../src/types/market';

function makePool(overrides: Partial<DexPool>): DexPool {
  return {
    address: 'Pool111111111111111111111111111111111111111',
    name: 'JUP / USDC',
    dexId: 'meteora',
    dexLabel: 'Meteora',
    basePriceUsd: 1.0,
    reserveUsd: 1_000_000,
    volume24hUsd: 500_000,
    buys24h: 120,
    sells24h: 100,
    poolCreatedAt: '2025-01-01T00:00:00Z',
    priceChange24hPct: 2.5,
    quoteSymbol: 'USDC',
    lpFeeBps: 25,
    ...overrides,
  };
}

describe('computeVenueSpread', () => {
  it('handles an empty pool list gracefully', () => {
    const summary = computeVenueSpread([], 0, 25);
    expect(summary.venues).toHaveLength(0);
    expect(summary.vwapPriceUsd).toBe(0);
    expect(summary.grossSpreadBps).toBe(0);
    expect(summary.roundTripCostBps).toBe(50);
    expect(summary.hasPositiveArb).toBe(false);
  });

  it('filters out invalid zero-price or zero-reserve pools', () => {
    const summary = computeVenueSpread([
      makePool({ address: 'A', basePriceUsd: 0, reserveUsd: 100000 }),
      makePool({ address: 'B', basePriceUsd: 1.05, reserveUsd: 0 }),
      makePool({ address: 'C', basePriceUsd: 1.0, reserveUsd: 500000 }),
    ]);
    expect(summary.venues).toHaveLength(1);
    expect(summary.venues[0].pool.address).toBe('C');
    expect(summary.grossSpreadBps).toBe(0);
  });

  it('computes liquidity-weighted VWAP accurately across venues', () => {
    const summary = computeVenueSpread([
      makePool({ address: 'A', basePriceUsd: 1.0, reserveUsd: 300_000 }),
      makePool({ address: 'B', basePriceUsd: 1.04, reserveUsd: 100_000 }),
    ]);
    // (1.0 * 300k + 1.04 * 100k) / 400k = 1.01
    expect(summary.vwapPriceUsd).toBeCloseTo(1.01, 6);
  });

  it('calculates gross spread bps and identifies cheapest buy vs best sell', () => {
    const summary = computeVenueSpread([
      makePool({ address: 'Orca', dexLabel: 'Orca', basePriceUsd: 1.0, reserveUsd: 500_000 }),
      makePool({ address: 'Meteora', dexLabel: 'Meteora', basePriceUsd: 1.01, reserveUsd: 800_000 }),
      makePool({ address: 'Raydium', dexLabel: 'Raydium', basePriceUsd: 1.02, reserveUsd: 200_000 }),
    ]);

    expect(summary.cheapestBuyVenue?.address).toBe('Orca');
    expect(summary.bestSellVenue?.address).toBe('Raydium');
    // (1.02 - 1.00) / 1.00 * 10000 = 200 bps
    expect(summary.grossSpreadBps).toBeCloseTo(200, 6);
  });

  it('folds Token-2022 transferFeeBps into round-trip arbitrage cost', () => {
    const pools = [
      makePool({ address: 'A', basePriceUsd: 1.0, reserveUsd: 500_000 }),
      makePool({ address: 'B', basePriceUsd: 1.01, reserveUsd: 500_000 }), // 100 bps gross
    ];

    const noTransferFee = computeVenueSpread(pools, 0, 25);
    expect(noTransferFee.roundTripCostBps).toBe(50);
    expect(noTransferFee.netArbSpreadBps).toBeCloseTo(50, 6);
    expect(noTransferFee.hasPositiveArb).toBe(true);

    // With 30 bps Token-2022 transfer fee each leg: 2*25 + 2*30 = 110 bps > 100 bps gross
    const withTransferFee = computeVenueSpread(pools, 30, 25);
    expect(withTransferFee.roundTripCostBps).toBe(110);
    expect(withTransferFee.netArbSpreadBps).toBeCloseTo(-10, 6);
    expect(withTransferFee.hasPositiveArb).toBe(false);
  });

  it('computes per-venue dislocation bps relative to VWAP', () => {
    const summary = computeVenueSpread([
      makePool({ address: 'A', basePriceUsd: 1.0, reserveUsd: 500_000 }),
      makePool({ address: 'B', basePriceUsd: 1.02, reserveUsd: 500_000 }),
    ]);
    // VWAP = 1.01; A = -99.0099 bps, B = +99.0099 bps
    const rowA = summary.venues.find((v) => v.pool.address === 'A');
    const rowB = summary.venues.find((v) => v.pool.address === 'B');
    expect(rowA?.dislocationBps).toBeCloseTo(((1.0 - 1.01) / 1.01) * 10000, 4);
    expect(rowB?.dislocationBps).toBeCloseTo(((1.02 - 1.01) / 1.01) * 10000, 4);
  });

  it('computes 24h turnover and buy/sell ratio', () => {
    const summary = computeVenueSpread([
      makePool({
        address: 'A',
        reserveUsd: 250_000,
        volume24hUsd: 500_000,
        buys24h: 300,
        sells24h: 150,
      }),
    ]);
    expect(summary.venues[0].turnover24h).toBeCloseTo(2.0, 6);
    expect(summary.venues[0].buySellRatio24h).toBeCloseTo(2.0, 6);
  });

  it('sorts venues by descending reserve USD and sums reserve share to 100%', () => {
    const summary = computeVenueSpread([
      makePool({ address: 'Small', reserveUsd: 100_000 }),
      makePool({ address: 'Large', reserveUsd: 700_000 }),
      makePool({ address: 'Mid', reserveUsd: 200_000 }),
    ]);
    expect(summary.venues.map((v) => v.pool.address)).toEqual(['Large', 'Mid', 'Small']);
    const shareSum = summary.venues.reduce((s, v) => s + v.reserveSharePct, 0);
    expect(shareSum).toBeCloseTo(100, 6);
  });

  it('handles zero sells without division by zero', () => {
    const summary = computeVenueSpread([
      makePool({ address: 'A', buys24h: 40, sells24h: 0 }),
      makePool({ address: 'B', buys24h: 0, sells24h: 0 }),
    ]);
    expect(summary.venues[0].buySellRatio24h).toBe(40);
    expect(summary.venues[1].buySellRatio24h).toBe(1);
  });
});
