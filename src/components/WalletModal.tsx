import { useState } from 'react';
import { Wallet, X } from 'lucide-react';
import { SOLANA_MINT_REGEX } from '../quant/inputParser';
import { fetchWalletSolBalance } from '../services/solanaRpc';
import type { WalletSession } from '../types/market';

interface WalletModalProps {
  isOpen: boolean;
  session: WalletSession;
  onClose: () => void;
  onConnect: (session: WalletSession) => void;
  onDisconnect: () => void;
}

interface SolanaInjectedProvider {
  isPhantom?: boolean;
  isSolflare?: boolean;
  publicKey?: { toString(): string };
  connect: () => Promise<{ publicKey?: { toString(): string } }>;
}

declare global {
  interface Window {
    phantom?: { solana?: SolanaInjectedProvider };
    solflare?: SolanaInjectedProvider;
    solana?: SolanaInjectedProvider;
  }
}

export function WalletModal({
  isOpen,
  session,
  onClose,
  onConnect,
  onDisconnect,
}: WalletModalProps) {
  const [manualAddress, setManualAddress] = useState('');
  const [statusError, setStatusError] = useState<string | null>(null);
  const [connecting, setConnecting] = useState(false);

  if (!isOpen) return null;

  const connectProvider = async (providerName: 'Phantom' | 'Solflare') => {
    setStatusError(null);
    setConnecting(true);
    try {
      const injected =
        providerName === 'Phantom'
          ? window.phantom?.solana ?? (window.solana?.isPhantom ? window.solana : undefined)
          : window.solflare ?? (window.solana?.isSolflare ? window.solana : undefined);

      if (!injected) {
        setStatusError(
          `${providerName} extension was not detected in this browser. Paste a Solana address below for read-only inspection.`,
        );
        return;
      }

      const res = await injected.connect();
      const address = res.publicKey?.toString() ?? injected.publicKey?.toString();
      if (!address) {
        setStatusError(`Unable to read public key from ${providerName}.`);
        return;
      }

      const solBalance = await fetchWalletSolBalance(address);
      onConnect({
        connected: true,
        provider: providerName,
        address,
        solBalance,
      });
      onClose();
    } catch (err) {
      setStatusError(
        err instanceof Error ? err.message : `${providerName} connection declined`,
      );
    } finally {
      setConnecting(false);
    }
  };

  const inspectReadOnlyAddress = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = manualAddress.trim();
    if (!SOLANA_MINT_REGEX.test(trimmed)) {
      setStatusError('Enter a valid base58 Solana wallet public key');
      return;
    }

    setStatusError(null);
    setConnecting(true);
    try {
      const solBalance = await fetchWalletSolBalance(trimmed);
      onConnect({
        connected: true,
        provider: null,
        address: trimmed,
        solBalance,
      });
      onClose();
    } finally {
      setConnecting(false);
    }
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="wallet-modal-title"
      onClick={onClose}
    >
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2 id="wallet-modal-title" className="modal-title">
            Read-only Solana wallet
          </h2>
          <button
            type="button"
            className="btn btn-sm"
            onClick={onClose}
            aria-label="Close wallet dialog"
          >
            <X size={16} strokeWidth={1.5} />
          </button>
        </div>

        <p style={{ margin: '0 0 14px', color: '#3E5063', fontSize: 13 }}>
          Zero signatures requested. Connects strictly to inspect your SOL gas balance
          against execution ticket notional.
        </p>

        {session.connected && session.address && (
          <div className="lvar-box" style={{ marginBottom: 14 }}>
            <div style={{ fontSize: 12, color: '#667586', marginBottom: 4 }}>
              Connected {session.provider ?? 'Read-only key'}
            </div>
            <div className="mono-num" style={{ fontSize: 12, wordBreak: 'break-all' }}>
              {session.address}
            </div>
            <div className="mono-num" style={{ fontSize: 14, fontWeight: 600, marginTop: 6 }}>
              {session.solBalance !== null
                ? `${session.solBalance.toFixed(4)} SOL`
                : 'Balance unavailable'}
            </div>
            <div style={{ marginTop: 10 }}>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => {
                  onDisconnect();
                  onClose();
                }}
              >
                Disconnect
              </button>
            </div>
          </div>
        )}

        <div className="wallet-option-list">
          <button
            type="button"
            className="btn"
            disabled={connecting}
            onClick={() => connectProvider('Phantom')}
          >
            <Wallet size={16} strokeWidth={1.5} />
            <span>Connect Phantom (read-only)</span>
          </button>
          <button
            type="button"
            className="btn"
            disabled={connecting}
            onClick={() => connectProvider('Solflare')}
          >
            <Wallet size={16} strokeWidth={1.5} />
            <span>Connect Solflare (read-only)</span>
          </button>
        </div>

        <form onSubmit={inspectReadOnlyAddress}>
          <label
            htmlFor="readonly-pubkey"
            style={{ display: 'block', fontSize: 12, color: '#3E5063', marginBottom: 6 }}
          >
            Or inspect any Solana address (read-only)
          </label>
          <div className="order-input-row">
            <input
              id="readonly-pubkey"
              type="text"
              className="search-input"
              style={{ paddingLeft: 12 }}
              value={manualAddress}
              onChange={(e) => setManualAddress(e.target.value)}
              placeholder="Paste base58 public key"
            />
            <button type="submit" className="btn btn-primary" disabled={connecting}>
              Inspect
            </button>
          </div>
        </form>

        {statusError && <p className="inline-error">{statusError}</p>}
      </div>
    </div>
  );
}
