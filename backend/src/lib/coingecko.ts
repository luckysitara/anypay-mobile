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
const MAX_CACHE_ENTRIES = 2_000;

function setBounded<K, V>(map: Map<K, V>, key: K, value: V, maxSize = MAX_CACHE_ENTRIES) {
  if (!map.has(key) && map.size >= maxSize) {
    const oldest = map.keys().next().value;
    if (oldest !== undefined) map.delete(oldest);
  }
  map.set(key, value);
}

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

  // Fetch SKR (Solana Mobile Seeker) live price purely from CoinGecko Onchain API
  const SKR_MINT = 'SKRbvo6Gf7GondiT3BbTfuRDPqLWei4j2Qy2NPGZhW3';
  const SKR_LOGO =
    'https://coin-images.coingecko.com/coins/images/70974/large/seeker-logo.jpg?1764922774';
  try {
    const onchainPrices = await getOnchainTokenPrices([SKR_MINT]);
    const skrOnchain = onchainPrices[SKR_MINT];
    if (skrOnchain && skrOnchain.usdPrice > 0) {
      prices['SKR'] = {
        symbol: 'SKR',
        usdPrice: skrOnchain.usdPrice,
        change24hPct: skrOnchain.change24hPct,
        logoUri: SKR_LOGO,
      };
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
        setBounded(contractPriceCache, mint, { data: entry, at: now });
        result[mint] = entry;
      }
    } catch {
      // skip failed batch
    }
  }

  // Fallback to CoinGecko Onchain API (/onchain/simple/networks/solana/token_price)
  // for any long-tail Solana tokens not indexed in the main CoinGecko coin list
  const missingAfterSimple = uncached.filter((m) => !result[m] || result[m].usdPrice <= 0);
  if (missingAfterSimple.length > 0) {
    try {
      const onchainMap = await getOnchainTokenPrices(missingAfterSimple);
      for (const [mint, oc] of Object.entries(onchainMap)) {
        if (oc.usdPrice > 0) {
          const entry: ContractPriceData = {
            usdPrice: oc.usdPrice,
            change24hPct: oc.change24hPct,
          };
          setBounded(contractPriceCache, mint, { data: entry, at: now });
          result[mint] = entry;
        }
      }
    } catch {
      // non-fatal
    }
  }

  return result;
}

// ============================================================================
// CoinGecko Onchain API (GeckoTerminal / 51M+ long-tail DEX tokens on Solana)
// ============================================================================

export interface OnchainSimplePrice {
  usdPrice: number;
  change24hPct: number;
  volume24hUsd: number;
  marketCapUsd: number;
  totalReserveUsd: number;
}

export async function getOnchainTokenPrices(
  mintAddresses: string[]
): Promise<Record<string, OnchainSimplePrice>> {
  if (mintAddresses.length === 0) return {};
  const { baseUrl, headers } = getConfig();
  const out: Record<string, OnchainSimplePrice> = {};

  // CoinGecko onchain simple token_price supports up to 30 addresses per call
  for (let i = 0; i < mintAddresses.length; i += 30) {
    const batch = mintAddresses.slice(i, i + 30);
    const url =
      `${baseUrl}/onchain/simple/networks/solana/token_price/${batch.join(',')}` +
      `?include_market_cap=true&include_24hr_vol=true&include_24hr_price_change=true&include_total_reserve_in_usd=true`;
    try {
      const res = await fetch(url, { headers, signal: AbortSignal.timeout(8000) });
      if (!res.ok) continue;
      const json = (await res.json()) as any;
      const attrs = json?.data?.attributes ?? {};
      const tokenPrices: Record<string, string | null> = attrs.token_prices ?? {};
      const changes: Record<string, string | null> = attrs.h24_price_change_percentage ?? {};
      const vols: Record<string, string | null> = attrs.h24_volume_usd ?? {};
      const mcaps: Record<string, string | null> = attrs.market_cap_usd ?? {};
      const reserves: Record<string, string | null> = attrs.total_reserve_in_usd ?? {};

      for (const mint of batch) {
        const rawPrice = tokenPrices[mint];
        const usdPrice = rawPrice ? parseFloat(rawPrice) : 0;
        if (!Number.isFinite(usdPrice) || usdPrice <= 0) continue;
        out[mint] = {
          usdPrice,
          change24hPct: parseFloat(changes[mint] ?? '0') || 0,
          volume24hUsd: parseFloat(vols[mint] ?? '0') || 0,
          marketCapUsd: parseFloat(mcaps[mint] ?? '0') || 0,
          totalReserveUsd: parseFloat(reserves[mint] ?? '0') || 0,
        };
      }
    } catch {
      // skip failed batch
    }
  }

  return out;
}

