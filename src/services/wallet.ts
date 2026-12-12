import { Buffer } from 'buffer';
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
import type { Cluster } from '../types';
import { fetchMintDecimals, getRpcUrl } from './solana';

const APP_IDENTITY = {
  name: 'AnyPay',
  uri: 'https://anypay.app',
  icon: 'favicon.ico',
};

const MEMO_PROGRAM_ID = new PublicKey('MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr');

export interface ConnectResult {
  success: boolean;
  publicKeyBase58: string;
  walletLabel: string;
  authToken: string;
  error?: string;
}

export interface TransferParams {
  cluster: Cluster;
  recipientBase58: string;
  /** Human-readable token amount (e.g. 0.5 SOL or 12.50 USDC) */
  uiAmount: number;
  /** SPL mint address; omit for native SOL */
  splMint?: string;
  /** Optional known decimals; fetched on-chain if omitted for SPL tokens */
  decimals?: number;
  /** Optional Solana Pay reference public key (base58) */
  referenceBase58?: string;
  /** Optional UTF-8 memo attached via Memo program */
  memo?: string;
  authToken?: string;
  customRpcUrl?: string;
}

export interface TransferResult {
  success: boolean;
  signature: string;
  authToken?: string;
  error?: string;
}

function toMwaChain(cluster: Cluster): 'solana:mainnet' | 'solana:devnet' {
  return cluster === 'mainnet-beta' ? 'solana:mainnet' : 'solana:devnet';
}

/**
 * MWA 2.0 returns Account.address as a base64-encoded 32-byte public key.
 * Safely decodes either base64 or base58 into a Solana PublicKey.
 */
function decodeAccountPublicKey(rawAddress: string): PublicKey {
  try {
    const decoded = Buffer.from(rawAddress, 'base64');
    if (decoded.length === 32) {
      return new PublicKey(decoded);
    }
  } catch {
    // Fall through to base58
  }
  return new PublicKey(rawAddress);
}

async function getMwaTransact(): Promise<((cb: (wallet: any) => Promise<any>) => Promise<any>) | null> {
  try {
    const mwa = require('@solana-mobile/mobile-wallet-adapter-protocol-web3js');
    return typeof mwa?.transact === 'function' ? mwa.transact : null;
  } catch {
    return null;
  }
}

async function authorizeSession(wallet: any, cluster: Cluster, authToken?: string) {
  const chain = toMwaChain(cluster);
  try {
    return await wallet.authorize({
      identity: APP_IDENTITY,
      chain,
      ...(authToken ? { auth_token: authToken } : {}),
    });
  } catch {
    // Retry fresh authorization without stale auth_token
    return await wallet.authorize({
      identity: APP_IDENTITY,
      chain,
    });
  }
}

export function isValidSolanaAddress(address: string): boolean {
  const trimmed = address.trim();
  if (trimmed.length < 32 || trimmed.length > 44) return false;
  try {
    const pk = new PublicKey(trimmed);
    return pk.toBase58() === trimmed;
  } catch {
    return false;
  }
}

export function generateReferenceKey(): string {
  return Keypair.generate().publicKey.toBase58();
}

export async function connectWallet(
  cluster: Cluster,
  existingAuthToken?: string
): Promise<ConnectResult> {
  const transact = await getMwaTransact();
  if (!transact) {
    return {
      success: false,
      publicKeyBase58: '',
      walletLabel: '',
      authToken: '',
      error: 'Solana Mobile Wallet Adapter is unavailable on this device/build. Run on an Android device with a Solana wallet installed.',
    };
  }

  try {
    const result = await transact(async (wallet: any) => {
      const auth = await authorizeSession(wallet, cluster, existingAuthToken);
      const account = auth.accounts?.[0];
      if (!account?.address) {
        throw new Error('Wallet returned no accounts');
      }
      const pubkey = decodeAccountPublicKey(account.address);
      const label =
        account.label ||
        (auth.wallet_uri_base?.includes('phantom')
          ? 'Phantom'
          : auth.wallet_uri_base?.includes('solflare')
            ? 'Solflare'
            : 'Solana Wallet');

      return {
        success: true,
        publicKeyBase58: pubkey.toBase58(),
        walletLabel: label,
        authToken: auth.auth_token || '',
      };
    });
    return result as ConnectResult;
  } catch (err: any) {
    const msg = String(err?.message ?? '');
    if (msg.includes('Found no installed wallet') || msg.includes('ERROR_WALLET_NOT_FOUND')) {
      return {
        success: false,
        publicKeyBase58: '',
        walletLabel: '',
        authToken: '',
        error: 'No Solana wallet app found. Install Phantom, Solflare, or Backpack on this device.',
      };
    }
    return {
      success: false,
      publicKeyBase58: '',
      walletLabel: '',
      authToken: '',
      error: msg || 'Failed to connect wallet',
    };
  }
}

