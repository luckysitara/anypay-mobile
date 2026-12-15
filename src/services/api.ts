import axios from 'axios';
import type {
  Cluster,
  PaymentStatus,
  RateSnapshot,
  WalletToken,
  PriceAlert,
  AlertType,
  PortfolioPnl,
  TokenSearchResult,
} from '../types';

const DEFAULT_TIMEOUT = 15_000;
const ENV_API_BASE_URL = (process.env.EXPO_PUBLIC_API_BASE_URL || 'https://anypay.kikhaus.com').trim();

export function resolveApiBaseUrl(overrideUrl?: string): string {
  const trimmed = overrideUrl?.trim();
  const candidate = (trimmed && !trimmed.includes('138.197.125.251')) ? trimmed : ENV_API_BASE_URL;
  return candidate.replace(/\/+$/, '');
}

function client(overrideUrl?: string) {
  return axios.create({
    baseURL: resolveApiBaseUrl(overrideUrl),
    timeout: DEFAULT_TIMEOUT,
  });
}

function extractApiError(err: any, fallback: string): string {
  const serverMsg = err?.response?.data?.error;
  if (typeof serverMsg === 'string' && serverMsg.trim()) return serverMsg;
  const msg = String(err?.message || '');
  if (msg.includes('Network Error') || msg.includes('ECONNREFUSED') || msg.includes('timeout')) {
    return 'Cannot reach AnyPay backend. Check internet / Backend URL in Settings.';
  }
  return msg || fallback;
}

export interface TokenPriceData {
  symbol: string;
  usdPrice: number;
  change24hPct: number;
  logoUri?: string;
}

export interface RatesResponse {
  ratesPerUsdc: Record<string, number>;
  prices: Record<string, TokenPriceData>;
  sourceLabel: string;
  isLiveFromCoinGecko: boolean;
  updatedAtMillis: number;
}

export interface OnChainSignatureSummary {
  signature: string;
  blockTimeMillis: number;
  err: boolean;
  memo: string | null;
}

export interface JupiterQuoteResponse {
  inputMint: string;
  inAmount: string;
  outputMint: string;
  outAmount: string;
  otherAmountThreshold: string;
  swapMode: 'ExactIn' | 'ExactOut';
  slippageBps: number;
  priceImpactPct: string;
  routePlan: any[];
  [key: string]: any;
}

export interface BackendPaymentRecord {
  id: string;
  referenceKey: string;
  direction: 'received' | 'sent';
  merchantName: string;
  merchantAddress: string;
  fiatAmount: number;
  fiatCurrencyCode: string;
  fiatCurrencySymbol: string;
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
  expiresAtMillis: number;
}

export async function fetchHealth(overrideUrl?: string): Promise<string> {
  try {
    const res = await client(overrideUrl).get('/api/health');
    if (res.data?.status === 'ok') {
      return `Healthy · RPC ${res.data.rpcLatency ?? 0}ms · Slot ${res.data.slot ?? '-'}`;
    }
    return 'Backend degraded';
  } catch (err: any) {
    throw new Error(extractApiError(err, 'Backend unreachable'));
  }
}

export async function fetchLiveRates(
  overrideUrl?: string,
  forceRefresh = false
): Promise<{ rates: RateSnapshot; prices: Record<string, TokenPriceData> }> {
  try {
    const res = await client(overrideUrl).get<RatesResponse>('/api/rates', {
      params: forceRefresh ? { refresh: 'true' } : undefined,
    });
    const d = res.data;
    return {
      rates: {
        ratesPerUsdc: d.ratesPerUsdc || {},
        sourceLabel: d.sourceLabel || 'AnyPay Live',
        isLiveFromCoinGecko: Boolean(d.isLiveFromCoinGecko),
        updatedAtMillis: d.updatedAtMillis || Date.now(),
      },
      prices: d.prices || {},
    };
  } catch (err: any) {
    throw new Error(extractApiError(err, 'Failed to fetch live rates'));
  }
}

export async function fetchWalletBalances(
  address: string,
  cluster: Cluster,
  overrideUrl?: string
): Promise<{
  tokens: WalletToken[];
  hasSeekerGenesisToken: boolean;
  skrDomain: string | null;
  rates?: RateSnapshot;
  prices?: Record<string, TokenPriceData>;
}> {
  try {
    const res = await client(overrideUrl).get('/api/wallet/balances', {
      params: { address, cluster },
    });
    const data = res.data;
    return {
      tokens: data.tokens ?? [],
      hasSeekerGenesisToken: Boolean(data.hasSeekerGenesisToken),
      skrDomain: typeof data.skrDomain === 'string' && data.skrDomain ? data.skrDomain : null,
      rates: data.rates
        ? {
            ratesPerUsdc: data.rates.ratesPerUsdc || {},
            sourceLabel: data.rates.sourceLabel || 'AnyPay Live',
            isLiveFromCoinGecko: Boolean(data.rates.isLiveFromCoinGecko),
            updatedAtMillis: data.rates.updatedAtMillis || Date.now(),
          }
        : undefined,
      prices: data.rates?.prices,
    };
  } catch (err: any) {
    throw new Error(extractApiError(err, 'Failed to fetch wallet balances'));
  }
}