// Batch token metadata & logos via CoinGecko Onchain (/onchain/networks/solana/tokens/multi/{addresses})
export interface OnchainTokenMeta {
  address: string;
  name: string;
  symbol: string;
  logoUri: string;
  isVerified: boolean;
  usdPrice: number;
  cachedAt: number;
}

const onchainTokenMetaCache = new Map<string, OnchainTokenMeta | null>();
const ONCHAIN_META_TTL = 30 * 60_000;

export async function getOnchainTokensMulti(
  mintAddresses: string[]
): Promise<Map<string, OnchainTokenMeta>> {
  const result = new Map<string, OnchainTokenMeta>();
  if (mintAddresses.length === 0) return result;

  const now = Date.now();
  const toFetch: string[] = [];

  for (const mint of mintAddresses) {
    const cached = onchainTokenMetaCache.get(mint);
    if (cached && now - cached.cachedAt < ONCHAIN_META_TTL) {
      result.set(mint, cached);
    } else if (cached === undefined) {
      toFetch.push(mint);
    }
  }

  if (toFetch.length === 0) return result;

  const { baseUrl, headers } = getConfig();
  for (let i = 0; i < toFetch.length; i += 30) {
    const batch = toFetch.slice(i, i + 30);
    const url = `${baseUrl}/onchain/networks/solana/tokens/multi/${batch.join(',')}`;
    try {
      const res = await fetch(url, { headers, signal: AbortSignal.timeout(8000) });
      if (!res.ok) continue;
      const json = (await res.json()) as any;
      const items: any[] = json?.data ?? [];
      const found = new Set<string>();

      for (const item of items) {
        const a = item?.attributes;
        const addr: string = a?.address ?? '';
        if (!addr) continue;
        found.add(addr);
        const img = typeof a.image_url === 'string' && a.image_url !== 'missing.png' ? a.image_url : '';
        const meta: OnchainTokenMeta = {
          address: addr,
          name: String(a.name ?? '').trim(),
          symbol: String(a.symbol ?? '').trim(),
          logoUri: img.startsWith('http') ? img : '',
          isVerified: Boolean(a.coingecko_coin_id),
          usdPrice: parseFloat(a.price_usd ?? '0') || 0,
          cachedAt: Date.now(),
        };
        onchainTokenMetaCache.set(addr, meta);
        result.set(addr, meta);
      }

      for (const m of batch) {
        if (!found.has(m)) onchainTokenMetaCache.set(m, null);
      }
    } catch {
      // non-fatal
    }
  }

  if (onchainTokenMetaCache.size > 5000) onchainTokenMetaCache.clear();
  return result;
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

export interface CoinGeckoOnchainAnalytics {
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
  // Security & Holder Intelligence (/info)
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
  // Top DEX Pool & Trading Activity (?include=top_pools)
  topPool: OnchainPoolSummary | null;
  topPoolsCount: number;
  // Top Holders (/top_holders)
  topHolders: OnchainTopHolder[];
  // Recent DEX Trades (/pools/{pool}/trades)
  recentTrades: OnchainRecentTrade[];
}

const onchainAnalyticsCache = new Map<
  string,
  { data: CoinGeckoOnchainAnalytics | null; at: number }
>();
const ONCHAIN_CACHE_TTL = 120_000;

export async function getOnchainTokenAnalytics(
  mint: string
): Promise<CoinGeckoOnchainAnalytics | null> {
  const cached = onchainAnalyticsCache.get(mint);
  if (cached && Date.now() - cached.at < ONCHAIN_CACHE_TTL) return cached.data;

  const { baseUrl, headers } = getConfig();
  const encoded = encodeURIComponent(mint);

  const [tokenRes, infoRes, holdersRes] = await Promise.all([
    fetch(`${baseUrl}/onchain/networks/solana/tokens/${encoded}?include=top_pools`, {
      headers,
      signal: AbortSignal.timeout(8000),
    })
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null),
    fetch(`${baseUrl}/onchain/networks/solana/tokens/${encoded}/info`, {
      headers,
      signal: AbortSignal.timeout(8000),
    })
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null),
    fetch(`${baseUrl}/onchain/networks/solana/tokens/${encoded}/top_holders`, {
      headers,
      signal: AbortSignal.timeout(8000),
    })
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null),
  ]);

  const tokenAttrs = (tokenRes as any)?.data?.attributes;
  const infoAttrs = (infoRes as any)?.data?.attributes;

  if (!tokenAttrs && !infoAttrs) {
    setBounded(onchainAnalyticsCache, mint, { data: null, at: Date.now() });
    return null;
  }

  const includedPools: any[] = Array.isArray((tokenRes as any)?.included)
    ? (tokenRes as any).included.filter((x: any) => x?.type === 'pool')
    : [];

  // Pick the deepest liquidity pool as topPool
  includedPools.sort(
    (a, b) =>
      (parseFloat(b?.attributes?.reserve_in_usd ?? '0') || 0) -
      (parseFloat(a?.attributes?.reserve_in_usd ?? '0') || 0)
  );
  const p = includedPools[0]?.attributes;

  const topPool: OnchainPoolSummary | null = p
    ? {
        address: p.address ?? '',
        name: p.name ?? '',
        poolCreatedAt: p.pool_created_at ?? null,
        reserveUsd: parseFloat(p.reserve_in_usd ?? '0') || 0,
        volume24hUsd: parseFloat(p.volume_usd?.h24 ?? '0') || 0,
        priceChange5m: parseFloat(p.price_change_percentage?.m5 ?? '0') || 0,
        priceChange1h: parseFloat(p.price_change_percentage?.h1 ?? '0') || 0,
        priceChange6h: parseFloat(p.price_change_percentage?.h6 ?? '0') || 0,
        priceChange24h: parseFloat(p.price_change_percentage?.h24 ?? '0') || 0,
        buys24h: Number(p.transactions?.h24?.buys ?? 0),
        sells24h: Number(p.transactions?.h24?.sells ?? 0),
        buyers24h: Number(p.transactions?.h24?.buyers ?? 0),
        sellers24h: Number(p.transactions?.h24?.sellers ?? 0),
        uniqueTraders24h: Number(p.transactions?.h24?.unique_traders ?? 0),
        buys1h: Number(p.transactions?.h1?.buys ?? 0),
        sells1h: Number(p.transactions?.h1?.sells ?? 0),
      }
    : null;

  const rawHolders: any[] = (holdersRes as any)?.data?.attributes?.holders ?? [];
  const topHolders: OnchainTopHolder[] = rawHolders.slice(0, 5).map((h: any, idx: number) => ({
    rank: Number(h.rank ?? idx + 1),
    address: String(h.address ?? ''),
    label: h.label ?? null,
    percentage: parseFloat(h.percentage ?? '0') || 0,
    valueUsd: parseFloat(h.value ?? '0') || 0,
  }));

  const normAuth = (v: unknown): 'yes' | 'no' | 'unknown' => {
    if (v === 'yes' || v === true) return 'yes';
    if (v === 'no' || v === false) return 'no';
    return 'unknown';
  };

  const rawTop10 = infoAttrs?.holders?.distribution_percentage?.top_10;
  const top10Num = rawTop10 != null ? parseFloat(String(rawTop10)) : NaN;
  const rawDevPct = infoAttrs?.developer_holding_percentage;
  const devPctNum = rawDevPct != null ? parseFloat(String(rawDevPct)) : NaN;

  // Fetch recent live DEX trades for the deepest pool (/onchain/networks/solana/pools/{pool}/trades)
  let recentTrades: OnchainRecentTrade[] = [];
  if (topPool?.address) {
    try {
      const trRes = await fetch(
        `${baseUrl}/onchain/networks/solana/pools/${encodeURIComponent(topPool.address)}/trades`,
        { headers, signal: AbortSignal.timeout(5000) }
      );
      if (trRes.ok) {
        const trJson = (await trRes.json()) as any;
        const rawTrades: any[] = trJson?.data ?? [];
        recentTrades = rawTrades
          .filter((t) => !t?.attributes?.is_anomalous)
          .slice(0, 6)
          .map((t) => {
            const a = t.attributes ?? {};
            const kind: 'buy' | 'sell' = a.kind === 'buy' ? 'buy' : 'sell';
            const priceUsd =
              kind === 'buy'
                ? parseFloat(a.price_to_in_usd ?? '0') || 0
                : parseFloat(a.price_from_in_usd ?? '0') || 0;
            return {
              kind,
              volumeUsd: parseFloat(a.volume_in_usd ?? '0') || 0,
              priceUsd,
              timestamp: String(a.block_timestamp ?? ''),
              txHash: String(a.tx_hash ?? ''),
              trader: String(a.tx_from_address ?? ''),
            };
          });
      }
    } catch {
      // non-fatal
    }
  }

  const data: CoinGeckoOnchainAnalytics = {
    address: tokenAttrs?.address ?? infoAttrs?.address ?? mint,
    name: tokenAttrs?.name ?? infoAttrs?.name ?? '',
    symbol: tokenAttrs?.symbol ?? infoAttrs?.symbol ?? '',
    decimals: Number(tokenAttrs?.decimals ?? infoAttrs?.decimals ?? 0),
    imageUrl:
      infoAttrs?.image?.large ??
      infoAttrs?.image_url ??
      tokenAttrs?.image_url ??
      '',
    coingeckoCoinId: tokenAttrs?.coingecko_coin_id ?? infoAttrs?.coingecko_coin_id ?? null,
    priceUsd: parseFloat(tokenAttrs?.price_usd ?? '0') || 0,
    fdvUsd: parseFloat(tokenAttrs?.fdv_usd ?? '0') || 0,
    marketCapUsd: parseFloat(tokenAttrs?.market_cap_usd ?? '0') || 0,
    totalReserveUsd: parseFloat(tokenAttrs?.total_reserve_in_usd ?? '0') || topPool?.reserveUsd || 0,
    volume24hUsd: parseFloat(tokenAttrs?.volume_usd?.h24 ?? '0') || topPool?.volume24hUsd || 0,
    gtScore: typeof infoAttrs?.gt_score === 'number' ? infoAttrs.gt_score : null,
    gtVerified: Boolean(infoAttrs?.gt_verified),
    holdersCount:
      typeof infoAttrs?.holders?.count === 'number' ? infoAttrs.holders.count : null,
    top10HoldersPct: Number.isFinite(top10Num) ? top10Num : null,
    mintAuthority: normAuth(infoAttrs?.mint_authority),
    freezeAuthority: normAuth(infoAttrs?.freeze_authority),
    isHoneypot: normAuth(infoAttrs?.is_honeypot),
    developerHoldingPct: Number.isFinite(devPctNum) ? devPctNum : null,
    websites: Array.isArray(infoAttrs?.websites) ? infoAttrs.websites.slice(0, 3) : [],
    twitterHandle: infoAttrs?.twitter_handle ?? null,
    description: String(infoAttrs?.description ?? '').slice(0, 300),
    topPool,
    topPoolsCount: includedPools.length,
    topHolders,
    recentTrades,
  };

  setBounded(onchainAnalyticsCache, mint, { data, at: Date.now() });
  return data;
}

