export interface FiatCurrency {
  code: string;
  symbol: string;
  name: string;
  fallbackRatePerUsdc: number;
}

export const FIAT_CURRENCIES: FiatCurrency[] = [
  { code: 'NGN', symbol: '₦', name: 'Nigerian Naira', fallbackRatePerUsdc: 1580 },
  { code: 'USD', symbol: '$', name: 'US Dollar', fallbackRatePerUsdc: 1.0 },
  { code: 'GBP', symbol: '£', name: 'British Pound', fallbackRatePerUsdc: 0.79 },
  { code: 'EUR', symbol: '€', name: 'Euro', fallbackRatePerUsdc: 0.92 },
  { code: 'PHP', symbol: '₱', name: 'Philippine Peso', fallbackRatePerUsdc: 56.5 },
];

export type PaymentStatus = 'pending' | 'confirming' | 'paid' | 'expired';

export type TokenSafetyStatus = 'verified_safe' | 'caution' | 'blocked';

export interface WalletToken {
  symbol: string;
  name: string;
  mintAddress: string;
  logoUri: string;
  balance: number;
  usdPrice: number;
  usdBalance: number;
  change24hPct: number;
  poolLiquidityUsd: number;
  priceDeviationPct: number;
  safetyStatus: TokenSafetyStatus;
  safetySummary: string;
  isSeekerGenesisToken: boolean;
}

export interface SplitRecipient {
  label: string;
  walletAddress: string;
  percent: number;
}

export interface PaidTokenLeg {
  symbol: string;
  mintAddress: string;
  amountTokens: number;
  usdcValue: number;
  swapMode: string;
}

export interface Payment {
  id: string;
  referenceKey: string;
  merchantName: string;
  merchantAddress: string;
  fiatAmount: number;
  fiatCurrency: FiatCurrency;
  exchangeRatePerUsdc: number;
  baseUsdcAmount: number;
  totalUsdcAmount: number;
  tipPercent: number;
  tipUsdcAmount: number;
  note: string;
  status: PaymentStatus;
  splits: SplitRecipient[];
  paidLegs: PaidTokenLeg[];
  txSignature: string | null;
  webhookStatus: string;
  createdAtMillis: number;
}

export interface MerchantSettings {
  merchantName: string;
  merchantWalletAddress: string;
  backendBaseUrl: string;
  demoModeEnabled: boolean;
  cluster: 'devnet' | 'mainnet-beta';
  splitEnabled: boolean;
  splits: SplitRecipient[];
  defaultWebhookUrl: string;
  dailyFeeCapSol: number;
  dailyFeeUsedSol: number;
}

export interface WalletSession {
  connected: boolean;
  publicKeyBase58: string;
  walletLabel: string;
  authToken: string;
  isNonceAuthenticated: boolean;
  sessionExpiresAtMillis: number;
  hasSeekerGenesisToken: boolean;
}

export interface RateSnapshot {
  ratesPerUsdc: Record<string, number>;
  sourceLabel: string;
  isLiveFromCoinGecko: boolean;
  updatedAtMillis: number;
}

export const MOCK_TOKENS: WalletToken[] = [
  {
    symbol: 'SOL',
    name: 'Solana',
    mintAddress: 'So11111111111111111111111111111111111111112',
    logoUri: 'https://assets.coingecko.com/coins/images/4128/small/solana.png',
    balance: 12.45,
    usdPrice: 185.32,
    usdBalance: 2307.24,
    change24hPct: 3.42,
    poolLiquidityUsd: 450_000_000,
    priceDeviationPct: 0.12,
    safetyStatus: 'verified_safe',
    safetySummary: 'Native SOL. No mint/freeze authority. Deep liquidity across all DEXes.',
    isSeekerGenesisToken: false,
  },
  {
    symbol: 'USDC',
    name: 'USD Coin',
    mintAddress: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
    logoUri: 'https://assets.coingecko.com/coins/images/6319/small/usdc.png',
    balance: 340.0,
    usdPrice: 1.0,
    usdBalance: 340.0,
    change24hPct: 0.01,
    poolLiquidityUsd: 800_000_000,
    priceDeviationPct: 0.02,
    safetyStatus: 'verified_safe',
    safetySummary: 'Circle USDC. Regulated stablecoin. Deepest Solana liquidity.',
    isSeekerGenesisToken: false,
  },
  {
    symbol: 'BONK',
    name: 'Bonk',
    mintAddress: 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263',
    logoUri: 'https://assets.coingecko.com/coins/images/28600/small/bonk.jpg',
    balance: 8_500_000,
    usdPrice: 0.0000195,
    usdBalance: 165.75,
    change24hPct: -2.14,
    poolLiquidityUsd: 35_000_000,
    priceDeviationPct: 0.45,
    safetyStatus: 'verified_safe',
    safetySummary: 'Community memecoin. $35M+ pool liquidity. <1% price deviation.',
    isSeekerGenesisToken: false,
  },
  {
    symbol: 'JUP',
    name: 'Jupiter',
    mintAddress: 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN',
    logoUri: 'https://assets.coingecko.com/coins/images/34188/small/jup.png',
    balance: 450.0,
    usdPrice: 0.82,
    usdBalance: 369.0,
    change24hPct: 1.87,
    poolLiquidityUsd: 120_000_000,
    priceDeviationPct: 0.18,
    safetyStatus: 'verified_safe',
    safetySummary: 'Jupiter DEX governance token. $120M+ liquidity. Well-audited.',
    isSeekerGenesisToken: false,
  },
  {
    symbol: 'WIF',
    name: 'dogwifhat',
    mintAddress: 'EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm',
    logoUri: 'https://assets.coingecko.com/coins/images/33566/small/dogwifhat.jpg',
    balance: 320.0,
    usdPrice: 1.95,
    usdBalance: 624.0,
    change24hPct: -4.21,
    poolLiquidityUsd: 28_000_000,
    priceDeviationPct: 0.72,
    safetyStatus: 'caution',
    safetySummary: 'Memecoin with moderate volatility. $28M liquidity. Within safe thresholds.',
    isSeekerGenesisToken: false,
  },
  {
    symbol: 'SKR',
    name: 'Seeker Genesis',
    mintAddress: 'SKRzR7HrgiKwTBQCMXGrPAMzo8H7pMFNhQzAjP6irCo',
    logoUri: 'https://assets.coingecko.com/coins/images/4128/small/solana.png',
    balance: 1.0,
    usdPrice: 0.0,
    usdBalance: 0.0,
    change24hPct: 0.0,
    poolLiquidityUsd: 0,
    priceDeviationPct: 0.0,
    safetyStatus: 'verified_safe',
    safetySummary: 'Seeker Genesis Token. Non-transferable soul-bound token.',
    isSeekerGenesisToken: true,
  },
];

