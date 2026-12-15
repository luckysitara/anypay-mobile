# AnyPay — Seeker Mobile POS, Long-Tail Token Scanner & Portfolio Terminal

> **Built for the [Long Tail: Seeker Mobile Apps with CoinGecko Data](https://earn.superteam.fun/) hackathon track.**
>
> A native Android app for **Solana Seeker** powered end-to-end by **CoinGecko's Long Tail Onchain & Market API** (13 live endpoints) and **Solana Mobile Wallet Adapter (MWA)** — turning live prices, DEX liquidity, token security, and wallet PnL into an everyday mobile crypto wallet, point-of-sale, token scanner, and smart alert terminal.

<p align="center">
  <img src="docs/screenshots/home.png" width="200" alt="Home Dashboard with .skr username and live CoinGecko markets" />
  <img src="docs/screenshots/inspector.png" width="200" alt="Scan Before You Buy — CoinGecko Onchain Trending Pools & Security" />
  <img src="docs/screenshots/charge.png" width="200" alt="Merchant Charge POS with live Solana Pay QR" />
  <img src="docs/screenshots/alerts.png" width="200" alt="Live SKR Price Alert Android Push Notification" />
</p>

---

## Install & Test (For Judges)

- **Download Latest Release APK:** [**AnyPay v1.2.0 APK (GitHub Releases)**](https://github.com/luckysitara/anypay-mobile/releases/latest)
- **Live Production Backend:** `https://anypay.kikhaus.com` (check status: [`/api/health`](https://anypay.kikhaus.com/api/health))
- **Demo Video (≤ 3 min):** _[Add YouTube / Loom / X link before final submission]_

### Quick Judge Test Flow (2 minutes)
1. Install `anypay-v1.2.0.apk` on a **Solana Seeker**, Android phone, or Android emulator with the **Fake Wallet** (or Phantom / Solflare / Backpack).
2. Complete Onboarding → tap **Connect Wallet** → authorize via **Mobile Wallet Adapter (MWA)**.
3. **Home Dashboard** loads live balances, real token logos, 24h PnL, live `SKR` market ticker, and automatically resolves your **`.skr` Seeker username** (e.g., `Hi, bughacker.skr`).
4. Tap **Portfolio & PnL** to view **Realised & Unrealised Wallet PnL**, **Recent Onchain DEX Swaps**, and expand any holding for **CoinGecko Onchain** GT security score, DEX liquidity, 7d pool OHLCV chart, and plain-English market insights.
5. Open **Pay → Scan Before You Buy** to scan a token QR, paste any Solana mint, or tap a **Trending Long-Tail Solana Pool** → review security verdict, top 5 holders, live DEX trades, and execute a **1-tap Buy via Wallet (MWA)**.
6. Open **Charge** to price in USD, NGN, GBP, EUR, or PHP → live CoinGecko conversion to USDC → Solana Pay QR with live on-chain confirmation polling.
7. Open **Alerts** to create a price, 24h move, volume, market cap, **DEX liquidity**, or **top-10 holder concentration** alert on any of CoinGecko's 51M+ tokens and receive Android push notifications.
8. Open **Settings → Add Widget to Home Screen** (1-tap Android pin dialog) or long-press your Android home screen → **Widgets → AnyPay Portfolio** to pin your live CoinGecko portfolio & 24h PnL widget.

---

## Why Only a Phone? (Mobile-First + Seeker-Native)

AnyPay is a **100% native React Native / Expo Android app** (not a wrapped web app or PWA) built around hardware capabilities a browser tab can't deliver:

- **Phone-to-Phone NFC Tap-to-Pay (Android HCE + NFC Reader)** — Merchant's phone emulates a standard NFC Forum Type 4 Tag (`HostApduService`, AID `D2760000850101`) broadcasting the live Solana Pay URI while Charge POS is open; buyer touches the back of their phone (via **Pay → Tap NFC** or directly from the Android home screen) to auto-fill and pay with any token via MWA!
- **Camera QR Scanner** — Scan Solana Pay merchant QRs to pay with any token, OR scan any Solana token mint QR in *Scan Before You Buy* for instant CoinGecko Onchain security & liquidity checks.
- **Native Android Push Notifications** — Real-time background alert engine fires Android notifications (as shown in `alerts.png`) for price, 24h %, volume, market cap, DEX liquidity drops, and whale concentration.
- **Native Android Home-Screen Widget** — Persistent `react-native-android-widget` showing live portfolio value, 24h PnL, and top 3 holdings right on your home screen.
- **Tactile Haptics** — `expo-haptics` feedback on wallet auth, scans, alerts, and on-chain confirmations.
- **Seeker-Specific Bonus Features:**
  - **Automatic `.skr` Seeker ID Resolution** — Reverse-looks up the connected wallet's `.skr` domain via AllDomains (`@onsol/tldparser`) and greets the user as `Hi, <name>.skr` across the TopBar, Balance Card, and Settings.
  - **Live `SKR` Integration** — Seeker token (`SKRbvo6Gf7GondiT3BbTfuRDPqLWei4j2Qy2NPGZhW3`) featured in the live market ticker, Crypto ↔ Fiat Calculator, and Scan Before You Buy quick-checks, powered by CoinGecko Onchain.
  - **Seeker Genesis Token Detection** — Automatically detects Seeker Genesis holders and badges their profile.
  - **Seed Vault & dApp Store Ready** — Signed native Android release APK using official MWA 2.0 protocol.

---

## How CoinGecko API Is Used

**CoinGecko (Market + Long Tail Onchain Analyst API)** is the **sole source of all market, onchain, token metadata/logo, security, holder, chart, calculator, and wallet PnL data** across the entire app. All requests run through our headless proxy (`https://anypay.kikhaus.com`) — **zero API keys exist in the APK or git history**.

| CoinGecko Endpoint | Plan | Where It Powers AnyPay |
|---|---|---|
| `GET /onchain/wallets/{address}/pnl?networks=solana` | Analyst+ | **Realised & All-Time Unrealised Wallet PnL** + per-token entry stats in Portfolio & PnL |
| `GET /onchain/networks/solana/wallets/{address}/trades` | Analyst+ | **Recent Onchain DEX Swaps** (DEX, pair, USD size, Explorer links) in Portfolio & PnL |
| `GET /onchain/networks/solana/tokens/multi/{addresses}` | Onchain | Batch **token logos, names, verified status, and live DEX prices** across all wallet holdings |
| `GET /onchain/simple/networks/solana/token_price/{mints}` | Onchain | Live USD prices, 24h %, 24h volume, market cap, and DEX liquidity across **51M+ long-tail Solana tokens** (including live `SKR` ticker, wallet balances, and long-tail alerts) |
| `GET /onchain/networks/solana/tokens/{mint}?include=top_pools` | Onchain | Deepest DEX pool reserve, pool age, 5m/1h/6h/24h volume, and buy/sell/trader counts in Portfolio PnL & Scan Before You Buy |
| `GET /onchain/networks/solana/tokens/{mint}/info` | Onchain | **GT Security Score (0–100)**, `gt_verified`, holder count, top-10 holder %, mint/freeze authority, honeypot check, and top-holder alerts |
| `GET /onchain/networks/solana/tokens/{mint}/top_holders` | Analyst+ | **Top 5 Onchain Holders** (rank, wallet, share %, USD value) in Scan Before You Buy |
| `GET /onchain/networks/solana/pools/{pool}/trades` | Onchain | **Recent Live DEX Trades** (BUY/SELL, trader wallet, USD size) in Scan Before You Buy |
| `GET /onchain/networks/solana/pools/{pool}/ohlcv/{timeframe}` | Onchain | **7-day DEX candlestick charts** for any long-tail Solana token |
| `GET /onchain/networks/solana/trending_pools` | Onchain | Live **Trending Long-Tail Solana Pools** discovery feed in Scan Before You Buy |
| `GET /onchain/search/pools?network=solana` & `/search` | Onchain / Market | Unified search across 21k+ coins AND 51M+ Solana DEX tokens by name, symbol, or pasted mint address on Alerts |
| `GET /simple/price` & `/simple/token_price/solana` | Market | Live multi-currency fiat rates (USD, NGN, GBP, EUR, PHP) for Charge POS, Calculator, Home ticker, and 60s Alert engine |
| `GET /coins/{id}`, `/coins/solana/contract/{mint}`, `/coins/{id}/ohlc` | Market | Market cap rank, ATH/ATL, 7d/30d/1y changes, circulating supply, sentiment, categories, and historical OHLC charts |

**Attribution:** Official CoinGecko & CoinGecko Onchain attribution (`CoinGeckoAttribution` using CoinGecko brand assets) is displayed on **every screen and widget** where CoinGecko data appears (Home, Portfolio & PnL, Pay & Scan Before You Buy, Charge POS, Alerts, Crypto ↔ Fiat Calculator, Settings, and Android Home-Screen Widget).

---

## How Solana Mobile Is Used

| Capability | Implementation |
|---|---|
| **Mobile Wallet Adapter (MWA 2.0)** | `@solana-mobile/mobile-wallet-adapter-protocol-web3js` connects to Seed Vault, Phantom, Solflare, Backpack, or Fake Wallet. Every transfer, swap-to-pay, and 1-tap token buy is signed locally via MWA `transact()`. |
| **Seeker `.skr` Identity** | `@onsol/tldparser` resolves the connected wallet's `.skr` domain on Mainnet and surfaces it in the TopBar greeting (`Hi, <name>.skr`), balance card, and Settings. |
| **NFC Tap-to-Pay (Phone-to-Phone HCE)** | Custom Expo config plugin (`plugins/withAnyPayNfc.js`) adds Android `HostApduService` (NFC Forum Type 4 NDEF emulation on seller's phone) + `NfcAdapter.enableReaderMode` (`IsoDep` + `Ndef` reader on buyer's phone) + `solana:` `NDEF_DISCOVERED` intent filter. |
| **Solana Pay QR & Reference Polling** | Charge POS generates standard `solana:` URIs with SPL USDC transfer instructions and unique reference keys, polling on-chain confirmation in real time. |
| **Swap-to-Pay & Atomic Multi-Asset Split-Pay (Jito Bundles)** | Customers can pay a merchant's USDC invoice with any SPL token, buy an inspected token in 1 tap, or automatically split a payment across up to 4 holdings (e.g. USDC + SKR + SOL → Seller USDC) in **1 single MWA approval** executed atomically in the exact same block via **Jito Bundles**. |
| **Solana Pay Transaction Requests** | Smart QR (`solana:https://anypay.kikhaus.com/api/solana-pay/:id`) lets even non-AnyPay wallets (Phantom, Jupiter Mobile, Solflare) scan and pay invoices with dynamic server-built swap transactions. |
| **Kora Gasless Transfers** | Optional gasless SPL transfers where Kora paymaster co-signs fees so users pay gas in USDC without holding SOL. |
| **Native Android Widget** | `react-native-android-widget` updates portfolio value, 24h PnL, and top holdings directly on the Android home screen. |
| **Camera, Push Notifications & Haptics** | `expo-camera`, `expo-notifications`, and `expo-haptics` deliver native mobile workflows. |

---

## Security & Architecture

```
anypay-mobile/
├── App.tsx                          # Root: onboarding gate, TopBar (.skr greeting), bottom tabs
├── docs/screenshots/                # Real phone screenshots (home, inspector, charge, alerts)
├── src/
│   ├── screens/                     # Home, Pay, Charge, Alerts, Convert, Activity, PortfolioPnl, Settings, Onboarding
│   ├── components/                  # AnyPayLogo, TokenBadge, TokenInspectorModal, CoinGeckoAttribution, ReceiptModal, Icons
│   ├── services/                    # api.ts (backend client), wallet.ts (MWA), notifications.ts, solana.ts
│   ├── widgets/                     # PortfolioWidget.tsx, widgetTaskHandler.tsx (Android home widget)
│   ├── store/useAppStore.ts         # Zustand + AsyncStorage persistence
│   ├── theme/                       # Light-mode emerald palette, Plus Jakarta Sans & JetBrains Mono
│   └── types/                       # Shared TypeScript interfaces
└── backend/                         # Headless Express + TypeScript + SQLite API (never bundled in APK)
    ├── src/index.ts                 # 20 REST endpoints + 60s alert engine + rate limiting
    └── src/lib/                     # coingecko.ts (13 endpoints), solana.ts (.skr + RPC/DAS), pnl.ts, alerts.ts, payments.ts, db.ts, kora.ts, jupiter.ts
```

**Zero Secrets in APK:** All private credentials (`COINGECKO_API_KEY`, `JUPITER_API_KEY`, `SOLANA_MAINNET_RPC_URL`, `WEBHOOK_SECRET`) stay exclusively in gitignored `backend/.env` on our server. The mobile APK only embeds `EXPO_PUBLIC_API_BASE_URL=https://anypay.kikhaus.com` and is audited against `index.android.bundle` before every release (`0 leaked secrets`).

---

## Backend API Endpoints

| Method | Endpoint | Purpose |
|---|---|---|
| `GET` | `/api/health` | Backend, RPC latency, slot, alert counts, Kora status |
| `GET` | `/api/rates` | Live CoinGecko fiat rates (USD/NGN/GBP/EUR/PHP) & Solana token prices incl. `SKR` |
| `GET` | `/api/wallet/balances` | SOL + SPL + Token-2022 balances, CoinGecko Onchain logos/prices, Seeker Genesis & `.skr` domain |
| `GET` | `/api/wallet/skr` | Reverse-lookup Seeker `.skr` domain for any Solana wallet |
| `GET` | `/api/wallet/activity` | Recent on-chain signatures |
| `GET` | `/api/wallet/pnl` | CoinGecko Onchain Realised & Unrealised Wallet PnL + 24h breakdown + Recent DEX Swaps |
| `GET` | `/api/wallet/trades` | Wallet onchain DEX swaps via CoinGecko Onchain Analyst+ API |
| `GET` | `/api/tokens/analytics` | 100% CoinGecko Market + Onchain analytics (GT score, pools, top holders, live trades) |
| `GET` | `/api/tokens/trending` | Live Trending Long-Tail Solana DEX Pools via CoinGecko Onchain |
| `GET` | `/api/tokens/ohlcv` | OHLCV candles (CoinGecko coin ID OR Solana Onchain DEX pool) |
| `GET` | `/api/tokens/search` | Unified CoinGecko coins + 51M+ Solana Onchain DEX token/mint search |
| `POST/GET/DELETE` | `/api/alerts` | Smart alerts CRUD (9 conditions incl. DEX liquidity & top-10 holders) + dismiss |
| `POST/GET` | `/api/payments` | Create & poll Merchant Charge Solana Pay QR invoices (SQLite-persisted) |
| `POST` | `/api/quote` | Atomic swap quote for cross-token pay & 1-tap buy |
| `POST` | `/api/tx/build-transfer` | Build unsigned SOL/SPL transfer transaction |
| `POST` | `/api/tx/build-swap` | Build unsigned atomic swap transaction (supports self-swap & merchant pay) |
| `POST` | `/api/tx/submit` | Broadcast & confirm MWA-signed transaction |
| `POST` | `/api/tx/submit-bundle` | Submit 2–5 signed Split-Pay legs atomically via Jito Block Engine (all-or-nothing in 1 block) |
| `GET/POST` | `/api/solana-pay/:id` | Solana Pay Transaction Request endpoint for universal wallet QR scanning |
| `POST` | `/api/confirm` | Verify single or multi-leg atomic bundle payment on-chain + trigger HMAC-signed webhook |
| `GET/POST` | `/api/kora/*` | Kora paymaster status, fee estimation, and gasless broadcast |

### Merchant Webhook Verification

When `WEBHOOK_SECRET` is configured, AnyPay signs every `payment.confirmed` webhook body with HMAC-SHA256 in the `X-AnyPay-Signature` header. Merchant receivers **must** verify all four checks before fulfilling an order:

1. **Signature:** Recompute `HMAC_SHA256(WEBHOOK_SECRET, rawBody)` and compare with `X-AnyPay-Signature` using a timing-safe comparison.
2. **Destination:** Confirm `payload.destination` exactly matches your own webhook URL (prevents replaying a signed event to a different endpoint).
3. **Freshness:** Confirm `payload.timestamp` is within **5 minutes** of the current time.
4. **Invoice ownership:** Confirm `payload.paymentId` is an invoice **you** created and that `payload.usdcAmount` / `payload.fiatAmount` matches the expected order amount.

---

## Setup & Local Development

### 1. Backend
```bash
cd backend
cp .env.example .env
# Fill in: COINGECKO_API_KEY, COINGECKO_IS_PRO=true, SOLANA_MAINNET_RPC_URL, JUPITER_API_KEY
npm install
npm start          # Listens on http://0.0.0.0:3088
```

### 2. Mobile App (Native Android)
```bash
cp .env.example .env
# Set EXPO_PUBLIC_API_BASE_URL (default: https://anypay.kikhaus.com)
npm install
cd android && ./gradlew assembleRelease
# Install onto connected Seeker / Android device:
adb install -r app/build/outputs/apk/release/app-release.apk
```

For USB testing against a local backend:
```bash
adb reverse tcp:3088 tcp:3088
```

### `.env.example` (Backend — No Real Keys)
```env
PORT=3088
COINGECKO_API_KEY=
COINGECKO_IS_PRO=true
JUPITER_API_KEY=
SOLANA_MAINNET_RPC_URL=https://api.mainnet-beta.solana.com
SOLANA_DEVNET_RPC_URL=https://api.devnet.solana.com
WEBHOOK_SECRET=
KORA_RPC_URL=
```

### `.env.example` (Mobile — Zero Secrets)
```env
EXPO_PUBLIC_API_BASE_URL=https://anypay.kikhaus.com
```

---

## Tech Stack

- **Mobile:** React Native 0.76.6 · Expo SDK 52 · TypeScript · Zustand · AsyncStorage
- **Solana Mobile:** `@solana-mobile/mobile-wallet-adapter-protocol-web3js` · `@solana/web3.js` · `@solana/spl-token` · `@onsol/tldparser` (`.skr` Seeker ID) · Kora Paymaster · Jupiter Swap v1 (swap routing)
- **Market & Onchain Data:** **CoinGecko API (Analyst Plan)** — 13 live Market & Onchain endpoints
- **Native Android:** `expo-camera` · `expo-notifications` · `expo-haptics` · `react-native-android-widget`
- **Backend:** Express.js · TypeScript · SQLite (`better-sqlite3`) · PM2 · HTTPS (`https://anypay.kikhaus.com`)

---

## Built During the Hackathon (Dec 1–15, 2026)

This entire native Android application, headless TypeScript backend, CoinGecko Long Tail Onchain integration, `.skr` Seeker username resolver, Android home-screen widget, and SQLite alert engine were built from scratch during the **Long Tail Hackathon** (initial commit: Dec 10, 2026).

---

## Roadmap

### Phase 1 — Solana dApp Store & Seeker Launch (Next)
- **Solana dApp Store Listing:** Submit the production keystore-signed APK to the **Solana Seeker dApp Store** with full Seed Vault & SKR Genesis integration.
- **Tokenized RWAs & Stocks (CoinGecko RWA API):** Surface tokenized stocks, ETFs, and treasuries on Solana alongside crypto holdings with live reference-asset pricing and pool liquidity.
- **Multi-Cashier POS Roles:** Allow physical stores to pair cashier devices that can create charges and verify receipts without holding treasury withdrawal keys.

### Phase 2 — Merchant Developer Platform & Web Checkout SDK
- **Hosted Web Checkout & Payment Links:** Shareable browser checkout URLs (`https://anypay.app/pay/:id`) with live QR + wallet connect so customers without a mobile wallet installed can still pay online.
- **Drop-In Web SDK & "Pay with AnyPay" Button:** Lightweight React / Vanilla JS SDK allowing any merchant website or SaaS platform to accept **any Solana token** (including Atomic Split-Pay) and receive instant USDC settlement.
- **Merchant Developer Dashboard:** Self-serve API keys, devnet sandbox, real-time webhook delivery logs with automatic retries, and HMAC signature testing tools.
- **E-Commerce Plugins:** One-click plugins for **Shopify**, **WooCommerce**, and **Telegram / Discord** commerce bots.

### Phase 3 — Universal Crypto ↔ Local Fiat Rails (Pay With Anything, Settle in Anything)
- **Any-Asset / Local-Fiat Checkout:** Let buyers pay with **any Solana token OR local fiat** (cards, Apple Pay, Google Pay, local instant bank transfers) while sellers automatically settle into **their asset of choice** — USDC, USDT, SOL, or direct local currency bank payout (**USD, NGN, EUR, GBP, PHP, KES, BRL**).
- **Licensed On/Off-Ramp Liquidity Partners:** Integrate regulated regional fiat ramp providers (e.g., SEPA, Faster Payments, ACH, NGN instant rails) backed by live CoinGecko FX rates and locked checkout quotes so merchants face zero FX volatility.
- **Instant Auto-Sweep:** Optional rules for merchants to split incoming sales automatically (e.g., 80% local fiat bank payout + 20% USDC/SOL treasury).

### Phase 4 — Compliance, Security & Enterprise Readiness
- **Tiered KYB / KYC Onboarding:** Regulated merchant verification to unlock higher fiat settlement limits and direct local bank payouts across supported jurisdictions.
- **Automated KYT & Sanctions Screening:** Real-time wallet risk scoring and sanctions/OFAC screening prior to fiat off-ramp settlement, paired with CoinGecko Onchain token safety checks.
- **Audit-Ready Tax & Bookkeeping Exports:** One-click CSV/PDF accounting statements stamped with **CoinGecko verified historical fiat prices** at the exact block timestamp of every sale for clean merchant tax reporting.
- **External Smart-Contract & Mobile Security Audit:** Independent third-party penetration test and continuous dependency/signing verification ahead of institutional rollout.

---

## License

MIT