// CoinGecko Onchain Wallet PnL (/onchain/wallets/{address}/pnl?networks=solana)
export interface OnchainWalletTokenStat {
  address: string;
  symbol: string;
  name: string;
  realizedPnlUsd: number;
  unrealizedPnlUsd: number | null;
  avgBuyPriceUsd: number | null;
  buyCount: number;
  sellCount: number;
}

export interface OnchainWalletPnl {
  totalRealizedPnlUsd: number;
  totalUnrealizedPnlUsd: number;
  totalTokensTracked: number;
  tokenStats: Record<string, OnchainWalletTokenStat>;
}

const walletPnlCache = new Map<string, { data: OnchainWalletPnl | null; at: number }>();
const WALLET_PNL_TTL = 60_000;

export async function getOnchainWalletPnl(
  walletAddress: string
): Promise<OnchainWalletPnl | null> {
  const cached = walletPnlCache.get(walletAddress);
  if (cached && Date.now() - cached.at < WALLET_PNL_TTL) return cached.data;

  const { baseUrl, headers } = getConfig();
  try {
    const url = `${baseUrl}/onchain/wallets/${encodeURIComponent(walletAddress)}/pnl?networks=solana`;
    const res = await fetch(url, { headers, signal: AbortSignal.timeout(8000) });
    if (!res.ok) return null;
    const json = (await res.json()) as any;
    const attrs = json?.data?.attributes;
    if (!attrs) return null;

    const tokenStats: Record<string, OnchainWalletTokenStat> = {};
    for (const ts of attrs.token_stats ?? []) {
      if (!ts?.address) continue;
      const unreal = ts.unrealized_pnl_usd != null ? parseFloat(String(ts.unrealized_pnl_usd)) : NaN;
      const avgBuy =
        ts.average_buy_price_usd != null ? parseFloat(String(ts.average_buy_price_usd)) : NaN;
      tokenStats[ts.address] = {
        address: ts.address,
        symbol: ts.symbol ?? '',
        name: ts.name ?? '',
        realizedPnlUsd: parseFloat(String(ts.realized_pnl_usd ?? '0')) || 0,
        unrealizedPnlUsd: Number.isFinite(unreal) ? unreal : null,
        avgBuyPriceUsd: Number.isFinite(avgBuy) ? avgBuy : null,
        buyCount: Number(ts.total_buy_count ?? 0),
        sellCount: Number(ts.total_sell_count ?? 0),
      };
    }

    const result: OnchainWalletPnl = {
      totalRealizedPnlUsd: parseFloat(String(attrs.total_realized_pnl_usd ?? '0')) || 0,
      totalUnrealizedPnlUsd: parseFloat(String(attrs.total_unrealized_pnl_usd ?? '0')) || 0,
      totalTokensTracked: Number(attrs.total_tokens ?? 0),
      tokenStats,
    };

    setBounded(walletPnlCache, walletAddress, { data: result, at: Date.now() });
    return result;
  } catch {
    return null;
  }
}

