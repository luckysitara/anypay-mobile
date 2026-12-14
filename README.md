# AnyPay — Pay with Any Token, Merchants Receive USDC

A native Android app for Solana Seeker where merchants price in local fiat and customers pay with any SPL token. Settlement is instant USDC. Built for the **Long Tail: Seeker Mobile Apps with CoinGecko Data** hackathon track.

<p align="center">
  <img src="docs/screenshots/onboarding.png" width="200" />
  <img src="docs/screenshots/home.png" width="200" />
  <img src="docs/screenshots/charge.png" width="200" />
  <img src="docs/screenshots/alerts.png" width="200" />
</p>

## Install

Download the latest APK from [GitHub Releases](../../releases) and install on a Solana Seeker, Android device, or emulator with the Fake Wallet.

---

## Features

- **Onboarding** — Welcome screen with feature overview and one-tap wallet connection via Mobile Wallet Adapter
- **Home Dashboard** — Emerald balance card with Seeker Genesis detection, live Solana market ticker (including `SKR`), 24h portfolio PnL, quick actions (Scan & Pay, Send, Receive, Charge, Alerts), real token logos across all wallet holdings, and recent transaction strip
- **Portfolio & PnL (Long Tail Onchain)** — Live total portfolio value, **Realised & Unrealised PnL** via CoinGecko Onchain Wallet PnL, Recent Onchain DEX Swaps, expandable per-token analytics with plain-English market insights, 7d CoinGecko Market & Onchain DEX Pool OHLCV charts, GT security score, DEX liquidity, holder count, top-10 concentration, mint/freeze authority, and 24h buys/sells — **100% powered by CoinGecko**
- **Scan Before You Buy (CoinGecko Onchain Inspector)** — Point your camera at a token QR, paste any of 51M+ Solana token mints, or pick a live **Trending Long-Tail Solana Pool** to inspect GT security score, safety verdict, DEX liquidity, pool age, mint/freeze authority, 7d DEX chart, 24h buy/sell pressure, top 5 holders, recent live DEX trades, and **1-tap Buy via Wallet**
- **Scan & Pay** — Camera QR scanner + clipboard paste for Solana Pay URIs. Direct SOL/SPL transfers and atomic Jupiter Swap-to-Pay (pay with any SPL token, merchant settles in USDC)
- **Send & Receive** — Send any token (SOL + SPL, MAX button, address validation, on-chain memo). Receive via QR code, copy, or share
- **Merchant Charge (POS)** — Enter a fiat amount in NGN, USD, GBP, EUR, or PHP. Live CoinGecko conversion to USDC. Generates Solana Pay QR with reference key and real-time on-chain confirmation polling
- **Smart Onchain Alerts (9 Conditions)** — Search CoinGecko's 21k+ coins AND 51M+ long-tail Solana DEX tokens by symbol or mint address. Set alerts on price above/below, 24h % gain/drop, volume spike, market cap above/below, **DEX liquidity below**, and **top-10 holder concentration above** — with Expo push notifications
- **Crypto ↔ Fiat Converter** — Bidirectional calculator (SOL/USDC/USDT/SKR/BONK/WIF ↔ USD/NGN/GBP/EUR/PHP) with multi-currency comparison table powered purely by live CoinGecko Onchain & Pro rates
- **Activity & Receipts** — Filterable payment history with in-app receipts, copyable signatures, share, and Solana Explorer links
- **Home-Screen Portfolio Widget** — Native Android widget showing portfolio value, 24h PnL, and top 3 token holdings. Stays current with live CoinGecko data. Long-press home screen → Add widget → AnyPay Portfolio
- **Gasless Transfers** — Users pay gas in USDC via Kora paymaster. No SOL balance required
- **Settings** — Cluster toggle (mainnet/devnet), merchant name, wallet address, Seeker Genesis badge, and RPC status

---

## How CoinGecko API Is Used (Long Tail + Onchain Stack)

CoinGecko's **Long Tail Onchain & Market API** (Analyst plan) is at the core of every screen. All requests go through our headless backend proxy (`https://anypay.kikhaus.com`) — **zero API keys ever ship in the APK**.