export async function fetchWalletActivity(
  address: string,
  cluster: Cluster,
  overrideUrl?: string,
  limit = 15
): Promise<OnChainSignatureSummary[]> {
  try {
    const res = await client(overrideUrl).get('/api/wallet/activity', {
      params: { address, cluster, limit },
    });
    return res.data?.signatures ?? [];
  } catch {
    return [];
  }
}

export async function createPaymentOnBackend(
  params: {
    merchantAddress: string;
    merchantName: string;
    fiatAmount: number;
    fiatCurrencyCode: string;
    tipPercent?: number;
    note?: string;
    webhookUrl?: string;
    cluster: Cluster;
  },
  overrideUrl?: string
): Promise<{ payment: BackendPaymentRecord; solanaPayUrl: string; solanaPayTxRequestUrl?: string }> {
  try {
    const res = await client(overrideUrl).post('/api/payments', params);
    return res.data;
  } catch (err: any) {
    throw new Error(extractApiError(err, 'Failed to create payment'));
  }
}

export async function getPaymentStatus(
  paymentId: string,
  overrideUrl?: string
): Promise<{ payment: BackendPaymentRecord }> {
  try {
    const res = await client(overrideUrl).get(`/api/payments/${paymentId}`);
    return res.data;
  } catch (err: any) {
    throw new Error(extractApiError(err, 'Failed to check payment status'));
  }
}

export async function fetchSwapQuote(
  params: {
    inputMint: string;
    outputMint: string;
    amountBaseUnits: string;
    swapMode?: 'ExactIn' | 'ExactOut';
    slippageBps?: number;
  },
  overrideUrl?: string
): Promise<JupiterQuoteResponse> {
  try {
    const res = await client(overrideUrl).post('/api/quote', params);
    return res.data.quote;
  } catch (err: any) {
    throw new Error(extractApiError(err, 'Failed to fetch swap quote'));
  }
}

export async function buildTransferTxOnBackend(
  params: {
    cluster: Cluster;
    sender: string;
    recipient: string;
    uiAmount: number;
    splMint?: string;
    decimals?: number;
    reference?: string;
    memo?: string;
    skipSenderAtaCheck?: boolean;
    asVersioned?: boolean;
    jitoTipLamports?: number;
    jitoTipAccount?: string;
  },
  overrideUrl?: string
): Promise<{
  transactionBase64: string;
  isVersioned: boolean;
  blockhash: string;
  lastValidBlockHeight: number;
}> {
  try {
    const res = await client(overrideUrl).post('/api/tx/build-transfer', params);
    return res.data;
  } catch (err: any) {
    throw new Error(extractApiError(err, 'Failed to build transfer transaction'));
  }
}

export async function buildSwapTxOnBackend(
  params: {
    cluster: Cluster;
    sender: string;
    recipient: string;
    outputMint: string;
    quoteResponse: JupiterQuoteResponse;
    reference?: string;
    memo?: string;
    skipSenderAtaCheck?: boolean;
    jitoTipLamports?: number;
    jitoTipAccount?: string;
  },
  overrideUrl?: string
): Promise<{
  transactionBase64: string;
  isVersioned: boolean;
  blockhash: string;
  lastValidBlockHeight: number;
}> {
  try {
    const res = await client(overrideUrl).post('/api/tx/build-swap', params);
    return res.data;
  } catch (err: any) {
    throw new Error(extractApiError(err, 'Failed to build swap transaction'));
  }
}

export async function submitSignedTxOnBackend(
  params: {
    cluster: Cluster;
    signedTransactionBase64: string;
    blockhash?: string;
    lastValidBlockHeight?: number;
  },
  overrideUrl?: string
): Promise<{ signature: string }> {
  try {
    const res = await client(overrideUrl).post('/api/tx/submit', params);
    return res.data;
  } catch (err: any) {
    throw new Error(extractApiError(err, 'Failed to submit signed transaction'));
  }
}

export async function submitBundleOnBackend(
  params: {
    cluster: Cluster;
    signedTransactionsBase64: string[];
  },
  overrideUrl?: string
): Promise<{ bundleId: string; signatures: string[]; signature: string }> {
  try {
    const res = await axios.post(
      `${resolveApiBaseUrl(overrideUrl)}/api/tx/submit-bundle`,
      params,
      { timeout: 45_000 }
    );
    return res.data;
  } catch (err: any) {
    throw new Error(extractApiError(err, 'Failed to submit atomic Jito bundle'));
  }
}

