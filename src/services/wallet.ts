import { Buffer } from 'buffer';
import {
  Keypair,
  PublicKey,
  Transaction,
  VersionedTransaction,
} from '@solana/web3.js';
import type { Cluster } from '../types';

function verifyTransactionFeePayer(
  tx: Transaction | VersionedTransaction,
  expectedPubkey: PublicKey
): void {
  if (tx instanceof VersionedTransaction) {
    const msg = tx.message;
    const keys = msg.staticAccountKeys;
    if (keys.length === 0) throw new Error('Transaction has no account keys.');
    const feePayer = keys[0];
    if (!feePayer.equals(expectedPubkey)) {
      throw new Error(
        `Transaction fee payer (${feePayer.toBase58()}) does not match connected wallet (${expectedPubkey.toBase58()}). Refusing to sign.`
      );
    }
  } else {
    if (tx.feePayer && !tx.feePayer.equals(expectedPubkey)) {
      throw new Error(
        `Transaction fee payer (${tx.feePayer.toBase58()}) does not match connected wallet (${expectedPubkey.toBase58()}). Refusing to sign.`
      );
    }
  }
}
import {
  JupiterQuoteResponse,
  buildSwapTxOnBackend,
  buildTransferTxOnBackend,
  submitSignedTxOnBackend,
  estimateKoraFee,
  submitToKora,
} from './api';

const APP_IDENTITY = {
  name: 'AnyPay',
  uri: 'https://anypay.kikhaus.com',
  icon: 'favicon.ico',
};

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
  uiAmount: number;
  splMint?: string;
  decimals?: number;
  referenceBase58?: string;
  memo?: string;
  authToken?: string;
  backendBaseUrl?: string;
}

export interface SwapPaymentParams {
  cluster: Cluster;
  recipientBase58: string;
  outputMint: string;
  quoteResponse: JupiterQuoteResponse;
  reference?: string;
  memo?: string;
  authToken?: string;
  backendBaseUrl?: string;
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

async function getMwaTransact(): Promise<
  ((cb: (wallet: any) => Promise<any>) => Promise<any>) | null
> {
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
      error: 'Solana Mobile Wallet Adapter is unavailable on this device.',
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
            : auth.wallet_uri_base?.includes('backpack')
              ? 'Backpack'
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
        error: 'No Solana wallet app found. Install Seed Vault, Phantom, Solflare, or Backpack.',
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
    // Session expired or dismissed
  }
}

