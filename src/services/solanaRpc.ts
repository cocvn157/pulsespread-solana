import { WRAPPED_SOL_MINT } from '../quant/inputParser';
import type { SolanaTokenMeta, TokenStandard } from '../types/market';

export const DEFAULT_SOLANA_RPC_URL = 'https://solana-rpc.publicnode.com';
const TOKEN_2022_PROGRAM_ID = 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb';

function getRpcUrl(): string {
  const configured =
    typeof import.meta !== 'undefined' &&
    import.meta.env &&
    typeof import.meta.env.VITE_SOLANA_RPC_URL === 'string' &&
    import.meta.env.VITE_SOLANA_RPC_URL.trim()
      ? import.meta.env.VITE_SOLANA_RPC_URL.trim()
      : DEFAULT_SOLANA_RPC_URL;
  return configured;
}

async function rpcCall<T>(method: string, params: unknown[]): Promise<T> {
  const response = await fetch(getRpcUrl(), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method,
      params,
    }),
  });

  if (!response.ok) {
    throw new Error(`Solana RPC HTTP ${response.status}`);
  }

  const payload = (await response.json()) as {
    result?: T;
    error?: { code?: number; message?: string };
  };

  if (payload.error) {
    throw new Error(payload.error.message ?? 'Solana RPC error');
  }

  if (payload.result === undefined) {
    throw new Error('Empty Solana RPC result');
  }

  return payload.result;
}

export async function fetchSolanaSlot(): Promise<number | null> {
  try {
    const slot = await rpcCall<number>('getSlot', [{ commitment: 'confirmed' }]);
    return typeof slot === 'number' && Number.isFinite(slot) ? slot : null;
  } catch {
    return null;
  }
}

export async function fetchWalletSolBalance(address: string): Promise<number | null> {
  try {
    const result = await rpcCall<{ value?: number }>('getBalance', [
      address,
      { commitment: 'confirmed' },
    ]);
    if (typeof result.value === 'number' && Number.isFinite(result.value)) {
      return result.value / 1_000_000_000;
    }
    return null;
  } catch {
    return null;
  }
}

interface ParsedAccountInfoResult {
  value: {
    owner?: string;
    data?: {
      program?: string;
      parsed?: {
        type?: string;
        info?: {
          decimals?: number;
          supply?: string;
          extensions?: Array<{
            extension?: string;
            state?: {
              newerTransferFee?: { transferFeeBasisPoints?: number };
              olderTransferFee?: { transferFeeBasisPoints?: number };
            };
          }>;
        };
      };
    };
  } | null;
}

export async function fetchSolanaTokenMeta(
  mint: string,
  symbolHint = 'TOKEN',
  nameHint = 'Solana Token',
): Promise<SolanaTokenMeta> {
  const isNativeSol = mint === WRAPPED_SOL_MINT;

  try {
    const info = await rpcCall<ParsedAccountInfoResult>('getAccountInfo', [
      mint,
      { encoding: 'jsonParsed', commitment: 'confirmed' },
    ]);

    const val = info.value;
    if (!val || !val.data || !val.data.parsed?.info) {
      return {
        mint,
        symbol: isNativeSol ? 'SOL' : symbolHint,
        name: isNativeSol ? 'Wrapped SOL' : nameHint,
        decimals: isNativeSol ? 9 : 6,
        supplyUi: null,
        tokenStandard: isNativeSol ? 'Wrapped SOL' : 'SPL Token',
        transferFeeBps: 0,
        isNativeSol,
      };
    }

    const parsedInfo = val.data.parsed.info;
    const owner = val.owner ?? '';
    const programName = val.data.program ?? '';
    const isToken2022 =
      owner === TOKEN_2022_PROGRAM_ID || programName === 'spl-token-2022';

    const decimals =
      typeof parsedInfo.decimals === 'number' && Number.isFinite(parsedInfo.decimals)
        ? parsedInfo.decimals
        : isNativeSol
          ? 9
          : 6;

    let supplyUi: number | null = null;
    if (typeof parsedInfo.supply === 'string') {
      const rawSupply = Number(parsedInfo.supply);
      if (Number.isFinite(rawSupply)) {
        supplyUi = rawSupply / 10 ** decimals;
      }
    }

    let transferFeeBps = 0;
    if (Array.isArray(parsedInfo.extensions)) {
      const feeExt = parsedInfo.extensions.find(
        (ext) => ext.extension === 'transferFeeConfig',
      );
      const newerBps = feeExt?.state?.newerTransferFee?.transferFeeBasisPoints;
      const olderBps = feeExt?.state?.olderTransferFee?.transferFeeBasisPoints;
      const picked = typeof newerBps === 'number' ? newerBps : olderBps;
      if (typeof picked === 'number' && Number.isFinite(picked) && picked >= 0) {
        transferFeeBps = picked;
      }
    }

    const tokenStandard: TokenStandard = isNativeSol
      ? 'Wrapped SOL'
      : isToken2022
        ? 'Token-2022'
        : 'SPL Token';

    return {
      mint,
      symbol: isNativeSol ? 'SOL' : symbolHint,
      name: isNativeSol ? 'Wrapped SOL' : nameHint,
      decimals,
      supplyUi,
      tokenStandard,
      transferFeeBps,
      isNativeSol,
    };
  } catch {
    return {
      mint,
      symbol: isNativeSol ? 'SOL' : symbolHint,
      name: isNativeSol ? 'Wrapped SOL' : nameHint,
      decimals: isNativeSol ? 9 : 6,
      supplyUi: null,
      tokenStandard: isNativeSol ? 'Wrapped SOL' : 'SPL Token',
      transferFeeBps: 0,
      isNativeSol,
    };
  }
}
