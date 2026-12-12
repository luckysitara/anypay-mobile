import type { Cluster, WalletToken } from '../types';

export interface KnownToken {
  symbol: string;
  name: string;
  logoUri: string;
  decimals: number;
  coingeckoId?: string;
  isSeekerGenesisToken?: boolean;
}

export const NATIVE_SOL_MINT = 'So11111111111111111111111111111111111111112';

const ENV_MAINNET_RPC = process.env.EXPO_PUBLIC_SOLANA_MAINNET_RPC?.trim() || '';

export const KNOWN_MINTS: Record<string, KnownToken> = {
  [NATIVE_SOL_MINT]: {
    symbol: 'SOL',
    name: 'Solana',
    logoUri: 'https://assets.coingecko.com/coins/images/4128/small/solana.png',
    decimals: 9,
    coingeckoId: 'solana',
  },
  EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v: {
    symbol: 'USDC',
    name: 'USD Coin',
    logoUri: 'https://assets.coingecko.com/coins/images/6319/small/usdc.png',
    decimals: 6,
    coingeckoId: 'usd-coin',
  },
  '4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU': {
    symbol: 'USDC',
    name: 'USD Coin (Devnet)',
    logoUri: 'https://assets.coingecko.com/coins/images/6319/small/usdc.png',
    decimals: 6,
    coingeckoId: 'usd-coin',
  },
  Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB: {
    symbol: 'USDT',
    name: 'Tether',
    logoUri: 'https://assets.coingecko.com/coins/images/325/small/Tether.png',
    decimals: 6,
    coingeckoId: 'tether',
  },
  DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263: {
    symbol: 'BONK',
    name: 'Bonk',
    logoUri: 'https://assets.coingecko.com/coins/images/28600/small/bonk.jpg',
    decimals: 5,
    coingeckoId: 'bonk',
  },
  JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN: {
    symbol: 'JUP',
    name: 'Jupiter',
    logoUri: 'https://assets.coingecko.com/coins/images/34188/small/jup.png',
    decimals: 6,
    coingeckoId: 'jupiter-exchange-solana',
  },
  EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm: {
    symbol: 'WIF',
    name: 'dogwifhat',
    logoUri: 'https://assets.coingecko.com/coins/images/33566/small/dogwifhat.jpg',
    decimals: 6,
    coingeckoId: 'dogwifhat',
  },
  SKRzR7HrgiKwTBQCMXGrPAMzo8H7pMFNhQzAjP6irCo: {
    symbol: 'SKR',
    name: 'Seeker Genesis',
    logoUri: 'https://assets.coingecko.com/coins/images/4128/small/solana.png',
    decimals: 0,
    isSeekerGenesisToken: true,
  },
};

const SPL_TOKEN_PROGRAM_ID = 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA';
const SPL_TOKEN_2022_PROGRAM_ID = 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb';

export function getRpcUrl(cluster: Cluster, customRpcUrl?: string): string {
  const trimmed = customRpcUrl?.trim();
  if (trimmed && /^https?:\/\//i.test(trimmed)) {
    return trimmed;
  }
  if (cluster === 'mainnet-beta') {
    return ENV_MAINNET_RPC || 'https://api.mainnet-beta.solana.com';
  }
  return 'https://api.devnet.solana.com';
}

async function rpcCall(
  cluster: Cluster,
  method: string,
  params: any[],
  customRpcUrl?: string
): Promise<any> {
  const res = await fetch(getRpcUrl(cluster, customRpcUrl), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  });
  if (!res.ok) {
    throw new Error(`Solana RPC HTTP ${res.status}`);
  }
  const json = await res.json();
  if (json.error) throw new Error(json.error.message || 'Solana RPC error');
  return json.result;
}

