import { Buffer } from 'buffer';
import {
  Connection,
  Keypair,
  PublicKey,
  SystemInstruction,
  Transaction,
  VersionedTransaction,
} from '@solana/web3.js';
import {
  decodeInstruction,
  TokenInstruction,
  getAssociatedTokenAddressSync,
} from '@solana/spl-token';
import type { Cluster } from '../types';

const MEMO_PROGRAMS = new Set([
  'MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr',
  'Memo1UhkJBfCR6MNtkngjdsGEsvbR3GWKV9XN67UD5i',
]);

const TRANSFER_PROGRAMS = new Set([
  '11111111111111111111111111111111',           // System
  'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA', // Token
  'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb', // Token-2022
  'ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL', // ATA
  'ComputeBudget111111111111111111111111111111',
  ...MEMO_PROGRAMS,
]);

const SWAP_PROGRAMS = new Set([
  ...TRANSFER_PROGRAMS,
  'JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4', // Jupiter v6
]);

function verifyTransferTx(
  tx: Transaction,
  sender: PublicKey,
  recipient: string,
  mint: string | undefined,
  uiAmount: number,
  decimals: number
): void {
  if (!tx.feePayer || !tx.feePayer.equals(sender)) {
    throw new Error('Transfer fee payer does not match connected wallet.');
  }

  const recipientPk = new PublicKey(recipient);
  const expectedRaw = BigInt(Math.round(uiAmount * 10 ** decimals));
  let transfers = 0;

  for (const ix of tx.instructions) {
    const p = ix.programId.toBase58();

    if (p === 'ComputeBudget111111111111111111111111111111' || MEMO_PROGRAMS.has(p)) continue;

    if (p === 'ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL') {
      if (!ix.keys[2]?.pubkey.equals(recipientPk)) {
        throw new Error('ATA creation for unexpected owner.');
      }
      continue;
    }

    if (mint && (p === 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA' || p === 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb')) {
      const decoded = decodeInstruction(ix, ix.programId);
      if (decoded.data.instruction !== TokenInstruction.TransferChecked) {
        throw new Error(`Unexpected token instruction type ${decoded.data.instruction}.`);
      }
      const mintPk = new PublicKey(mint);
      const tokenProg = ix.programId;
      const expectedSrc = getAssociatedTokenAddressSync(mintPk, sender, true, tokenProg);
      const expectedDst = getAssociatedTokenAddressSync(mintPk, recipientPk, true, tokenProg);
      const srcOk = decoded.keys.source.pubkey.equals(expectedSrc);
      const dstOk = decoded.keys.destination.pubkey.equals(expectedDst);
      const mintOk = decoded.keys.mint.pubkey.equals(mintPk);
      const amtOk = (decoded.data as any).amount === expectedRaw;
      if (!srcOk || !dstOk || !mintOk || !amtOk) {
        throw new Error('Token transfer does not match confirmed recipient/amount/mint.');
      }
      transfers++;
      continue;
    }

    if (!mint && p === '11111111111111111111111111111111') {
      const t = SystemInstruction.decodeTransfer(ix);
      if (!t.toPubkey.equals(recipientPk) || BigInt(t.lamports.toString()) !== expectedRaw) {
        throw new Error('SOL transfer does not match confirmed recipient/amount.');
      }
      transfers++;
      continue;
    }

    throw new Error(`Unexpected program ${p} in transfer. Refusing to sign.`);
  }

  if (transfers !== 1) {
    throw new Error(`Expected exactly 1 transfer instruction, found ${transfers}.`);
  }
}

const MAX_KORA_FEE_UI = 0.05; // 0.05 tokens max fee regardless of estimate

