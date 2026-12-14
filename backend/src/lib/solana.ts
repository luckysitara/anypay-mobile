import {
  Connection,
  Keypair,
  PublicKey,
  SystemProgram,
  Transaction,
  TransactionInstruction,
} from '@solana/web3.js';
import {
  createAssociatedTokenAccountInstruction,
  createTransferInstruction,
  getAssociatedTokenAddress,
} from '@solana/spl-token';
import { buildJupiterSwapTx, JupiterQuoteResponse } from './jupiter.js';

export type Cluster = 'devnet' | 'mainnet-beta';

export const NATIVE_SOL_MINT = 'So11111111111111111111111111111111111111112';

export const USDC_MINT_BY_CLUSTER: Record<Cluster, string> = {
  'mainnet-beta': 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
  devnet: '4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU',
};

const MEMO_PROGRAM_ID = new PublicKey('MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr');
const SPL_TOKEN_PROGRAM_ID = new PublicKey('TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA');
const SPL_TOKEN_2022_PROGRAM_ID = new PublicKey('TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb');

export interface KnownTokenMeta {
  symbol: string;
  name: string;
  logoUri: string;
  decimals: number;
  isSeekerGenesisToken?: boolean;
}

export const KNOWN_MINTS: Record<string, KnownTokenMeta> = {
  [NATIVE_SOL_MINT]: {
    symbol: 'SOL',
    name: 'Solana',
    logoUri: 'https://assets.coingecko.com/coins/images/4128/small/solana.png',
    decimals: 9,
  },
  EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v: {
    symbol: 'USDC',
    name: 'USD Coin',
    logoUri: 'https://assets.coingecko.com/coins/images/6319/small/usdc.png',
    decimals: 6,
  },
  '4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU': {
    symbol: 'USDC',
    name: 'USD Coin (Devnet)',
    logoUri: 'https://assets.coingecko.com/coins/images/6319/small/usdc.png',
    decimals: 6,
  },
  Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB: {
    symbol: 'USDT',
    name: 'Tether',
    logoUri: 'https://assets.coingecko.com/coins/images/325/small/Tether.png',
    decimals: 6,
  },
  DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263: {
    symbol: 'BONK',
    name: 'Bonk',
    logoUri: 'https://assets.coingecko.com/coins/images/28600/small/bonk.jpg',
    decimals: 5,
  },
  JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN: {
    symbol: 'JUP',
    name: 'Jupiter',
    logoUri: 'https://assets.coingecko.com/coins/images/34188/small/jup.png',
    decimals: 6,
  },
  EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm: {
    symbol: 'WIF',
    name: 'dogwifhat',
    logoUri: 'https://assets.coingecko.com/coins/images/33566/small/dogwifhat.jpg',
    decimals: 6,
  },
  '4k3Dyjzvzp8eMZWUXbBCjEvwSkkk59S5iCNLY3QrkX6R': {
    symbol: 'RAY',
    name: 'Raydium',
    logoUri: 'https://assets.coingecko.com/coins/images/13928/small/PSigc4ie_400x400.jpg',
    decimals: 6,
  },
  HZ1JovNiVvGrGNiiYvEozEVgZ58xaU3RKwX8eACQBCt3: {
    symbol: 'PYTH',
    name: 'Pyth Network',
    logoUri: 'https://assets.coingecko.com/coins/images/31924/small/pyth.png',
    decimals: 6,
  },
  hntyVP6YFm1Hg25TN9WGLqM12b8TQmcknKrdu1oxWux: {
    symbol: 'HNT',
    name: 'Helium',
    logoUri: 'https://assets.coingecko.com/coins/images/4284/small/Helium_HNT.png',
    decimals: 8,
  },
  jtojtomepa8beP8AuQc6eXt5FriJwfFMwQx2v2f9mCL: {
    symbol: 'JITO',
    name: 'Jito',
    logoUri: 'https://assets.coingecko.com/coins/images/33228/small/jto.png',
    decimals: 9,
  },
  '85VBFQZC9TZkfaptBWjvUw7YbZjy52A6mjtPGjstQAmQ': {
    symbol: 'W',
    name: 'Wormhole',
    logoUri: 'https://assets.coingecko.com/coins/images/35087/small/womrhole_logo_full_color_rgb_2000px_72ppi_fb766ac85a.png',
    decimals: 6,
  },
  orcaEKTdK7LKz57vaAYr9QeNsVEPfiu6QeMU1kektZE: {
    symbol: 'ORCA',
    name: 'Orca',
    logoUri: 'https://assets.coingecko.com/coins/images/17547/small/Orca_Logo.png',
    decimals: 6,
  },
  EchesyfXePKdLtoiZSL8pBe8Myagber5SZE76HPkV6xSW: {
    symbol: 'FIDA',
    name: 'Bonfida',
    logoUri: 'https://assets.coingecko.com/coins/images/13395/small/bonfida.png',
    decimals: 6,
  },
  MNDEFzGvMt87ueuHvVU9VcTqsAP5b3fTGPsHuuPA5ey: {
    symbol: 'MNDE',
    name: 'Marinade',
    logoUri: 'https://assets.coingecko.com/coins/images/18867/small/MNDE.png',
    decimals: 9,
  },
  rndrizKT3MK1iimdxRdWabcF7Zg7AR5T4nud4EkHBof: {
    symbol: 'RNDR',
    name: 'Render',
    logoUri: 'https://assets.coingecko.com/coins/images/11636/small/rndr.png',
    decimals: 8,
  },
  BPxxfRCXkUVhig4HS1Lh7kZqV6SPJhzfEk4x6fVBjPCy: {
    symbol: 'BP',
    name: 'Backpack',
    logoUri: 'https://static.datapi.jup.ag/token-icons/2336683fadbe8e29c80aa89749602226145d97673ea0f05e5e791313c3409f48.webp',
    decimals: 9,
  },
  BPSoLzmLQn47EP5aa7jmFngRL8KC3TWAeAwXwZD8ip3P: {
    symbol: 'bpSOL',
    name: 'Backpack Staked SOL',
    logoUri: 'https://static.datapi.jup.ag/token-icons/608a23db8160ed1a7cd6efef4b99107be4a44d6dcb51008024a93c2d8bc55237.webp',
    decimals: 9,
  },
  J1toso1uCk3RLmjorhTtrVwY9HJ7X8V9yYac6Y7kGCPn: {
    symbol: 'JitoSOL',
    name: 'Jito Staked SOL',
    logoUri: 'https://static.datapi.jup.ag/token-icons/86932ec91f48cf380c8b694112b68ec9c18528deecfb82b11a88dadd927c2c6e.webp',
    decimals: 9,
  },
  mSoLzYCxHdYgdzU16g5QSh3i5K3z3KZK7ytfqcJm7So: {
    symbol: 'mSOL',
    name: 'Marinade Staked SOL',
    logoUri: 'https://assets.coingecko.com/coins/images/17752/small/mSOL.png',
    decimals: 9,
  },
  '2b1kV6DkPAnxd5ixfnxCpjxmKwqjjaYmCZfHsFu24GXo': {
    symbol: 'PYUSD',
    name: 'PayPal USD',
    logoUri: 'https://assets.coingecko.com/coins/images/31212/small/PYUSD_Logo_%282%29.png',
    decimals: 6,
  },
  SKRbvo6Gf7GondiT3BbTfuRDPqLWei4j2Qy2NPGZhW3: {
    symbol: 'SKR',
    name: 'Seeker',
    logoUri: 'https://static.datapi.jup.ag/token-icons/d7608795fa6ebae8109b54b8b6b693c7376e6c8b5e17a97334344f0f1363a14d.webp',
    decimals: 6,
  },
  SKRzR7HrgiKwTBQCMXGrPAMzo8H7pMFNhQzAjP6irCo: {
    symbol: 'SKR',
    name: 'Seeker Genesis',
    logoUri: 'https://arweave.net/MJrDkiJTmXMg1V6_YGcaGBit3dEbUfFCJnUbmBaRO64',
    decimals: 0,
    isSeekerGenesisToken: true,
  },
};

