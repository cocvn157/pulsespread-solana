import { useCallback, useEffect, useMemo, useState } from 'react';
import { Check, Copy, RefreshCw, Search, TrendingUp, Wallet } from 'lucide-react';
import { CandlestickVwapChart } from './components/CandlestickVwapChart';
import { ExecutionPlanner } from './components/ExecutionPlanner';
import { VenueDislocationTable } from './components/VenueDislocationTable';
import { WalletModal } from './components/WalletModal';
import { parseTokenInput, TOKEN_PRESETS } from './quant/inputParser';
import { solveOptimalSplit } from './quant/splitRouter';
import { computeVenueSpread } from './quant/venueSpread';
import { computeVolatilityMetrics } from './quant/volatility';
import {
  fetchCoinGeckoSpotPrice,
  fetchPoolOhlcv24h,
  fetchTokenPools,
  fetchTrendingSolanaPools,
} from './services/coingecko';
import { fetchSolanaSlot, fetchSolanaTokenMeta } from './services/solanaRpc';
import type {
  MarketSnapshot,
  TradeSide,
  TrendingPoolItem,
  WalletSession,
} from './types/market';
import {
  formatBps,
  formatPct,
  formatPriceUsd,
  formatUsdCompact,
  formatUsdExact,
  shortenAddress,
} from './utils/format';

const QUICK_MARKETS = ['JUP', 'BONK', 'PYUSD', 'WIF', 'RAY', 'SOL'] as const;

