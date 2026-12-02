export function formatPriceUsd(price: number): string {
  if (!Number.isFinite(price) || price <= 0) return '$0.00';
  if (price >= 1000) {
    return `$${price.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }
  if (price >= 1) {
    return `$${price.toLocaleString('en-US', { minimumFractionDigits: 4, maximumFractionDigits: 4 })}`;
  }
  if (price >= 0.01) {
    return `$${price.toFixed(4)}`;
  }
  if (price >= 0.0001) {
    return `$${price.toFixed(6)}`;
  }
  return `$${price.toFixed(8)}`;
}

export function formatUsdCompact(value: number): string {
  if (!Number.isFinite(value)) return '$0';
  const abs = Math.abs(value);
  const sign = value < 0 ? '-' : '';
  if (abs >= 1_000_000_000) return `${sign}$${(abs / 1_000_000_000).toFixed(2)}B`;
  if (abs >= 1_000_000) return `${sign}$${(abs / 1_000_000).toFixed(2)}M`;
  if (abs >= 1_000) return `${sign}$${(abs / 1_000).toFixed(1)}K`;
  return `${sign}$${abs.toFixed(2)}`;
}

export function formatUsdExact(value: number): string {
  if (!Number.isFinite(value)) return '$0.00';
  return `${value < 0 ? '-' : ''}$${Math.abs(value).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function formatBps(bps: number, showSign = false): string {
  if (!Number.isFinite(bps)) return '0.0 bps';
  const formatted = Math.abs(bps) >= 100 ? bps.toFixed(1) : bps.toFixed(2);
  if (showSign && bps > 0) return `+${formatted} bps`;
  return `${formatted} bps`;
}

export function formatPct(pct: number, showSign = false): string {
  if (!Number.isFinite(pct)) return '0.0%';
  const formatted = pct.toFixed(2);
  if (showSign && pct > 0) return `+${formatted}%`;
  return `${formatted}%`;
}

export function shortenAddress(addr: string, head = 4, tail = 4): string {
  if (!addr || addr.length <= head + tail + 3) return addr;
  return `${addr.slice(0, head)}...${addr.slice(-tail)}`;
}

export function formatHourLabel(timestampSec: number): string {
  const d = new Date(timestampSec * 1000);
  const hh = String(d.getUTCHours()).padStart(2, '0');
  return `${hh}:00`;
}
