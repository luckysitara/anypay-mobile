export interface TokenPriceData {
  symbol: string;
  usdPrice: number;
  change24hPct: number;
  logoUri: string;
}

export interface LiveRatesPayload {
  ratesPerUsdc: Record<string, number>;
  prices: Record<string, TokenPriceData>;
  sourceLabel: string;
  isLiveFromCoinGecko: boolean;
  updatedAtMillis: number;
}

const SUPPORTED_FIAT = ['usd', 'ngn', 'gbp', 'eur', 'php'] as const;

interface TokenMeta {
  cgId: string;
  logo: string;
}

const SOLANA_TOKENS: Record<string, TokenMeta> = {
  SOL:  { cgId: 'solana',                    logo: 'https://assets.coingecko.com/coins/images/4128/small/solana.png' },
  USDC: { cgId: 'usd-coin',                  logo: 'https://assets.coingecko.com/coins/images/6319/small/usdc.png' },
  USDT: { cgId: 'tether',                    logo: 'https://assets.coingecko.com/coins/images/325/small/Tether.png' },
  JUP:  { cgId: 'jupiter-exchange-solana',    logo: 'https://assets.coingecko.com/coins/images/34188/small/jup.png' },
  BONK: { cgId: 'bonk',                      logo: 'https://assets.coingecko.com/coins/images/28600/small/bonk.jpg' },
  WIF:  { cgId: 'dogwifhat',                 logo: 'https://assets.coingecko.com/coins/images/33566/small/dogwifhat.jpg' },
  RAY:  { cgId: 'raydium',                   logo: 'https://assets.coingecko.com/coins/images/13928/small/PSigc4ie_400x400.jpg' },
  PYTH: { cgId: 'pyth-network',              logo: 'https://assets.coingecko.com/coins/images/31924/small/pyth.png' },
  RNDR: { cgId: 'render-token',              logo: 'https://assets.coingecko.com/coins/images/11636/small/rndr.png' },
  HNT:  { cgId: 'helium',                    logo: 'https://assets.coingecko.com/coins/images/4284/small/Helium_HNT.png' },
  JITO: { cgId: 'jito-governance-token',     logo: 'https://assets.coingecko.com/coins/images/33228/small/jto.png' },
  W:    { cgId: 'wormhole',                  logo: 'https://assets.coingecko.com/coins/images/35087/small/womrhole_logo_full_color_rgb_2000px_72ppi_fb766ac85a.png' },
  ORCA: { cgId: 'orca',                      logo: 'https://assets.coingecko.com/coins/images/17547/small/Orca_Logo.png' },
  FIDA: { cgId: 'bonfida',                   logo: 'https://assets.coingecko.com/coins/images/13395/small/bonfida.png' },
  MNDE: { cgId: 'marinade',                  logo: 'https://assets.coingecko.com/coins/images/18867/small/MNDE.png' },
};

export interface ContractPriceData {
  usdPrice: number;
  change24hPct: number;
}

const CACHE_TTL_MS = 30_000;
let cachedRates: LiveRatesPayload | null = null;
let cachedAt = 0;

const contractPriceCache = new Map<string, { data: ContractPriceData; at: number }>();
const CONTRACT_CACHE_TTL = 60_000;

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
  const ids = Object.values(SOLANA_TOKENS).map(t => t.cgId).join(',');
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
  for (const [symbol, meta] of Object.entries(SOLANA_TOKENS)) {
    const row = json[meta.cgId];
    if (!row) continue;
    prices[symbol] = {
      symbol,
      usdPrice: typeof row.usd === 'number' ? row.usd : 0,
      change24hPct: typeof row.usd_24h_change === 'number' ? row.usd_24h_change : 0,
      logoUri: meta.logo,
    };
  }

  // Fetch SKR (Seeker Genesis Token) price from Jupiter — not on CoinGecko
  const SKR_MINT = 'SKRzR7HrgiKwTBQCMXGrPAMzo8H7pMFNhQzAjP6irCo';
  try {
    const jupRes = await fetch(`https://api.jup.ag/price/v2?ids=${SKR_MINT}`);
    if (jupRes.ok) {
      const jupJson = (await jupRes.json()) as any;
      const skrData = jupJson?.data?.[SKR_MINT];
      if (skrData?.price) {
        prices['SKR'] = {
          symbol: 'SKR',
          usdPrice: parseFloat(skrData.price) || 0,
          change24hPct: 0,
          logoUri: 'https://arweave.net/MJrDkiJTmXMg1V6_YGcaGBit3dEbUfFCJnUbmBaRO64',
        };
      }
    }
  } catch {}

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

export async function getTokenPricesByContract(
  mintAddresses: string[]
): Promise<Record<string, ContractPriceData>> {
  if (mintAddresses.length === 0) return {};

  const now = Date.now();
  const uncached: string[] = [];
  const result: Record<string, ContractPriceData> = {};

  for (const mint of mintAddresses) {
    const cached = contractPriceCache.get(mint);
    if (cached && now - cached.at < CONTRACT_CACHE_TTL) {
      result[mint] = cached.data;
    } else {
      uncached.push(mint);
    }
  }

  if (uncached.length === 0) return result;

  const { baseUrl, headers } = getConfig();
  const batches: string[][] = [];
  for (let i = 0; i < uncached.length; i += 25) {
    batches.push(uncached.slice(i, i + 25));
  }

  for (const batch of batches) {
    try {
      const addresses = batch.join(',');
      const url = `${baseUrl}/simple/token_price/solana?contract_addresses=${addresses}&vs_currencies=usd&include_24hr_change=true`;
      const res = await fetch(url, { headers });
      if (!res.ok) continue;
      const json = (await res.json()) as Record<string, Record<string, number>>;
      for (const [mint, data] of Object.entries(json)) {
        const entry: ContractPriceData = {
          usdPrice: typeof data.usd === 'number' ? data.usd : 0,
          change24hPct: typeof data.usd_24h_change === 'number' ? data.usd_24h_change : 0,
        };
        contractPriceCache.set(mint, { data: entry, at: now });
        result[mint] = entry;
      }
    } catch {
      // skip failed batch
    }
  }

  return result;
}
