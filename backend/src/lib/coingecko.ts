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

  // Fetch SKR (Solana Mobile Seeker) live price from Jupiter Tokens API v2
  const SKR_MINT = 'SKRbvo6Gf7GondiT3BbTfuRDPqLWei4j2Qy2NPGZhW3';
  try {
    const jupHeaders: Record<string, string> = { Accept: 'application/json' };
    if (process.env.JUPITER_API_KEY) {
      jupHeaders['x-api-key'] = process.env.JUPITER_API_KEY;
    }
    const jupRes = await fetch(
      `https://api.jup.ag/tokens/v2/search?query=${encodeURIComponent(SKR_MINT)}`,
      { headers: jupHeaders, signal: AbortSignal.timeout(6000) }
    );
    if (jupRes.ok) {
      const jupList = (await jupRes.json()) as any[];
      const skrData = jupList.find((t: any) => t?.id === SKR_MINT);
      if (typeof skrData?.usdPrice === 'number' && skrData.usdPrice > 0) {
        prices['SKR'] = {
          symbol: 'SKR',
          usdPrice: skrData.usdPrice,
          change24hPct:
            typeof skrData?.stats24h?.priceChange === 'number'
              ? skrData.stats24h.priceChange
              : 0,
          logoUri:
            skrData.icon ||
            'https://static.datapi.jup.ag/token-icons/d7608795fa6ebae8109b54b8b6b693c7376e6c8b5e17a97334344f0f1363a14d.webp',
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

// Detailed token data from CoinGecko — used for analytics panel
export interface CoinGeckoTokenDetail {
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

const detailCache = new Map<string, { data: CoinGeckoTokenDetail; at: number }>();
const DETAIL_CACHE_TTL = 120_000;

export async function getCoinGeckoTokenDetail(
  coinGeckoIdOrMint: string
): Promise<CoinGeckoTokenDetail | null> {
  const cached = detailCache.get(coinGeckoIdOrMint);
  if (cached && Date.now() - cached.at < DETAIL_CACHE_TTL) return cached.data;

  const { baseUrl, headers } = getConfig();

  // Try as CoinGecko ID first, then as Solana contract address
  let json: any = null;

  // Check if it's a known CoinGecko ID (short slug) vs a Solana mint address (base58)
  const isMintAddress = coinGeckoIdOrMint.length > 30;

  if (isMintAddress) {
    try {
      const url = `${baseUrl}/coins/solana/contract/${coinGeckoIdOrMint}`;
      const res = await fetch(url, { headers, signal: AbortSignal.timeout(8000) });
      if (res.ok) json = await res.json();
    } catch {}
  }

  if (!json) {
    // Try known SOLANA_TOKENS map
    const knownEntry = Object.entries(SOLANA_TOKENS).find(
      ([, v]) => v.cgId === coinGeckoIdOrMint
    );
    const cgId = knownEntry ? knownEntry[1].cgId : coinGeckoIdOrMint;
    try {
      const url = `${baseUrl}/coins/${cgId}?localization=false&tickers=false&community_data=true&developer_data=false&sparkline=false`;
      const res = await fetch(url, { headers, signal: AbortSignal.timeout(8000) });
      if (res.ok) json = await res.json();
    } catch {}
  }

  if (!json) return null;

  const md = json.market_data ?? {};
  const detail: CoinGeckoTokenDetail = {
    id: json.id ?? '',
    symbol: json.symbol ?? '',
    name: json.name ?? '',
    image: json.image?.large ?? json.image?.small ?? '',
    currentPrice: md.current_price?.usd ?? 0,
    marketCap: md.market_cap?.usd ?? 0,
    marketCapRank: json.market_cap_rank ?? null,
    fdv: md.fully_diluted_valuation?.usd ?? 0,
    totalVolume: md.total_volume?.usd ?? 0,
    circulatingSupply: md.circulating_supply ?? 0,
    totalSupply: md.total_supply ?? null,
    maxSupply: md.max_supply ?? null,
    ath: md.ath?.usd ?? 0,
    athDate: md.ath_date?.usd ?? '',
    atl: md.atl?.usd ?? 0,
    atlDate: md.atl_date?.usd ?? '',
    priceChange1h: md.price_change_percentage_1h_in_currency?.usd ?? 0,
    priceChange24h: md.price_change_percentage_24h ?? 0,
    priceChange7d: md.price_change_percentage_7d ?? 0,
    priceChange14d: md.price_change_percentage_14d ?? 0,
    priceChange30d: md.price_change_percentage_30d ?? 0,
    priceChange1y: md.price_change_percentage_1y ?? 0,
    high24h: md.high_24h?.usd ?? 0,
    low24h: md.low_24h?.usd ?? 0,
    sentimentUp: json.sentiment_votes_up_percentage ?? 0,
    sentimentDown: json.sentiment_votes_down_percentage ?? 0,
    watchlistUsers: json.watchlist_portfolio_users ?? 0,
    description: (json.description?.en ?? '').slice(0, 300),
    categories: json.categories ?? [],
  };

  detailCache.set(coinGeckoIdOrMint, { data: detail, at: Date.now() });
  if (isMintAddress && detail.id) {
    detailCache.set(detail.id, { data: detail, at: Date.now() });
  }
  return detail;
}