interface JupTokenMeta {
  name: string;
  symbol: string;
  logoURI: string;
  isVerified: boolean;
  usdPrice: number;
  change24hPct: number;
  cachedAt: number;
}

// Per-mint cache (30 min TTL) backed by Jupiter Tokens API v2
const jupiterMintCache = new Map<string, JupTokenMeta | null>();
const JUPITER_MINT_TTL = 30 * 60_000;

/**
 * Normalize logo URLs so Android/iOS React Native <Image> can reliably render them:
 * - Converts ipfs:// and ar:// gateways to HTTPS
 * - Filters out .svg URLs (unsupported by native RN <Image> without SVG parser)
 */
function normalizeLogoUrl(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  let url = raw.trim();
  if (!url) return '';
  if (url.startsWith('ipfs://')) {
    url = `https://ipfs.io/ipfs/${url.slice(7).replace(/^ipfs\//, '')}`;
  } else if (url.startsWith('ar://')) {
    url = `https://arweave.net/${url.slice(5)}`;
  }
  if (!/^https?:\/\//i.test(url)) return '';
  // Native React Native <Image> cannot render SVG files
  if (/\.svg(\?.*)?$/i.test(url)) return '';
  return url;
}

async function fetchJupiterTokensV2(
  mints: string[]
): Promise<Map<string, JupTokenMeta>> {
  const result = new Map<string, JupTokenMeta>();
  const now = Date.now();
  const toFetch: string[] = [];

  for (const mint of mints) {
    const cached = jupiterMintCache.get(mint);
    if (cached !== undefined && cached !== null && now - cached.cachedAt < JUPITER_MINT_TTL) {
      result.set(mint, cached);
    } else if (cached === undefined) {
      toFetch.push(mint);
    } else if (cached === null) {
      // Negative-cached miss for a short window; skip refetching immediately
      continue;
    } else {
      toFetch.push(mint);
    }
  }

  if (toFetch.length === 0) return result;

  const apiKey = (process.env.JUPITER_API_KEY || '').trim();
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (apiKey) headers['x-api-key'] = apiKey;

  // Query each mint individually — Jupiter search API doesn't support batch queries
  // Run up to 10 in parallel to avoid rate limiting
  const CONCURRENCY = 10;
  for (let i = 0; i < toFetch.length; i += CONCURRENCY) {
    const batch = toFetch.slice(i, i + CONCURRENCY);
    await Promise.all(
      batch.map(async (mint) => {
        try {
          const url = `https://api.jup.ag/tokens/v2/search?query=${encodeURIComponent(mint)}`;
          const res = await fetch(url, {
            headers,
            signal: AbortSignal.timeout(6000),
          });
          if (!res.ok) {
            jupiterMintCache.set(mint, null);
            return;
          }
          const list = (await res.json()) as Array<{
            id?: string;
            symbol?: string;
            name?: string;
            icon?: string;
            isVerified?: boolean;
            usdPrice?: number;
            stats24h?: { priceChange?: number };
          }>;

          const match = list.find((item) => item?.id === mint);
          if (match) {
            const meta: JupTokenMeta = {
              name: match.name ?? '',
              symbol: match.symbol ?? '',
              logoURI: normalizeLogoUrl(match.icon),
              isVerified: Boolean(match.isVerified),
              usdPrice: typeof match.usdPrice === 'number' ? match.usdPrice : 0,
              change24hPct:
                typeof match.stats24h?.priceChange === 'number' ? match.stats24h.priceChange : 0,
              cachedAt: Date.now(),
            };
            jupiterMintCache.set(mint, meta);
            result.set(mint, meta);
          } else {
            jupiterMintCache.set(mint, null);
          }
        } catch {
          jupiterMintCache.set(mint, null);
        }
      })
    );
  }

  if (jupiterMintCache.size > 5000) jupiterMintCache.clear();
  return result;
}

export function parseCluster(raw?: string): Cluster {
  return raw === 'devnet' ? 'devnet' : 'mainnet-beta';
}

export function getRpcUrl(cluster: Cluster): string {
  if (cluster === 'devnet') {
    return (process.env.SOLANA_DEVNET_RPC_URL || '').trim() || 'https://api.devnet.solana.com';
  }
  return (process.env.SOLANA_MAINNET_RPC_URL || '').trim() || 'https://api.mainnet-beta.solana.com';
}

export function getConnection(cluster: Cluster): Connection {
  return new Connection(getRpcUrl(cluster), 'confirmed');
}

export function isValidAddress(addr: string): boolean {
  try {
    const pk = new PublicKey(addr.trim());
    return pk.toBase58() === addr.trim();
  } catch {
    return false;
  }
}

export function generateReferenceKey(): string {
  return Keypair.generate().publicKey.toBase58();
}

export async function getWalletTokenBalances(address: string, cluster: Cluster) {
  const conn = getConnection(cluster);
  const owner = new PublicKey(address);

  const [lamports, splRes, token2022Res] = await Promise.all([
    conn.getBalance(owner, 'confirmed'),
    conn.getParsedTokenAccountsByOwner(owner, { programId: SPL_TOKEN_PROGRAM_ID }, 'confirmed'),
    conn
      .getParsedTokenAccountsByOwner(owner, { programId: SPL_TOKEN_2022_PROGRAM_ID }, 'confirmed')
      .catch(() => ({ value: [] })),
  ]);

  const solMeta = KNOWN_MINTS[NATIVE_SOL_MINT];
  const tokens: Array<{
    symbol: string;
    name: string;
    mintAddress: string;
    logoUri: string;
    decimals: number;
    isNative: boolean;
    balance: number;
    safetyStatus: 'verified_safe' | 'caution' | 'blocked';
    safetySummary: string;
    isSeekerGenesisToken: boolean;
    jupUsdPrice?: number;
    jupChange24hPct?: number;
  }> = [
    {
      symbol: solMeta.symbol,
      name: solMeta.name,
      mintAddress: NATIVE_SOL_MINT,
      logoUri: solMeta.logoUri,
      decimals: 9,
      isNative: true,
      balance: Number(lamports) / 1e9,
      safetyStatus: 'verified_safe',
      safetySummary: 'Native SOL',
      isSeekerGenesisToken: false,
    },
  ];

  const merged = new Map<string, (typeof tokens)[number]>();
  const allAccounts = [...splRes.value, ...token2022Res.value];

  for (const acc of allAccounts) {
    const info = (acc.account.data as any)?.parsed?.info;
    if (!info?.tokenAmount) continue;
    const uiAmount = Number(info.tokenAmount.uiAmount ?? 0);
    if (uiAmount <= 0) continue;

    const mint: string = info.mint;
    const decimals = Number(info.tokenAmount.decimals ?? 6);
    const existing = merged.get(mint);
    if (existing) {
      existing.balance += uiAmount;
      continue;
    }

    const known = KNOWN_MINTS[mint];
    merged.set(mint, {
      symbol: known?.symbol ?? mint.slice(0, 4).toUpperCase(),
      name: known?.name ?? `Token ${mint.slice(0, 4)}...${mint.slice(-4)}`,
      mintAddress: mint,
      logoUri: known?.logoUri ?? '',
      decimals,
      isNative: false,
      balance: uiAmount,
      safetyStatus: known ? 'verified_safe' : 'caution',
      safetySummary: known ? `Verified ${known.symbol}` : 'Unverified SPL mint',
      isSeekerGenesisToken: Boolean(known?.isSeekerGenesisToken),
    });
  }

  for (const t of merged.values()) tokens.push(t);

  // Fetch metadata for tokens without logos — Jupiter Tokens API v2 + Helius DAS in parallel
  const needsMeta = tokens.filter((t) => (!t.logoUri || t.name.startsWith('Token ')) && !t.isNative);
  if (needsMeta.length > 0) {
    const mintIds = needsMeta.map((t) => t.mintAddress);

    // Source 1: Jupiter Tokens API v2 (fast CDN icons + verified status + live prices)
    // Source 2: Helius DAS getAssetBatch (on-chain Metaplex & Token-2022 metadata + Helius CDN)
    const [jupResult, dasResult] = await Promise.all([
      fetchJupiterTokensV2(mintIds),
      (async () => {
        const metaMap = new Map<
          string,
          { name: string; symbol: string; image: string; jsonUri: string }
        >();
        try {
          const rpcUrl = getRpcUrl(cluster);
          const dasRes = await fetch(rpcUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              jsonrpc: '2.0',
              id: 'das-batch',
              method: 'getAssetBatch',
              params: { ids: mintIds },
            }),
            signal: AbortSignal.timeout(8000),
          });
          if (!dasRes.ok) return metaMap;
          const dasJson = (await dasRes.json()) as any;
          const assets: any[] = Array.isArray(dasJson?.result) ? dasJson.result : [];
          for (const asset of assets) {
            if (!asset || typeof asset !== 'object') continue;
            const id: string = asset.id ?? '';
            if (!id) continue;
            const content = asset.content;
            const meta = content?.metadata;
            const tokenInfo = asset.token_info;
            // Prefer Helius fast CDN image first, then raw links/files/metadata image
            const candidates = [
              content?.files?.[0]?.cdn_uri,
              content?.links?.image,
              content?.files?.[0]?.uri,
              meta?.image,
            ];
            let image = '';
            for (const c of candidates) {
              const clean = normalizeLogoUrl(c);
              if (clean) {
                image = clean;
                break;
              }
            }
            const name = String(meta?.name || '').trim();
            const symbol = String(meta?.symbol || tokenInfo?.symbol || '').trim();
            const jsonUri = normalizeLogoUrl(content?.json_uri);
            if (symbol || name || image || jsonUri) {
              metaMap.set(id, { name, symbol, image, jsonUri });
            }
          }
          return metaMap;
        } catch {
          return metaMap;
        }
      })(),
    ]);

    // Apply metadata: prefer Jupiter v2 fast CDN icons first, then Helius DAS CDN/image
    const needJsonUriFetch: Array<{ token: (typeof tokens)[number]; jsonUri: string }> = [];

    for (const t of tokens) {
      if (t.isNative) continue;
      const jup = jupResult.get(t.mintAddress);
      const das = dasResult.get(t.mintAddress);

      if (!t.logoUri) {
        t.logoUri = jup?.logoURI || das?.image || '';
      }
      if (t.symbol === t.mintAddress.slice(0, 4).toUpperCase()) {
        t.symbol = jup?.symbol || das?.symbol || t.symbol;
      }
      if (t.name.startsWith('Token ')) {
        t.name = jup?.name || das?.name || t.name;
      }
      if (jup?.isVerified && t.safetyStatus !== 'verified_safe') {
        t.safetyStatus = 'verified_safe';
        t.safetySummary = `Verified ${t.symbol}`;
      }
      if (jup?.usdPrice && jup.usdPrice > 0) {
        t.jupUsdPrice = jup.usdPrice;
        t.jupChange24hPct = jup.change24hPct;
      }

      if (!t.logoUri && das?.jsonUri && needJsonUriFetch.length < 12) {
        needJsonUriFetch.push({ token: t, jsonUri: das.jsonUri });
      }
    }

    // Third-pass fallback: fetch off-chain json_uri metadata for tokens where DAS didn't inline the image
    if (needJsonUriFetch.length > 0) {
      await Promise.all(
        needJsonUriFetch.map(async ({ token, jsonUri }) => {
          try {
            const res = await fetch(jsonUri, {
              headers: { Accept: 'application/json' },
              signal: AbortSignal.timeout(2500),
            });
            if (!res.ok) return;
            const metaJson = (await res.json()) as any;
            const img = normalizeLogoUrl(metaJson?.image);
            if (img) token.logoUri = img;
            if (token.symbol === token.mintAddress.slice(0, 4).toUpperCase() && metaJson?.symbol) {
              token.symbol = String(metaJson.symbol).trim();
            }
            if (token.name.startsWith('Token ') && metaJson?.name) {
              token.name = String(metaJson.name).trim();
            }
          } catch {
            // Ignore slow/dead third-party metadata hosts
          }
        })
      );
    }
  }

  return tokens;
}

