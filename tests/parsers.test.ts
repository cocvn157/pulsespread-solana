import { describe, expect, it } from 'vitest';
import {
  parseTokenInput,
  TOKEN_PRESETS,
  WRAPPED_SOL_MINT,
} from '../src/quant/inputParser';

describe('parseTokenInput', () => {
  it('rejects empty or whitespace-only input', () => {
    expect(parseTokenInput('')).toMatchObject({ ok: false });
    expect(parseTokenInput('   ')).toMatchObject({ ok: false });
  });

  it('resolves symbol shortcuts case-insensitively', () => {
    for (const symbol of ['jup', 'BONK', 'PyUsd', 'wif', 'ray', 'sol']) {
      const res = parseTokenInput(symbol);
      expect(res.ok).toBe(true);
      if (res.ok) {
        expect(res.source).toBe('symbol');
        expect(res.mint).toBe(TOKEN_PRESETS[symbol.toUpperCase()].mint);
      }
    }
  });

  it('accepts raw Solana base58 mint addresses including Wrapped SOL', () => {
    const jup = parseTokenInput(TOKEN_PRESETS.JUP.mint);
    expect(jup).toEqual({
      ok: true,
      mint: TOKEN_PRESETS.JUP.mint,
      source: 'mint',
    });

    const sol = parseTokenInput(WRAPPED_SOL_MINT);
    expect(sol).toEqual({
      ok: true,
      mint: WRAPPED_SOL_MINT,
      source: 'mint',
    });
  });

  it('parses Jupiter swap URLs with mints or symbol pairs', () => {
    const mintPair = parseTokenInput(
      `https://jup.ag/swap/${WRAPPED_SOL_MINT}-${TOKEN_PRESETS.BONK.mint}`,
    );
    expect(mintPair).toEqual({
      ok: true,
      mint: TOKEN_PRESETS.BONK.mint,
      source: 'jupiter',
    });

    const queryPair = parseTokenInput(
      `https://jup.ag/swap?inputMint=${WRAPPED_SOL_MINT}&outputMint=${TOKEN_PRESETS.PYUSD.mint}`,
    );
    expect(queryPair).toEqual({
      ok: true,
      mint: TOKEN_PRESETS.PYUSD.mint,
      source: 'jupiter',
    });

    const symbolPair = parseTokenInput('https://jup.ag/swap/SOL-JUP');
    expect(symbolPair).toEqual({
      ok: true,
      mint: TOKEN_PRESETS.JUP.mint,
      source: 'jupiter',
      symbolHint: 'JUP',
    });
  });

  it('parses Birdeye token URLs', () => {
    const res = parseTokenInput(
      `https://birdeye.so/token/${TOKEN_PRESETS.WIF.mint}?chain=solana`,
    );
    expect(res).toEqual({
      ok: true,
      mint: TOKEN_PRESETS.WIF.mint,
      source: 'birdeye',
    });
  });

  it('parses DexScreener Solana URLs', () => {
    const res = parseTokenInput(
      `https://dexscreener.com/solana/${TOKEN_PRESETS.RAY.mint}`,
    );
    expect(res).toEqual({
      ok: true,
      mint: TOKEN_PRESETS.RAY.mint,
      source: 'dexscreener',
    });
  });

  it('parses Pump.fun coin URLs', () => {
    const pumpMint = '7GCihgDB8fe6KNjn2MYtkzZcRjQy3t9GHdC8uHYmW2hr';
    const res = parseTokenInput(`https://pump.fun/coin/${pumpMint}`);
    expect(res).toEqual({
      ok: true,
      mint: pumpMint,
      source: 'pumpfun',
    });
  });

  it('parses Solscan token URLs', () => {
    const res = parseTokenInput(
      `https://solscan.io/token/${TOKEN_PRESETS.JUP.mint}`,
    );
    expect(res).toEqual({
      ok: true,
      mint: TOKEN_PRESETS.JUP.mint,
      source: 'solscan',
    });
  });

  it('parses GeckoTerminal Solana URLs', () => {
    const res = parseTokenInput(
      `https://www.geckoterminal.com/solana/tokens/${TOKEN_PRESETS.BONK.mint}`,
    );
    expect(res).toEqual({
      ok: true,
      mint: TOKEN_PRESETS.BONK.mint,
      source: 'geckoterminal',
    });
  });

  it('rejects invalid strings and non-base58 characters', () => {
    expect(parseTokenInput('0x1234567890abcdef')).toMatchObject({ ok: false });
    expect(parseTokenInput('not-a-valid-token')).toMatchObject({ ok: false });
  });
});