export default function App() {
  const [activeMint, setActiveMint] = useState<string>(TOKEN_PRESETS.JUP.mint);
  const [searchText, setSearchText] = useState<string>('');
  const [searchError, setSearchError] = useState<string | null>(null);

  const [snapshot, setSnapshot] = useState<MarketSnapshot | null>(null);
  const [trending, setTrending] = useState<TrendingPoolItem[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [side, setSide] = useState<TradeSide>('BUY');
  const [orderUsd, setOrderUsd] = useState<number>(25000);

  const [copiedMint, setCopiedMint] = useState<boolean>(false);
  const [walletOpen, setWalletOpen] = useState<boolean>(false);
  const [wallet, setWallet] = useState<WalletSession>({
    connected: false,
    provider: null,
    address: null,
    solBalance: null,
  });

  const loadMarket = useCallback(async (mint: string) => {
    setLoading(true);
    setLoadError(null);

    try {
      const [poolsRes, spotRef, solanaSlot] = await Promise.all([
        fetchTokenPools(mint),
        fetchCoinGeckoSpotPrice(mint),
        fetchSolanaSlot(),
      ]);

      const [solanaMeta, ohlcvRes] = await Promise.all([
        fetchSolanaTokenMeta(mint, poolsRes.symbol, poolsRes.name),
        fetchPoolOhlcv24h(
          poolsRes.pools[0]?.address ?? '',
          spotRef.usd ?? poolsRes.gtPriceUsd,
        ),
      ]);

      setSnapshot({
        mint,
        symbol: poolsRes.symbol,
        name: poolsRes.name,
        pools: poolsRes.pools,
        ohlcv: ohlcvRes.bars,
        ohlcvSource: ohlcvRes.source,
        spotRef,
        solanaMeta,
        solanaSlot,
        fetchedAtIso: new Date().toISOString(),
      });
    } catch (err) {
      setLoadError(
        err instanceof Error
          ? `Unable to load Solana market data (${err.message})`
          : 'Unable to load Solana market data',
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadMarket(activeMint);
  }, [activeMint, loadMarket]);

  useEffect(() => {
    let cancelled = false;
    void fetchTrendingSolanaPools()
      .then((items) => {
        if (!cancelled) {
          setTrending(items);
        }
      })
      .catch(() => {
        // Keep tape quiet if trending endpoint temporarily rate-limits
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = parseTokenInput(searchText);
    if (!parsed.ok) {
      setSearchError(parsed.error);
      return;
    }
    setSearchError(null);
    setActiveMint(parsed.mint);
  };

  const handleCopyMint = async () => {
    if (!snapshot) return;
    try {
      await navigator.clipboard.writeText(snapshot.mint);
      setCopiedMint(true);
      setTimeout(() => setCopiedMint(false), 1800);
    } catch {
      // Clipboard unavailable
    }
  };

  const transferFeeBps = snapshot?.solanaMeta.transferFeeBps ?? 0;

  const spreadSummary = useMemo(
    () => computeVenueSpread(snapshot?.pools ?? [], transferFeeBps, 25),
    [snapshot?.pools, transferFeeBps],
  );

  const referenceSpotUsd = useMemo(() => {
    if (snapshot?.spotRef.usd && snapshot.spotRef.usd > 0) {
      return snapshot.spotRef.usd;
    }
    if (spreadSummary.vwapPriceUsd > 0) {
      return spreadSummary.vwapPriceUsd;
    }
    return snapshot?.pools[0]?.basePriceUsd ?? 0;
  }, [snapshot?.spotRef.usd, snapshot?.pools, spreadSummary.vwapPriceUsd]);

  // First compute preliminary volatility to feed sigma1h into TWAP timing risk
  const prelimVol = useMemo(
    () =>
      computeVolatilityMetrics(
        snapshot?.ohlcv ?? [],
        referenceSpotUsd,
        orderUsd,
        0,
        25 + transferFeeBps,
      ),
    [snapshot?.ohlcv, referenceSpotUsd, orderUsd, transferFeeBps],
  );

  const splitPlan = useMemo(
    () =>
      solveOptimalSplit(
        snapshot?.pools ?? [],
        orderUsd,
        side,
        25,
        transferFeeBps,
        prelimVol.sigma1h > 0 ? prelimVol.sigma1h : 0.012,
      ),
    [snapshot?.pools, orderUsd, side, transferFeeBps, prelimVol.sigma1h],
  );

  const volatility = useMemo(
    () =>
      computeVolatilityMetrics(
        snapshot?.ohlcv ?? [],
        referenceSpotUsd,
        orderUsd,
        splitPlan.optimalSplitImpactBps,
        splitPlan.feeDragBps,
      ),
    [
      snapshot?.ohlcv,
      referenceSpotUsd,
      orderUsd,
      splitPlan.optimalSplitImpactBps,
      splitPlan.feeDragBps,
    ],
  );

  const spot24hChange =
    snapshot?.spotRef.usd24hChangePct ??
    snapshot?.pools[0]?.priceChange24hPct ??
    null;

  const tapeMarkets = trending.slice(0, 6);

  return (
    <div className="app-shell">
      {/* Masthead */}
      <header className="masthead">
        <div className="masthead-top">
          <div className="brand-lockup">
            <div className="brand-emblem" aria-hidden="true">
              <span className="brand-rule-top" />
              <span className="brand-rule-sub" />
              <span className="brand-bars">
                <span className="brand-bar-a" />
                <span className="brand-bar-b" />
                <span className="brand-bar-c" />
              </span>
            </div>
            <div>
              <h1 className="brand-title">PulseSpread</h1>
              <p className="brand-subtitle">
                Solana cross-DEX liquidity spread &amp; execution planner
              </p>
            </div>
          </div>

          <div className="masthead-actions">
            <div className="slot-pill mono-num" title="Solana Mainnet Slot via publicnode">
              <span className="slot-dot" />
              <span>
                {snapshot?.solanaSlot
                  ? `Slot ${snapshot.solanaSlot.toLocaleString('en-US')}`
                  : 'Solana mainnet'}
              </span>
            </div>

            <button
              type="button"
              className="btn btn-sm"
              onClick={() => void loadMarket(activeMint)}
              disabled={loading}
            >
              <RefreshCw size={16} strokeWidth={1.5} />
              <span>{loading ? 'Syncing' : 'Refresh'}</span>
            </button>

            <button
              type="button"
              className={`btn btn-sm ${wallet.connected ? 'btn-active' : ''}`}
              onClick={() => setWalletOpen(true)}
            >
              <Wallet size={16} strokeWidth={1.5} />
              <span>
                {wallet.connected && wallet.address
                  ? `${shortenAddress(wallet.address)}${wallet.solBalance !== null ? ` · ${wallet.solBalance.toFixed(2)} SOL` : ''}`
                  : 'Read-only wallet'}
              </span>
            </button>
          </div>
        </div>

        <div className="masthead-controls">
          <form className="search-form" onSubmit={handleSearchSubmit}>
            <div className="search-input-wrap">
              <Search size={16} strokeWidth={1.5} className="search-icon" />
              <input
                type="text"
                className="search-input"
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
                placeholder="Search mint, symbol, or Jupiter / Birdeye / DexScreener URL"
                aria-label="Search Solana token mint, symbol, or DEX URL"
              />
            </div>
            <button type="submit" className="btn btn-primary">
              Analyze
            </button>
          </form>

          <div className="preset-tabs" role="group" aria-label="Quick market presets">
            {QUICK_MARKETS.map((sym) => {
              const preset = TOKEN_PRESETS[sym];
              const isActive = activeMint === preset.mint;
              return (
                <button
                  key={sym}
                  type="button"
                  className={`btn btn-sm ${isActive ? 'btn-active' : ''}`}
                  onClick={() => {
                    setSearchError(null);
                    setActiveMint(preset.mint);
                  }}
                >
                  {sym}
                </button>
              );
            })}
          </div>
        </div>

        {searchError && <p className="inline-error">{searchError}</p>}
        {loadError && <p className="inline-error">{loadError}</p>}
      </header>

      {/* Live CoinGecko Solana Market Tape */}
      <section className="market-tape-bar" aria-label="Live CoinGecko Solana Market Tape">
        <div className="tape-label-group">
          <TrendingUp size={16} strokeWidth={1.5} />
          <span>Solana active tape</span>
        </div>

        <div className="tape-items">
          {tapeMarkets.length === 0 ? (
            <span style={{ fontSize: 12, color: '#667586' }}>
              Loading trending Solana pools
            </span>
          ) : (
            tapeMarkets.map((item) => {
              const isCurrent = item.mint === activeMint;
              const isUp = item.priceChange24hPct >= 0;
              return (
                <button
                  key={item.poolAddress}
                  type="button"
                  className={`tape-chip ${isCurrent ? 'tape-chip-active' : ''}`}
                  onClick={() => {
                    setSearchError(null);
                    setActiveMint(item.mint);
                  }}
                  title={`${item.name} on ${item.dexLabel}`}
                >
                  <strong>{item.symbol}</strong>
                  <span className="tape-price mono-num">
                    {formatPriceUsd(item.priceUsd)}
                  </span>
                  <span
                    className={`mono-num ${isUp ? 'tape-delta-pos' : 'tape-delta-neg'}`}
                  >
                    {formatPct(item.priceChange24hPct, true)}
                  </span>
                </button>
              );
            })
          )}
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
      </section>

      {/* Active Token Banner */}
      <div className="token-banner">
        <div className="token-heading">
          <h2 className="token-name">
            {snapshot ? `${snapshot.name} (${snapshot.symbol})` : 'Loading Solana market'}
          </h2>
          {snapshot && (
            <button
              type="button"
              className="btn btn-sm mono-num"
              onClick={handleCopyMint}
              title="Copy Solana mint address"
            >
              <span>{shortenAddress(snapshot.mint, 6, 6)}</span>
              {copiedMint ? (
                <Check size={14} strokeWidth={1.5} />
              ) : (
                <Copy size={14} strokeWidth={1.5} />
              )}
            </button>
          )}
        </div>

        {snapshot && (
          <div className="token-meta-row">
            <span className="meta-tag">{snapshot.solanaMeta.tokenStandard}</span>
            <span className="meta-tag mono-num">
              Decimals {snapshot.solanaMeta.decimals}
            </span>
            {snapshot.solanaMeta.supplyUi !== null && (
              <span className="meta-tag mono-num">
                Supply {formatUsdCompact(snapshot.solanaMeta.supplyUi).replace('$', '')}
              </span>
            )}
            <span
              className={`meta-tag mono-num ${transferFeeBps > 0 ? 'meta-tag-warn' : ''}`}
            >
              Transfer fee {transferFeeBps} bps
            </span>
          </div>
        )}
      </div>

      {/* Headline 4-KPI Quant Strip */}
      <section className="kpi-grid" aria-label="Key Market and Execution Metrics">
        <div className="kpi-card">
          <div className="kpi-label">Reference spot price</div>
          <div className="kpi-value mono-num">
            {formatPriceUsd(referenceSpotUsd)}
          </div>
          <div className="kpi-sub mono-num">
            {spot24hChange !== null
              ? `${formatPct(spot24hChange, true)} vs 24h prior`
              : `DEX VWAP ${formatPriceUsd(spreadSummary.vwapPriceUsd)}`}
          </div>
        </div>

        <div className="kpi-card">
          <div className="kpi-label">Gross cross-DEX spread</div>
          <div className="kpi-value mono-num">
            {formatBps(spreadSummary.grossSpreadBps)}
          </div>
          <div className="kpi-sub mono-num">
            Net arb {formatBps(spreadSummary.netArbSpreadBps, true)} after fees
          </div>
        </div>

        <div className="kpi-card">
          <div className="kpi-label">24h realized volatility</div>
          <div className="kpi-value mono-num">
            {formatPct(volatility.realizedVolAnnualizedPct)}
          </div>
          <div className="kpi-sub mono-num">
            Parkinson {formatPct(volatility.parkinsonVolAnnualizedPct)} annualized
          </div>
        </div>

        <div className="kpi-card">
          <div className="kpi-label">Optimal split savings</div>
          <div className="kpi-value kpi-value-buy mono-num">
            {formatBps(splitPlan.bpsSavedVsTopPool)}
          </div>
          <div className="kpi-sub mono-num">
            {formatUsdExact(splitPlan.usdSavedVsTopPool)} saved on{' '}
            {formatUsdCompact(orderUsd)} order
          </div>
        </div>
      </section>

      {/* Main 58% / 42% Quant Desk Workspace */}
      <main className="workspace-grid">
        <div className="panel-stack">
          <CandlestickVwapChart
            symbol={snapshot?.symbol ?? 'SOL'}
            bars={snapshot?.ohlcv ?? []}
            ohlcvSource={snapshot?.ohlcvSource ?? 'live'}
            volatility={volatility}
          />
          <VenueDislocationTable
            symbol={snapshot?.symbol ?? 'SOL'}
            spread={spreadSummary}
            transferFeeBps={transferFeeBps}
          />
        </div>

        <ExecutionPlanner
          symbol={snapshot?.symbol ?? 'SOL'}
          mint={snapshot?.mint ?? activeMint}
          side={side}
          orderUsd={orderUsd}
          onSideChange={setSide}
          onOrderUsdChange={setOrderUsd}
          plan={splitPlan}
          volatility={volatility}
        />
      </main>

      {/* Footer */}
      <footer className="app-footer">
        <div className="footer-left">
          <a
            className="cg-attribution"
            href="https://www.coingecko.com/en/api"
            target="_blank"
            rel="noopener noreferrer"
          >
            <img src="./coingecko-mark.svg" alt="" width={16} height={16} />
            <span>Data provided by CoinGecko</span>
          </a>
          <span>·</span>
          <span>PulseSpread Independent Execution Model</span>
        </div>
        <div className="mono-num">
          Solana RPC: solana-rpc.publicnode.com · Zero wallet signatures
        </div>
      </footer>

      <WalletModal
        isOpen={walletOpen}
        session={wallet}
        onClose={() => setWalletOpen(false)}
        onConnect={setWallet}
        onDisconnect={() =>
          setWallet({
            connected: false,
            provider: null,
            address: null,
            solBalance: null,
          })
        }
      />
    </div>
  );
}