/**
 * Direct SOL/SPL transfer:
 * 1) Backend builds unsigned tx via Helius RPC (handles ATA, decimals, reference, memo)
 * 2) User signs locally in their Solana wallet via MWA
 * 3) Backend broadcasts & confirms via Helius RPC
 */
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
    backendBaseUrl,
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
    const result = await transact(async (wallet: any) => {
      const auth = await authorizeSession(wallet, cluster, authToken);
      const account = auth.accounts?.[0];
      if (!account?.address) {
        throw new Error('Wallet returned no authorized account.');
      }
      const senderPubkey = decodeAccountPublicKey(account.address);

      const built = await buildTransferTxOnBackend(
        {
          cluster,
          sender: senderPubkey.toBase58(),
          recipient: recipientBase58.trim(),
          uiAmount,
          splMint,
          decimals,
          reference: referenceBase58,
          memo,
        },
        backendBaseUrl
      );

      const unsignedTx = Transaction.from(Buffer.from(built.transactionBase64, 'base64'));
      verifyTransactionFeePayer(unsignedTx, senderPubkey);
      const signedTransactions = await wallet.signTransactions({
        transactions: [unsignedTx],
      });

      const signedBase64 = Buffer.from(signedTransactions[0].serialize()).toString('base64');
      const submitted = await submitSignedTxOnBackend(
        {
          cluster,
          signedTransactionBase64: signedBase64,
          blockhash: built.blockhash,
          lastValidBlockHeight: built.lastValidBlockHeight,
        },
        backendBaseUrl
      );

      return {
        success: true,
        signature: submitted.signature,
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

/**
 * Gasless transfer via Kora paymaster:
 * 1) Backend builds unsigned tx (normal transfer)
 * 2) Backend calls Kora estimateTransactionFee to get the token fee + payment address
 * 3) App adds the SPL token fee payment instruction to the tx
 * 4) User signs the full tx via MWA (transfer + tiny token fee — no SOL needed)
 * 5) User-signed tx is sent to Kora's signAndSendTransaction
 * 6) Kora co-signs as fee payer and broadcasts to Solana
 *
 * The user pays gas in USDC/USDT — the same token they're transferring.
 * No server keypair, no SOL float, no subsidy.
 */
export async function signAndSendKoraTransfer(
  params: TransferParams & { feeTokenMint?: string }
): Promise<TransferResult> {
  const {
    cluster,
    recipientBase58,
    uiAmount,
    splMint,
    decimals,
    referenceBase58,
    memo,
    authToken,
    backendBaseUrl,
    feeTokenMint,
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

  // Default fee token: USDC on mainnet
  const feeMint = feeTokenMint || 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';

  try {
    const result = await transact(async (wallet: any) => {
      const auth = await authorizeSession(wallet, cluster, authToken);
      const account = auth.accounts?.[0];
      if (!account?.address) {
        throw new Error('Wallet returned no authorized account.');
      }
      const senderPubkey = decodeAccountPublicKey(account.address);
      const senderBase58 = senderPubkey.toBase58();

      // Step 1: Build the unsigned transfer tx on the backend
      const built = await buildTransferTxOnBackend(
        {
          cluster,
          sender: senderBase58,
          recipient: recipientBase58.trim(),
          uiAmount,
          splMint,
          decimals,
          reference: referenceBase58,
          memo,
        },
        backendBaseUrl
      );

      // Step 2: Get the Kora fee estimate — how much token the user pays for gas
      const feeEstimate = await estimateKoraFee(
        built.transactionBase64,
        feeMint,
        backendBaseUrl
      );

      // Step 3: Add the token fee payment instruction to the transaction
      const { createTransferInstruction, getAssociatedTokenAddress } =
        require('@solana/spl-token');
      const feeMintPubkey = new PublicKey(feeMint);
      const paymentPubkey = new PublicKey(feeEstimate.paymentAddress);
      const senderFeeAta = await getAssociatedTokenAddress(feeMintPubkey, senderPubkey);
      const paymentAta = await getAssociatedTokenAddress(feeMintPubkey, paymentPubkey);

      const feeBaseUnits = BigInt(feeEstimate.feeInToken || '0');
      if (feeBaseUnits <= 0n) {
        throw new Error('Kora returned invalid fee estimate.');
      }

      const tx = Transaction.from(Buffer.from(built.transactionBase64, 'base64'));

      // Insert the fee payment as the first instruction
      const feeIx = createTransferInstruction(
        senderFeeAta,
        paymentAta,
        senderPubkey,
        feeBaseUnits
      );
      tx.instructions.unshift(feeIx);

      // Set Kora's signer as the fee payer (not the user)
      tx.feePayer = new PublicKey(feeEstimate.signerPubkey);
      tx.recentBlockhash = built.blockhash;

      // Step 4: User signs via MWA
      const signedTransactions = await wallet.signTransactions({
        transactions: [tx],
      });

      const signedBase64 = Buffer.from(
        signedTransactions[0].serialize({ requireAllSignatures: false, verifySignatures: false })
      ).toString('base64');

      // Step 5: Send to Kora — it co-signs as fee payer and broadcasts
      const submitted = await submitToKora(signedBase64, backendBaseUrl);

      return {
        success: true,
        signature: submitted.signature,
        authToken: auth.auth_token || authToken,
      };
    });

    return result as TransferResult;
  } catch (err: any) {
    return {
      success: false,
      signature: '',
      error: err?.message ?? 'Gasless transaction failed.',
    };
  }
}

/**
 * Pay-With-Any-Token via Backend Jupiter Swap v1:
 * 1) Backend builds VersionedTransaction using server-side Jupiter API key
 * 2) User signs locally in their Solana wallet via MWA
 * 3) Backend broadcasts & confirms via Helius RPC
 */
export async function signAndSendSwapPayment(
  params: SwapPaymentParams
): Promise<TransferResult> {
  const {
    cluster,
    recipientBase58,
    outputMint,
    quoteResponse,
    reference,
    memo,
    authToken,
    backendBaseUrl,
  } = params;

  if (cluster !== 'mainnet-beta') {
    return {
      success: false,
      signature: '',
      error: 'Jupiter swap-to-pay is available on Solana Mainnet only.',
    };
  }
  if (!isValidSolanaAddress(recipientBase58)) {
    return { success: false, signature: '', error: 'Invalid recipient Solana address.' };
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
    const result = await transact(async (wallet: any) => {
      const auth = await authorizeSession(wallet, cluster, authToken);
      const account = auth.accounts?.[0];
      if (!account?.address) {
        throw new Error('Wallet returned no authorized account.');
      }
      const senderPubkey = decodeAccountPublicKey(account.address);

      const built = await buildSwapTxOnBackend(
        {
          cluster,
          sender: senderPubkey.toBase58(),
          recipient: recipientBase58.trim(),
          outputMint,
          quoteResponse,
          reference,
          memo,
        },
        backendBaseUrl
      );

      const versionedTx = VersionedTransaction.deserialize(
        Buffer.from(built.transactionBase64, 'base64')
      );
      verifyTransactionFeePayer(versionedTx, senderPubkey);
      const signedTransactions = await wallet.signTransactions({
        transactions: [versionedTx],
      });

      const signedBase64 = Buffer.from(signedTransactions[0].serialize()).toString('base64');
      const submitted = await submitSignedTxOnBackend(
        {
          cluster,
          signedTransactionBase64: signedBase64,
          blockhash: built.blockhash,
          lastValidBlockHeight: built.lastValidBlockHeight,
        },
        backendBaseUrl
      );

      return {
        success: true,
        signature: submitted.signature,
        authToken: auth.auth_token || authToken,
      };
    });

    return result as TransferResult;
  } catch (err: any) {
    return {
      success: false,
      signature: '',
      error: err?.message ?? 'Jupiter swap transaction failed.',
    };
  }
}

export function shortenAddress(address: string, chars = 4): string {
  if (!address || address.length <= chars * 2 + 2) return address;
  return `${address.slice(0, chars)}...${address.slice(-chars)}`;
}
