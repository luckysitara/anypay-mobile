import {
  AddressLookupTableAccount,
  Connection,
  Keypair,
  PublicKey,
  SystemProgram,
  Transaction,
  TransactionInstruction,
  TransactionMessage,
  VersionedTransaction,
} from '@solana/web3.js';
import {
  createAssociatedTokenAccountIdempotentInstruction,
  createTransferCheckedInstruction,
  getAssociatedTokenAddress,
} from '@solana/spl-token';
import {
  buildJupiterSwapTx,
  getJupiterSwapInstructions,
  JupiterQuoteResponse,
  type SerializedInstruction,
} from './jupiter.js';
import { getOnchainTokensMulti } from './coingecko.js';
import { isValidJitoTipAccount, MAX_JITO_TIP_LAMPORTS, pickJitoTipAccount } from './jito.js';
import { TldParser } from '@onsol/tldparser';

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
    logoUri: 'https://coin-images.coingecko.com/coins/images/102171961/large/image_%285%29.png?1774269858',
    decimals: 9,
  },
  BPSoLzmLQn47EP5aa7jmFngRL8KC3TWAeAwXwZD8ip3P: {
    symbol: 'bpSOL',
    name: 'Backpack Staked SOL',
    logoUri: 'https://coin-images.coingecko.com/coins/images/55144/large/Group_427325356.png?1744130462',
    decimals: 9,
  },
  J1toso1uCk3RLmjorhTtrVwY9HJ7X8V9yYac6Y7kGCPn: {
    symbol: 'JitoSOL',
    name: 'Jito Staked SOL',
    logoUri: 'https://coin-images.coingecko.com/coins/images/28046/large/JitoSOL_Token_Logo_Green.png?1779807693',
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
    logoUri: 'https://coin-images.coingecko.com/coins/images/70974/large/seeker-logo.jpg?1764922774',
    decimals: 6,
  },
  SKRzR7HrgiKwTBQCMXGrPAMzo8H7pMFNhQzAjP6irCo: {
    symbol: 'SKR',
    name: 'Seeker Genesis',
    logoUri: 'https://coin-images.coingecko.com/coins/images/70974/large/seeker-logo.jpg?1764922774',
    decimals: 0,
    isSeekerGenesisToken: true,
  },
};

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

// Per-wallet cache (15 min TTL) for Solana Mobile Seeker (.skr) reverse lookup via AllDomains
const skrDomainCache = new Map<string, { domain: string | null; at: number }>();
const SKR_CACHE_TTL = 15 * 60_000;

