export interface TokenPriceData {
  symbol: string;
  usdPrice: number;
  change24hPct: number;
}

export interface LiveRatesPayload {
  ratesPerUsdc: Record<string, number>;
  prices: Record<string, TokenPriceData>;
  sourceLabel: string;
  isLiveFromCoinGecko: boolean;
  updatedAtMillis: number;
}

const SUPPORTED_FIAT = ['usd', 'ngn', 'gbp', 'eur', 'php'] as const;

const SYMBOL_TO_COINGECKO_ID: Record<string, string> = {
  SOL: 'solana',
  USDC: 'usd-coin',
  USDT: 'tether',
  BONK: 'bonk',
  JUP: 'jupiter-exchange-solana',
  WIF: 'dogwifhat',
};

const CACHE_TTL_MS = 30_000;
let cachedRates: LiveRatesPayload | null = null;
let cachedAt = 0;

export function getConfig() {
  const apiKey = (process.env.COINGECKO_API_KEY || '').trim();
  const isPro = process.env.COINGECKO_IS_PRO === 'true';
  const baseUrl =
    apiKey && isPro
      ? 'https://pro-api.coingecko.com/api/v3'
      : 'https://api.coingecko.com/api/v3';
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (apiKey) {
    headers[isPro ? 'x-cg-pro-api-key' : 'x-cg-demo-api-key'] = apiKey;
  }
  return { apiKey, isPro, baseUrl, headers };
}

export async function getLiveRates(forceRefresh = false): Promise<LiveRatesPayload> {
  if (!forceRefresh && cachedRates && Date.now() - cachedAt < CACHE_TTL_MS) {
    return cachedRates;
  }

  const { apiKey, isPro, baseUrl, headers } = getConfig();
  const ids = Object.values(SYMBOL_TO_COINGECKO_ID).join(',');
  const vs = SUPPORTED_FIAT.join(',');
  const url = `${baseUrl}/simple/price?ids=${ids}&vs_currencies=${vs}&include_24hr_change=true`;

  const res = await fetch(url, { headers });
  if (!res.ok) {
    if (cachedRates) return cachedRates;
    throw new Error(`CoinGecko HTTP ${res.status}`);
  }

  const json = (await res.json()) as Record<string, Record<string, number>>;
  const usdcData = json['usd-coin'];
  if (!usdcData) {
    throw new Error('CoinGecko returned no USDC data');
  }

  const ratesPerUsdc: Record<string, number> = {};
  for (const code of SUPPORTED_FIAT) {
    const val = usdcData[code];
    if (typeof val === 'number' && val > 0) {
      ratesPerUsdc[code.toUpperCase()] = val;
    }
  }

  const prices: Record<string, TokenPriceData> = {};
  for (const [symbol, cgId] of Object.entries(SYMBOL_TO_COINGECKO_ID)) {
    const row = json[cgId];
    if (!row) continue;
    prices[symbol] = {
      symbol,
      usdPrice: typeof row.usd === 'number' ? row.usd : 0,
      change24hPct: typeof row.usd_24h_change === 'number' ? row.usd_24h_change : 0,
    };
  }

  const payload: LiveRatesPayload = {
    ratesPerUsdc,
    prices,
    sourceLabel: apiKey && isPro ? 'CoinGecko Pro Live' : 'CoinGecko Live',
    isLiveFromCoinGecko: true,
    updatedAtMillis: Date.now(),
  };

  cachedRates = payload;
  cachedAt = Date.now();
  return payload;
}
