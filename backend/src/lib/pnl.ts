import { getWalletTokenBalances, KNOWN_MINTS, type Cluster } from './solana.js';
import {
  getLiveRates,
  getConfig,
  getTokenPricesByContract,
  searchOnchainSolanaTokens,
  getOnchainWalletPnl,
  getOnchainWalletTrades,
} from './coingecko.js';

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
  realizedPnlUsd: number | null;
  allTimeUnrealizedPnlUsd: number | null;
  pnlSource: 'coingecko_onchain' | 'coingecko_24h';
  tokens: TokenPnlEntry[];
  recentTrades: WalletTradeEntry[];
  updatedAtMillis: number;
}

export async function getPortfolioPnl(address: string, cluster: Cluster): Promise<PortfolioPnl> {
  const [rawTokens, rates, onchainPnl, rawTrades] = await Promise.all([
    getWalletTokenBalances(address, cluster),
    getLiveRates().catch(() => null),
    cluster === 'mainnet-beta' ? getOnchainWalletPnl(address).catch(() => null) : Promise.resolve(null),
    cluster === 'mainnet-beta' ? getOnchainWalletTrades(address).catch(() => []) : Promise.resolve([]),
  ]);

  // Fetch CoinGecko contract + Onchain prices for any tokens not in SOLANA_TOKENS
  const unpricedMints = rawTokens
    .filter((t) => !rates?.prices[t.symbol] && t.mintAddress && t.mintAddress.length > 10)
    .map((t) => t.mintAddress);
  const contractPrices =
    unpricedMints.length > 0
      ? await getTokenPricesByContract(unpricedMints).catch(() => ({} as Record<string, { usdPrice: number; change24hPct: number }>))
      : ({} as Record<string, { usdPrice: number; change24hPct: number }>);

  let totalPortfolioUsd = 0;
  let totalPnl24h = 0;
  let totalValueYesterday = 0;

  const tokens: TokenPnlEntry[] = rawTokens.map((t) => {
    const price = rates?.prices[t.symbol];
    const cp = contractPrices[t.mintAddress];
    const usdPrice =
      price?.usdPrice ??
      (cp && cp.usdPrice > 0 ? cp.usdPrice : undefined) ??
      t.jupUsdPrice ??
      (t.symbol === 'USDC' || t.symbol === 'USDT' ? 1.0 : 0);
    const change24hPct =
      price?.change24hPct ??
      (cp && cp.usdPrice > 0 ? cp.change24hPct : undefined) ??
      t.jupChange24hPct ??
      0;
    const usdBalance = t.balance * usdPrice;

    // 24h PnL: if current value includes X% change, then yesterday's value was
    // usdBalance / (1 + change/100), so pnl = usdBalance - yesterdayValue
    const pnl24hUsd =
      change24hPct !== 0 ? usdBalance - usdBalance / (1 + change24hPct / 100) : 0;

    totalPortfolioUsd += usdBalance;
    totalPnl24h += pnl24hUsd;
    totalValueYesterday += usdBalance - pnl24hUsd;

    const ocStat = onchainPnl?.tokenStats[t.mintAddress];
    return {
      symbol: t.symbol,
      name: t.name,
      mintAddress: t.mintAddress,
      logoUri: t.logoUri,
      balance: t.balance,
      usdPrice,
      usdBalance,
      change24hPct,
      pnl24hUsd: Number(pnl24hUsd.toFixed(6)),
      ...(ocStat
        ? {
            realizedPnlUsd: Number(ocStat.realizedPnlUsd.toFixed(2)),
            unrealizedPnlUsd:
              ocStat.unrealizedPnlUsd != null ? Number(ocStat.unrealizedPnlUsd.toFixed(2)) : null,
            avgBuyPriceUsd: ocStat.avgBuyPriceUsd,
            buyCount: ocStat.buyCount,
            sellCount: ocStat.sellCount,
          }
        : {}),
    };
  });

  const pnlPct = totalValueYesterday > 0 ? (totalPnl24h / totalValueYesterday) * 100 : 0;

  // Build quick mint -> symbol lookup to label CoinGecko Onchain wallet trades
  const symbolByMint = new Map<string, string>();
  for (const [m, info] of Object.entries(KNOWN_MINTS)) {
    symbolByMint.set(m, info.symbol);
  }
  for (const t of rawTokens) {
    if (t.mintAddress && t.symbol) symbolByMint.set(t.mintAddress, t.symbol);
  }
  if (onchainPnl?.tokenStats) {
    for (const [m, st] of Object.entries(onchainPnl.tokenStats)) {
      if (st.symbol && !symbolByMint.has(m)) symbolByMint.set(m, st.symbol);
    }
  }
  const resolveSym = (mint: string) =>
    symbolByMint.get(mint) || (mint.length > 8 ? `${mint.slice(0, 4)}…${mint.slice(-3)}` : mint);

  const recentTrades: WalletTradeEntry[] = rawTrades.slice(0, 8).map((tr) => ({
    kind: tr.kind,
    dex: tr.dex,
    fromSymbol: resolveSym(tr.fromTokenAddress),
    toSymbol: resolveSym(tr.toTokenAddress),
    fromAmount: tr.fromAmount,
    toAmount: tr.toAmount,
    volumeUsd: Number(tr.volumeUsd.toFixed(2)),
    timestamp: tr.timestamp,
    txHash: tr.txHash,
  }));

  return {
    address,
    cluster,
    totalPortfolioUsd: Number(totalPortfolioUsd.toFixed(2)),
    unrealisedPnl24hUsd: Number(totalPnl24h.toFixed(2)),
    unrealisedPnl24hPct: Number(pnlPct.toFixed(2)),
    realizedPnlUsd: onchainPnl ? Number(onchainPnl.totalRealizedPnlUsd.toFixed(2)) : null,
    allTimeUnrealizedPnlUsd: onchainPnl ? Number(onchainPnl.totalUnrealizedPnlUsd.toFixed(2)) : null,
    pnlSource: onchainPnl && onchainPnl.totalTokensTracked > 0 ? 'coingecko_onchain' : 'coingecko_24h',
    tokens: tokens
      .filter((t) => t.usdBalance > 0.001)
      .sort((a, b) => b.usdBalance - a.usdBalance),
    recentTrades,
    updatedAtMillis: Date.now(),
  };
}