export const MOCK_PAYMENTS: Payment[] = [
  {
    id: 'ap_001',
    referenceKey: '7xK2mR4vQ8nL5tW3pC6jD1fH9sB2',
    merchantName: 'Lagos Coffee Co.',
    merchantAddress: 'Merch7x9K2mR4vQ8nL5tW3pC6jD1fH9sB2uE4gK8v',
    fiatAmount: 5000,
    fiatCurrency: FIAT_CURRENCIES[0],
    exchangeRatePerUsdc: 1580,
    baseUsdcAmount: 3.16,
    totalUsdcAmount: 3.16,
    tipPercent: 0,
    tipUsdcAmount: 0,
    note: 'Iced Latte',
    status: 'paid',
    splits: [],
    paidLegs: [{ symbol: 'SOL', mintAddress: 'So11...', amountTokens: 0.0171, usdcValue: 3.16, swapMode: 'ExactOut' }],
    txSignature: '4sGjMW6sMr5xW9Kt7P3KfVxqP9bL2zCnF8mD5aR1vE7hN2tY6wU3iO8pA4jS0kL',
    webhookStatus: 'delivered',
    createdAtMillis: Date.now() - 3_600_000,
  },
  {
    id: 'ap_002',
    referenceKey: '9pL4nR6vQ2mK8tW1xC3jD5fH7sB0',
    merchantName: 'Lagos Coffee Co.',
    merchantAddress: 'Merch7x9K2mR4vQ8nL5tW3pC6jD1fH9sB2uE4gK8v',
    fiatAmount: 12000,
    fiatCurrency: FIAT_CURRENCIES[0],
    exchangeRatePerUsdc: 1580,
    baseUsdcAmount: 7.59,
    totalUsdcAmount: 8.35,
    tipPercent: 10,
    tipUsdcAmount: 0.76,
    note: 'Lunch Special + Drink',
    status: 'paid',
    splits: [],
    paidLegs: [
      { symbol: 'BONK', mintAddress: 'DezX...', amountTokens: 285_000, usdcValue: 5.56, swapMode: 'ExactOut' },
      { symbol: 'JUP', mintAddress: 'JUPy...', amountTokens: 3.41, usdcValue: 2.79, swapMode: 'ExactIn +5% buf' },
    ],
    txSignature: '2rTjNW8kMp3xG9Yt7F5HfQxqB4bN2vCeD8mK5aS1rE7wN6tP3wU0iL8pA4jS9kH',
    webhookStatus: 'delivered',
    createdAtMillis: Date.now() - 7_200_000,
  },
  {
    id: 'ap_003',
    referenceKey: '3bM7nT9vR1mH4tK6xE2jG8fJ5sC0',
    merchantName: 'Lagos Coffee Co.',
    merchantAddress: 'Merch7x9K2mR4vQ8nL5tW3pC6jD1fH9sB2uE4gK8v',
    fiatAmount: 2500,
    fiatCurrency: FIAT_CURRENCIES[0],
    exchangeRatePerUsdc: 1580,
    baseUsdcAmount: 1.58,
    totalUsdcAmount: 1.58,
    tipPercent: 0,
    tipUsdcAmount: 0,
    note: 'Espresso',
    status: 'pending',
    splits: [],
    paidLegs: [],
    txSignature: null,
    webhookStatus: 'not_sent',
    createdAtMillis: Date.now() - 300_000,
  },
];

export function formatFiatAmount(currency: FiatCurrency, amount: number): string {
  const formatted = amount >= 1000
    ? amount.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 })
    : amount.toFixed(2);
  return `${currency.symbol}${formatted}`;
}

export function formatCompactUsd(amount: number): string {
  if (amount >= 1_000_000) return `$${(amount / 1_000_000).toFixed(1)}M`;
  if (amount >= 1_000) return `$${(amount / 1_000).toFixed(1)}K`;
  return `$${amount.toFixed(0)}`;
}

export function formatTokenQty(amount: number): string {
  if (amount >= 1_000) return amount.toLocaleString('en-US', { maximumFractionDigits: 0 });
  if (amount >= 1.0) return amount.toFixed(2);
  return amount.toFixed(4);
}
