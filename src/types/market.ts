export type TradeSide = 'BUY' | 'SELL';

export type TokenStandard = 'SPL Token' | 'Token-2022' | 'Wrapped SOL';

export interface DexPool {
  address: string;
  name: string;
  dexId: string;
  dexLabel: string;
  basePriceUsd: number;
  reserveUsd: number;
  volume24hUsd: number;
  buys24h: number;
  sells24h: number;
  poolCreatedAt: string | null;
  priceChange24hPct: number | null;
  quoteSymbol: string;
  lpFeeBps: number;
}

export interface OhlcvBar {
  timestamp: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface SolanaTokenMeta {
  mint: string;
  symbol: string;
  name: string;
  decimals: number;
  supplyUi: number | null;
  tokenStandard: TokenStandard;
  transferFeeBps: number;
  isNativeSol: boolean;
}

export interface TrendingPoolItem {
  poolAddress: string;
  mint: string;
  symbol: string;
  name: string;
  dexLabel: string;
  priceUsd: number;
  priceChange24hPct: number;
  volume24hUsd: number;
  reserveUsd: number;
}

export interface CoinGeckoSpotRef {
  usd: number | null;
  usd24hChangePct: number | null;
}

export interface MarketSnapshot {
  mint: string;
  symbol: string;
  name: string;
  pools: DexPool[];
  ohlcv: OhlcvBar[];
  ohlcvSource: 'live' | 'fallback';
  spotRef: CoinGeckoSpotRef;
  solanaMeta: SolanaTokenMeta;
  solanaSlot: number | null;
  fetchedAtIso: string;
}

export interface WalletSession {
  connected: boolean;
  provider: 'Phantom' | 'Solflare' | null;
  address: string | null;
  solBalance: number | null;
}