// CoinGecko Onchain Wallet Trades (/onchain/networks/solana/wallets/{address}/trades)
export interface OnchainWalletTrade {
  kind: 'buy' | 'sell';
  dex: string;
  fromTokenAddress: string;
  toTokenAddress: string;
  fromAmount: number;
  toAmount: number;
  volumeUsd: number;
  timestamp: string;
  txHash: string;
}

const walletTradesCache = new Map<string, { data: OnchainWalletTrade[]; at: number }>();
const WALLET_TRADES_TTL = 60_000;

export async function getOnchainWalletTrades(
  walletAddress: string
): Promise<OnchainWalletTrade[]> {
  const cached = walletTradesCache.get(walletAddress);
  if (cached && Date.now() - cached.at < WALLET_TRADES_TTL) return cached.data;

  const { baseUrl, headers } = getConfig();
  try {
    const url = `${baseUrl}/onchain/networks/solana/wallets/${encodeURIComponent(walletAddress)}/trades`;
    const res = await fetch(url, { headers, signal: AbortSignal.timeout(8000) });
    if (!res.ok) return [];
    const json = (await res.json()) as any;
    const raw: any[] = json?.data ?? [];
    const trades: OnchainWalletTrade[] = raw
      .filter((t) => !t?.attributes?.is_anomalous)
      .slice(0, 10)
      .map((t) => {
        const a = t.attributes ?? {};
        return {
          kind: a.kind === 'buy' ? 'buy' : 'sell',
          dex: String(a.pool_dex ?? 'solana'),
          fromTokenAddress: String(a.from_token_address ?? ''),
          toTokenAddress: String(a.to_token_address ?? ''),
          fromAmount: parseFloat(a.from_token_amount ?? '0') || 0,
          toAmount: parseFloat(a.to_token_amount ?? '0') || 0,
          volumeUsd: parseFloat(a.volume_in_usd ?? '0') || 0,
          timestamp: String(a.block_timestamp ?? ''),
          txHash: String(a.tx_hash ?? ''),
        };
      });

    setBounded(walletTradesCache, walletAddress, { data: trades, at: Date.now() });
    return trades;
  } catch {
    return [];
  }
}