export async function confirmPaymentOnBackend(
  paymentId: string,
  txSignature: string,
  overrideUrl?: string,
  txSignatures?: string[]
): Promise<{ payment: BackendPaymentRecord }> {
  try {
    const res = await client(overrideUrl).post('/api/confirm', {
      paymentId,
      txSignature,
      ...(txSignatures && txSignatures.length > 1 ? { txSignatures } : {}),
    });
    return res.data;
  } catch (err: any) {
    throw new Error(extractApiError(err, 'Failed to confirm payment'));
  }
}

// --- Kora paymaster — gasless transactions ---

export interface KoraStatus {
  available: boolean;
  endpoint: string;
  signerPubkey: string | null;
  supportedFeeTokens: string[];
}

export interface KoraFeeEstimate {
  feeInLamports: number;
  feeInToken: string | null;
  paymentAddress: string;
  signerPubkey: string;
}

export async function fetchKoraStatus(overrideUrl?: string): Promise<KoraStatus> {
  try {
    const res = await client(overrideUrl).get('/api/kora/status');
    return res.data;
  } catch {
    return { available: false, endpoint: '', signerPubkey: null, supportedFeeTokens: [] };
  }
}

export async function estimateKoraFee(
  transactionBase64: string,
  feeTokenMint: string,
  overrideUrl?: string
): Promise<KoraFeeEstimate> {
  try {
    const res = await client(overrideUrl).post('/api/kora/estimate', {
      transaction: transactionBase64,
      feeToken: feeTokenMint,
    });
    return res.data;
  } catch (err: any) {
    throw new Error(extractApiError(err, 'Failed to estimate Kora gas fee'));
  }
}

export async function submitToKora(
  signedTransactionBase64: string,
  overrideUrl?: string
): Promise<{ signature: string }> {
  try {
    const res = await client(overrideUrl).post('/api/kora/send', {
      signedTransaction: signedTransactionBase64,
    });
    return res.data;
  } catch (err: any) {
    throw new Error(extractApiError(err, 'Kora gasless transaction failed'));
  }
}

// --- Portfolio PnL ---

export async function fetchPortfolioPnl(
  address: string,
  cluster: Cluster,
  overrideUrl?: string
): Promise<PortfolioPnl> {
  try {
    const res = await client(overrideUrl).get('/api/wallet/pnl', {
      params: { address, cluster },
    });
    return res.data;
  } catch (err: any) {
    throw new Error(extractApiError(err, 'Failed to fetch portfolio PnL'));
  }
}

export async function fetchOhlcv(
  coinGeckoId: string,
  days: number,
  overrideUrl?: string,
  poolAddress?: string
): Promise<number[][]> {
  try {
    const params: Record<string, string | number> = { days };
    if (poolAddress) params.pool = poolAddress;
    else params.id = coinGeckoId;
    const res = await client(overrideUrl).get('/api/tokens/ohlcv', { params });
    return res.data?.candles ?? [];
  } catch (err: any) {
    throw new Error(extractApiError(err, 'Failed to fetch OHLCV data'));
  }
}

export async function searchTokens(
  query: string,
  overrideUrl?: string
): Promise<TokenSearchResult[]> {
  try {
    const res = await client(overrideUrl).get('/api/tokens/search', {
      params: { q: query },
    });
    return res.data?.results ?? [];
  } catch (err: any) {
    throw new Error(extractApiError(err, 'Token search failed'));
  }
}

// --- Token Analytics (Jupiter) ---

export interface CoinGeckoDetail {
  id: string;
  symbol: string;
  name: string;
  image: string;
  currentPrice: number;
  marketCap: number;
  marketCapRank: number | null;
  fdv: number;
  totalVolume: number;
  circulatingSupply: number;
  totalSupply: number | null;
  maxSupply: number | null;
  ath: number;
  athDate: string;
  atl: number;
  atlDate: string;
  priceChange1h: number;
  priceChange24h: number;
  priceChange7d: number;
  priceChange14d: number;
  priceChange30d: number;
  priceChange1y: number;
  high24h: number;
  low24h: number;
  sentimentUp: number;
  sentimentDown: number;
  watchlistUsers: number;
  description: string;
  categories: string[];
}

export interface OnchainPoolSummary {
  address: string;
  name: string;
  poolCreatedAt: string | null;
  reserveUsd: number;
  volume24hUsd: number;
  priceChange5m: number;
  priceChange1h: number;
  priceChange6h: number;
  priceChange24h: number;
  buys24h: number;
  sells24h: number;
  buyers24h: number;
  sellers24h: number;
  uniqueTraders24h: number;
  buys1h: number;
  sells1h: number;
}

