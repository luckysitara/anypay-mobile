import type { WalletToken, TokenSafetyStatus } from '../types';

interface KnownToken {
  symbol: string;
  name: string;
  logoUri: string;
  decimals: number;
  coingeckoId?: string;
  isSeekerGenesisToken?: boolean;
}

const KNOWN_MINTS: Record<string, KnownToken> = {
  So11111111111111111111111111111111111111112: {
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

export { KNOWN_MINTS };

type Cluster = 'devnet' | 'mainnet-beta';

function getRpcUrl(cluster: Cluster): string {
  return cluster === 'mainnet-beta'
    ? 'https://api.mainnet-beta.solana.com'
    : 'https://api.devnet.solana.com';
}

async function rpcCall(cluster: Cluster, method: string, params: any[]): Promise<any> {
  const res = await fetch(getRpcUrl(cluster), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  });
  const json = await res.json();
  if (json.error) throw new Error(json.error.message);
  return json.result;
}

export async function fetchTokenBalances(
  publicKey: string,
  cluster: Cluster
): Promise<WalletToken[]> {
  const tokens: WalletToken[] = [];

  const [balanceResult, tokenAccountsResult] = await Promise.all([
    rpcCall(cluster, 'getBalance', [publicKey]),
    rpcCall(cluster, 'getTokenAccountsByOwner', [
      publicKey,
      { programId: 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA' },
      { encoding: 'jsonParsed' },
    ]),
  ]);

  const solLamports = balanceResult?.value ?? 0;
  const solBalance = solLamports / 1e9;

  if (solBalance > 0) {
    const known = KNOWN_MINTS['So11111111111111111111111111111111111111112'];
    tokens.push({
      symbol: known.symbol,
      name: known.name,
      mintAddress: 'So11111111111111111111111111111111111111112',
      logoUri: known.logoUri,
      balance: solBalance,
      usdPrice: 0,
      usdBalance: 0,
      change24hPct: 0,
      poolLiquidityUsd: 0,
      priceDeviationPct: 0,
      safetyStatus: 'verified_safe',
      safetySummary: 'Native SOL',
      isSeekerGenesisToken: false,
    });
  }

  const accounts = tokenAccountsResult?.value ?? [];
  for (const account of accounts) {
    const parsed = account.account?.data?.parsed?.info;
    if (!parsed) continue;

    const mint: string = parsed.mint;
    const amount = parsed.tokenAmount;
    if (!amount || Number(amount.uiAmount) === 0) continue;

    const known = KNOWN_MINTS[mint];
    const symbol = known?.symbol ?? mint.slice(0, 4).toUpperCase();
    const name = known?.name ?? `Unknown (${mint.slice(0, 8)}...)`;
    const logoUri = known?.logoUri ?? '';
    const isSeekerGenesisToken = known?.isSeekerGenesisToken ?? false;

    tokens.push({
      symbol,
      name,
      mintAddress: mint,
      logoUri,
      balance: Number(amount.uiAmount),
      usdPrice: 0,
      usdBalance: 0,
      change24hPct: 0,
      poolLiquidityUsd: 0,
      priceDeviationPct: 0,
      safetyStatus: known ? 'verified_safe' : 'caution',
      safetySummary: known ? `Verified ${symbol}` : 'Unknown token — not verified',
      isSeekerGenesisToken,
    });
  }

  return tokens;
}
