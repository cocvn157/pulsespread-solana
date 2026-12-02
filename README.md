# PulseSpread — Solana Cross-DEX Spread, Optimal Split Router & Execution Risk Desk

Built from scratch starting **December 2, 2026** for the Superteam Earn *"Long Tail: Build on Solana with CoinGecko Data"* hackathon (**Trading & Financial Markets** track).

- **Live Trading Desk:** https://cocvn157.github.io/pulsespread-solana/
- **GitHub Repository:** https://github.com/cocvn157/pulsespread-solana
- **Demo Video (`1280×720` HD):** https://cdn.jsdelivr.net/gh/cocvn157/pulsespread-solana@2ce7e89d62d49071e8371b4f2c038c0d7ff6c9b7/pulsespread-demo.mp4

**PulseSpread** solves fragmented Solana DEX execution for long-tail tokens. Instead of routing an entire `$5,000–$100,000` order blindly into a single AMM pool or ignoring cross-venue price dislocation and realized volatility, PulseSpread pulls multi-pool reserves and live 24-hour hourly OHLCV candles from CoinGecko alongside Token-2022 transfer fee telemetry from Solana mainnet RPC to solve an optimal convex multi-pool split, benchmark TWAP slicing schedules, and quantify 95% Liquidity-Adjusted Execution VaR (`LVaR`).

> **Attribution:** Spot prices, multi-DEX pool prices/reserves, hourly OHLCV candlesticks, and trending Solana market tape are supplied by CoinGecko (`Data provided by CoinGecko`). Cross-DEX dislocation metrics, optimal convex routing, realized volatility, TWAP timing risk, and `95% LVaR` are independent quant models (`PulseSpread Independent Execution Model`).

---

## Screenshots

### 1. Live Multi-Venue Candlestick, VWAP & Split-Route Desk (`JUP`)
![PulseSpread JUP OHLCV and Split Desk](screenshots/01-jup-ohlcv-split-desk.png)

### 2. Cross-DEX Venue Dislocation Matrix & TWAP Slicing Schedule (`$25K SELL`)
![PulseSpread TWAP and Venue Dislocation](screenshots/02-twap-venue-spread.png)

### 3. Live CoinGecko Trending Long-Tail Pool Volatility & 95% LVaR
![PulseSpread Long-Tail Trending LVaR](screenshots/03-trending-longtail-lvar.png)

---

## How Coingecko API is used

1. **Multi-Venue Pool Dislocation (`GET /api/v2/networks/solana/tokens/{mint}?include=top_pools`):** Extracts every indexed Solana DEX pool (`Meteora`, `Orca`, `Raydium`, `PumpSwap`, `ZeroFi`) with venue-level `base_token_price_usd`, `reserve_in_usd`, 24h volume, and buys/sells to compute liquidity-weighted VWAP, per-venue dislocation (bps), net cross-DEX arbitrage spread, and optimal reserve-proportional order splits.
2. **Live 24-Hour Hourly Candlesticks (`GET /api/v2/networks/solana/pools/{topPoolAddress}/ohlcv/hour?aggregate=1&limit=24`):** Drives the custom SVG candlestick + volume + VWAP chart (`CandlestickVwapChart.tsx`) and calculates annualized close-to-close Realized Volatility, Parkinson High-Low Range Volatility, and 95% Liquidity-Adjusted Execution VaR (`LVaR` USD) in `src/quant/volatility.ts`.
3. **Solana Market Tape (`GET /api/v2/networks/solana/trending_pools?page=1&include=base_token`):** Populates the interactive live trending tape bar at the top of the desk.
4. **Reference Spot Price Cross-Check (`GET /api/v3/simple/token_price/solana`):** Anchors reference USD pricing and 24h delta in the headline KPI strip, with optional Vercel serverless proxy support (`api/cg.ts` via `COINGECKO_API_KEY`).

---

## How Solana is used

1. **Live Token Standard & Token-2022 Transfer Fee Extraction (`src/services/solanaRpc.ts`):** Queries `https://solana-rpc.publicnode.com` (`getAccountInfo` `jsonParsed` + `getSlot`) on every market load to verify Classic SPL vs Wrapped SOL vs Token-2022 and read live `transferFeeConfig` basis points. Active Token-2022 transfer fees are automatically added into effective cross-DEX net arbitrage drag and total execution cost.
2. **Mainnet Slot Anchoring & Read-Only Wallet SOL Check (`getBalance`):** Links every market snapshot to the live Solana mainnet slot and allows read-only Phantom/Solflare wallet connection (0 signatures requested).
3. **Jupiter Swap Deep-Linking & Execution Ticket Export (`JSON` / `CSV`):** Exports venue-weighted split tickets or opens the active pair on Jupiter.

---

## Local Setup & Tests

```bash
git clone https://github.com/cocvn157/pulsespread-solana.git
cd pulsespread-solana
cp .env.example .env
npm install
npm test
npm run build
npm run preview
```

> **Windows PowerShell:** Use `npm.cmd` / `npx.cmd`. Runs `$0` capital out of the box with zero API keys required (`COINGECKO_API_KEY=` optional in `.env.example`). **37 Vitest tests** across `tests/parsers.test.ts`, `tests/venueSpread.test.ts`, `tests/splitRouter.test.ts`, and `tests/volatility.test.ts`.

---

## Attribution & License

Data provided by [CoinGecko](https://www.coingecko.com/en/api). Licensed under [MIT](LICENSE).
