import type { DexPool, TradeSide } from '../types/market';

export interface SplitAllocation {
  poolAddress: string;
  dexLabel: string;
  poolName: string;
  reserveUsd: number;
  allocationUsd: number;
  sharePct: number;
  venueImpactBps: number;
  basePriceUsd: number;
}

export interface TwapSliceOption {
  slices: 3 | 6 | 12;
  sliceUsd: number;
  slicedImpactBps: number;
  timingRiskBps: number;
  feeDragBps: number;
  totalExpectedCostBps: number;
  totalExpectedCostUsd: number;
  recommended: boolean;
}

export interface SplitRoutePlan {
  side: TradeSide;
  orderUsd: number;
  activePoolCount: number;
  allocations: SplitAllocation[];
  singleTopPoolImpactBps: number;
  singleWorstPoolImpactBps: number;
  optimalSplitImpactBps: number;
  bpsSavedVsTopPool: number;
  usdSavedVsTopPool: number;
  bpsSavedVsWorstPool: number;
  usdSavedVsWorstPool: number;
  lpFeeBps: number;
  transferFeeBps: number;
  feeDragBps: number;
  totalExecutionCostBps: number;
  totalExecutionCostUsd: number;
  twapSchedule: TwapSliceOption[];
}

const MIN_ACTIVE_RESERVE_USD = 100;
const MAX_SPLIT_POOLS = 8;

function cpmmImpactBps(tradeUsd: number, reserveUsd: number): number {
  if (tradeUsd <= 0 || reserveUsd <= 0) return 0;
  // Constant-product single-side effective depth D = reserveUsd / 2
  const singleSideDepth = reserveUsd / 2;
  return (tradeUsd / (singleSideDepth + tradeUsd)) * 10000;
}

export function solveOptimalSplit(
  pools: DexPool[],
  orderUsd: number,
  side: TradeSide,
  lpFeeBps = 25,
  transferFeeBps = 0,
  sigma1h = 0.012,
): SplitRoutePlan {
  const safeOrderUsd = Math.max(0, Number.isFinite(orderUsd) ? orderUsd : 0);
  const safeLpFeeBps = Math.max(0, lpFeeBps);
  const safeTransferFeeBps = Math.max(0, transferFeeBps);
  const feeDragBps = safeLpFeeBps + safeTransferFeeBps;

  const activePools = pools
    .filter(
      (p) =>
        Number.isFinite(p.reserveUsd) &&
        p.reserveUsd >= MIN_ACTIVE_RESERVE_USD &&
        Number.isFinite(p.basePriceUsd) &&
        p.basePriceUsd > 0,
    )
    .slice()
    .sort((a, b) => b.reserveUsd - a.reserveUsd)
    .slice(0, MAX_SPLIT_POOLS);

  if (activePools.length === 0 || safeOrderUsd === 0) {
    const emptyTwap: TwapSliceOption[] = ([3, 6, 12] as const).map((slices) => ({
      slices,
      sliceUsd: 0,
      slicedImpactBps: 0,
      timingRiskBps: sigma1h * Math.sqrt(slices) * 10000,
      feeDragBps,
      totalExpectedCostBps: feeDragBps + sigma1h * Math.sqrt(slices) * 10000,
      totalExpectedCostUsd: 0,
      recommended: slices === 3,
    }));

    return {
      side,
      orderUsd: safeOrderUsd,
      activePoolCount: activePools.length,
      allocations: [],
      singleTopPoolImpactBps: 0,
      singleWorstPoolImpactBps: 0,
      optimalSplitImpactBps: 0,
      bpsSavedVsTopPool: 0,
      usdSavedVsTopPool: 0,
      bpsSavedVsWorstPool: 0,
      usdSavedVsWorstPool: 0,
      lpFeeBps: safeLpFeeBps,
      transferFeeBps: safeTransferFeeBps,
      feeDragBps,
      totalExecutionCostBps: 0,
      totalExecutionCostUsd: 0,
      twapSchedule: emptyTwap,
    };
  }

  const totalReserveUsd = activePools.reduce((sum, p) => sum + p.reserveUsd, 0);
  const topPool = activePools[0];
  const worstPool = activePools[activePools.length - 1];

  const allocations: SplitAllocation[] = activePools.map((pool) => {
    const weight = pool.reserveUsd / totalReserveUsd;
    const allocationUsd = safeOrderUsd * weight;
    const venueImpactBps = cpmmImpactBps(allocationUsd, pool.reserveUsd);
    return {
      poolAddress: pool.address,
      dexLabel: pool.dexLabel,
      poolName: pool.name,
      reserveUsd: pool.reserveUsd,
      allocationUsd,
      sharePct: weight * 100,
      venueImpactBps,
      basePriceUsd: pool.basePriceUsd,
    };
  });

  // Since allocation_i = Q * R_i / sum(R_j), every venue has identical marginal and average CPMM impact
  const optimalSplitImpactBps = cpmmImpactBps(safeOrderUsd, totalReserveUsd);
  const singleTopPoolImpactBps = cpmmImpactBps(safeOrderUsd, topPool.reserveUsd);
  const singleWorstPoolImpactBps = cpmmImpactBps(safeOrderUsd, worstPool.reserveUsd);

  const bpsSavedVsTopPool = Math.max(0, singleTopPoolImpactBps - optimalSplitImpactBps);
  const usdSavedVsTopPool = (safeOrderUsd * bpsSavedVsTopPool) / 10000;
  const bpsSavedVsWorstPool = Math.max(0, singleWorstPoolImpactBps - optimalSplitImpactBps);
  const usdSavedVsWorstPool = (safeOrderUsd * bpsSavedVsWorstPool) / 10000;

  const totalExecutionCostBps = optimalSplitImpactBps + feeDragBps;
  const totalExecutionCostUsd = (safeOrderUsd * totalExecutionCostBps) / 10000;

  const rawTwap = ([3, 6, 12] as const).map((slices) => {
    const sliceUsd = safeOrderUsd / slices;
    const slicedImpactBps = cpmmImpactBps(sliceUsd, totalReserveUsd);
    const timingRiskBps = Math.max(0, sigma1h) * Math.sqrt(slices) * 10000;
    const totalExpectedCostBps = slicedImpactBps + feeDragBps + timingRiskBps;
    const totalExpectedCostUsd = (safeOrderUsd * totalExpectedCostBps) / 10000;

    return {
      slices,
      sliceUsd,
      slicedImpactBps,
      timingRiskBps,
      feeDragBps,
      totalExpectedCostBps,
      totalExpectedCostUsd,
      recommended: false,
    };
  });

  let bestIdx = 0;
  for (let i = 1; i < rawTwap.length; i++) {
    if (rawTwap[i].totalExpectedCostBps < rawTwap[bestIdx].totalExpectedCostBps) {
      bestIdx = i;
    }
  }
  rawTwap[bestIdx].recommended = true;

  return {
    side,
    orderUsd: safeOrderUsd,
    activePoolCount: activePools.length,
    allocations,
    singleTopPoolImpactBps,
    singleWorstPoolImpactBps,
    optimalSplitImpactBps,
    bpsSavedVsTopPool,
    usdSavedVsTopPool,
    bpsSavedVsWorstPool,
    usdSavedVsWorstPool,
    lpFeeBps: safeLpFeeBps,
    transferFeeBps: safeTransferFeeBps,
    feeDragBps,
    totalExecutionCostBps,
    totalExecutionCostUsd,
    twapSchedule: rawTwap,
  };
}

