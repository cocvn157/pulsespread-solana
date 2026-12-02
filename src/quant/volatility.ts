import type { OhlcvBar } from '../types/market';

export const HOURS_PER_YEAR = 8760;
export const Z_95_ONE_TAILED = 1.645;

export interface VolatilityMetrics {
  barCount: number;
  sigma1h: number;
  realizedVolAnnualizedPct: number;
  parkinsonVolAnnualizedPct: number;
  vwap24hUsd: number;
  spotVsVwapBps: number;
  high24hUsd: number;
  low24hUsd: number;
  totalVolume24h: number;
  volatilityVar95Usd: number;
  slippageCostUsd: number;
  lvar95Usd: number;
  lvar95Bps: number;
}

export function computeVolatilityMetrics(
  bars: OhlcvBar[],
  spotPriceUsd: number,
  orderUsd: number,
  optimalSplitImpactBps: number,
  feeDragBps = 25,
): VolatilityMetrics {
  const validBars = bars
    .filter(
      (b) =>
        Number.isFinite(b.open) &&
        b.open > 0 &&
        Number.isFinite(b.high) &&
        b.high > 0 &&
        Number.isFinite(b.low) &&
        b.low > 0 &&
        Number.isFinite(b.close) &&
        b.close > 0,
    )
    .slice()
    .sort((a, b) => a.timestamp - b.timestamp);

  const safeOrderUsd = Math.max(0, Number.isFinite(orderUsd) ? orderUsd : 0);
  const safeImpactBps = Math.max(0, optimalSplitImpactBps);
  const safeFeeDragBps = Math.max(0, feeDragBps);
  const slippageCostUsd = (safeOrderUsd * (safeImpactBps + safeFeeDragBps)) / 10000;

  if (validBars.length === 0) {
    return {
      barCount: 0,
      sigma1h: 0,
      realizedVolAnnualizedPct: 0,
      parkinsonVolAnnualizedPct: 0,
      vwap24hUsd: spotPriceUsd > 0 ? spotPriceUsd : 0,
      spotVsVwapBps: 0,
      high24hUsd: spotPriceUsd > 0 ? spotPriceUsd : 0,
      low24hUsd: spotPriceUsd > 0 ? spotPriceUsd : 0,
      totalVolume24h: 0,
      volatilityVar95Usd: 0,
      slippageCostUsd,
      lvar95Usd: slippageCostUsd,
      lvar95Bps: safeOrderUsd > 0 ? (slippageCostUsd / safeOrderUsd) * 10000 : 0,
    };
  }

  // 1. Realized hourly log-return standard deviation
  const logReturns: number[] = [];
  for (let i = 1; i < validBars.length; i++) {
    const prev = validBars[i - 1].close;
    const curr = validBars[i].close;
    if (prev > 0 && curr > 0) {
      logReturns.push(Math.log(curr / prev));
    }
  }

  let sigma1h = 0;
  if (logReturns.length >= 2) {
    const mean = logReturns.reduce((s, r) => s + r, 0) / logReturns.length;
    const variance =
      logReturns.reduce((s, r) => s + (r - mean) ** 2, 0) / (logReturns.length - 1);
    sigma1h = Math.sqrt(Math.max(0, variance));
  } else if (logReturns.length === 1) {
    sigma1h = Math.abs(logReturns[0]);
  }

  const realizedVolAnnualizedPct = sigma1h * Math.sqrt(HOURS_PER_YEAR) * 100;

  // 2. Parkinson high-low range estimator
  const parkinsonTerms: number[] = [];
  for (const bar of validBars) {
    if (bar.high >= bar.low && bar.low > 0) {
      const hl = Math.log(bar.high / bar.low);
      parkinsonTerms.push(hl * hl);
    }
  }

  let parkinson1h = 0;
  if (parkinsonTerms.length > 0) {
    const meanHlSq = parkinsonTerms.reduce((s, x) => s + x, 0) / parkinsonTerms.length;
    parkinson1h = Math.sqrt(Math.max(0, meanHlSq) / (4 * Math.LN2));
  }
  const parkinsonVolAnnualizedPct = parkinson1h * Math.sqrt(HOURS_PER_YEAR) * 100;

  // 3. 24h OHLCV VWAP & Range
  let pvSum = 0;
  let volSum = 0;
  let high24hUsd = -Infinity;
  let low24hUsd = Infinity;

  for (const bar of validBars) {
    const typical = (bar.high + bar.low + bar.close) / 3;
    const vol = Math.max(0, Number.isFinite(bar.volume) ? bar.volume : 0);
    pvSum += typical * vol;
    volSum += vol;
    if (bar.high > high24hUsd) high24hUsd = bar.high;
    if (bar.low < low24hUsd) low24hUsd = bar.low;
  }

  const meanClose =
    validBars.reduce((s, b) => s + b.close, 0) / validBars.length;
  const vwap24hUsd = volSum > 0 ? pvSum / volSum : meanClose;
  const activeSpot = spotPriceUsd > 0 ? spotPriceUsd : validBars[validBars.length - 1].close;
  const spotVsVwapBps =
    vwap24hUsd > 0 ? ((activeSpot - vwap24hUsd) / vwap24hUsd) * 10000 : 0;

  // 4. 95% Liquidity-Adjusted Execution VaR (LVaR USD)
  const volatilityVar95Usd = Z_95_ONE_TAILED * sigma1h * safeOrderUsd;
  const lvar95Usd = volatilityVar95Usd + slippageCostUsd;
  const lvar95Bps = safeOrderUsd > 0 ? (lvar95Usd / safeOrderUsd) * 10000 : 0;

  return {
    barCount: validBars.length,
    sigma1h,
    realizedVolAnnualizedPct,
    parkinsonVolAnnualizedPct,
    vwap24hUsd,
    spotVsVwapBps,
    high24hUsd: Number.isFinite(high24hUsd) ? high24hUsd : activeSpot,
    low24hUsd: Number.isFinite(low24hUsd) ? low24hUsd : activeSpot,
    totalVolume24h: volSum,
    volatilityVar95Usd,
    slippageCostUsd,
    lvar95Usd,
    lvar95Bps,
  };
}
