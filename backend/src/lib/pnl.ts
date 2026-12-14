import { getWalletTokenBalances, type Cluster } from './solana.js';
import { getLiveRates, getConfig } from './coingecko.js';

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
}

export interface PortfolioPnl {
  address: string;
  cluster: Cluster;
  totalPortfolioUsd: number;
  unrealisedPnl24hUsd: number;
  unrealisedPnl24hPct: number;
  tokens: TokenPnlEntry[];
  updatedAtMillis: number;
}

export async function getPortfolioPnl(address: string, cluster: Cluster): Promise<PortfolioPnl> {
  const [rawTokens, rates] = await Promise.all([
    getWalletTokenBalances(address, cluster),
    getLiveRates().catch(() => null),
  ]);

  let totalPortfolioUsd = 0;
  let totalPnl24h = 0;
  let totalValueYesterday = 0;

  const tokens: TokenPnlEntry[] = rawTokens.map((t) => {
    const price = rates?.prices[t.symbol];
    const usdPrice =
      price?.usdPrice ??
      t.jupUsdPrice ??
      (t.symbol === 'USDC' || t.symbol === 'USDT' ? 1.0 : 0);
    const change24hPct = price?.change24hPct ?? t.jupChange24hPct ?? 0;
    const usdBalance = t.balance * usdPrice;

    // 24h PnL: if current value includes X% change, then yesterday's value was
    // usdBalance / (1 + change/100), so pnl = usdBalance - yesterdayValue
    const pnl24hUsd =
      change24hPct !== 0 ? usdBalance - usdBalance / (1 + change24hPct / 100) : 0;

    totalPortfolioUsd += usdBalance;
    totalPnl24h += pnl24hUsd;
    totalValueYesterday += usdBalance - pnl24hUsd;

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
    };
  });

  const pnlPct = totalValueYesterday > 0 ? (totalPnl24h / totalValueYesterday) * 100 : 0;

  return {
    address,
    cluster,
    totalPortfolioUsd: Number(totalPortfolioUsd.toFixed(2)),
    unrealisedPnl24hUsd: Number(totalPnl24h.toFixed(2)),
    unrealisedPnl24hPct: Number(pnlPct.toFixed(2)),
    tokens: tokens
      .filter((t) => t.usdBalance > 0.001)
      .sort((a, b) => b.usdBalance - a.usdBalance),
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
): Promise<Array<{ id: string; symbol: string; name: string; thumb: string; market_cap_rank: number | null }>> {
  const { baseUrl, headers } = getConfig();
  const url = `${baseUrl}/search?query=${encodeURIComponent(query.trim())}`;

  const res = await fetch(url, { headers });
  if (!res.ok) {
    throw new Error(`CoinGecko search HTTP ${res.status}`);
  }

  const json = (await res.json()) as any;
  const coins: any[] = json.coins || [];

  return coins.slice(0, 20).map((c: any) => ({
    id: c.id ?? '',
    symbol: c.symbol ?? '',
    name: c.name ?? '',
    thumb: c.thumb ?? c.large ?? '',
    market_cap_rank: c.market_cap_rank ?? null,
  }));
}