| CoinGecko Endpoint | Where it's used |
|---|---|
| `/onchain/wallets/{address}/pnl?networks=solana` | **Realised & Unrealised Wallet PnL** + per-token avg entry/realised stats in Portfolio & PnL |
| `/onchain/networks/solana/wallets/{address}/trades` | **Recent Onchain DEX Swaps** (DEX, pair, USD size, Explorer link) in Portfolio & PnL |
| `/onchain/simple/networks/solana/token_price/{mints}` | Live USD prices, 24h %, 24h volume, market cap, and DEX liquidity across **51M+ long-tail Solana tokens** (including `SKR` ticker, unindexed wallet holdings, and onchain alerts) |
| `/onchain/networks/solana/tokens/multi/{addresses}` | Batch token logos, names, verified status, and live DEX prices across all wallet holdings |
| `/onchain/networks/solana/tokens/{mint}?include=top_pools` | Deepest Solana DEX pool reserve, pool age, 5m/1h/6h/24h volume & buy/sell counts in Portfolio PnL and Scan Before You Buy |
| `/onchain/networks/solana/tokens/{mint}/info` | **GT Security Score (0–100)**, `gt_verified`, holder count, top-10 concentration, mint/freeze authority, honeypot check, and top-holder alerts |
| `/onchain/networks/solana/tokens/{mint}/top_holders` | Top 5 onchain holders breakdown (rank, wallet, share %, USD value) in Scan Before You Buy |
| `/onchain/networks/solana/pools/{pool}/trades` | Live recent DEX trades (buy/sell, trader, USD size) in Scan Before You Buy |
| `/onchain/networks/solana/pools/{pool}/ohlcv/{timeframe}` | 7-day DEX candlestick charts for **any** long-tail Solana token |
| `/onchain/networks/solana/trending_pools` | Live **Trending Long-Tail Solana Pools** discovery strip in Scan Before You Buy |
| `/onchain/search/pools?network=solana` & `/search` | Unified search across CoinGecko coins AND 51M+ Solana DEX tokens by name, symbol, or mint address on Alerts |
| `/simple/price` & `/simple/token_price/solana` | Live fiat conversion (USD, NGN, GBP, EUR, PHP) for Charge POS, Converter, Home ticker, and 60-second Alert engine |
| `/coins/{id}` & `/coins/solana/contract/{mint}` & `/coins/{id}/ohlc` | Market cap rank, ATH/ATL, 7d/30d/1y performance, circulating supply, sentiment, categories, and historical OHLC charts |

**Attribution:** CoinGecko & CoinGecko Onchain (GeckoTerminal) are credited on every screen and widget where data appears via `CoinGeckoAttribution` (using official CoinGecko brand assets).

---

## How Solana Mobile Is Used