// Trending Long-Tail Solana DEX Pools (/onchain/networks/solana/trending_pools)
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

let cachedTrending: { data: TrendingSolanaPool[]; at: number } | null = null;
const TRENDING_TTL = 60_000;

export async function getTrendingSolanaPools(): Promise<TrendingSolanaPool[]> {
  if (cachedTrending && Date.now() - cachedTrending.at < TRENDING_TTL) {
    return cachedTrending.data;
  }

  const { baseUrl, headers } = getConfig();
  try {
    const url = `${baseUrl}/onchain/networks/solana/trending_pools?include=base_token`;
    const res = await fetch(url, { headers, signal: AbortSignal.timeout(8000) });
    if (!res.ok) return cachedTrending?.data ?? [];
    const json = (await res.json()) as any;
    const pools: any[] = json?.data ?? [];
    const included: any[] = json?.included ?? [];

    const tokenById = new Map<string, any>();
    for (const item of included) {
      if (item?.type === 'token' && item?.id) {
        tokenById.set(item.id, item.attributes);
      }
    }

    const seen = new Set<string>();
    const results: TrendingSolanaPool[] = [];

    for (const pool of pools) {
      const baseRef: string | undefined = pool?.relationships?.base_token?.data?.id;
      const tAttrs = baseRef ? tokenById.get(baseRef) : null;
      const mintAddress: string =
        tAttrs?.address ?? (baseRef ? baseRef.replace(/^solana_/, '') : '');
      if (!mintAddress || seen.has(mintAddress)) continue;
      seen.add(mintAddress);

      const a = pool?.attributes ?? {};
      const symbolFromPair = String(a.name ?? '').split('/')[0]?.trim() ?? '';
      results.push({
        poolAddress: String(a.address ?? ''),
        mintAddress,
        symbol: tAttrs?.symbol || symbolFromPair || mintAddress.slice(0, 6),
        name: tAttrs?.name || symbolFromPair || mintAddress.slice(0, 8),
        pairName: String(a.name ?? ''),
        imageUrl: tAttrs?.image_url || '',
        priceUsd: parseFloat(a.base_token_price_usd ?? '0') || 0,
        change24hPct: parseFloat(a.price_change_percentage?.h24 ?? '0') || 0,
        volume24hUsd: parseFloat(a.volume_usd?.h24 ?? '0') || 0,
        reserveUsd: parseFloat(a.reserve_in_usd ?? '0') || 0,
        buys24h: Number(a.transactions?.h24?.buys ?? 0),
        sells24h: Number(a.transactions?.h24?.sells ?? 0),
      });
      if (results.length >= 10) break;
    }

    cachedTrending = { data: results, at: Date.now() };
    return results;
  } catch {
    return cachedTrending?.data ?? [];
  }
}