export async function getWalletActivity(address: string, cluster: Cluster, limit = 15) {
  const conn = getConnection(cluster);
  const sigs = await conn.getSignaturesForAddress(
    new PublicKey(address),
    { limit: Math.min(Math.max(limit, 1), 30) },
    'confirmed'
  );
  return sigs.map((s) => ({
    signature: s.signature,
    blockTimeMillis: (s.blockTime ?? Math.floor(Date.now() / 1000)) * 1000,
    err: Boolean(s.err),
    memo: s.memo ?? null,
  }));
}

export async function checkReferenceConfirmed(referenceKey: string, cluster: Cluster) {
  const conn = getConnection(cluster);
  const sigs = await conn.getSignaturesForAddress(
    new PublicKey(referenceKey),
    { limit: 1 },
    'confirmed'
  );
  if (sigs.length === 0) {
    return { found: false, confirmed: false, signature: null as string | null };
  }
  const latest = sigs[0];
  if (latest.err) {
    return { found: false, confirmed: false, signature: null as string | null };
  }
  const confirmed =
    latest.confirmationStatus === 'confirmed' || latest.confirmationStatus === 'finalized';
  return { found: true, confirmed, signature: latest.signature };
}

export async function buildTransferTx(params: {
  cluster: Cluster;
  sender: string;
  recipient: string;
  uiAmount: number;
  splMint?: string;
  decimals?: number;
  reference?: string;
  memo?: string;
}) {
  const conn = getConnection(params.cluster);
  const senderPubkey = new PublicKey(params.sender);
  const recipientPubkey = new PublicKey(params.recipient);

  let resolvedDecimals = 9;
  if (params.splMint) {
    if (typeof params.decimals === 'number') {
      resolvedDecimals = params.decimals;
    } else if (KNOWN_MINTS[params.splMint]) {
      resolvedDecimals = KNOWN_MINTS[params.splMint].decimals;
    } else {
      const supply = await conn.getTokenSupply(new PublicKey(params.splMint), 'confirmed');
      resolvedDecimals = supply.value.decimals;
    }
  }

  const baseUnits = BigInt(Math.round(params.uiAmount * Math.pow(10, resolvedDecimals)));
  if (baseUnits <= 0n) {
    throw new Error('Transfer amount is too small.');
  }

  const tx = new Transaction();
  let transferIx: TransactionInstruction;

  if (params.splMint) {
    const mintPubkey = new PublicKey(params.splMint);
    const senderAta = await getAssociatedTokenAddress(mintPubkey, senderPubkey);
    const recipientAta = await getAssociatedTokenAddress(mintPubkey, recipientPubkey);

    const [senderAtaInfo, recipientAtaInfo] = await Promise.all([
      conn.getAccountInfo(senderAta, 'confirmed'),
      conn.getAccountInfo(recipientAta, 'confirmed'),
    ]);

    if (!senderAtaInfo) {
      throw new Error('Sender wallet does not hold an account for this SPL token.');
    }
    if (!recipientAtaInfo) {
      tx.add(
        createAssociatedTokenAccountInstruction(
          senderPubkey,
          recipientAta,
          recipientPubkey,
          mintPubkey
        )
      );
    }

    transferIx = createTransferInstruction(senderAta, recipientAta, senderPubkey, baseUnits);
  } else {
    transferIx = SystemProgram.transfer({
      fromPubkey: senderPubkey,
      toPubkey: recipientPubkey,
      lamports: baseUnits,
    });
  }

  if (params.reference && isValidAddress(params.reference)) {
    transferIx.keys.push({
      pubkey: new PublicKey(params.reference),
      isSigner: false,
      isWritable: false,
    });
  }

  tx.add(transferIx);

  if (params.memo && params.memo.trim()) {
    tx.add(
      new TransactionInstruction({
        keys: [{ pubkey: senderPubkey, isSigner: true, isWritable: false }],
        programId: MEMO_PROGRAM_ID,
        data: Buffer.from(params.memo.trim().slice(0, 128), 'utf-8'),
      })
    );
  }

  const latest = await conn.getLatestBlockhash('confirmed');
  tx.recentBlockhash = latest.blockhash;
  tx.feePayer = senderPubkey;

  const serialized = tx
    .serialize({ requireAllSignatures: false, verifySignatures: false })
    .toString('base64');

  return {
    transactionBase64: serialized,
    isVersioned: false,
    blockhash: latest.blockhash,
    lastValidBlockHeight: latest.lastValidBlockHeight,
  };
}

