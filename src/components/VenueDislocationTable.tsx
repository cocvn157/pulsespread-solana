import type { VenueSpreadSummary } from '../quant/venueSpread';
import {
  formatBps,
  formatPct,
  formatPriceUsd,
  formatUsdCompact,
  shortenAddress,
} from '../utils/format';

interface VenueDislocationTableProps {
  symbol: string;
  spread: VenueSpreadSummary;
  transferFeeBps: number;
}

export function VenueDislocationTable({
  symbol,
  spread,
  transferFeeBps,
}: VenueDislocationTableProps) {
  return (
    <section className="card" aria-label="Cross-DEX Venue Dislocation Matrix">
      <div className="card-header">
        <div>
          <h2 className="card-title">{symbol} cross-DEX venue dislocation</h2>
          <p className="card-subtitle">
            Liquidity-weighted VWAP {formatPriceUsd(spread.vwapPriceUsd)} across{' '}
            {spread.venues.length} active Solana pools
          </p>
        </div>
        <div className="meta-tag mono-num">
          Net arb{' '}
          <span
            style={{
              color: spread.hasPositiveArb ? '#0B6E5B' : '#3E5063',
              fontWeight: 600,
            }}
          >
            {formatBps(spread.netArbSpreadBps, true)}
          </span>
          <span>
            (after {spread.roundTripCostBps.toFixed(0)} bps round-trip fees
            {transferFeeBps > 0 ? ` incl. ${transferFeeBps} bps T22` : ''})
          </span>
        </div>
      </div>

      {spread.venues.length === 0 ? (
        <p style={{ color: '#667586', margin: 0 }}>
          No active Solana liquidity pools returned for this mint.
        </p>
      ) : (
        <div className="table-scroll">
          <table className="venue-table">
            <thead>
              <tr>
                <th>Venue</th>
                <th className="num">Spot price</th>
                <th className="num">vs VWAP</th>
                <th className="num">Reserve</th>
                <th className="num">Share</th>
                <th className="num">24h volume</th>
                <th className="num">Turnover</th>
                <th>Role</th>
              </tr>
            </thead>
            <tbody>
              {spread.venues.map((row) => {
                const { pool } = row;
                const dislocColor =
                  row.dislocationBps < -5
                    ? '#0B6E5B'
                    : row.dislocationBps > 5
                      ? '#B84220'
                      : '#3E5063';

                return (
                  <tr key={pool.address}>
                    <td>
                      <div className="venue-name-cell">
                        <span className="venue-dex">{pool.dexLabel}</span>
                        <span className="venue-pair mono-num">
                          {pool.name} · {shortenAddress(pool.address)}
                        </span>
                      </div>
                    </td>
                    <td className="num mono-num">{formatPriceUsd(pool.basePriceUsd)}</td>
                    <td
                      className="num mono-num"
                      style={{ color: dislocColor, fontWeight: 500 }}
                    >
                      {formatBps(row.dislocationBps, true)}
                    </td>
                    <td className="num mono-num">
                      {formatUsdCompact(pool.reserveUsd)}
                    </td>
                    <td className="num mono-num">{formatPct(row.reserveSharePct)}</td>
                    <td className="num mono-num">
                      {formatUsdCompact(pool.volume24hUsd)}
                    </td>
                    <td className="num mono-num">{row.turnover24h.toFixed(2)}x</td>
                    <td>
                      {row.isCheapestBuy && spread.venues.length > 1 ? (
                        <span className="role-pill role-pill-buy">Cheapest buy</span>
                      ) : row.isBestSell && spread.venues.length > 1 ? (
                        <span className="role-pill role-pill-sell">Best sell</span>
                      ) : (
                        <span className="role-pill role-pill-mid">Aligned</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
