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
  SKRzR7HrgiKwTBQCMXGrPAMzo8H7pMFNhQzAjP6irCo: {
    symbol: 'SKR',
    name: 'Seeker Genesis',
    logoUri: 'https://assets.coingecko.com/coins/images/4128/small/solana.png',
    decimals: 0,
    isSeekerGenesisToken: true,
  },
};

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
  const recipientPubkey = new PublicKey(params.recipient);
  const outputMintPubkey = new PublicKey(params.outputMint);
  const recipientAta = await getAssociatedTokenAddress(outputMintPubkey, recipientPubkey);
  const recipientAtaInfo = await conn.getAccountInfo(recipientAta, 'confirmed');

  if (!recipientAtaInfo) {
    throw new Error(
      'Recipient does not have a destination token account initialized yet for Jupiter direct swap.'
    );
  }

  const built = await buildJupiterSwapTx({
    quoteResponse: params.quoteResponse,
    userPublicKey: params.sender,
    destinationTokenAccount: recipientAta.toBase58(),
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
