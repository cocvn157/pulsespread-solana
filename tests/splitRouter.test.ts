import { describe, expect, it } from 'vitest';
import {
  formatExecutionTicketCsv,
  formatExecutionTicketJson,
  solveOptimalSplit,
} from '../src/quant/splitRouter';
import type { DexPool } from '../src/types/market';

function makePool(address: string, dexLabel: string, reserveUsd: number): DexPool {
  return {
    address,
    name: 'TOKEN / USDC',
    dexId: dexLabel.toLowerCase(),
    dexLabel,
    basePriceUsd: 2.0,
    reserveUsd,
    volume24hUsd: reserveUsd * 0.8,
    buys24h: 500,
    sells24h: 450,
    poolCreatedAt: '2025-01-01T00:00:00Z',
    priceChange24hPct: 1.2,
    quoteSymbol: 'USDC',
    lpFeeBps: 25,
  };
}

describe('solveOptimalSplit', () => {
  it('allocates order USD proportionally to pool reserves and sums to 100%', () => {
    const pools = [
      makePool('P1', 'Meteora', 600_000),
      makePool('P2', 'Orca', 300_000),
      makePool('P3', 'Raydium', 100_000),
    ];
    const plan = solveOptimalSplit(pools, 50_000, 'BUY', 25, 0, 0.01);

    expect(plan.allocations).toHaveLength(3);
    expect(plan.allocations[0].allocationUsd).toBeCloseTo(30_000, 4);
    expect(plan.allocations[1].allocationUsd).toBeCloseTo(15_000, 4);
    expect(plan.allocations[2].allocationUsd).toBeCloseTo(5_000, 4);

    const totalAlloc = plan.allocations.reduce((s, a) => s + a.allocationUsd, 0);
    expect(totalAlloc).toBeCloseTo(50_000, 4);
  });

  it('equalizes marginal CPMM impact across all active venues', () => {
    const pools = [
      makePool('P1', 'Meteora', 800_000),
      makePool('P2', 'Orca', 400_000),
      makePool('P3', 'ZeroFi', 200_000),
    ];
    const plan = solveOptimalSplit(pools, 25_000, 'SELL', 25, 0, 0.015);
    const firstImpact = plan.allocations[0].venueImpactBps;
    for (const alloc of plan.allocations) {
      expect(alloc.venueImpactBps).toBeCloseTo(firstImpact, 6);
    }
    expect(plan.optimalSplitImpactBps).toBeCloseTo(firstImpact, 6);
  });

  it('strictly reduces slippage vs single top pool when multiple pools exist', () => {
    const pools = [
      makePool('P1', 'Meteora', 500_000),
      makePool('P2', 'Orca', 500_000),
    ];
    const plan = solveOptimalSplit(pools, 25_000, 'BUY', 25, 0, 0.01);
    expect(plan.optimalSplitImpactBps).toBeLessThan(plan.singleTopPoolImpactBps);
    expect(plan.bpsSavedVsTopPool).toBeGreaterThan(0);
    expect(plan.usdSavedVsTopPool).toBeGreaterThan(0);
  });

  it('yields zero savings vs top pool when only one active pool exists', () => {
    const pools = [makePool('Only', 'Orca', 1_000_000)];
    const plan = solveOptimalSplit(pools, 25_000, 'BUY', 25, 0, 0.01);
    expect(plan.allocations).toHaveLength(1);
    expect(plan.bpsSavedVsTopPool).toBeCloseTo(0, 8);
    expect(plan.usdSavedVsTopPool).toBeCloseTo(0, 8);
  });

  it('excludes dust pools below $100 reserve', () => {
    const pools = [
      makePool('Deep', 'Meteora', 500_000),
      makePool('Dust', 'PumpSwap', 45),
    ];
    const plan = solveOptimalSplit(pools, 10_000, 'BUY', 25, 0, 0.01);
    expect(plan.activePoolCount).toBe(1);
    expect(plan.allocations[0].poolAddress).toBe('Deep');
  });

  it('adds Token-2022 transferFeeBps to feeDragBps and total execution cost', () => {
    const pools = [makePool('P1', 'Orca', 1_000_000)];
    const plan = solveOptimalSplit(pools, 10_000, 'BUY', 25, 15, 0.01);
    expect(plan.feeDragBps).toBe(40);
    expect(plan.totalExecutionCostBps).toBeCloseTo(
      plan.optimalSplitImpactBps + 40,
      6,
    );
  });

  it('computes TWAP 3/6/12 slice schedule with decreasing impact and increasing timing risk', () => {
    const pools = [
      makePool('P1', 'Meteora', 200_000),
      makePool('P2', 'Orca', 200_000),
    ];
    const plan = solveOptimalSplit(pools, 100_000, 'BUY', 25, 0, 0.015);
    expect(plan.twapSchedule.map((s) => s.slices)).toEqual([3, 6, 12]);

    const [s3, s6, s12] = plan.twapSchedule;
    expect(s3.slicedImpactBps).toBeGreaterThan(s6.slicedImpactBps);
    expect(s6.slicedImpactBps).toBeGreaterThan(s12.slicedImpactBps);
    expect(s3.timingRiskBps).toBeLessThan(s6.timingRiskBps);
    expect(s6.timingRiskBps).toBeLessThan(s12.timingRiskBps);
    expect(plan.twapSchedule.filter((s) => s.recommended)).toHaveLength(1);
  });

  it('handles zero order size safely without NaN', () => {
    const pools = [makePool('P1', 'Orca', 500_000)];
    const plan = solveOptimalSplit(pools, 0, 'SELL', 25, 0, 0.01);
    expect(plan.optimalSplitImpactBps).toBe(0);
    expect(plan.totalExecutionCostUsd).toBe(0);
    expect(Number.isNaN(plan.bpsSavedVsTopPool)).toBe(false);
  });

  it('formats downloadable Execution Ticket JSON and CSV cleanly', () => {
    const pools = [
      makePool('P1', 'Meteora', 600_000),
      makePool('P2', 'Orca', 400_000),
    ];
    const plan = solveOptimalSplit(pools, 25_000, 'BUY', 25, 5, 0.01);

    const payload = {
      model: 'PulseSpread Independent Execution Model',
      generatedAtIso: '2026-12-02T00:00:00.000Z',
      tokenSymbol: 'JUP',
      mint: 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN',
      side: plan.side,
      orderUsd: plan.orderUsd,
      activePoolCount: plan.activePoolCount,
      singleTopPoolImpactBps: plan.singleTopPoolImpactBps,
      optimalSplitImpactBps: plan.optimalSplitImpactBps,
      bpsSavedVsTopPool: plan.bpsSavedVsTopPool,
      usdSavedVsTopPool: plan.usdSavedVsTopPool,
      feeDragBps: plan.feeDragBps,
      totalExecutionCostBps: plan.totalExecutionCostBps,
      totalExecutionCostUsd: plan.totalExecutionCostUsd,
      lvar95Usd: 520,
      allocations: plan.allocations,
      twapSchedule: plan.twapSchedule,
    };

    const jsonStr = formatExecutionTicketJson(payload);
    const parsed = JSON.parse(jsonStr) as { tokenSymbol: string; allocations: unknown[] };
    expect(parsed.tokenSymbol).toBe('JUP');
    expect(parsed.allocations).toHaveLength(2);

    const csvStr = formatExecutionTicketCsv(payload);
    const lines = csvStr.split('\n');
    expect(lines).toHaveLength(3);
    expect(lines[0]).toContain('pool_address');
    expect(lines[1]).toContain('Meteora');
    expect(lines[2]).toContain('Orca');
  });
});