function verifyKoraTransferTx(
  tx: Transaction,
  sender: PublicKey,
  recipient: string,
  mint: string | undefined,
  uiAmount: number,
  decimals: number,
  koraFeePayer: PublicKey,
  koraPaymentAddr: PublicKey,
  maxFeeBaseUnits: bigint
): void {
  if (!tx.feePayer || !tx.feePayer.equals(koraFeePayer)) {
    throw new Error('Kora transfer fee payer mismatch.');
  }

  const recipientPk = new PublicKey(recipient);
  const expectedRaw = BigInt(Math.round(uiAmount * 10 ** decimals));
  const hardCap = BigInt(Math.round(MAX_KORA_FEE_UI * 10 ** decimals));
  const feeCap = maxFeeBaseUnits < hardCap ? maxFeeBaseUnits : hardCap;
  let mainTransfers = 0;
  let feeTransfers = 0;

  for (const ix of tx.instructions) {
    const p = ix.programId.toBase58();
    if (p === 'ComputeBudget111111111111111111111111111111' || MEMO_PROGRAMS.has(p)) continue;

    if (p === 'ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL') continue;

    if (p === 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA' || p === 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb') {
      const decoded = decodeInstruction(ix, ix.programId);
      const ixType = decoded.data.instruction;

      // Kora fee: plain Transfer to the Kora payment address
      if (ixType === TokenInstruction.Transfer &&
          decoded.keys.destination.pubkey.equals(koraPaymentAddr)) {
        const amt = BigInt((decoded.data as any).amount?.toString() ?? '0');
        if (amt > feeCap) {
          throw new Error('Kora fee exceeds allowed maximum.');
        }
        feeTransfers++;
        continue;
      }

      // Main transfer: must be TransferChecked or Transfer with correct recipient/amount
      if (ixType === TokenInstruction.TransferChecked && mint) {
        const mintPk = new PublicKey(mint);
        const tokenProg = ix.programId;
        const expectedSrc = getAssociatedTokenAddressSync(mintPk, sender, true, tokenProg);
        const expectedDst = getAssociatedTokenAddressSync(mintPk, recipientPk, true, tokenProg);
        if (!decoded.keys.source.pubkey.equals(expectedSrc) ||
            !decoded.keys.destination.pubkey.equals(expectedDst) ||
            !decoded.keys.mint.pubkey.equals(mintPk) ||
            (decoded.data as any).amount !== expectedRaw) {
          throw new Error('Kora main transfer does not match confirmed recipient/amount.');
        }
        mainTransfers++;
        continue;
      }

      if (ixType === TokenInstruction.Transfer && mint) {
        const mintPk = new PublicKey(mint);
        const tokenProg = ix.programId;
        const expectedSrc = getAssociatedTokenAddressSync(mintPk, sender, true, tokenProg);
        const expectedDst = getAssociatedTokenAddressSync(mintPk, recipientPk, true, tokenProg);
        if (!decoded.keys.source.pubkey.equals(expectedSrc) ||
            !decoded.keys.destination.pubkey.equals(expectedDst) ||
            (decoded.data as any).amount !== expectedRaw) {
          throw new Error('Kora main transfer does not match confirmed recipient/amount.');
        }
        mainTransfers++;
        continue;
      }

      throw new Error(`Unexpected token instruction type ${ixType} in Kora transfer.`);
    }

    if (!mint && p === '11111111111111111111111111111111') {
      const t = SystemInstruction.decodeTransfer(ix);
      if (!t.toPubkey.equals(recipientPk) || BigInt(t.lamports.toString()) !== expectedRaw) {
        throw new Error('SOL transfer mismatch in Kora flow.');
      }
      mainTransfers++;
      continue;
    }

    throw new Error(`Unexpected program ${p} in Kora transfer. Refusing to sign.`);
  }

  if (mainTransfers !== 1) throw new Error(`Expected 1 main transfer, found ${mainTransfers}.`);
  if (feeTransfers !== 1) throw new Error(`Expected 1 Kora fee transfer, found ${feeTransfers}.`);
}

