import { ArrowUpRight, Download, FileSpreadsheet } from 'lucide-react';
import type { SplitRoutePlan } from '../quant/splitRouter';
import {
  formatExecutionTicketCsv,
  formatExecutionTicketJson,
} from '../quant/splitRouter';
import { WRAPPED_SOL_MINT } from '../quant/inputParser';
import type { VolatilityMetrics } from '../quant/volatility';
import type { TradeSide } from '../types/market';
import {
  formatBps,
  formatPct,
  formatUsdCompact,
  formatUsdExact,
  shortenAddress,
} from '../utils/format';

interface ExecutionPlannerProps {
  symbol: string;
  mint: string;
  side: TradeSide;
  orderUsd: number;
  onSideChange: (side: TradeSide) => void;
  onOrderUsdChange: (usd: number) => void;
  plan: SplitRoutePlan;
  volatility: VolatilityMetrics;
}

const ORDER_PRESETS = [1000, 5000, 25000, 100000];

function triggerDownload(filename: string, content: string, mime: string): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function ExecutionPlanner({
  symbol,
  mint,
  side,
  orderUsd,
  onSideChange,
  onOrderUsdChange,
  plan,
  volatility,
}: ExecutionPlannerProps) {
  const twap6 = plan.twapSchedule.find((s) => s.slices === 6) ?? plan.twapSchedule[0];
  const barRows = [
    {
      label: 'Single top pool',
      bps: plan.singleTopPoolImpactBps,
      color: '#B84220',
    },
    {
      label: 'Optimal split',
      bps: plan.optimalSplitImpactBps,
      color: '#0B6E5B',
    },
    {
      label: 'TWAP 6 slices',
      bps: twap6 ? twap6.slicedImpactBps : plan.optimalSplitImpactBps,
      color: '#0D2238',
    },
  ];

  const maxBps = Math.max(1, ...barRows.map((r) => r.bps));
  const svgW = 420;
  const svgH = 114;

  const jupiterUrl =
    mint === WRAPPED_SOL_MINT
      ? `https://jup.ag/swap/USDC-${WRAPPED_SOL_MINT}`
      : `https://jup.ag/swap/${WRAPPED_SOL_MINT}-${mint}`;

  const buildTicketPayload = () => ({
    model: 'PulseSpread Independent Execution Model',
    generatedAtIso: new Date().toISOString(),
    tokenSymbol: symbol,
    mint,
    side,
    orderUsd: plan.orderUsd,
    activePoolCount: plan.activePoolCount,
    singleTopPoolImpactBps: Number(plan.singleTopPoolImpactBps.toFixed(4)),
    optimalSplitImpactBps: Number(plan.optimalSplitImpactBps.toFixed(4)),
    bpsSavedVsTopPool: Number(plan.bpsSavedVsTopPool.toFixed(4)),
    usdSavedVsTopPool: Number(plan.usdSavedVsTopPool.toFixed(4)),
    feeDragBps: plan.feeDragBps,
    totalExecutionCostBps: Number(plan.totalExecutionCostBps.toFixed(4)),
    totalExecutionCostUsd: Number(plan.totalExecutionCostUsd.toFixed(4)),
    lvar95Usd: Number(volatility.lvar95Usd.toFixed(4)),
    allocations: plan.allocations,
    twapSchedule: plan.twapSchedule,
  });

  const handleExportJson = () => {
    const payload = buildTicketPayload();
    triggerDownload(
      `pulsespread-${symbol.toLowerCase()}-${side.toLowerCase()}.json`,
      formatExecutionTicketJson(payload),
      'application/json',
    );
  };

  const handleExportCsv = () => {
    const payload = buildTicketPayload();
    triggerDownload(
      `pulsespread-${symbol.toLowerCase()}-${side.toLowerCase()}.csv`,
      formatExecutionTicketCsv(payload),
      'text/csv;charset=utf-8',
    );
  };

  return (
    <aside className="card" aria-label="Split-Route and TWAP Execution Planner">
      <div className="card-header">
        <div>
          <h2 className="card-title">Split-route &amp; TWAP execution planner</h2>
          <p className="card-subtitle">
            PulseSpread Independent Execution Model · Convex CPMM allocation
          </p>
        </div>
      </div>

      <div className="planner-controls">
        <div className="side-and-presets">
          <div className="segmented-group" role="group" aria-label="Order side">
            <button
              type="button"
              className={`btn btn-sm ${side === 'BUY' ? 'btn-buy-active' : ''}`}
              onClick={() => onSideChange('BUY')}
            >
              Buy
            </button>
            <button
              type="button"
              className={`btn btn-sm ${side === 'SELL' ? 'btn-sell-active' : ''}`}
              onClick={() => onSideChange('SELL')}
            >
              Sell
            </button>
          </div>

          <div className="preset-tabs" role="group" aria-label="Order size presets">
            {ORDER_PRESETS.map((preset) => (
              <button
                key={preset}
                type="button"
                className={`btn btn-sm mono-num ${orderUsd === preset ? 'btn-active' : ''}`}
                onClick={() => onOrderUsdChange(preset)}
              >
                {formatUsdCompact(preset)}
              </button>
            ))}
          </div>
        </div>

        <div className="order-input-row">
          <label className="order-input-wrap" aria-label="Custom order notional in USD">
            <span className="currency-prefix">$</span>
            <input
              type="number"
              min={10}
              step={100}
              className="order-input"
              value={orderUsd || ''}
              onChange={(e) => {
                const val = Number(e.target.value);
                onOrderUsdChange(Number.isFinite(val) && val >= 0 ? val : 0);
              }}
              placeholder="25000"
            />
          </label>
        </div>
      </div>

      {/* Savings & Impact Summary */}
      <div className="planner-summary-well">
        <div>
          <div className="summary-cell-label">Single top-pool impact</div>
          <div className="summary-cell-value mono-num" style={{ color: '#B84220' }}>
            {formatBps(plan.singleTopPoolImpactBps)}
          </div>
        </div>
        <div>
          <div className="summary-cell-label">Optimal split impact</div>
          <div className="summary-cell-value mono-num" style={{ color: '#0B6E5B' }}>
            {formatBps(plan.optimalSplitImpactBps)}
          </div>
        </div>
        <div>
          <div className="summary-cell-label">Split savings vs top pool</div>
          <div className="summary-cell-value mono-num" style={{ color: '#0B6E5B' }}>
            {formatBps(plan.bpsSavedVsTopPool)} ({formatUsdExact(plan.usdSavedVsTopPool)})
          </div>
        </div>
        <div>
          <div className="summary-cell-label">Active fee drag</div>
          <div className="summary-cell-value mono-num">
            {formatBps(plan.feeDragBps)}{' '}
            <span style={{ fontSize: 11, color: '#667586', fontWeight: 400 }}>
              ({plan.lpFeeBps}+{plan.transferFeeBps} T22)
            </span>
          </div>
        </div>
      </div>

      {/* Impact Comparison Bar SVG */}
      <h3 className="section-subhead">Market impact comparison (bps)</h3>
      <div className="chart-frame" style={{ marginBottom: 16 }}>
        <svg
          viewBox={`0 0 ${svgW} ${svgH}`}
          style={{ width: '100%', height: 'auto', display: 'block' }}
          role="img"
          aria-label="Single pool versus optimal split versus TWAP impact comparison"
        >
          {barRows.map((row, idx) => {
            const y = 12 + idx * 34;
            const barMaxW = 200;
            const barW = Math.max(4, (row.bps / maxBps) * barMaxW);
            return (
              <g key={row.label}>
                <text
                  x={8}
                  y={y + 15}
                  fill="#3E5063"
                  fontSize="12"
                  fontFamily="IBM Plex Sans, sans-serif"
                >
                  {row.label}
                </text>
                <rect
                  x={124}
                  y={y + 3}
                  width={barMaxW}
                  height={16}
                  rx="3"
                  fill="#EBE6DA"
                />
                <rect
                  x={124}
                  y={y + 3}
                  width={barW}
                  height={16}
                  rx="3"
                  fill={row.color}
                />
                <text
                  x={svgW - 8}
                  y={y + 15}
                  textAnchor="end"
                  fill="#0D2238"
                  fontSize="12"
                  fontFamily="JetBrains Mono, monospace"
                >
                  {formatBps(row.bps)}
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      {/* Per-Venue Split Allocation */}
      <h3 className="section-subhead">
        Convex venue allocation ({plan.allocations.length} active pools)
      </h3>
      <div className="allocation-list">
        {plan.allocations.map((alloc) => (
          <div key={alloc.poolAddress} className="allocation-row">
            <div className="allocation-top">
              <span>
                <strong>{alloc.dexLabel}</strong>{' '}
                <span className="mono-num" style={{ color: '#667586' }}>
                  {shortenAddress(alloc.poolAddress)}
                </span>
              </span>
              <span className="mono-num">
                {formatUsdExact(alloc.allocationUsd)} ({formatPct(alloc.sharePct)})
              </span>
            </div>
            <div className="allocation-bar-track">
              <div
                className="allocation-bar-fill"
                style={{ width: `${Math.min(100, Math.max(2, alloc.sharePct))}%` }}
              />
            </div>
          </div>
        ))}
      </div>

      {/* TWAP Schedule */}
      <h3 className="section-subhead">TWAP multi-slice schedule</h3>
      <div className="twap-grid">
        {plan.twapSchedule.map((opt) => (
          <div
            key={opt.slices}
            className={`twap-card ${opt.recommended ? 'twap-card-rec' : ''}`}
          >
            <div className="twap-title">
              <span>{opt.slices} slices</span>
              {opt.recommended && <span className="twap-rec-tag">Lowest cost</span>}
            </div>
            <div className="twap-metric mono-num">
              Slice: {formatUsdCompact(opt.sliceUsd)}
              <br />
              Impact: {formatBps(opt.slicedImpactBps)}
              <br />
              Timing: {formatBps(opt.timingRiskBps)}
              <br />
              Total: {formatBps(opt.totalExpectedCostBps)}
            </div>
          </div>
        ))}
      </div>

      {/* 95% LVaR Box */}
      <div className="lvar-box">
        <div className="lvar-top">
          <span style={{ fontSize: 13, fontWeight: 600 }}>
            95% Liquidity-adjusted VaR (1h horizon)
          </span>
          <span className="mono-num" style={{ fontSize: 16, fontWeight: 600 }}>
            {formatUsdExact(volatility.lvar95Usd)}
          </span>
        </div>
        <div className="lvar-breakdown mono-num">
          <span>1h vol VaR: {formatUsdExact(volatility.volatilityVar95Usd)}</span>
          <span>Slippage + fees: {formatUsdExact(volatility.slippageCostUsd)}</span>
          <span>Total risk: {formatBps(volatility.lvar95Bps)}</span>
        </div>
      </div>

      {/* Export & Route Actions */}
      <div className="export-actions">
        <button type="button" className="btn btn-sm" onClick={handleExportJson}>
          <Download size={16} strokeWidth={1.5} />
          <span>Export Ticket JSON</span>
        </button>
        <button type="button" className="btn btn-sm" onClick={handleExportCsv}>
          <FileSpreadsheet size={16} strokeWidth={1.5} />
          <span>Export CSV</span>
        </button>
        <a
          className="btn btn-sm btn-primary"
          href={jupiterUrl}
          target="_blank"
          rel="noopener noreferrer"
        >
          <span>Route via Jupiter</span>
          <ArrowUpRight size={16} strokeWidth={1.5} />
        </a>
      </div>
    </aside>
  );
}