| Feature | Integration |
|---|---|
| **Mobile Wallet Adapter (MWA)** | `@solana-mobile/mobile-wallet-adapter-protocol-web3js` — connects to Seed Vault (Seeker's built-in wallet), Phantom, Solflare. All transactions are signed via MWA `transact()` |
| **Connect & Sign Flow** | Onboarding screen → "Connect Wallet" → MWA authorize → app loads balances and portfolio. Every send, pay, and swap routes through MWA for user signing |
| **Solana Pay QR** | Merchant Charge generates `solana:` URIs with SPL transfer instructions and reference keys. Customer scans with any MWA-compatible wallet |
| **Push Notifications** | `expo-notifications` — price alert triggers fire Android push notifications with one-tap deep link to swap screen |
| **Camera** | `expo-camera` — QR code scanning for Solana Pay URIs on the Pay screen |
| **Haptics** | `expo-haptics` — tactile feedback on wallet connection, button presses, and transaction confirmations |
| **Home-Screen Widget** | `react-native-android-widget` — native Android widget showing portfolio value, 24h PnL, and top holdings directly on the home screen |

**Wallet flow:** Install APK → Onboarding → "Connect Wallet" (MWA) → Seed Vault / Phantom authorizes → Home dashboard with live balances → Send, Pay, Charge, or set Alerts → all transactions signed via MWA.

---

## Architecture

```
anypay-mobile/
├── App.tsx                    # Root: onboarding gate, bottom tab navigator, top bar
├── src/
│   ├── screens/               # Home, Pay, Charge, Alerts, Convert, Activity, Settings, Onboarding
│   ├── services/              # API client, wallet (MWA), notifications, Solana helpers
│   ├── store/useAppStore.ts   # Zustand + AsyncStorage persistence
│   ├── components/            # Icons, TokenBadge, CoinGeckoAttribution, ReceiptModal, AnyPayLogo
│   ├── theme/                 # Colors (emerald), typography (Plus Jakarta Sans, JetBrains Mono)
│   └── types/                 # TypeScript types
└── backend/                   # Headless Express + TypeScript API (never bundled in APK)
    ├── src/index.ts           # REST endpoints
    └── src/lib/               # CoinGecko, Jupiter, Solana RPC, Kora, alerts, PnL, payments
```

**Security:** All API keys (CoinGecko, Jupiter, RPC) stay in `backend/.env` (gitignored). The mobile app only knows the backend URL. Zero secrets in the APK.

---

## Backend API Endpoints

| Method | Endpoint | Purpose |
|---|---|---|
| `GET` | `/api/health` | Backend + RPC health, latency, alert counts |
| `GET` | `/api/rates` | Live CoinGecko USDC→fiat rates & token prices (30s cache) |
| `GET` | `/api/wallet/balances` | SOL + SPL + Token-2022 balances with USD values |
| `GET` | `/api/wallet/activity` | Recent on-chain signatures |
| `GET` | `/api/wallet/pnl` | Portfolio PnL (Realised + Unrealised + 24h breakdown + Recent Onchain Swaps) |
| `GET` | `/api/wallet/trades` | Wallet onchain DEX swaps via CoinGecko Onchain Analyst+ API |
| `POST` | `/api/payments` | Create merchant charge & Solana Pay QR |
| `GET` | `/api/payments` | List merchant charges |
| `GET` | `/api/payments/:id` | Check payment confirmation |
| `POST` | `/api/quote` | Jupiter Swap v1 quote |
| `POST` | `/api/tx/build-transfer` | Build unsigned transfer tx |
| `POST` | `/api/tx/build-swap` | Build unsigned Jupiter swap tx |
| `POST` | `/api/tx/submit` | Broadcast signed tx |
| `POST` | `/api/confirm` | Verify on-chain + webhook |
| `GET` | `/api/kora/status` | Kora paymaster availability |
| `POST` | `/api/kora/estimate` | Estimate token gas fee |
| `POST` | `/api/kora/send` | Submit to Kora for gasless broadcast |
| `GET` | `/api/tokens/search` | Search CoinGecko coins + 51M+ Solana Onchain DEX tokens (by symbol or mint) |
| `GET` | `/api/tokens/ohlcv` | OHLCV candles (CoinGecko coin ID OR Solana Onchain DEX pool) |
| `GET` | `/api/tokens/analytics` | 100% CoinGecko Market + CoinGecko Onchain (GT score, pools, top holders, live trades) |
| `GET` | `/api/tokens/trending` | Live trending long-tail Solana DEX pools via CoinGecko Onchain |
| `POST` | `/api/alerts` | Create alert (price, 24h %, volume, mcap, DEX liquidity, top-10 holders) |
| `GET` | `/api/alerts` | List alerts by wallet |
| `DELETE` | `/api/alerts/:id` | Delete alert |
| `POST` | `/api/alerts/:id/dismiss` | Dismiss triggered alert |

---

## Setup

### 1. Backend
```bash
cd backend
cp .env.example .env
# Fill in: COINGECKO_API_KEY, JUPITER_API_KEY, SOLANA_MAINNET_RPC_URL
npm install
npm start          # Listens on http://0.0.0.0:3088
```

### 2. Mobile App
```bash
cp .env.example .env
# Set EXPO_PUBLIC_API_BASE_URL to your backend URL
npm install
npx expo run:android --variant=release
```

For USB testing with a local backend:
```bash
adb reverse tcp:3088 tcp:3088
```

### .env.example (backend)
```
PORT=3088
COINGECKO_API_KEY=
COINGECKO_IS_PRO=true
JUPITER_API_KEY=
SOLANA_MAINNET_RPC_URL=https://api.mainnet-beta.solana.com
SOLANA_DEVNET_RPC_URL=https://api.devnet.solana.com
WEBHOOK_SECRET=
KORA_RPC_URL=
```

### .env.example (mobile)
```
EXPO_PUBLIC_API_BASE_URL=http://127.0.0.1:3088
```

---

## Tech Stack

- **React Native** 0.76.6 + **Expo** SDK 52
- **Mobile Wallet Adapter** (`@solana-mobile/mobile-wallet-adapter-protocol-web3js`)
- **@solana/web3.js** + **@solana/spl-token** 0.4.15
- **Jupiter Swap API v1** — atomic swap-to-pay
- **Kora Paymaster** — gasless transactions (users pay gas in USDC)
- **CoinGecko API** (Analyst plan) — prices, search, OHLCV, PnL
- **Zustand** + AsyncStorage — state management with persistence
- **expo-notifications** — push notifications for price alerts
- **expo-camera** — QR scanning
- **Express.js** — headless backend API
- **Plus Jakarta Sans** / **JetBrains Mono** — typography

---

## Built During the Hackathon

This project was built from scratch during the Long Tail hackathon (Dec 1–15, 2026). All code, features, and design are new.

---

## License

MIT
