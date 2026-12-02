# Superteam Earn Submission Kit — `PulseSpread` (Trading & Financial Markets Track)

- **Listing URL:** https://superteam.fun/earn/listing/long-tail-trading-and-financial-markets-with-coingecko-data
- **Deadline:** `2026-12-15 23:59:59 UTC` (`2026-12-16 06:59:59 UTC+7`)
- **Multi-Track Eligibility:** Distinct project & separate quantitative routing domain from `MintCheck` (Consumer Apps) and `SolGuard MCP` (AI Agents), fully compliant with Long Tail multi-track rules.

---

## Quick 60-Second Prep Before Submitting on Superteam Earn

1. **Upload Demo Video (`<= 3 min` link required):**
   - Local HD file ready: `C:\Users\NITRO\.gemini\antigravity\scratch\pulsespread-solana\demo\pulsespread-demo.mp4`
   - Direct CDN backup link: https://cdn.jsdelivr.net/gh/cocvn157/pulsespread-solana@2ce7e89d62d49071e8371b4f2c038c0d7ff6c9b7/pulsespread-demo.mp4
   - Upload `pulsespread-demo.mp4` to Loom, YouTube Unlisted, or X, then paste that URL into Field #2 below.

---

## Copy-Paste Form Answers (All 7 Superteam Earn Fields)

### 1. Public GitHub repository
`https://github.com/cocvn157/pulsespread-solana`

*(Live Trading Desk URL: `https://cocvn157.github.io/pulsespread-solana/`)*

### 2. Demo video, up to 3 minutes (YouTube, Loom, or X)
`<PASTE YOUR LOOM / YOUTUBE UNLISTED / X VIDEO LINK UPLOADED FROM demo/pulsespread-demo.mp4>`

### 3. Project name and one-line pitch
`PulseSpread — Solana cross-DEX price dislocation desk, convex multi-pool split router, and 24h OHLCV realized volatility / 95% LVaR planner powered by CoinGecko data.`

### 4. What role does Coingecko API play in your project?
```text
CoinGecko supplies all live DEX pool, spot pricing, and historical candlestick data powering PulseSpread's quantitative execution engine:
1. GET /api/v2/networks/solana/tokens/{mint}?include=top_pools retrieves multi-venue Solana pools (Meteora, Orca, Raydium, ZeroFi, PumpSwap) with each pool's spot USD price, liquidity reserve, 24h volume, and buy/sell counts. We compute liquidity-weighted VWAP, cross-venue dislocation in bps, net arbitrage spread, and optimal convex reserve-weighted split routing vs single-pool execution.
2. GET /api/v2/networks/solana/pools/{pool}/ohlcv/hour?aggregate=1&limit=24 provides 24 hourly OHLCV bars to render our SVG candlestick + VWAP chart and compute annualized Close-to-Close Realized Volatility, Parkinson High-Low Volatility, TWAP timing risk across 3/6/12 slices, and 95% Liquidity-Adjusted Execution VaR (LVaR USD).
3. GET /api/v2/networks/solana/trending_pools?page=1&include=base_token and GET /api/v3/simple/token_price/solana power the live Solana active market tape and reference USD price cross-checks.
```

### 5. How does your project use Solana?
```text
PulseSpread combines live Solana Mainnet-Beta JSON-RPC (solana-rpc.publicnode.com) with CoinGecko DEX liquidity on every token analysis:
1. Executes getAccountInfo (jsonParsed) + getSlot directly against Solana mainnet to inspect Classic SPL, Wrapped SOL, and Token-2022 mints, extracting live Token-2022 transferFeeConfig basis points (e.g., transfer tax extensions) and automatically incorporating on-chain transfer fee drag into net cross-DEX arbitrage spreads and total execution cost.
2. Anchors market telemetry to the live Solana mainnet slot and supports read-only Phantom / Solflare wallet balance inspection (getBalance, 0 transaction signatures required).
3. Generates downloadable JSON / CSV split execution tickets and routes pairs directly to Jupiter swap.
Live Trading Desk: https://cocvn157.github.io/pulsespread-solana/
```

### 6. Team members' X handles
`@cocvn157`

### 7. Any feedback on building with Coingecko API?
```text
GeckoTerminal's per-pool base_token_price_usd inside ?include=top_pools paired cleanly with hourly /ohlcv/hour bars to build cross-DEX spread analytics and realized volatility LVaR entirely from public $0 endpoints. Adding CORS headers on HTTP 429 throttle responses and a multi-pool OHLCV batch parameter would make multi-asset quant desks even more responsive.
```
