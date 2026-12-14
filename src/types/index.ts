export type Cluster = 'devnet' | 'mainnet-beta';

export const USDC_MINT_BY_CLUSTER: Record<Cluster, string> = {
  'mainnet-beta': 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
  devnet: '4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU',
};

export interface FiatCurrency {
  code: string;
  symbol: string;
  name: string;
  fallbackRatePerUsdc: number;
}

export const FIAT_CURRENCIES: FiatCurrency[] = [
  { code: 'USD', symbol: '$', name: 'US Dollar', fallbackRatePerUsdc: 1.0 },
  { code: 'NGN', symbol: '₦', name: 'Nigerian Naira', fallbackRatePerUsdc: 1580 },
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
  decimals: number;
  isNative: boolean;
  balance: number;
  usdPrice: number;
  usdBalance: number;
  change24hPct: number;
  safetyStatus: TokenSafetyStatus;
  safetySummary: string;
  isSeekerGenesisToken: boolean;
}

export interface Payment {
  id: string;
  referenceKey: string;
  direction: 'received' | 'sent';
  merchantName: string;
  merchantAddress: string;
  fiatAmount: number;
  fiatCurrency: FiatCurrency;
  exchangeRatePerUsdc: number;
  tokenSymbol: string;
  mintAddress?: string;
  tokenAmount: number;
  totalUsdcAmount: number;
  note: string;
  status: PaymentStatus;
  txSignature: string | null;
  cluster: Cluster;
  createdAtMillis: number;
  expiresAtMillis?: number;
}

export interface MerchantSettings {
  merchantName: string;
  merchantWalletAddress: string;
  backendBaseUrl: string;
  customRpcUrl: string;
  cluster: Cluster;
  defaultWebhookUrl: string;
}

export interface WalletSession {
  connected: boolean;
  publicKeyBase58: string;
  walletLabel: string;
  authToken: string;
  sessionExpiresAtMillis: number;
  hasSeekerGenesisToken: boolean;
  skrDomain?: string | null;
}

export interface RateSnapshot {
  ratesPerUsdc: Record<string, number>;
  sourceLabel: string;
  isLiveFromCoinGecko: boolean;
  updatedAtMillis: number;
}

export type AlertType =
  | 'price_above'
  | 'price_below'
  | 'pct_change_up'
  | 'pct_change_down'
  | 'volume_above'
  | 'mcap_above'
  | 'mcap_below'
  | 'liquidity_below'
  | 'top_holder_above';
export type AlertStatus = 'active' | 'triggered' | 'dismissed';

export interface PriceAlert {
  id: string;
  walletAddress: string;
  tokenCoinGeckoId: string;
  tokenSymbol: string;
  alertType: AlertType;
  threshold: number;
  currentValue: number | null;
  status: AlertStatus;
  createdAtMillis: number;
  triggeredAtMillis: number | null;
}

export interface TokenPnlEntry {
  symbol: string;
  name: string;
  mintAddress: string;
  logoUri: string;
  balance: number;
  usdPrice: number;
  usdBalance: number;
  change24hPct: number;
  pnl24hUsd: number;
  realizedPnlUsd?: number;
  unrealizedPnlUsd?: number | null;
  avgBuyPriceUsd?: number | null;
  buyCount?: number;
  sellCount?: number;
}

export interface WalletTradeEntry {
  kind: 'buy' | 'sell';
  dex: string;
  fromSymbol: string;
  toSymbol: string;
  fromAmount: number;
  toAmount: number;
  volumeUsd: number;
  timestamp: string;
  txHash: string;
}

export interface PortfolioPnl {
  address: string;
  cluster: Cluster;
  totalPortfolioUsd: number;
  unrealisedPnl24hUsd: number;
  unrealisedPnl24hPct: number;
  realizedPnlUsd?: number | null;
  allTimeUnrealizedPnlUsd?: number | null;
  pnlSource?: 'coingecko_onchain' | 'coingecko_24h';
  tokens: TokenPnlEntry[];
  recentTrades?: WalletTradeEntry[];
  updatedAtMillis: number;
}

export interface TokenSearchResult {
  id: string;
  symbol: string;
  name: string;
  thumb: string;
  market_cap_rank: number | null;
  mintAddress?: string;
  isOnchain?: boolean;
}

export function formatFiatAmount(currency: FiatCurrency, amount: number): string {
  const formatted =
    amount >= 1000
      ? amount.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 })
      : amount.toFixed(2);
  return `${currency.symbol}${formatted}`;
}

export function formatTokenQty(amount: number): string {
  if (amount === 0) return '0';
  if (amount >= 1_000) return amount.toLocaleString('en-US', { maximumFractionDigits: 2 });
  if (amount >= 1.0) return amount.toFixed(4).replace(/\.?0+$/, '');
  return amount.toFixed(6).replace(/\.?0+$/, '');
}

export function getExplorerTxUrl(signature: string, cluster: Cluster): string {
  const suffix = cluster === 'devnet' ? '?cluster=devnet' : '';
  return `https://explorer.solana.com/tx/${signature}${suffix}`;
}

export function getExplorerAddressUrl(address: string, cluster: Cluster): string {
  const suffix = cluster === 'devnet' ? '?cluster=devnet' : '';
  return `https://explorer.solana.com/address/${address}${suffix}`;
}
