import { useState } from 'react';
import type { OhlcvBar } from '../types/market';
import type { VolatilityMetrics } from '../quant/volatility';
import {
  formatBps,
  formatHourLabel,
  formatPct,
  formatPriceUsd,
  formatUsdCompact,
} from '../utils/format';

interface CandlestickVwapChartProps {
  symbol: string;
  bars: OhlcvBar[];
  ohlcvSource: 'live' | 'fallback';
  volatility: VolatilityMetrics;
}

const CHART_WIDTH = 760;
const CHART_HEIGHT = 320;
const PAD_LEFT = 16;
const PAD_RIGHT = 82;
const PAD_TOP = 16;
const PRICE_HEIGHT = 196;
const VOLUME_TOP = 228;
const VOLUME_HEIGHT = 60;

export function CandlestickVwapChart({
  symbol,
  bars,
  ohlcvSource,
  volatility,
}: CandlestickVwapChartProps) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const validBars = bars.slice(-24);
  const plotWidth = CHART_WIDTH - PAD_LEFT - PAD_RIGHT;

  const prices = validBars.flatMap((b) => [b.high, b.low]);
  if (volatility.vwap24hUsd > 0) prices.push(volatility.vwap24hUsd);

  const rawMin = prices.length > 0 ? Math.min(...prices) : 0;
  const rawMax = prices.length > 0 ? Math.max(...prices) : 1;
  const rawSpan = rawMax - rawMin;
  const padPrice = rawSpan > 0 ? rawSpan * 0.1 : Math.max(rawMax * 0.02, 0.0001);
  const minPrice = Math.max(0, rawMin - padPrice);
  const maxPrice = rawMax + padPrice;
  const priceSpan = Math.max(maxPrice - minPrice, 1e-12);

  const maxVol = Math.max(
    1,
    ...validBars.map((b) => (Number.isFinite(b.volume) ? b.volume : 0)),
  );

  const priceToY = (price: number): number =>
    PAD_TOP + ((maxPrice - price) / priceSpan) * PRICE_HEIGHT;

  const slotStep = validBars.length > 0 ? plotWidth / validBars.length : plotWidth;
  const candleWidth = Math.max(5, Math.min(18, slotStep * 0.58));

  const gridTicks = [0, 0.25, 0.5, 0.75, 1].map((t) => {
    const val = maxPrice - t * priceSpan;
    const y = PAD_TOP + t * PRICE_HEIGHT;
    return { val, y };
  });

  const vwapY =
    volatility.vwap24hUsd > 0 ? priceToY(volatility.vwap24hUsd) : null;

  const activeBar =
    hoverIdx !== null && validBars[hoverIdx]
      ? validBars[hoverIdx]
      : validBars[validBars.length - 1] ?? null;

  return (
    <section className="card" aria-label="24h OHLCV Candlestick and VWAP Chart">
      <div className="card-header">
        <div>
          <h2 className="card-title">{symbol} 24h hourly liquidity &amp; VWAP</h2>
          <p className="card-subtitle">
            {ohlcvSource === 'live'
              ? 'Top-pool 1h candlesticks with 24h volume-weighted benchmark'
              : 'Hourly candles temporarily rate-limited, displaying reference band'}
          </p>
        </div>
        <a
          className="cg-attribution"
          href="https://www.coingecko.com/en/api"
          target="_blank"
          rel="noopener noreferrer"
        >
          <img src="./coingecko-mark.svg" alt="" width={16} height={16} />
          <span>Data provided by CoinGecko</span>
        </a>
      </div>

      <div className="chart-legend-row">
        <div className="legend-items">
          <span className="legend-item">
            <span
              className="legend-swatch"
              style={{ backgroundColor: '#0B6E5B' }}
            />
            <span>Up candle</span>
          </span>
          <span className="legend-item">
            <span
              className="legend-swatch"
              style={{ backgroundColor: '#B84220' }}
            />
            <span>Down candle</span>
          </span>
          <span className="legend-item">
            <span className="legend-line-dashed" />
            <span>
              24h VWAP{' '}
              <span className="mono-num">
                {formatPriceUsd(volatility.vwap24hUsd)}
              </span>
            </span>
          </span>
        </div>
        <div className="mono-num">
          Parkinson vol {formatPct(volatility.parkinsonVolAnnualizedPct)} · Spot vs VWAP{' '}
          {formatBps(volatility.spotVsVwapBps, true)}
        </div>
      </div>

      {activeBar && (
        <div
          className="chart-legend-row mono-num"
          style={{ marginBottom: 8, fontSize: 12 }}
        >
          <span>
            {formatHourLabel(activeBar.timestamp)} UTC · O{' '}
            {formatPriceUsd(activeBar.open)} · H {formatPriceUsd(activeBar.high)} · L{' '}
            {formatPriceUsd(activeBar.low)} · C {formatPriceUsd(activeBar.close)}
          </span>
          <span>Vol {formatUsdCompact(activeBar.volume)}</span>
        </div>
      )}

      <div className="chart-frame">
        <svg
          viewBox={`0 0 ${CHART_WIDTH} ${CHART_HEIGHT}`}
          style={{ width: '100%', height: 'auto', display: 'block' }}
          role="img"
          aria-label={`${symbol} 24 hour candlestick and volume chart`}
        >
          {/* Horizontal Price Grid */}
          {gridTicks.map((tick, i) => (
            <g key={i}>
              <line
                x1={PAD_LEFT}
                x2={CHART_WIDTH - PAD_RIGHT}
                y1={tick.y}
                y2={tick.y}
                stroke="#D8D1C2"
                strokeWidth="1"
              />
              <text
                x={CHART_WIDTH - PAD_RIGHT + 6}
                y={tick.y + 4}
                fill="#667586"
                fontSize="11"
                fontFamily="JetBrains Mono, monospace"
              >
                {formatPriceUsd(tick.val)}
              </text>
            </g>
          ))}

          {/* Volume Divider */}
          <line
            x1={PAD_LEFT}
            x2={CHART_WIDTH - PAD_RIGHT}
            y1={VOLUME_TOP - 8}
            y2={VOLUME_TOP - 8}
            stroke="#D8D1C2"
            strokeWidth="1"
          />

          {/* Candles + Volume Bars */}
          {validBars.map((bar, idx) => {
            const cx = PAD_LEFT + slotStep * (idx + 0.5);
            const isUp = bar.close >= bar.open;
            const color = isUp ? '#0B6E5B' : '#B84220';
            const highY = priceToY(bar.high);
            const lowY = priceToY(bar.low);
            const openY = priceToY(bar.open);
            const closeY = priceToY(bar.close);
            const bodyTop = Math.min(openY, closeY);
            const bodyHeight = Math.max(2, Math.abs(closeY - openY));

            const volBarHeight = Math.max(
              1,
              (Math.max(0, bar.volume) / maxVol) * VOLUME_HEIGHT,
            );
            const volY = VOLUME_TOP + VOLUME_HEIGHT - volBarHeight;

            const isHovered = hoverIdx === idx;

            return (
              <g
                key={bar.timestamp}
                onMouseEnter={() => setHoverIdx(idx)}
                onMouseLeave={() => setHoverIdx(null)}
                style={{ cursor: 'crosshair' }}
              >
                {isHovered && (
                  <rect
                    x={cx - slotStep / 2}
                    y={PAD_TOP}
                    width={slotStep}
                    height={VOLUME_TOP + VOLUME_HEIGHT - PAD_TOP}
                    fill="#0D2238"
                    fillOpacity="0.06"
                  />
                )}
                <line
                  x1={cx}
                  x2={cx}
                  y1={highY}
                  y2={lowY}
                  stroke={color}
                  strokeWidth="1.5"
                />
                <rect
                  x={cx - candleWidth / 2}
                  y={bodyTop}
                  width={candleWidth}
                  height={bodyHeight}
                  fill={color}
                  rx="1"
                />
                <rect
                  x={cx - candleWidth / 2}
                  y={volY}
                  width={candleWidth}
                  height={volBarHeight}
                  fill={color}
                  fillOpacity="0.35"
                  rx="1"
                />
                {idx % 4 === 0 && (
                  <text
                    x={cx}
                    y={CHART_HEIGHT - 8}
                    textAnchor="middle"
                    fill="#667586"
                    fontSize="11"
                    fontFamily="JetBrains Mono, monospace"
                  >
                    {formatHourLabel(bar.timestamp)}
                  </text>
                )}
              </g>
            );
          })}

          {/* 24h VWAP Benchmark Line */}
          {vwapY !== null && (
            <g>
              <line
                x1={PAD_LEFT}
                x2={CHART_WIDTH - PAD_RIGHT}
                y1={vwapY}
                y2={vwapY}
                stroke="#9A6B16"
                strokeWidth="1.6"
                strokeDasharray="5 4"
              />
              <rect
                x={CHART_WIDTH - PAD_RIGHT + 4}
                y={vwapY - 9}
                width={74}
                height={18}
                rx="3"
                fill="#FBF3DF"
                stroke="#DEC99A"
              />
              <text
                x={CHART_WIDTH - PAD_RIGHT + 8}
                y={vwapY + 4}
                fill="#9A6B16"
                fontSize="10"
                fontFamily="JetBrains Mono, monospace"
              >
                VWAP
              </text>
            </g>
          )}
        </svg>
      </div>
    </section>
  );
}