export async function buildSwapPaymentTx(params: {
  cluster: Cluster;
  sender: string;
  recipient: string;
  outputMint: string;
  quoteResponse: JupiterQuoteResponse;
}) {
  if (params.cluster !== 'mainnet-beta') {
    throw new Error('Jupiter swap-to-pay is supported on Solana Mainnet only.');
  }

  const conn = getConnection('mainnet-beta');
  const isSelfSwap = params.sender.trim() === params.recipient.trim();

  let destinationTokenAccount: string | undefined;
  if (!isSelfSwap) {
    const recipientPubkey = new PublicKey(params.recipient);
    const outputMintPubkey = new PublicKey(params.outputMint);
    const recipientAta = await getAssociatedTokenAddress(outputMintPubkey, recipientPubkey);
    const recipientAtaInfo = await conn.getAccountInfo(recipientAta, 'confirmed');

    if (!recipientAtaInfo) {
      throw new Error(
        'Recipient does not have a destination token account initialized yet for Jupiter direct swap.'
      );
    }
    destinationTokenAccount = recipientAta.toBase58();
  }

  const built = await buildJupiterSwapTx({
    quoteResponse: params.quoteResponse,
    userPublicKey: params.sender,
    destinationTokenAccount,
  });

  const latest = await conn.getLatestBlockhash('confirmed');
  return {
    transactionBase64: built.swapTransaction,
    isVersioned: true,
    blockhash: latest.blockhash,
    lastValidBlockHeight: built.lastValidBlockHeight || latest.lastValidBlockHeight,
  };
}

