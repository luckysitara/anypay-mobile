# AnyPay Mobile

**AnyPay** is a Solana Mobile point-of-sale (POS) and payments app built with Expo / React Native and a co-located headless TypeScript API (`backend/`). Merchants charge in local fiat (`USD`, `NGN`, `GBP`, `EUR`, `PHP`) and settle in USDC on Solana, while customers scan Solana Pay QR codes and pay with SOL or SPL tokens (including atomic **Jupiter Swap-to-Pay**).

---

## Features

- **Home Dashboard:** OPay-inspired Light Mode layout with emerald balance card, privacy hide/show toggle, Merchant POS today's sales summary, 4 quick actions (`Scan & Pay`, `Send`, `Receive`, `Charge`), tools grid, live portfolio assets, and live market rates.
- **Native Solana Mobile Wallet Adapter (MWA 2.0):** Connects directly to Seed Vault (Solana Seeker), Phantom, Solflare, and Backpack with proper base64 public key decoding and session management.
- **Scan & Pay + Swap-to-Pay:** Instant camera QR scanner + clipboard paste for Solana Pay URIs and plain Solana addresses, supporting direct SOL/SPL transfers and atomic cross-token **Jupiter Swap v1** payments.
- **Send & Receive:** Full working Send modal (SOL + SPL tokens, MAX, address validation, on-chain memo) and Receive modal (QR code, copy, share).
- **Merchant Charge POS:** Native decimal amount input, per-currency quick-amount presets, optional Tip % pills (`No Tip`, `10%`, `15%`, `20%`), live fiat→USDC conversion, Solana Pay QR generation with real `reference` keys, and live on-chain confirmation polling.
- **Crypto ↔ Fiat Converter:** Live bidirectional calculator (`SOL`, `USDC`, `USDT`, `BONK`, `JUP`, `WIF` ↔ `USD`, `NGN`, `GBP`, `EUR`, `PHP`) with a multi-currency comparison table and one-tap handoff to Merchant Charge.
- **Activity & Receipts:** Filterable payment history (`All`, `Charges`, `Sent`, `Pending`, `On-Chain`) with in-app receipts, copyable signatures, Share, and Solana Explorer links.

---

## Architecture & Security

All third-party secrets stay strictly on the server inside `backend/.env` (gitignored). **Zero API keys or RPC keys are bundled into the mobile APK.**

```text
anypay-mobile/
├── App.tsx, src/          # React Native / Expo app (calls EXPO_PUBLIC_API_BASE_URL only)
├── .env.example           # Public backend URL config template
└── backend/               # Headless Express + TypeScript JSON API (no web UI)
    ├── .env.example       # Server-only secrets template
    └── src/
        ├── index.ts       # REST API endpoints
        └── lib/           # CoinGecko Pro, Jupiter Swap v1, Helius Solana RPC, payments, webhooks
```

Metro (`metro.config.js`), TypeScript (`tsconfig.json`), and `.gitignore` exclude `backend/` so server code and `backend/.env` are never bundled into the Android APK or committed to git.

---

## Backend API Endpoints (`backend/`)

| Method | Endpoint | Purpose |
| --- | --- | --- |
| `GET` | `/api/health` | Backend + Solana RPC health, live slot, and RPC latency |
| `GET` | `/api/rates` | Live CoinGecko Pro USDC→fiat rates & token prices (30s cache) |
| `GET` | `/api/wallet/balances` | Native SOL + SPL + Token-2022 balances enriched with live USD values |
| `GET` | `/api/wallet/activity` | Recent confirmed on-chain signatures for a wallet |
| `POST` | `/api/payments` | Create a persisted merchant POS charge & Solana Pay QR URL |
| `GET` | `/api/payments?merchant=` | List charges for a merchant address |
| `GET` | `/api/payments/:id` | Check live on-chain payment confirmation & auto-expire |
| `POST` | `/api/quote` | Live Jupiter Swap v1 quote (`ExactOut` / `ExactIn`) |
| `POST` | `/api/tx/build-transfer` | Build unsigned SOL/SPL transfer transaction (ATA check/create, reference, memo) |
| `POST` | `/api/tx/build-swap` | Build unsigned Jupiter Swap-to-Pay `VersionedTransaction` |
| `POST` | `/api/tx/submit` | Broadcast & confirm MWA-signed transactions via server RPC |
| `POST` | `/api/confirm` | Verify settled transaction on-chain and fire optional merchant webhook |

---

## Setup & Running Locally

### 1. Start the Headless Backend
```bash
cd backend
cp .env.example .env
# Fill in COINGECKO_API_KEY, JUPITER_API_KEY, and SOLANA_MAINNET_RPC_URL in backend/.env
npm install
npm start
```
The API listens on `http://0.0.0.0:3088` by default.

### 2. Configure & Run the Mobile App
```bash
cp .env.example .env
# Set EXPO_PUBLIC_API_BASE_URL to your deployed HTTPS backend URL
# (or keep http://127.0.0.1:3088 when testing over USB with adb reverse)
npm install
npm start
```

For USB testing on a physical Android / Solana Seeker device against your local backend:
```bash
adb reverse tcp:3088 tcp:3088
```

---

## TODO / Roadmap

- [ ] **Optional Hosted Web Checkout Page (`https://anypay.app/pay/<id>`)** *(Pending approval before implementation)*
  - **Why:** Currently, merchant charges generate a `solana:...` URI that works natively when scanned by Solana mobile wallets (AnyPay, Phantom, Solflare, Backpack), but messaging apps (WhatsApp, SMS, Telegram, email) do not treat `solana:...` as a clickable link and desktop browsers cannot open it.
  - **What it would add:** A standalone lightweight webpage at `https://anypay.app/pay/<paymentId>` sitting separately on top of the existing `backend/` JSON API without modifying any mobile endpoints:
    1. **Clickable Share Links:** Merchants can share `https://anypay.app/pay/<id>` in WhatsApp, SMS, email, or social DMs with rich payment details.
    2. **Desktop Browser & Exchange Support:** Desktop visitors can connect browser extensions (Phantom, Solflare, Backpack) to pay with any token via `/api/quote` + `/api/tx/build-swap` + `/api/confirm`. Mobile visitors without a Solana wallet installed see the merchant name, fiat + USDC amount, QR code, an **"Open in Solana Wallet"** deep link, and a manual copy-address/amount fallback for paying from exchanges.
    3. **Live Receipt View:** Polls `GET /api/payments/:id` and transitions automatically to a verified **Paid** receipt with a Solana Explorer link once settled.
- [ ] **Database Persistence for Deployed Backend:** Migrate `backend/src/lib/payments.ts` from JSON file storage to Postgres/Redis for multi-instance production hosting.
- [ ] **Optional Gasless Fee Sponsoring:** Enable server-side partial signing with a dedicated `FEE_PAYER_SECRET_KEY` and daily SOL cap so customers can pay with 0 SOL balance.