export async function resolveSkrDomain(
  address: string,
  cluster: Cluster
): Promise<string | null> {
  if (cluster !== 'mainnet-beta' || !isValidAddress(address)) return null;

  const cached = skrDomainCache.get(address);
  if (cached && Date.now() - cached.at < SKR_CACHE_TTL) return cached.domain;

  try {
    const conn = getConnection('mainnet-beta');
    const parser = new TldParser(conn);
    const owner = new PublicKey(address);

    // Check primary main domain first; if it's a .skr domain use it directly
    const main = await parser.getMainDomain(owner).catch(() => null);
    if (main && typeof (main as any).domain === 'string' && (main as any).domain.endsWith('.skr')) {
      const dom = String((main as any).domain).toLowerCase();
      skrDomainCache.set(address, { domain: dom, at: Date.now() });
      return dom;
    }

    // Otherwise reverse-lookup all .skr domains owned by this wallet
    const domains = await parser.getParsedAllUserDomainsFromTld(owner, 'skr');
    const first = Array.isArray(domains)
      ? domains
          .map((d: any) => (typeof d === 'string' ? d : d?.domain))
          .filter((d): d is string => typeof d === 'string' && d.length > 0)
          .sort()[0] ?? null
      : null;

    const normalized = first ? (first.endsWith('.skr') ? first : `${first}.skr`).toLowerCase() : null;
    if (skrDomainCache.size > 2000) skrDomainCache.clear();
    skrDomainCache.set(address, { domain: normalized, at: Date.now() });
    return normalized;
  } catch {
    return null;
  }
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
    onchainUsdPrice?: number;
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

  // Fetch metadata for tokens without logos — CoinGecko Onchain batch API + Helius DAS in parallel
  const needsMeta = tokens.filter((t) => (!t.logoUri || t.name.startsWith('Token ')) && !t.isNative);
  if (needsMeta.length > 0) {
    const mintIds = needsMeta.map((t) => t.mintAddress);

    // Source 1: CoinGecko Onchain /tokens/multi (official logos, verified status, live DEX prices)
    // Source 2: Helius DAS getAssetBatch (on-chain Metaplex & Token-2022 metadata + Helius CDN)
    const [cgOnchainResult, dasResult] = await Promise.all([
      getOnchainTokensMulti(mintIds),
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

    // Apply metadata: prefer CoinGecko Onchain logos first, then Helius DAS CDN/image
    const needJsonUriFetch: Array<{ token: (typeof tokens)[number]; jsonUri: string }> = [];

    for (const t of tokens) {
      if (t.isNative) continue;
      const oc = cgOnchainResult.get(t.mintAddress);
      const das = dasResult.get(t.mintAddress);

      if (!t.logoUri) {
        t.logoUri = normalizeLogoUrl(oc?.logoUri) || das?.image || '';
      }
      if (t.symbol === t.mintAddress.slice(0, 4).toUpperCase()) {
        t.symbol = oc?.symbol || das?.symbol || t.symbol;
      }
      if (t.name.startsWith('Token ')) {
        t.name = oc?.name || das?.name || t.name;
      }
      if (oc?.isVerified && t.safetyStatus !== 'verified_safe') {
        t.safetyStatus = 'verified_safe';
        t.safetySummary = `Verified ${t.symbol}`;
      }
      if (oc?.usdPrice && oc.usdPrice > 0) {
        t.onchainUsdPrice = oc.usdPrice;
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

const invalidSigCache = new Map<string, Set<string>>();
const MAX_CACHE_PER_REF = 200;
const MAX_INVALID_SIG_REFS = 1000;

export function clearSigCache(referenceKey: string) {
  invalidSigCache.delete(referenceKey);
}

export async function checkReferenceConfirmed(
  referenceKey: string,
  cluster: Cluster,
  expectedRecipient?: string,
  expectedMint?: string,
  expectedAmount?: number,
  createdAtMillis?: number,
  isSignatureUsed?: (sig: string) => boolean,
) {
  const conn = getConnection(cluster);
  const refPk = new PublicKey(referenceKey);
  if (!invalidSigCache.has(referenceKey)) {
    if (invalidSigCache.size >= MAX_INVALID_SIG_REFS) {
      const oldest = invalidSigCache.keys().next().value;
      if (oldest) invalidSigCache.delete(oldest);
    }
    invalidSigCache.set(referenceKey, new Set());
  }
  const knownInvalid = invalidSigCache.get(referenceKey)!;

  let before: string | undefined;
  const cutoffSec = createdAtMillis ? Math.floor(createdAtMillis / 1000) - 60 : 0;
  let anyFound = false;
  let totalReceived = 0;
  const contributingSigs: string[] = [];

  for (let page = 0; page < 5; page++) {
    const sigs = await conn.getSignaturesForAddress(
      refPk,
      { limit: 20, before },
      'confirmed'
    );
    if (sigs.length === 0) break;
    anyFound = true;

    for (const sig of sigs) {
      if (sig.blockTime && cutoffSec && sig.blockTime < cutoffSec) {
        return { found: anyFound, confirmed: false, signature: null as string | null };
      }
      if (sig.err) continue;
      if (knownInvalid.has(sig.signature)) continue;
      if (isSignatureUsed && isSignatureUsed(sig.signature)) continue;

      const confirmed =
        sig.confirmationStatus === 'confirmed' || sig.confirmationStatus === 'finalized';
      if (!confirmed) continue;

      if (expectedRecipient && expectedMint && expectedAmount) {
        const res = await getVerifiedTransferAmount(
          conn,
          sig.signature,
          expectedRecipient,
          expectedMint
        );
        if (res.status === 'retry') continue;
        if (res.status === 'invalid' || res.received <= 0) {
          if (knownInvalid.size < MAX_CACHE_PER_REF) knownInvalid.add(sig.signature);
          continue;
        }
        totalReceived += res.received;
        contributingSigs.push(sig.signature);
        if (totalReceived >= expectedAmount * 0.995) {
          return { found: true, confirmed: true, signature: contributingSigs[0] };
        }
        continue;
      }

      return { found: true, confirmed: true, signature: sig.signature };
    }

    before = sigs[sigs.length - 1].signature;
  }

  return { found: anyFound, confirmed: false, signature: null as string | null };
}

type ValidationResult = 'valid' | 'invalid' | 'retry';

async function getVerifiedTransferAmount(
  conn: Connection,
  sig: string,
  recipient: string,
  mint: string
): Promise<{ status: 'ok'; received: number } | { status: 'invalid' } | { status: 'retry' }> {
  let tx;
  try {
    tx = await conn.getTransaction(sig, {
      commitment: 'confirmed',
      maxSupportedTransactionVersion: 0,
    });
  } catch {
    return { status: 'retry' };
  }
  if (!tx) return { status: 'retry' };
  if (tx.meta?.err) return { status: 'invalid' };

  try {
    const recipientPk = new PublicKey(recipient);
    const mintPk = new PublicKey(mint);
    const recipientAta = await getAssociatedTokenAddress(mintPk, recipientPk, true);

    const preBalances = tx.meta?.preTokenBalances || [];
    const postBalances = tx.meta?.postTokenBalances || [];

    const recipientAtaStr = recipientAta.toBase58();
    const keys = tx.transaction.message.getAccountKeys({
      accountKeysFromLookups: tx.meta?.loadedAddresses,
    });

    let recipientIdx = -1;
    for (let i = 0; i < keys.length; i++) {
      if (keys.get(i)?.toBase58() === recipientAtaStr) {
        recipientIdx = i;
        break;
      }
    }
    if (recipientIdx === -1) return { status: 'invalid' };

    const preBal = preBalances.find(
      (b: any) => b.accountIndex === recipientIdx && b.mint === mint
    );
    const postBal = postBalances.find(
      (b: any) => b.accountIndex === recipientIdx && b.mint === mint
    );

    const preAmount = Number(preBal?.uiTokenAmount?.uiAmount || 0);
    const postAmount = Number(postBal?.uiTokenAmount?.uiAmount || 0);
    const received = postAmount - preAmount;
    if (!Number.isFinite(received) || received <= 0) return { status: 'invalid' };

    return { status: 'ok', received };
  } catch {
    return { status: 'retry' };
  }
}

async function validateTransferDetails(
  conn: Connection,
  sig: string,
  recipient: string,
  mint: string,
  expectedUiAmount: number,
): Promise<ValidationResult> {
  const res = await getVerifiedTransferAmount(conn, sig, recipient, mint);
  if (res.status === 'retry') return 'retry';
  if (res.status === 'invalid') return 'invalid';
  return res.received >= expectedUiAmount * 0.995 ? 'valid' : 'invalid';
}

function resolveValidatedJitoTip(
  cluster: Cluster,
  jitoTipLamports?: number,
  jitoTipAccount?: string
): { tipAccount: PublicKey; lamports: number } | null {
  if (jitoTipLamports === undefined || jitoTipLamports === null || jitoTipLamports === 0) {
    return null;
  }
  if (cluster !== 'mainnet-beta') {
    throw new Error('Jito atomic bundles are supported on Solana Mainnet only.');
  }
  const lamports = Math.floor(Number(jitoTipLamports));
  if (!Number.isFinite(lamports) || lamports < 1000 || lamports > MAX_JITO_TIP_LAMPORTS) {
    throw new Error(`Jito tip must be between 1000 and ${MAX_JITO_TIP_LAMPORTS} lamports.`);
  }
  const account = jitoTipAccount ? jitoTipAccount.trim() : pickJitoTipAccount();
  if (!isValidJitoTipAccount(account)) {
    throw new Error('Invalid Jito tip account.');
  }
  return { tipAccount: new PublicKey(account), lamports };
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
  skipSenderAtaCheck?: boolean;
  asVersioned?: boolean;
  jitoTipLamports?: number;
  jitoTipAccount?: string;
}) {
  const conn = getConnection(params.cluster);
  const senderPubkey = new PublicKey(params.sender);
  const recipientPubkey = new PublicKey(params.recipient);
  const jitoTip = resolveValidatedJitoTip(
    params.cluster,
    params.jitoTipLamports,
    params.jitoTipAccount
  );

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

  const instructions: TransactionInstruction[] = [];
  let transferIx: TransactionInstruction;

  if (params.splMint) {
    const mintPubkey = new PublicKey(params.splMint);
    const senderAta = await getAssociatedTokenAddress(mintPubkey, senderPubkey, true);
    const recipientAta = await getAssociatedTokenAddress(mintPubkey, recipientPubkey, true);

    const [senderAtaInfo, recipientAtaInfo] = await Promise.all([
      conn.getAccountInfo(senderAta, 'confirmed'),
      conn.getAccountInfo(recipientAta, 'confirmed'),
    ]);

    if (!senderAtaInfo && !params.skipSenderAtaCheck) {
      throw new Error('Sender wallet does not hold an account for this SPL token.');
    }
    if (!recipientAtaInfo) {
      instructions.push(
        createAssociatedTokenAccountIdempotentInstruction(
          senderPubkey,
          recipientAta,
          recipientPubkey,
          mintPubkey
        )
      );
    }

    transferIx = createTransferCheckedInstruction(senderAta, mintPubkey, recipientAta, senderPubkey, baseUnits, resolvedDecimals);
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

  instructions.push(transferIx);

  if (params.memo && params.memo.trim()) {
    instructions.push(
      new TransactionInstruction({
        keys: [{ pubkey: senderPubkey, isSigner: true, isWritable: false }],
        programId: MEMO_PROGRAM_ID,
        data: Buffer.from(params.memo.trim().slice(0, 128), 'utf-8'),
      })
    );
  }

  if (jitoTip) {
    instructions.push(
      SystemProgram.transfer({
        fromPubkey: senderPubkey,
        toPubkey: jitoTip.tipAccount,
        lamports: jitoTip.lamports,
      })
    );
  }

  const latest = await conn.getLatestBlockhash('confirmed');

  if (params.asVersioned) {
    const msg = new TransactionMessage({
      payerKey: senderPubkey,
      recentBlockhash: latest.blockhash,
      instructions,
    });
    const vtx = new VersionedTransaction(msg.compileToV0Message([]));
    return {
      transactionBase64: Buffer.from(vtx.serialize()).toString('base64'),
      isVersioned: true,
      blockhash: latest.blockhash,
      lastValidBlockHeight: latest.lastValidBlockHeight,
    };
  }

  const tx = new Transaction();
  for (const ix of instructions) tx.add(ix);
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

function deserializeInstruction(ix: SerializedInstruction): TransactionInstruction {
  return new TransactionInstruction({
    programId: new PublicKey(ix.programId),
    keys: ix.accounts.map((a) => ({
      pubkey: new PublicKey(a.pubkey),
      isSigner: a.isSigner,
      isWritable: a.isWritable,
    })),
    data: Buffer.from(ix.data, 'base64'),
  });
}

export async function buildSwapPaymentTx(params: {
  cluster: Cluster;
  sender: string;
  recipient: string;
  outputMint: string;
  quoteResponse: JupiterQuoteResponse;
  reference?: string;
  memo?: string;
  jitoTipLamports?: number;
  jitoTipAccount?: string;
}) {
  if (params.cluster !== 'mainnet-beta') {
    throw new Error('Jupiter swap-to-pay is supported on Solana Mainnet only.');
  }

  const conn = getConnection('mainnet-beta');
  const senderPubkey = new PublicKey(params.sender);
  const jitoTip = resolveValidatedJitoTip(
    params.cluster,
    params.jitoTipLamports,
    params.jitoTipAccount
  );
  const isSelfSwap = params.sender.trim() === params.recipient.trim();

  let destinationTokenAccount: string | undefined;
  let createRecipientAtaIx: TransactionInstruction | null = null;
  if (!isSelfSwap) {
    const recipientPubkey = new PublicKey(params.recipient);
    const outputMintPubkey = new PublicKey(params.outputMint);
    const recipientAta = await getAssociatedTokenAddress(outputMintPubkey, recipientPubkey, true);
    const recipientAtaInfo = await conn.getAccountInfo(recipientAta, 'confirmed');

    if (!recipientAtaInfo) {
      createRecipientAtaIx = createAssociatedTokenAccountIdempotentInstruction(
        senderPubkey,
        recipientAta,
        recipientPubkey,
        outputMintPubkey
      );
    }
    destinationTokenAccount = recipientAta.toBase58();
  }

  const ixResponse = await getJupiterSwapInstructions({
    quoteResponse: params.quoteResponse,
    userPublicKey: params.sender,
    destinationTokenAccount,
  });

  const instructions: TransactionInstruction[] = [];

  for (const ix of ixResponse.computeBudgetInstructions) {
    instructions.push(deserializeInstruction(ix));
  }
  if (createRecipientAtaIx) {
    instructions.push(createRecipientAtaIx);
  }
  for (const ix of ixResponse.setupInstructions) {
    instructions.push(deserializeInstruction(ix));
  }

  const swapIx = deserializeInstruction(ixResponse.swapInstruction);
  if (params.reference && isValidAddress(params.reference)) {
    swapIx.keys.push({
      pubkey: new PublicKey(params.reference),
      isSigner: false,
      isWritable: false,
    });
  }
  instructions.push(swapIx);

  if (ixResponse.cleanupInstruction) {
    instructions.push(deserializeInstruction(ixResponse.cleanupInstruction));
  }

  if (params.memo && params.memo.trim()) {
    instructions.push(
      new TransactionInstruction({
        keys: [{ pubkey: senderPubkey, isSigner: true, isWritable: false }],
        programId: MEMO_PROGRAM_ID,
        data: Buffer.from(params.memo.trim().slice(0, 128), 'utf-8'),
      })
    );
  }

  if (jitoTip) {
    instructions.push(
      SystemProgram.transfer({
        fromPubkey: senderPubkey,
        toPubkey: jitoTip.tipAccount,
        lamports: jitoTip.lamports,
      })
    );
  }

  const lookupTableAddresses = ixResponse.addressLookupTableAddresses || [];
  const lookupTables: AddressLookupTableAccount[] = [];
  if (lookupTableAddresses.length > 0) {
    const tableAccounts = await Promise.all(
      lookupTableAddresses.map((addr) =>
        conn.getAddressLookupTable(new PublicKey(addr)).then((r) => r.value)
      )
    );
    for (const t of tableAccounts) {
      if (t) lookupTables.push(t);
    }
  }

  const latest = await conn.getLatestBlockhash('confirmed');
  const msg = new TransactionMessage({
    payerKey: senderPubkey,
    recentBlockhash: latest.blockhash,
    instructions,
  });
  const messageV0 = msg.compileToV0Message(lookupTables);

  const vtx = new VersionedTransaction(messageV0);
  const serialized = Buffer.from(vtx.serialize()).toString('base64');

  return {
    transactionBase64: serialized,
    isVersioned: true,
    blockhash: latest.blockhash,
    lastValidBlockHeight: latest.lastValidBlockHeight,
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
  expectedRecipient?: string;
  expectedMint?: string;
  expectedAmount?: number;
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
    const keys = tx.transaction.message.getAccountKeys({
      accountKeysFromLookups: tx.meta?.loadedAddresses,
    });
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

  if (params.expectedRecipient && params.expectedMint && params.expectedAmount) {
    const result = await validateTransferDetails(
      conn, params.txSignature, params.expectedRecipient,
      params.expectedMint, params.expectedAmount,
    );
    if (result !== 'valid') {
      return {
        confirmed: false,
        error:
          result === 'retry'
            ? 'Unable to verify transfer details right now; please retry'
            : 'Transfer amount or recipient does not match invoice',
      };
    }
  }

  return { confirmed: true };
}

export async function verifyBundleSignaturesOnChain(params: {
  cluster: Cluster;
  txSignatures: string[];
  expectedReference?: string;
  expectedRecipient: string;
  expectedMint: string;
  expectedAmount: number;
}): Promise<{ confirmed: boolean; error?: string }> {
  const uniqueSigs = Array.from(new Set(params.txSignatures.map((s) => s.trim()).filter(Boolean)));
  if (uniqueSigs.length === 0 || uniqueSigs.length > 5) {
    return { confirmed: false, error: 'Invalid bundle signature list' };
  }

  const conn = getConnection(params.cluster);
  const refPk =
    params.expectedReference && isValidAddress(params.expectedReference)
      ? new PublicKey(params.expectedReference)
      : null;

  let totalReceived = 0;
  for (const sig of uniqueSigs) {
    const tx = await conn.getTransaction(sig, {
      commitment: 'confirmed',
      maxSupportedTransactionVersion: 0,
    });
    if (!tx) {
      return { confirmed: false, error: 'Bundle transaction not found on chain yet' };
    }
    if (tx.meta?.err) {
      return { confirmed: false, error: 'Bundle transaction failed on chain' };
    }
    if (refPk) {
      const keys = tx.transaction.message.getAccountKeys({
        accountKeysFromLookups: tx.meta?.loadedAddresses,
      });
      let matched = false;
      for (let i = 0; i < keys.length; i++) {
        if (keys.get(i)?.equals(refPk)) {
          matched = true;
          break;
        }
      }
      if (!matched) {
        return { confirmed: false, error: 'Bundle transaction missing payment reference key' };
      }
    }

    const res = await getVerifiedTransferAmount(
      conn,
      sig,
      params.expectedRecipient,
      params.expectedMint
    );
    if (res.status === 'retry') {
      return { confirmed: false, error: 'Unable to verify bundle transfer right now; please retry' };
    }
    if (res.status === 'ok') {
      totalReceived += res.received;
    }
  }

  if (totalReceived < params.expectedAmount * 0.995) {
    return {
      confirmed: false,
      error: 'Combined bundle transfer amount is below expected invoice total',
    };
  }

  return { confirmed: true };
}
