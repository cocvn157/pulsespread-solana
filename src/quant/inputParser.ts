export interface TokenPreset {
  symbol: string;
  name: string;
  mint: string;
  note: string;
}

export const SOLANA_MINT_REGEX = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const BASE58_CAPTURE_REGEX = /([1-9A-HJ-NP-Za-km-z]{32,44})/g;

export const WRAPPED_SOL_MINT = 'So11111111111111111111111111111111111111112';
export const USDC_MINT = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';

export const TOKEN_PRESETS: Record<string, TokenPreset> = {
  JUP: {
    symbol: 'JUP',
    name: 'Jupiter',
    mint: 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN',
    note: 'Core aggregator token',
  },
  BONK: {
    symbol: 'BONK',
    name: 'Bonk',
    mint: 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263',
    note: 'High-turnover community pair',
  },
  PYUSD: {
    symbol: 'PYUSD',
    name: 'PayPal USD',
    mint: '2b1kV6DkPAnxd5ixfnxCpjxmKwqjjaYmCZfHsFu24GXo',
    note: 'Token-2022 stablecoin',
  },
  WIF: {
    symbol: 'WIF',
    name: 'dogwifhat',
    mint: 'EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm',
    note: 'Multi-venue spot pair',
  },
  RAY: {
    symbol: 'RAY',
    name: 'Raydium',
    mint: '4k3Dyjzvzp8eMZWUXbBCjEvwSkkk59S5iCNLY3QrkX6R',
    note: 'AMM governance liquidity',
  },
  SOL: {
    symbol: 'SOL',
    name: 'Wrapped SOL',
    mint: WRAPPED_SOL_MINT,
    note: 'Native wrapped gas asset',
  },
};

export interface ParsedTokenInput {
  ok: true;
  mint: string;
  source:
    | 'mint'
    | 'symbol'
    | 'jupiter'
    | 'birdeye'
    | 'dexscreener'
    | 'pumpfun'
    | 'solscan'
    | 'geckoterminal';
  symbolHint?: string;
}

export interface ParsedTokenError {
  ok: false;
  error: string;
}

export type ParseTokenResult = ParsedTokenInput | ParsedTokenError;

function pickBestMintCandidate(candidates: string[]): string | null {
  if (candidates.length === 0) return null;
  const nonQuote = candidates.find(
    (c) => c !== WRAPPED_SOL_MINT && c !== USDC_MINT,
  );
  return nonQuote ?? candidates[0];
}

function extractCandidates(raw: string): string[] {
  const matches = raw.match(BASE58_CAPTURE_REGEX) ?? [];
  return matches.filter((m) => SOLANA_MINT_REGEX.test(m));
}

export function parseTokenInput(rawInput: string): ParseTokenResult {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    return { ok: false, error: 'Enter a Solana mint address, symbol, or DEX link' };
  }

  const upper = trimmed.toUpperCase();
  if (upper in TOKEN_PRESETS) {
    const preset = TOKEN_PRESETS[upper];
    return {
      ok: true,
      mint: preset.mint,
      source: 'symbol',
      symbolHint: preset.symbol,
    };
  }

  if (SOLANA_MINT_REGEX.test(trimmed)) {
    return { ok: true, mint: trimmed, source: 'mint' };
  }

  const maybeUrl =
    trimmed.startsWith('http://') || trimmed.startsWith('https://')
      ? trimmed
      : trimmed.includes('.') && trimmed.includes('/')
        ? `https://${trimmed}`
        : null;

  if (maybeUrl) {
    try {
      const url = new URL(maybeUrl);
      const host = url.hostname.toLowerCase();
      const fullTarget = `${url.pathname}${url.search}`;

      let source: ParsedTokenInput['source'] | null = null;
      if (host.includes('jup.ag')) source = 'jupiter';
      else if (host.includes('birdeye.so')) source = 'birdeye';
      else if (host.includes('dexscreener.com')) source = 'dexscreener';
      else if (host.includes('pump.fun')) source = 'pumpfun';
      else if (host.includes('solscan.io')) source = 'solscan';
      else if (host.includes('geckoterminal.com')) source = 'geckoterminal';

      if (source) {
        // Handle Jupiter swap pair like /swap/SOL-JUP or ?inputMint=...&outputMint=...
        const queryInput = url.searchParams.get('inputMint');
        const queryOutput = url.searchParams.get('outputMint');
        const queryCandidates = [queryOutput, queryInput].filter(
          (x): x is string => Boolean(x && SOLANA_MINT_REGEX.test(x)),
        );
        if (queryCandidates.length > 0) {
          const picked = pickBestMintCandidate(queryCandidates);
          if (picked) return { ok: true, mint: picked, source };
        }

        const pathCandidates = extractCandidates(fullTarget);
        const picked = pickBestMintCandidate(pathCandidates);
        if (picked) {
          return { ok: true, mint: picked, source };
        }

        // Check Jupiter symbol pair like /swap/USDC-JUP or /swap/SOL-BONK
        if (source === 'jupiter') {
          const segments = url.pathname.split('/').filter(Boolean);
          const swapPair = segments[segments.length - 1] ?? '';
          const parts = swapPair.split('-').map((p) => p.trim().toUpperCase());
          const presetSymbol = parts.find(
            (p) => p in TOKEN_PRESETS && p !== 'SOL',
          ) ?? parts.find((p) => p in TOKEN_PRESETS);
          if (presetSymbol) {
            return {
              ok: true,
              mint: TOKEN_PRESETS[presetSymbol].mint,
              source: 'jupiter',
              symbolHint: presetSymbol,
            };
          }
        }
      }
    } catch {
      // Fall through to generic validation error
    }
  }

  return {
    ok: false,
    error: 'Unrecognized input. Use a base58 Solana mint, JUP/BONK/PYUSD/WIF/RAY/SOL, or a DEX URL',
  };
}