export async function deauthorizeWallet(authToken?: string): Promise<void> {
  if (!authToken) return;
  const transact = await getMwaTransact();
  if (!transact) return;
  try {
    await transact(async (wallet: any) => {
      if (typeof wallet.deauthorize === 'function') {
        await wallet.deauthorize({ auth_token: authToken });
      }
    });
  } catch {
    // Session may already be expired or user dismissed wallet
  }
}

export async function signAndSendTransfer(params: TransferParams): Promise<TransferResult> {
  const {
    cluster,
    recipientBase58,
    uiAmount,
    splMint,
    decimals,
    referenceBase58,
    memo,
    authToken,
    customRpcUrl,
  } = params;

  if (!isValidSolanaAddress(recipientBase58)) {
    return { success: false, signature: '', error: 'Invalid recipient Solana address.' };
  }
  if (!Number.isFinite(uiAmount) || uiAmount <= 0) {
    return { success: false, signature: '', error: 'Amount must be greater than zero.' };
  }

  const transact = await getMwaTransact();
  if (!transact) {
    return {
      success: false,
      signature: '',
      error: 'Solana Mobile Wallet Adapter is unavailable on this device.',
    };
  }

  try {
    const rpcUrl = getRpcUrl(cluster, customRpcUrl);
    const connection = new Connection(rpcUrl, 'confirmed');
    const recipientPubkey = new PublicKey(recipientBase58.trim());
    const resolvedDecimals = splMint
      ? (decimals ?? (await fetchMintDecimals(splMint, cluster, customRpcUrl)))
      : 9;

    const baseUnits = BigInt(Math.round(uiAmount * Math.pow(10, resolvedDecimals)));
    if (baseUnits <= 0n) {
      return { success: false, signature: '', error: 'Amount is too small to transfer.' };
    }

    const result = await transact(async (wallet: any) => {
      const auth = await authorizeSession(wallet, cluster, authToken);
      const account = auth.accounts?.[0];
      if (!account?.address) {
        throw new Error('Wallet returned no authorized account.');
      }

      const senderPubkey = decodeAccountPublicKey(account.address);
      const tx = new Transaction();
      let transferIx: TransactionInstruction;

      if (splMint) {
        const mintPubkey = new PublicKey(splMint);
        const senderAta = await getAssociatedTokenAddress(mintPubkey, senderPubkey);
        const recipientAta = await getAssociatedTokenAddress(mintPubkey, recipientPubkey);

        const [senderAtaInfo, recipientAtaInfo] = await Promise.all([
          connection.getAccountInfo(senderAta),
          connection.getAccountInfo(recipientAta),
        ]);

        if (!senderAtaInfo) {
          throw new Error('Your wallet does not hold an account for this token.');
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

        transferIx = createTransferInstruction(
          senderAta,
          recipientAta,
          senderPubkey,
          baseUnits
        );
      } else {
        transferIx = SystemProgram.transfer({
          fromPubkey: senderPubkey,
          toPubkey: recipientPubkey,
          lamports: baseUnits,
        });
      }

      // Attach Solana Pay reference key (read-only, non-signer) for on-chain payment matching
      if (referenceBase58 && isValidSolanaAddress(referenceBase58)) {
        transferIx.keys.push({
          pubkey: new PublicKey(referenceBase58),
          isSigner: false,
          isWritable: false,
        });
      }

      tx.add(transferIx);

      if (memo && memo.trim().length > 0) {
        tx.add(
          new TransactionInstruction({
            keys: [{ pubkey: senderPubkey, isSigner: true, isWritable: false }],
            programId: MEMO_PROGRAM_ID,
            data: Buffer.from(memo.trim().slice(0, 128), 'utf-8'),
          })
        );
      }

      const latestBlockhash = await connection.getLatestBlockhash('confirmed');
      tx.recentBlockhash = latestBlockhash.blockhash;
      tx.feePayer = senderPubkey;

      const signedTransactions = await wallet.signTransactions({
        transactions: [tx],
      });

      const signedTx = signedTransactions[0];
      const signature = await connection.sendRawTransaction(signedTx.serialize(), {
        skipPreflight: false,
        preflightCommitment: 'confirmed',
      });

      await connection.confirmTransaction(
        {
          signature,
          blockhash: latestBlockhash.blockhash,
          lastValidBlockHeight: latestBlockhash.lastValidBlockHeight,
        },
        'confirmed'
      );

      return {
        success: true,
        signature,
        authToken: auth.auth_token || authToken,
      };
    });

    return result as TransferResult;
  } catch (err: any) {
    return {
      success: false,
      signature: '',
      error: err?.message ?? 'Transaction failed or was rejected.',
    };
  }
}

export function shortenAddress(address: string, chars = 4): string {
  if (!address || address.length <= chars * 2 + 2) return address;
  return `${address.slice(0, chars)}...${address.slice(-chars)}`;
}
