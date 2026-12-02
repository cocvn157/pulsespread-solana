import { describe, expect, it } from 'vitest';
import {
  computeVolatilityMetrics,
  HOURS_PER_YEAR,
  Z_95_ONE_TAILED,
} from '../src/quant/volatility';
import type { OhlcvBar } from '../src/types/market';

function buildBars(closes: number[], spreadPct = 0.02, volume = 10_000): OhlcvBar[] {
  return closes.map((close, idx) => ({
    timestamp: 1_700_000_000 + idx * 3600,
    open: idx === 0 ? close : closes[idx - 1],
    high: close * (1 + spreadPct / 2),
    low: close * (1 - spreadPct / 2),
    close,
    volume,
  }));
}

describe('computeVolatilityMetrics', () => {
  it('handles empty OHLCV bars safely', () => {
    const res = computeVolatilityMetrics([], 1.5, 25_000, 10, 25);
    expect(res.barCount).toBe(0);
    expect(res.sigma1h).toBe(0);
    expect(res.realizedVolAnnualizedPct).toBe(0);
    expect(res.vwap24hUsd).toBe(1.5);
    // slippageCostUsd = 25000 * 35 / 10000 = 87.50
    expect(res.lvar95Usd).toBeCloseTo(87.5, 4);
  });

  it('produces zero realized log-return volatility for flat closes', () => {
    const bars = buildBars(Array(24).fill(2.0), 0);
    const res = computeVolatilityMetrics(bars, 2.0, 10_000, 5, 25);
    expect(res.sigma1h).toBe(0);
    expect(res.realizedVolAnnualizedPct).toBe(0);
    expect(res.parkinsonVolAnnualizedPct).toBe(0);
    expect(res.vwap24hUsd).toBeCloseTo(2.0, 6);
    expect(res.spotVsVwapBps).toBeCloseTo(0, 6);
  });

  it('computes annualized realized volatility using sqrt(8760)', () => {
    // Alternating +1% and -1% returns in log space
    const closes: number[] = [100];
    for (let i = 1; i < 24; i++) {
      const factor = i % 2 === 1 ? Math.exp(0.01) : Math.exp(-0.01);
      closes.push(closes[i - 1] * factor);
    }
    const bars = buildBars(closes, 0.01);
    const res = computeVolatilityMetrics(bars, closes[closes.length - 1], 10_000, 0, 0);

    expect(res.sigma1h).toBeGreaterThan(0.008);
    expect(res.realizedVolAnnualizedPct).toBeCloseTo(
      res.sigma1h * Math.sqrt(HOURS_PER_YEAR) * 100,
      4,
    );
  });

  it('computes Parkinson high-low volatility strictly positive when candles have range', () => {
    const bars = buildBars(Array(24).fill(1.0), 0.04); // constant close, 4% H/L range
    const res = computeVolatilityMetrics(bars, 1.0, 10_000, 0, 0);
    expect(res.realizedVolAnnualizedPct).toBe(0);
    expect(res.parkinsonVolAnnualizedPct).toBeGreaterThan(0);
  });

  it('computes 24h volume-weighted VWAP and spot vs VWAP dislocation in bps', () => {
    const bars: OhlcvBar[] = [
      { timestamp: 1000, open: 1, high: 1, low: 1, close: 1, volume: 900 },
      { timestamp: 4600, open: 2, high: 2, low: 2, close: 2, volume: 100 },
    ];
    // VWAP = (1*900 + 2*100) / 1000 = 1.1
    const res = computeVolatilityMetrics(bars, 1.21, 10_000, 0, 0);
    expect(res.vwap24hUsd).toBeCloseTo(1.1, 6);
    // (1.21 - 1.1) / 1.1 * 10000 = 1000 bps
    expect(res.spotVsVwapBps).toBeCloseTo(1000, 4);
  });

  it('combines 1.645 * sigma1h * orderUsd and slippage+fees into 95% LVaR', () => {
    const closes = [10, 10.2, 9.9, 10.3, 10.1, 10.4];
    const bars = buildBars(closes, 0.02);
    const orderUsd = 50_000;
    const splitImpactBps = 12;
    const feeDragBps = 25;

    const res = computeVolatilityMetrics(
      bars,
      10.4,
      orderUsd,
      splitImpactBps,
      feeDragBps,
    );

    const expectedVolVar = Z_95_ONE_TAILED * res.sigma1h * orderUsd;
    const expectedSlip = (orderUsd * (splitImpactBps + feeDragBps)) / 10000;
    expect(res.volatilityVar95Usd).toBeCloseTo(expectedVolVar, 6);
    expect(res.slippageCostUsd).toBeCloseTo(expectedSlip, 6);
    expect(res.lvar95Usd).toBeCloseTo(expectedVolVar + expectedSlip, 6);
  });

  it('sorts out-of-order OHLCV bars chronologically before computing returns', () => {
    const ordered = buildBars([10, 10.5, 11.0, 10.8, 11.2]);
    const reversed = ordered.slice().reverse();

    const r1 = computeVolatilityMetrics(ordered, 11.2, 10_000, 5, 25);
    const r2 = computeVolatilityMetrics(reversed, 11.2, 10_000, 5, 25);

    expect(r1.sigma1h).toBeCloseTo(r2.sigma1h, 8);
    expect(r1.realizedVolAnnualizedPct).toBeCloseTo(r2.realizedVolAnnualizedPct, 8);
  });

  it('falls back to mean close when total OHLCV volume is zero', () => {
    const bars = buildBars([1.0, 2.0, 3.0], 0, 0);
    const res = computeVolatilityMetrics(bars, 2.0, 5_000, 0, 0);
    expect(res.vwap24hUsd).toBeCloseTo(2.0, 6);
    expect(res.totalVolume24h).toBe(0);
  });

  it('tracks 24h high and low accurately across bars', () => {
    const bars: OhlcvBar[] = [
      { timestamp: 100, open: 10, high: 12.5, low: 9.8, close: 11, volume: 100 },
      { timestamp: 200, open: 11, high: 11.5, low: 8.2, close: 10.5, volume: 200 },
    ];
    const res = computeVolatilityMetrics(bars, 10.5, 1_000, 0, 0);
    expect(res.high24hUsd).toBe(12.5);
    expect(res.low24hUsd).toBe(8.2);
  });
});