export async function fetchOhlcv(
  coinGeckoId: string,
  days: number
): Promise<number[][]> {
  const { baseUrl, headers } = getConfig();
  const clampedDays = [1, 7, 14, 30, 90, 180, 365].includes(days) ? days : 7;
  const url = `${baseUrl}/coins/${encodeURIComponent(coinGeckoId)}/ohlc?vs_currency=usd&days=${clampedDays}`;

  const res = await fetch(url, { headers });
  if (!res.ok) {
    throw new Error(`CoinGecko OHLCV HTTP ${res.status}`);
  }

  // Returns array of [timestamp, open, high, low, close]
  return (await res.json()) as number[][];
}

export async function searchTokens(
  query: string
): Promise<
  Array<{
    id: string;
    symbol: string;
    name: string;
    thumb: string;
    market_cap_rank: number | null;
    mintAddress?: string;
    isOnchain?: boolean;
  }>
> {
  const trimmed = query.trim();
  const { baseUrl, headers } = getConfig();
  const isMint = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(trimmed);

  // Query both CoinGecko standard /search and CoinGecko Onchain Solana pools in parallel
  const [standardResults, onchainResults] = await Promise.all([
    isMint
      ? Promise.resolve([])
      : fetch(`${baseUrl}/search?query=${encodeURIComponent(trimmed)}`, {
          headers,
          signal: AbortSignal.timeout(6000),
        })
          .then(async (res) => {
            if (!res.ok) return [];
            const json = (await res.json()) as any;
            const coins: any[] = json.coins || [];
            return coins.slice(0, 15).map((c: any) => ({
              id: c.id ?? '',
              symbol: c.symbol ?? '',
              name: c.name ?? '',
              thumb: c.thumb ?? c.large ?? '',
              market_cap_rank: c.market_cap_rank ?? null,
              isOnchain: false,
            }));
          })
          .catch(() => []),
    searchOnchainSolanaTokens(trimmed).catch(() => []),
  ]);

  // Merge: if user pasted a mint, put Onchain match first; otherwise standard coins + long-tail Solana DEX tokens
  const seenIds = new Set<string>();
  const merged: Array<{
    id: string;
    symbol: string;
    name: string;
    thumb: string;
    market_cap_rank: number | null;
    mintAddress?: string;
    isOnchain?: boolean;
  }> = [];

  const primary = isMint ? onchainResults : standardResults;
  const secondary = isMint ? standardResults : onchainResults;

  for (const item of [...primary, ...secondary]) {
    const key = (item.id || item.symbol).toLowerCase();
    if (!key || seenIds.has(key)) continue;
    seenIds.add(key);
    const mintAddress =
      'mintAddress' in item && typeof item.mintAddress === 'string' && item.mintAddress
        ? item.mintAddress
        : undefined;
    merged.push({
      id: item.id,
      symbol: item.symbol,
      name: item.name,
      thumb: item.thumb,
      market_cap_rank: item.market_cap_rank,
      ...(mintAddress ? { mintAddress } : {}),
      isOnchain: item.isOnchain,
    });
    if (merged.length >= 20) break;
  }

  return merged;
}