export interface ExecutionTicketPayload {
  model: string;
  generatedAtIso: string;
  tokenSymbol: string;
  mint: string;
  side: TradeSide;
  orderUsd: number;
  activePoolCount: number;
  singleTopPoolImpactBps: number;
  optimalSplitImpactBps: number;
  bpsSavedVsTopPool: number;
  usdSavedVsTopPool: number;
  feeDragBps: number;
  totalExecutionCostBps: number;
  totalExecutionCostUsd: number;
  lvar95Usd: number;
  allocations: SplitAllocation[];
  twapSchedule: TwapSliceOption[];
}

export function formatExecutionTicketJson(payload: ExecutionTicketPayload): string {
  return JSON.stringify(payload, null, 2);
}

function escapeCsvCell(value: string | number): string {
  const str = String(value);
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function formatExecutionTicketCsv(payload: ExecutionTicketPayload): string {
  const headers = [
    'model',
    'generated_at',
    'symbol',
    'mint',
    'side',
    'order_usd',
    'dex_label',
    'pool_name',
    'pool_address',
    'reserve_usd',
    'allocation_usd',
    'share_pct',
    'venue_impact_bps',
    'fee_drag_bps',
    'lvar95_usd',
  ];

  const rows = payload.allocations.map((alloc) =>
    [
      payload.model,
      payload.generatedAtIso,
      payload.tokenSymbol,
      payload.mint,
      payload.side,
      payload.orderUsd.toFixed(2),
      alloc.dexLabel,
      alloc.poolName,
      alloc.poolAddress,
      alloc.reserveUsd.toFixed(2),
      alloc.allocationUsd.toFixed(2),
      alloc.sharePct.toFixed(2),
      alloc.venueImpactBps.toFixed(2),
      payload.feeDragBps.toFixed(2),
      payload.lvar95Usd.toFixed(2),
    ]
      .map(escapeCsvCell)
      .join(','),
  );

  return [headers.join(','), ...rows].join('\n');
}