export async function fetchTokenBalances(
  publicKey: string,
  cluster: Cluster,
  customRpcUrl?: string
): Promise<WalletToken[]> {
  const tokens: WalletToken[] = [];

  const [balanceResult, splAccountsResult, token2022AccountsResult] = await Promise.all([
    rpcCall(cluster, 'getBalance', [publicKey, { commitment: 'confirmed' }], customRpcUrl),
    rpcCall(
      cluster,
      'getTokenAccountsByOwner',
      [publicKey, { programId: SPL_TOKEN_PROGRAM_ID }, { encoding: 'jsonParsed', commitment: 'confirmed' }],
      customRpcUrl
    ),
    rpcCall(
      cluster,
      'getTokenAccountsByOwner',
      [publicKey, { programId: SPL_TOKEN_2022_PROGRAM_ID }, { encoding: 'jsonParsed', commitment: 'confirmed' }],
      customRpcUrl
    ).catch(() => ({ value: [] })),
  ]);

  const solLamports = balanceResult?.value ?? 0;
  const solBalance = solLamports / 1e9;
  const solKnown = KNOWN_MINTS[NATIVE_SOL_MINT];

  tokens.push({
    symbol: solKnown.symbol,
    name: solKnown.name,
    mintAddress: NATIVE_SOL_MINT,
    logoUri: solKnown.logoUri,
    decimals: 9,
    isNative: true,
    balance: solBalance,
    usdPrice: 0,
    usdBalance: 0,
    change24hPct: 0,
    safetyStatus: 'verified_safe',
    safetySummary: 'Native SOL',
    isSeekerGenesisToken: false,
  });

  const mergedByMint = new Map<string, WalletToken>();
  const allAccounts = [
    ...(splAccountsResult?.value ?? []),
    ...(token2022AccountsResult?.value ?? []),
  ];

  for (const account of allAccounts) {
    const parsed = account.account?.data?.parsed?.info;
    if (!parsed) continue;

    const mint: string = parsed.mint;
    const tokenAmount = parsed.tokenAmount;
    if (!tokenAmount) continue;

    const uiAmount = Number(tokenAmount.uiAmount ?? 0);
    if (uiAmount <= 0) continue;

    const decimals = Number(tokenAmount.decimals ?? 6);
    const known = KNOWN_MINTS[mint];
    const existing = mergedByMint.get(mint);

    if (existing) {
      existing.balance += uiAmount;
      continue;
    }

    const symbol = known?.symbol ?? mint.slice(0, 4).toUpperCase();
    const name = known?.name ?? `Token ${mint.slice(0, 4)}...${mint.slice(-4)}`;
    const logoUri = known?.logoUri ?? '';
    const isSeekerGenesisToken = known?.isSeekerGenesisToken ?? false;

    mergedByMint.set(mint, {
      symbol,
      name,
      mintAddress: mint,
      logoUri,
      decimals,
      isNative: false,
      balance: uiAmount,
      usdPrice: 0,
      usdBalance: 0,
      change24hPct: 0,
      safetyStatus: known ? 'verified_safe' : 'caution',
      safetySummary: known ? `Verified ${symbol}` : 'Unverified SPL mint',
      isSeekerGenesisToken,
    });
  }

  for (const token of mergedByMint.values()) {
    tokens.push(token);
  }

  return tokens;
}

export async function fetchMintDecimals(
  mintAddress: string,
  cluster: Cluster,
  customRpcUrl?: string
): Promise<number> {
  const known = KNOWN_MINTS[mintAddress];
  if (known) return known.decimals;

  try {
    const result = await rpcCall(cluster, 'getTokenSupply', [mintAddress], customRpcUrl);
    if (typeof result?.value?.decimals === 'number') {
      return result.value.decimals;
    }
  } catch {
    // Fallback below
  }
  return 6;
}

export interface ReferencePaymentCheck {
  found: boolean;
  confirmed: boolean;
  signature: string | null;
}

export async function checkReferenceOnChain(
  referenceBase58: string,
  cluster: Cluster,
  customRpcUrl?: string
): Promise<ReferencePaymentCheck> {
  try {
    const signatures: Array<{
      signature: string;
      err: any;
      confirmationStatus?: string;
    }> = await rpcCall(
      cluster,
      'getSignaturesForAddress',
      [referenceBase58, { limit: 1, commitment: 'confirmed' }],
      customRpcUrl
    );

    if (!Array.isArray(signatures) || signatures.length === 0) {
      return { found: false, confirmed: false, signature: null };
    }

    const latest = signatures[0];
    if (latest.err) {
      return { found: false, confirmed: false, signature: null };
    }

    const confirmed =
      latest.confirmationStatus === 'confirmed' || latest.confirmationStatus === 'finalized';

    return {
      found: true,
      confirmed,
      signature: latest.signature,
    };
  } catch {
    return { found: false, confirmed: false, signature: null };
  }
}

export interface OnChainSignatureSummary {
  signature: string;
  blockTimeMillis: number;
  err: boolean;
  memo: string | null;
}

export async function fetchWalletSignatures(
  publicKey: string,
  cluster: Cluster,
  customRpcUrl?: string,
  limit = 15
): Promise<OnChainSignatureSummary[]> {
  try {
    const rows: Array<{
      signature: string;
      blockTime?: number | null;
      err: any;
      memo?: string | null;
    }> = await rpcCall(
      cluster,
      'getSignaturesForAddress',
      [publicKey, { limit, commitment: 'confirmed' }],
      customRpcUrl
    );

    if (!Array.isArray(rows)) return [];
    return rows.map((r) => ({
      signature: r.signature,
      blockTimeMillis: (r.blockTime ?? Math.floor(Date.now() / 1000)) * 1000,
      err: Boolean(r.err),
      memo: r.memo ?? null,
    }));
  } catch {
    return [];
  }
}
