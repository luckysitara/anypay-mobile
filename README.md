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
- **Home Dashboard** — Emerald balance card, 24h portfolio PnL (per-token breakdown), quick actions (Scan & Pay, Send, Receive, Charge), live token holdings with USD values, recent transaction strip
- **Scan & Pay** — Camera QR scanner + clipboard paste for Solana Pay URIs. Direct SOL/SPL transfers and atomic Jupiter Swap-to-Pay (pay with BONK, receive as USDC)
- **Send & Receive** — Send any token (SOL + SPL, MAX button, address validation, on-chain memo). Receive via QR code, copy, or share
- **Merchant Charge (POS)** — Enter a fiat amount in NGN, USD, GBP, EUR, or PHP. Live conversion to USDC. Generates Solana Pay QR with reference key. Real-time on-chain confirmation polling
- **Price Alerts** — Search any of CoinGecko's 51M+ tokens. Set price-above or price-below thresholds. Push notification when triggered, with one-tap swap from notification
- **Crypto ↔ Fiat Converter** — Bidirectional calculator (SOL/USDC/USDT/BONK/JUP/WIF ↔ USD/NGN/GBP/EUR/PHP) with multi-currency comparison table
- **Activity & Receipts** — Filterable payment history with in-app receipts, copyable signatures, share, and Solana Explorer links
- **Home-Screen Portfolio Widget** — Native Android widget showing portfolio value, 24h PnL, and top 3 token holdings. Stays current with live CoinGecko data. Long-press home screen → Add widget → AnyPay Portfolio
- **Gasless Transfers** — Users pay gas in USDC via Kora paymaster. No SOL balance required
- **Settings** — Cluster toggle (mainnet/devnet), merchant name, wallet address, backend URL, RPC config

---

## How CoinGecko API Is Used

CoinGecko data is core to every screen. All calls go through our backend proxy — no API key in the APK.

| Endpoint | Where it's used |
|---|---|
| `/simple/price` | Live token prices (SOL, USDC, USDT, BONK, JUP, WIF, SKR) in USD, NGN, GBP, EUR, PHP — powers the Home dashboard, Charge POS fiat→USDC conversion, Converter calculator, and price alert monitoring |
| `/search` | Token search on the Alerts screen — users can find any of 51M+ tokens to set alerts on |
| `/coins/{id}/ohlc` | OHLCV candle data for token charts (1d, 7d, 30d, 90d) |
| `/simple/price` (batch) | 60-second alert engine polls prices for all active alerts across any CoinGecko-listed token |
| Derived: Portfolio PnL | 24h unrealised PnL per token and total, calculated from `price_change_percentage_24h` via CoinGecko price data |

**Attribution:** CoinGecko is credited on every screen where its data appears via a `CoinGeckoAttribution` component ("Powered by CoinGecko").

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
| `GET` | `/api/wallet/pnl` | Portfolio PnL with 24h per-token breakdown |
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
| `GET` | `/api/tokens/search` | Search CoinGecko (51M+ tokens) |
| `GET` | `/api/tokens/ohlcv` | OHLCV candle data |
| `POST` | `/api/alerts` | Create price alert |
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
