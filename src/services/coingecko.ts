import type { RateSnapshot } from '../types';
import { FIAT_CURRENCIES } from '../types';

const COINGECKO_BASE = 'https://api.coingecko.com/api/v3';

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

export async function fetchFiatRates(): Promise<RateSnapshot> {
  try {
    const currencies = FIAT_CURRENCIES.map((c) => c.code.toLowerCase()).join(',');
    const url = `${COINGECKO_BASE}/simple/price?ids=usd-coin&vs_currencies=${currencies}`;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = await res.json();

    const usdcPrices = json['usd-coin'];
    if (!usdcPrices) throw new Error('No USDC price data returned');

    const ratesPerUsdc: Record<string, number> = {};
    for (const c of FIAT_CURRENCIES) {
      const key = c.code.toLowerCase();
      ratesPerUsdc[c.code] = typeof usdcPrices[key] === 'number' ? usdcPrices[key] : c.fallbackRatePerUsdc;
    }

    return {
      ratesPerUsdc,
      sourceLabel: 'CoinGecko Live',
      isLiveFromCoinGecko: true,
      updatedAtMillis: Date.now(),
    };
  } catch {
    const ratesPerUsdc: Record<string, number> = {};
    for (const c of FIAT_CURRENCIES) {
      ratesPerUsdc[c.code] = c.fallbackRatePerUsdc;
    }
    return {
      ratesPerUsdc,
      sourceLabel: 'Offline fallback',
      isLiveFromCoinGecko: false,
      updatedAtMillis: Date.now(),
    };
  }
}

export async function fetchTokenPrices(symbols: string[]): Promise<TokenPriceData[]> {
  try {
    const uniqueIds = Array.from(
      new Set(symbols.map((s) => SYMBOL_TO_COINGECKO_ID[s]).filter(Boolean))
    );

    if (uniqueIds.length === 0) return [];

    const url = `${COINGECKO_BASE}/simple/price?ids=${uniqueIds.join(',')}&vs_currencies=usd&include_24hr_change=true`;
    const res = await fetch(url);
    if (!res.ok) return [];
    const json = await res.json();

    const results: TokenPriceData[] = [];
    for (const symbol of symbols) {
      const cgId = SYMBOL_TO_COINGECKO_ID[symbol];
      if (!cgId || !json[cgId]) continue;

      results.push({
        symbol,
        usdPrice: json[cgId].usd ?? 0,
        change24hPct: json[cgId].usd_24h_change ?? 0,
      });
    }

    return results;
  } catch {
    return [];
  }
}