export async function getOnchainPoolOhlcv(
  poolAddress: string,
  days: number
): Promise<number[][]> {
  const { baseUrl, headers } = getConfig();
  let timeframe: 'minute' | 'hour' | 'day' = 'hour';
  let aggregate = 4;
  let limit = 42; // 7d @ 4h

  if (days <= 1) {
    timeframe = 'minute';
    aggregate = 15;
    limit = 96;
  } else if (days <= 7) {
    timeframe = 'hour';
    aggregate = 4;
    limit = 42;
  } else if (days <= 30) {
    timeframe = 'hour';
    aggregate = 12;
    limit = 60;
  } else {
    timeframe = 'day';
    aggregate = 1;
    limit = Math.min(days, 90);
  }

  const url = `${baseUrl}/onchain/networks/solana/pools/${encodeURIComponent(poolAddress)}/ohlcv/${timeframe}?aggregate=${aggregate}&limit=${limit}`;
  const res = await fetch(url, { headers, signal: AbortSignal.timeout(8000) });
  if (!res.ok) {
    throw new Error(`CoinGecko Onchain OHLCV HTTP ${res.status}`);
  }
  const json = (await res.json()) as any;
  const rawList: number[][] = json?.data?.attributes?.ohlcv_list ?? [];
  // Returns newest-first [tsSec, open, high, low, close, vol]; normalize to ascending [tsMs, o, h, l, c]
  return rawList
    .slice()
    .reverse()
    .map((c) => [c[0] * 1000, c[1], c[2], c[3], c[4]]);
}