async function verifySwapTx(
  tx: VersionedTransaction,
  sender: PublicKey,
  recipientBase58: string,
  inputMint: string,
  outputMint: string,
  maxInAmount: bigint,
  minOutAmount: bigint,
): Promise<void> {
  const keys = tx.message.staticAccountKeys;
  if (keys.length === 0) throw new Error('Swap transaction has no account keys.');
  if (!keys[0].equals(sender)) {
    throw new Error(
      `Swap fee payer (${keys[0].toBase58()}) does not match wallet (${sender.toBase58()}).`
    );
  }

  for (const cix of tx.message.compiledInstructions) {
    const progKey = keys[cix.programIdIndex];
    if (!progKey) throw new Error('Transaction references missing program key.');
    const progId = progKey.toBase58();
    if (!SWAP_PROGRAMS.has(progId)) {
      throw new Error(`Swap contains unknown program ${progId}. Refusing to sign.`);
    }
  }

  const conn = new Connection('https://api.mainnet-beta.solana.com', 'confirmed');
  const inputMintPk = new PublicKey(inputMint);
  const outputMintPk = new PublicKey(outputMint);
  const recipientPk = new PublicKey(recipientBase58);

  const senderInputAta = getAssociatedTokenAddressSync(inputMintPk, sender, true);
  const recipientOutputAta = getAssociatedTokenAddressSync(outputMintPk, recipientPk, true);

  const simResult = await conn.simulateTransaction(tx, {
    sigVerify: false,
    accounts: {
      addresses: [senderInputAta.toBase58(), recipientOutputAta.toBase58()],
      encoding: 'jsonParsed',
    },
  });

  if (simResult.value.err) {
    throw new Error(`Swap simulation failed: ${JSON.stringify(simResult.value.err)}`);
  }

  const accounts = simResult.value.accounts;
  if (!accounts || accounts.length < 2) {
    throw new Error('Swap simulation returned no account data.');
  }

  const senderAcct = accounts[0];
  const recipientAcct = accounts[1];

  const senderPostBal = BigInt(
    (senderAcct?.data as any)?.parsed?.info?.tokenAmount?.amount ?? '0'
  );
  const recipientPostBal = BigInt(
    (recipientAcct?.data as any)?.parsed?.info?.tokenAmount?.amount ?? '0'
  );

  const [senderPreInfo, recipientPreInfo] = await Promise.all([
    conn.getTokenAccountBalance(senderInputAta, 'confirmed').catch(() => null),
    conn.getTokenAccountBalance(recipientOutputAta, 'confirmed').catch(() => null),
  ]);

  const senderPreBal = BigInt(senderPreInfo?.value?.amount ?? '0');
  const recipientPreBal = BigInt(recipientPreInfo?.value?.amount ?? '0');

  const spent = senderPreBal - senderPostBal;
  const received = recipientPostBal - recipientPreBal;

  if (spent > maxInAmount) {
    throw new Error(
      `Swap spends ${spent} input tokens, exceeds max ${maxInAmount}. Refusing to sign.`
    );
  }
  if (received < minOutAmount) {
    throw new Error(
      `Swap delivers ${received} output tokens to merchant, below minimum ${minOutAmount}.`
    );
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
      verifyTransferTx(unsignedTx, senderPubkey, recipientBase58, splMint, uiAmount, decimals ?? 9);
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

      verifyKoraTransferTx(
        tx, senderPubkey, recipientBase58, splMint, uiAmount, decimals ?? 9,
        new PublicKey(feeEstimate.signerPubkey), paymentAta, feeBaseUnits
      );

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

      const slippageMul = 1 + (quoteResponse.slippageBps / 10_000);
      const maxIn = BigInt(Math.ceil(Number(quoteResponse.inAmount) * slippageMul));
      const minOut = BigInt(quoteResponse.otherAmountThreshold || quoteResponse.outAmount);

      await verifySwapTx(
        versionedTx,
        senderPubkey,
        recipientBase58,
        quoteResponse.inputMint,
        outputMint,
        maxIn,
        minOut,
      );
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

export async function signAlertAction(
  action: 'delete' | 'dismiss' | 'create-alert',
  identifier: string,
  authToken?: string
): Promise<{ signatureBase64: string; walletBase58: string }> {
  const transact = await getMwaTransact();
  if (!transact) throw new Error('Wallet adapter unavailable.');

  const result = await transact(async (wallet: any) => {
    const auth = await authorizeSession(wallet, 'mainnet-beta', authToken);
    const account = auth.accounts?.[0];
    if (!account?.address) throw new Error('No authorized account.');

    const pubkey = decodeAccountPublicKey(account.address);
    const msgBytes = new TextEncoder().encode(`anypay:${action}:${identifier}`);

    const [signedMsg] = await wallet.signMessages({
      addresses: [account.address],
      payloads: [msgBytes],
    });

    const sig = Buffer.from(signedMsg.slice(-64));
    return {
      signatureBase64: sig.toString('base64'),
      walletBase58: pubkey.toBase58(),
    };
  });

  return result as { signatureBase64: string; walletBase58: string };
}