export async function submitAndConfirmSignedTx(params: {
  cluster: Cluster;
  signedTransactionBase64: string;
  blockhash?: string;
  lastValidBlockHeight?: number;
}) {
  const conn = getConnection(params.cluster);
  const raw = Buffer.from(params.signedTransactionBase64, 'base64');

  const signature = await conn.sendRawTransaction(raw, {
    skipPreflight: false,
    preflightCommitment: 'confirmed',
  });

  if (params.blockhash && params.lastValidBlockHeight) {
    await conn.confirmTransaction(
      {
        signature,
        blockhash: params.blockhash,
        lastValidBlockHeight: params.lastValidBlockHeight,
      },
      'confirmed'
    );
  } else {
    const latest = await conn.getLatestBlockhash('confirmed');
    await conn.confirmTransaction(
      {
        signature,
        blockhash: latest.blockhash,
        lastValidBlockHeight: latest.lastValidBlockHeight,
      },
      'confirmed'
    );
  }

  return { signature };
}

export async function verifySignatureOnChain(params: {
  cluster: Cluster;
  txSignature: string;
  expectedReference?: string;
}) {
  const conn = getConnection(params.cluster);
  const tx = await conn.getTransaction(params.txSignature, {
    commitment: 'confirmed',
    maxSupportedTransactionVersion: 0,
  });

  if (!tx) {
    return { confirmed: false, error: 'Transaction not found on chain' };
  }
  if (tx.meta?.err) {
    return { confirmed: false, error: 'Transaction failed on chain' };
  }

  if (params.expectedReference && isValidAddress(params.expectedReference)) {
    const refPk = new PublicKey(params.expectedReference);
    const keys = tx.transaction.message.getAccountKeys();
    let matched = false;
    for (let i = 0; i < keys.length; i++) {
      if (keys.get(i)?.equals(refPk)) {
        matched = true;
        break;
      }
    }
    if (!matched) {
      return { confirmed: false, error: 'Transaction does not contain payment reference key' };
    }
  }

  return { confirmed: true };
}