export interface OnchainSearchResult {
  id: string;
  mintAddress: string;
  symbol: string;
  name: string;
  thumb: string;
  market_cap_rank: number | null;
  priceUsd: number;
  reserveUsd: number;
  isOnchain: boolean;
}

export async function searchOnchainSolanaTokens(
  query: string
): Promise<OnchainSearchResult[]> {
  const trimmed = query.trim();
  if (!trimmed) return [];
  const { baseUrl, headers } = getConfig();

  // If user pasted a Solana mint address, look it up directly on CoinGecko Onchain
  const isMint = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(trimmed);
  if (isMint) {
    const oc = await getOnchainTokenAnalytics(trimmed).catch(() => null);
    if (oc) {
      return [
        {
          id: oc.coingeckoCoinId || `solana:${oc.address}`,
          mintAddress: oc.address,
          symbol: oc.symbol,
          name: oc.name,
          thumb: oc.imageUrl,
          market_cap_rank: null,
          priceUsd: oc.priceUsd,
          reserveUsd: oc.totalReserveUsd,
          isOnchain: true,
        },
      ];
    }
  }

  try {
    const url = `${baseUrl}/onchain/search/pools?query=${encodeURIComponent(trimmed)}&network=solana&include=base_token`;
    const res = await fetch(url, { headers, signal: AbortSignal.timeout(6000) });
    if (!res.ok) return [];
    const json = (await res.json()) as any;
    const pools: any[] = json?.data ?? [];
    const included: any[] = json?.included ?? [];

    const tokenById = new Map<string, any>();
    for (const item of included) {
      if (item?.type === 'token' && item?.id) {
        tokenById.set(item.id, item.attributes);
      }
    }

    const seenMints = new Set<string>();
    const results: OnchainSearchResult[] = [];

    for (const pool of pools) {
      const baseRef: string | undefined = pool?.relationships?.base_token?.data?.id;
      const tokenAttrs = baseRef ? tokenById.get(baseRef) : null;
      const mintAddress: string =
        tokenAttrs?.address ?? (baseRef ? baseRef.replace(/^solana_/, '') : '');
      if (!mintAddress || seenMints.has(mintAddress)) continue;
      seenMints.add(mintAddress);

      const attrs = pool?.attributes ?? {};
      const symbolFromPair = String(attrs.name ?? '').split('/')[0]?.trim() ?? '';

      results.push({
        id: tokenAttrs?.coingecko_coin_id || `solana:${mintAddress}`,
        mintAddress,
        symbol: tokenAttrs?.symbol || symbolFromPair || mintAddress.slice(0, 6),
        name: tokenAttrs?.name || symbolFromPair || mintAddress.slice(0, 8),
        thumb: tokenAttrs?.image_url || '',
        market_cap_rank: null,
        priceUsd: parseFloat(attrs.base_token_price_usd ?? '0') || 0,
        reserveUsd: parseFloat(attrs.reserve_in_usd ?? '0') || 0,
        isOnchain: true,
      });

      if (results.length >= 10) break;
    }

    return results;
  } catch {
    return [];
  }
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
