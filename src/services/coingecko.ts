import type { RateSnapshot } from '../types';
import { FIAT_CURRENCIES } from '../types';

const CG_API_KEY = process.env.EXPO_PUBLIC_COINGECKO_API_KEY?.trim() || '';
const CG_IS_PRO = process.env.EXPO_PUBLIC_COINGECKO_IS_PRO === 'true';

const COINGECKO_BASE =
  CG_API_KEY && CG_IS_PRO
    ? 'https://pro-api.coingecko.com/api/v3'
    : 'https://api.coingecko.com/api/v3';

function cgHeaders(): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: 'application/json',
  };
  if (CG_API_KEY) {
    headers[CG_IS_PRO ? 'x-cg-pro-api-key' : 'x-cg-demo-api-key'] = CG_API_KEY;
  }
  return headers;
}

const SYMBOL_TO_COINGECKO_ID: Record<string, string> = {
  SOL: 'solana',
  USDC: 'usd-coin',
  USDT: 'tether',
  BONK: 'bonk',
  JUP: 'jupiter-exchange-solana',
  WIF: 'dogwifhat',
};

export interface TokenPriceData {
  symbol: string;
  usdPrice: number;
  change24hPct: number;
}

export interface LiveMarketSnapshot {
  rates: RateSnapshot;
  prices: TokenPriceData[];
  error?: string;
}

/**
 * Fetches live USDC->Fiat rates AND Solana token USD prices + 24h deltas
 * in a single authenticated CoinGecko API request.
 */
export async function fetchLiveMarketSnapshot(
  symbols: string[] = ['SOL', 'USDC', 'USDT', 'BONK', 'JUP', 'WIF']
): Promise<LiveMarketSnapshot> {
  const uniqueIds = Array.from(
    new Set(['usd-coin', ...symbols.map((s) => SYMBOL_TO_COINGECKO_ID[s]).filter(Boolean)])
  );
  const vsCurrencies = FIAT_CURRENCIES.map((c) => c.code.toLowerCase()).join(',');
  const url = `${COINGECKO_BASE}/simple/price?ids=${uniqueIds.join(',')}&vs_currencies=${vsCurrencies}&include_24hr_change=true`;

  const res = await fetch(url, { headers: cgHeaders() });
  if (!res.ok) {
    throw new Error(`CoinGecko API HTTP ${res.status}`);
  }
  const json = await res.json();

  const usdcData = json['usd-coin'];
  if (!usdcData) {
    throw new Error('CoinGecko returned empty USDC rate data');
  }

  const ratesPerUsdc: Record<string, number> = {};
  for (const c of FIAT_CURRENCIES) {
    const key = c.code.toLowerCase();
    if (typeof usdcData[key] === 'number' && usdcData[key] > 0) {
      ratesPerUsdc[c.code] = usdcData[key];
    }
  }

  const prices: TokenPriceData[] = [];
  for (const symbol of symbols) {
    const cgId = SYMBOL_TO_COINGECKO_ID[symbol];
    if (!cgId || !json[cgId]) continue;
    prices.push({
      symbol,
      usdPrice: typeof json[cgId].usd === 'number' ? json[cgId].usd : 0,
      change24hPct: typeof json[cgId].usd_24h_change === 'number' ? json[cgId].usd_24h_change : 0,
    });
  }

  return {
    rates: {
      ratesPerUsdc,
      sourceLabel: CG_API_KEY ? 'CoinGecko Pro Live' : 'CoinGecko Live',
      isLiveFromCoinGecko: true,
      updatedAtMillis: Date.now(),
    },
    prices,
  };
}

export async function fetchFiatRates(): Promise<RateSnapshot> {
  const snapshot = await fetchLiveMarketSnapshot(['SOL', 'USDC']);
  return snapshot.rates;
}

export async function fetchTokenPrices(symbols: string[]): Promise<TokenPriceData[]> {
  if (symbols.length === 0) return [];
  const snapshot = await fetchLiveMarketSnapshot(symbols);
  return snapshot.prices;
}