export interface OnchainTopHolder {
  rank: number;
  address: string;
  label: string | null;
  percentage: number;
  valueUsd: number;
}

export interface OnchainRecentTrade {
  kind: 'buy' | 'sell';
  volumeUsd: number;
  priceUsd: number;
  timestamp: string;
  txHash: string;
  trader: string;
}

export interface TrendingSolanaPool {
  poolAddress: string;
  mintAddress: string;
  symbol: string;
  name: string;
  pairName: string;
  imageUrl: string;
  priceUsd: number;
  change24hPct: number;
  volume24hUsd: number;
  reserveUsd: number;
  buys24h: number;
  sells24h: number;
}

export interface CoinGeckoOnchain {
  address: string;
  name: string;
  symbol: string;
  decimals: number;
  imageUrl: string;
  coingeckoCoinId: string | null;
  priceUsd: number;
  fdvUsd: number;
  marketCapUsd: number;
  totalReserveUsd: number;
  volume24hUsd: number;
  gtScore: number | null;
  gtVerified: boolean;
  holdersCount: number | null;
  top10HoldersPct: number | null;
  mintAuthority: 'yes' | 'no' | 'unknown';
  freezeAuthority: 'yes' | 'no' | 'unknown';
  isHoneypot: 'yes' | 'no' | 'unknown';
  developerHoldingPct: number | null;
  websites: string[];
  twitterHandle: string | null;
  description: string;
  topPool: OnchainPoolSummary | null;
  topPoolsCount: number;
  topHolders: OnchainTopHolder[];
  recentTrades?: OnchainRecentTrade[];
}

export interface TokenAnalytics {
  mint: string;
  coingecko: CoinGeckoDetail | null;
  onchain: CoinGeckoOnchain | null;
}

export async function fetchTokenAnalytics(
  mint: string,
  overrideUrl?: string
): Promise<TokenAnalytics | null> {
  try {
    const res = await client(overrideUrl).get('/api/tokens/analytics', {
      params: { mint },
    });
    return res.data;
  } catch {
    return null;
  }
}

export async function fetchTrendingSolanaPools(
  overrideUrl?: string
): Promise<TrendingSolanaPool[]> {
  try {
    const res = await client(overrideUrl).get('/api/tokens/trending');
    return res.data?.pools ?? [];
  } catch {
    return [];
  }
}

// --- Price Alerts ---

export async function createAlertOnBackend(
  params: {
    walletAddress: string;
    tokenCoinGeckoId: string;
    tokenSymbol: string;
    alertType: AlertType;
    threshold: number;
    expoPushToken: string;
    signature: string;
    timestamp?: number;
  },
  overrideUrl?: string
): Promise<PriceAlert> {
  try {
    const res = await client(overrideUrl).post('/api/alerts', params);
    return res.data.alert;
  } catch (err: any) {
    throw new Error(extractApiError(err, 'Failed to create alert'));
  }
}

export async function fetchAlerts(
  walletAddress: string,
  overrideUrl?: string
): Promise<PriceAlert[]> {
  try {
    const res = await client(overrideUrl).get('/api/alerts', {
      params: { wallet: walletAddress },
    });
    return res.data?.alerts ?? [];
  } catch (err: any) {
    throw new Error(extractApiError(err, 'Failed to fetch alerts'));
  }
}

export async function deleteAlertOnBackend(
  alertId: string,
  walletAddress: string,
  signatureBase64: string,
  overrideUrl?: string
): Promise<void> {
  try {
    await client(overrideUrl).delete(`/api/alerts/${alertId}`, {
      params: { wallet: walletAddress, signature: signatureBase64 },
    });
  } catch (err: any) {
    throw new Error(extractApiError(err, 'Failed to delete alert'));
  }
}

export async function dismissAlertOnBackend(
  alertId: string,
  walletAddress: string,
  signatureBase64: string,
  overrideUrl?: string
): Promise<PriceAlert> {
  try {
    const res = await client(overrideUrl).post(`/api/alerts/${alertId}/dismiss`, {
      wallet: walletAddress,
      signature: signatureBase64,
    });
    return res.data.alert;
  } catch (err: any) {
    throw new Error(extractApiError(err, 'Failed to dismiss alert'));
  }
}

export async function getMintOwner(
  mint: string,
  overrideUrl?: string
): Promise<string> {
  try {
    const res = await client(overrideUrl).get('/api/mint-info', { params: { mint } });
    return res.data.owner;
  } catch {
    return 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA';
  }
}
