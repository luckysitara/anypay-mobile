import { Buffer } from 'buffer';
import {
  Connection,
  Keypair,
  PublicKey,
  SystemInstruction,
  Transaction,
  TransactionInstruction,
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
  const mintPk = mint ? new PublicKey(mint) : null;
  const expectedRaw = BigInt(Math.round(uiAmount * 10 ** decimals));
  let transfers = 0;
  let ataCreates = 0;

  for (const ix of tx.instructions) {
    const p = ix.programId.toBase58();

    if (p === 'ComputeBudget111111111111111111111111111111' || MEMO_PROGRAMS.has(p)) continue;

    if (p === 'ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL') {
      if (!mintPk) {
        throw new Error('Unexpected ATA creation in native SOL transfer.');
      }
      if (ataCreates >= 1) {
        throw new Error('Too many ATA creation instructions in transfer.');
      }
      if (
        !ix.keys[0]?.pubkey.equals(sender) ||
        !ix.keys[2]?.pubkey.equals(recipientPk) ||
        !ix.keys[3]?.pubkey.equals(mintPk)
      ) {
        throw new Error('ATA creation has unexpected payer, owner, or mint.');
      }
      ataCreates++;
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
      const dkeys = decoded.keys as any;
      const srcOk = dkeys.source.pubkey.equals(expectedSrc);
      const dstOk = dkeys.destination.pubkey.equals(expectedDst);
      const mintOk = dkeys.mint.pubkey.equals(mintPk);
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

const MAX_KORA_FEE_BASE = 50_000n; // 0.05 USDC/USDT (6 decimals)

function verifyKoraTransferTx(
  tx: Transaction,
  sender: PublicKey,
  recipient: string,
  mint: string | undefined,
  uiAmount: number,
  decimals: number,
  koraFeePayer: PublicKey,
  senderFeeAta: PublicKey,
  koraPaymentAddr: PublicKey,
  maxFeeBaseUnits: bigint
): void {
  if (!tx.feePayer || !tx.feePayer.equals(koraFeePayer)) {
    throw new Error('Kora transfer fee payer mismatch.');
  }

  const recipientPk = new PublicKey(recipient);
  const mintPk = mint ? new PublicKey(mint) : null;
  const expectedRaw = BigInt(Math.round(uiAmount * 10 ** decimals));
  const feeCap = maxFeeBaseUnits < MAX_KORA_FEE_BASE ? maxFeeBaseUnits : MAX_KORA_FEE_BASE;
  let mainTransfers = 0;
  let feeTransfers = 0;
  let ataCreates = 0;

  for (const ix of tx.instructions) {
    const p = ix.programId.toBase58();
    if (p === 'ComputeBudget111111111111111111111111111111' || MEMO_PROGRAMS.has(p)) continue;

    if (p === 'ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL') {
      if (!mintPk || ataCreates >= 1) {
        throw new Error('Unexpected ATA creation in Kora transfer.');
      }
      if (
        !ix.keys[2]?.pubkey.equals(recipientPk) ||
        !ix.keys[3]?.pubkey.equals(mintPk)
      ) {
        throw new Error('ATA creation in Kora transfer has unexpected owner or mint.');
      }
      ataCreates++;
      continue;
    }

    if (p === 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA' || p === 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb') {
      const decoded = decodeInstruction(ix, ix.programId);
      const ixType = decoded.data.instruction;
      const dkeys = decoded.keys as any;

      // Kora fee: plain Transfer from sender's expected fee ATA to the Kora payment address
      if (ixType === TokenInstruction.Transfer &&
          dkeys.destination.pubkey.equals(koraPaymentAddr)) {
        if (!dkeys.source.pubkey.equals(senderFeeAta) ||
            !dkeys.owner.pubkey.equals(sender)) {
          throw new Error('Kora fee transfer source or owner mismatch.');
        }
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
        if (!dkeys.source.pubkey.equals(expectedSrc) ||
            !dkeys.destination.pubkey.equals(expectedDst) ||
            !dkeys.mint.pubkey.equals(mintPk) ||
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
        if (!dkeys.source.pubkey.equals(expectedSrc) ||
            !dkeys.destination.pubkey.equals(expectedDst) ||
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

const WSOL_MINT = 'So11111111111111111111111111111111111111112';
const JUPITER_V6 = 'JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4';
const MAX_SOL_OVERHEAD = 15_000_000n; // ~0.015 SOL for fees + rent + optional Jito tip

/** Official Jito Mainnet Block Engine tip accounts (hardcoded client-side whitelist) */
const JITO_TIP_ACCOUNTS = new Set([
  '96gYZGLnJYVFmbjzopPSU6QiEV5fGqZNyN9nmNhvrZU5',
  'HFqU5x63VTqvQss8hp11i4wVV8bD44PvwucfZ2bU7gRe',
  'Cw8CFyM9FkoMi7K7Crf6HNQqf4uEMzpKw6QNghXLvLkY',
  'ADaUMid9yfUytqMBgopwjb2DTLSokTSzL1zt6iGPaS49',
  'DfXygSm4jCyNCybVYYK6DwvWqjKee8pbDmJGcLWNDXjh',
  'ADuUkR4vqLUMWXxW9gh6D6L8pMSawimctcNZ5pGwDcEt',
  'DttWaMuVvTiduZRnguLF7jNxTgiMBZ1hyAumKUiL2KRL',
  '3AVi9Tg9Uo68tJfuvoKvqKNWKkC5wPdSSdeBnizKZ6jT',
]);
const DEFAULT_JITO_TIP_LAMPORTS = 100_000; // 0.0001 SOL (~$0.015)
const MAX_JITO_TIP_LAMPORTS = 1_000_000n;  // 0.001 SOL hard cap

function readUint64LE(buf: Buffer, offset: number): bigint {
  const lo = BigInt(buf.readUInt32LE(offset));
  const hi = BigInt(buf.readUInt32LE(offset + 4));
  return lo | (hi << 32n);
}

function isAllowedJitoTipTransfer(
  data: Buffer,
  ks: Array<PublicKey | undefined>,
  sender: PublicKey
): boolean {
  if (data.length < 12 || data.readUInt32LE(0) !== 2) return false;
  if (!ks[0]?.equals(sender) || !ks[1]) return false;
  if (!JITO_TIP_ACCOUNTS.has(ks[1].toBase58())) return false;
  const lamports = readUint64LE(data, 4);
  return lamports >= 1000n && lamports <= MAX_JITO_TIP_LAMPORTS;
}

function verifyVersionedTransferTx(
  vtx: VersionedTransaction,
  sender: PublicKey,
  recipient: string,
  mint: string,
  uiAmount: number,
  decimals: number,
  options?: { allowJitoTip?: boolean }
): void {
  const keys = vtx.message.staticAccountKeys;
  if (keys.length === 0 || !keys[0].equals(sender)) {
    throw new Error('Transfer fee payer does not match connected wallet.');
  }
  if (vtx.message.addressTableLookups.length > 0) {
    throw new Error('Unexpected address lookup table in direct transfer. Refusing to sign.');
  }

  const recipientPk = new PublicKey(recipient);
  const mintPk = new PublicKey(mint);
  const expectedRaw = BigInt(Math.round(uiAmount * 10 ** decimals));
  let transfers = 0;
  let ataCreates = 0;
  let jitoTips = 0;

  for (const cix of vtx.message.compiledInstructions) {
    const progKey = keys[cix.programIdIndex];
    if (!progKey) throw new Error('Transfer references missing program key.');
    const p = progKey.toBase58();

    if (p === 'ComputeBudget111111111111111111111111111111' || MEMO_PROGRAMS.has(p)) continue;

    const ks = cix.accountKeyIndexes.map((i: number) => keys[i]);
    if (ks.some((k) => !k)) throw new Error('Transfer references missing account keys.');

    if (p === 'ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL') {
      if (ataCreates >= 1) throw new Error('Too many ATA creation instructions in transfer.');
      if (!ks[0]!.equals(sender) || !ks[2]!.equals(recipientPk) || !ks[3]!.equals(mintPk)) {
        throw new Error('ATA creation has unexpected payer, owner, or mint.');
      }
      ataCreates++;
      continue;
    }

    if (
      p === 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA' ||
      p === 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb'
    ) {
      const ix = new TransactionInstruction({
        programId: progKey,
        keys: cix.accountKeyIndexes.map((idx: number) => ({
          pubkey: keys[idx],
          isSigner: vtx.message.isAccountSigner(idx),
          isWritable: vtx.message.isAccountWritable(idx),
        })),
        data: Buffer.from(cix.data),
      });
      const decoded = decodeInstruction(ix, progKey);
      if (decoded.data.instruction !== TokenInstruction.TransferChecked) {
        throw new Error(`Unexpected token instruction type ${decoded.data.instruction}.`);
      }
      const expectedSrc = getAssociatedTokenAddressSync(mintPk, sender, true, progKey);
      const expectedDst = getAssociatedTokenAddressSync(mintPk, recipientPk, true, progKey);
      const dkeys = decoded.keys as any;
      if (
        !dkeys.source.pubkey.equals(expectedSrc) ||
        !dkeys.destination.pubkey.equals(expectedDst) ||
        !dkeys.mint.pubkey.equals(mintPk) ||
        !dkeys.owner.pubkey.equals(sender) ||
        (decoded.data as any).amount !== expectedRaw
      ) {
        throw new Error('Token transfer does not match confirmed recipient/amount/mint.');
      }
      transfers++;
      continue;
    }

    if (p === '11111111111111111111111111111111' && options?.allowJitoTip) {
      const data = Buffer.from(cix.data);
      if (jitoTips === 0 && isAllowedJitoTipTransfer(data, ks, sender)) {
        jitoTips++;
        continue;
      }
    }

    throw new Error(`Unexpected program ${p} in transfer. Refusing to sign.`);
  }

  if (transfers !== 1) {
    throw new Error(`Expected exactly 1 transfer instruction, found ${transfers}.`);
  }
}

const publicConns = [
  new Connection('https://api.mainnet-beta.solana.com', 'confirmed'),
  new Connection('https://solana-rpc.publicnode.com', 'confirmed'),
];

async function simulateIndependent(tx: VersionedTransaction, addrs: string[]) {
  let lastErr: any;
  for (const conn of publicConns) {
    for (let i = 0; i < 2; i++) {
      try {
        const r = await conn.simulateTransaction(tx, {
          sigVerify: false,
          accounts: { addresses: addrs, encoding: 'jsonParsed' as any },
        });
        return { err: r.value.err, accounts: r.value.accounts ?? [], conn };
      } catch (e: any) {
        lastErr = e;
        if (!/429|Too Many|fetch|network|timeout/i.test(e?.message ?? '')) throw e;
        await new Promise((resolve) => setTimeout(resolve, 600 * (i + 1)));
      }
    }
  }
  throw new Error(
    `Independent Solana RPC verification unavailable (${lastErr?.message ?? 'rate limited'}). Refusing to sign unverified swap.`
  );
}

async function mintProgram(mint: string): Promise<PublicKey> {
  const pk = new PublicKey(mint);
  for (const conn of publicConns) {
    try {
      const info = await conn.getAccountInfo(pk, 'confirmed');
      if (info) return info.owner;
    } catch {
      // try next public RPC
    }
  }
  throw new Error('Mint not found on Solana RPC.');
}

const SWAP_IX_PROGRAMS = new Set([
  'ComputeBudget111111111111111111111111111111',
  ...MEMO_PROGRAMS,
]);

async function verifySwapTx(
  tx: VersionedTransaction,
  sender: PublicKey,
  recipientBase58: string,
  inputMint: string,
  outputMint: string,
  maxInAmount: bigint,
  minOutAmount: bigint,
  _backendBaseUrl?: string,
  options?: { allowJitoTip?: boolean },
): Promise<void> {
  const keys = tx.message.staticAccountKeys;
  if (keys.length === 0) throw new Error('Swap transaction has no account keys.');
  if (!keys[0].equals(sender)) {
    throw new Error(
      `Swap fee payer (${keys[0].toBase58()}) does not match wallet (${sender.toBase58()}).`
    );
  }

  const isInputSol = inputMint === WSOL_MINT;
  const inputMintPk = new PublicKey(inputMint);
  const outputMintPk = new PublicKey(outputMint);
  const recipientPk = new PublicKey(recipientBase58);

  let jupiterSwapCount = 0;
  let ataCreateCount = 0;
  let jitoTipCount = 0;

  const alts = await Promise.all(tx.message.addressTableLookups.map(async (l) => {
    for (const c of publicConns) {
      try { const r = await c.getAddressLookupTable(l.accountKey); if (r.value) return r.value; } catch {}
    }
    throw new Error('Could not load address lookup table. Refusing to sign.');
  }));
  const allKeys = tx.message.getAccountKeys({ addressLookupTableAccounts: alts });
  const keyAt = (i: number) => allKeys.get(i);

  for (const cix of tx.message.compiledInstructions) {
    const progKey = keys[cix.programIdIndex];
    if (!progKey) throw new Error('Transaction references missing program key.');
    const progId = progKey.toBase58();

    if (SWAP_IX_PROGRAMS.has(progId)) continue;

    if (progId === JUPITER_V6) {
      jupiterSwapCount++;
      if (jupiterSwapCount > 1) {
        throw new Error('Swap contains multiple Jupiter swap instructions. Refusing to sign.');
      }
      continue;
    }

    if (progId === 'ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL') {
      ataCreateCount++;
      if (ataCreateCount > 2) {
        throw new Error('Swap contains too many ATA creations. Refusing to sign.');
      }
      const ks = cix.accountKeyIndexes.map((i: number) => keyAt(i));
      if (ks.length < 4 || ks.slice(0, 4).some((k: PublicKey | undefined) => !k)) {
        throw new Error('ATA creation in swap references missing account keys. Refusing to sign.');
      }
      const payerOk = ks[0]!.equals(sender);
      const ownerOk = ks[2]!.equals(sender) || ks[2]!.equals(recipientPk);
      const mintOk = ks[3]!.equals(inputMintPk) || ks[3]!.equals(outputMintPk);
      if (!payerOk || !ownerOk || !mintOk) {
        throw new Error('ATA creation in swap targets unexpected payer, owner, or mint.');
      }
      continue;
    }

    if (progId === '11111111111111111111111111111111') {
      const ks = cix.accountKeyIndexes.map((i: number) => keyAt(i));
      if (ks.some((k: PublicKey | undefined) => !k)) {
        throw new Error('System instruction in swap references missing account keys. Refusing to sign.');
      }
      const data = Buffer.from(cix.data);
      if (options?.allowJitoTip && jitoTipCount === 0 && isAllowedJitoTipTransfer(data, ks, sender)) {
        jitoTipCount++;
        continue;
      }
      if (isInputSol) {
        const wsolAta = getAssociatedTokenAddressSync(new PublicKey(WSOL_MINT), sender, true);
        if (data.length >= 4 && data.readUInt32LE(0) === 2 && ks[0]!.equals(sender) && ks[1]!.equals(wsolAta)) {
          continue;
        }
      }
      throw new Error('Unexpected System instruction in swap. Refusing to sign.');
    }

    if (isInputSol && progId === 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA') {
      const wsolAta = getAssociatedTokenAddressSync(new PublicKey(WSOL_MINT), sender, true);
      const ks = cix.accountKeyIndexes.map((i: number) => keyAt(i));
      if (ks.some((k: PublicKey | undefined) => !k)) throw new Error('wSOL step references missing account keys. Refusing to sign.');
      const data = Buffer.from(cix.data);
      if (data[0] === 17 && ks[0]?.equals(wsolAta)) continue; // SyncNative
      if (data[0] === 9 && ks[0]?.equals(wsolAta) && ks[1]?.equals(sender) && ks[2]?.equals(sender)) continue; // CloseAccount back to sender
      throw new Error('Unexpected Token instruction in SOL swap. Refusing to sign.');
    }

    throw new Error(`Swap contains unexpected program ${progId}. Refusing to sign.`);
  }

  if (jupiterSwapCount !== 1) {
    throw new Error(`Expected exactly 1 Jupiter swap instruction, found ${jupiterSwapCount}.`);
  }

  const [inputProgId, outputProgId] = await Promise.all([
    isInputSol ? Promise.resolve(new PublicKey('TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA')) : mintProgram(inputMint),
    mintProgram(outputMint),
  ]);

  const senderInputAta = getAssociatedTokenAddressSync(inputMintPk, sender, true, inputProgId);
  const recipientOutputAta = getAssociatedTokenAddressSync(outputMintPk, recipientPk, true, outputProgId);

  // Always watch sender native SOL (index 2) to prevent hidden SOL drains on SPL swaps too
  const watchAddrs = [senderInputAta.toBase58(), recipientOutputAta.toBase58(), sender.toBase58()];

  // Always verify independently against public Solana RPC (never trust backend simulation)
  const simResult = await simulateIndependent(tx, watchAddrs);
  const rpcConn = simResult.conn;

  if (simResult.err) {
    throw new Error(`Swap simulation failed: ${JSON.stringify(simResult.err)}`);
  }

  const simAccounts = simResult.accounts;
  if (!simAccounts || simAccounts.length < 3) {
    throw new Error('Swap simulation returned incomplete account data.');
  }

  // Always enforce native SOL spend cap (swap input + fees/rent for SOL swaps, or fees/rent only for SPL swaps)
  const solAcct = simAccounts[2];
  if (!solAcct) throw new Error('Simulation did not return sender SOL account.');
  const solPostBal = BigInt(solAcct.lamports);
  const solPreBal = BigInt(await rpcConn.getBalance(sender, 'confirmed'));
  const solSpent = solPreBal - solPostBal;
  const maxAllowedSolSpend = isInputSol ? maxInAmount + MAX_SOL_OVERHEAD : MAX_SOL_OVERHEAD;
  if (solSpent > maxAllowedSolSpend) {
    throw new Error(
      `Swap spends ${solSpent} lamports, exceeds max ${maxAllowedSolSpend}. Refusing to sign.`
    );
  }

  if (!isInputSol) {
    const senderAcct = simAccounts[0];
    if (!senderAcct?.data) {
      throw new Error('Simulation did not return sender token account.');
    }
    const senderPostBal = BigInt(
      (senderAcct.data as any)?.parsed?.info?.tokenAmount?.amount ?? ''
    );
    const senderPreInfo = await rpcConn.getTokenAccountBalance(senderInputAta, 'confirmed')
      .catch(() => null);
    if (!senderPreInfo) throw new Error('Could not read sender token balance.');
    const senderPreBal = BigInt(senderPreInfo.value.amount);
    const spent = senderPreBal - senderPostBal;
    if (spent > maxInAmount) {
      throw new Error(
        `Swap spends ${spent} input tokens, exceeds max ${maxInAmount}. Refusing to sign.`
      );
    }
  }

  const recipientAcct = simAccounts[1];
  if (!recipientAcct?.data) {
    throw new Error('Simulation did not return merchant token account.');
  }
  const recipientPostBal = BigInt(
    (recipientAcct.data as any)?.parsed?.info?.tokenAmount?.amount ?? ''
  );
  const recipientPreInfo = await rpcConn.getTokenAccountBalance(recipientOutputAta, 'confirmed')
    .catch(() => null);
  const recipientPreBal = BigInt(recipientPreInfo?.value?.amount ?? '0');
  const received = recipientPostBal - recipientPreBal;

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
  submitBundleOnBackend,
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
  signatures?: string[];
  bundleId?: string;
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
              : auth.wallet_uri_base?.includes('seedvault')
                ? 'Seed Vault'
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
        new PublicKey(feeEstimate.signerPubkey), senderFeeAta, paymentAta, feeBaseUnits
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

      const exactOut = quoteResponse.swapMode === 'ExactOut';
      const maxIn = BigInt(exactOut ? quoteResponse.otherAmountThreshold : quoteResponse.inAmount);
      const minOut = BigInt(exactOut ? quoteResponse.outAmount : quoteResponse.otherAmountThreshold);

      await verifySwapTx(
        versionedTx,
        senderPubkey,
        recipientBase58,
        quoteResponse.inputMint,
        outputMint,
        maxIn,
        minOut,
        backendBaseUrl,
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

export interface SplitPaymentParams {
  cluster: Cluster;
  senderBase58: string;
  recipientBase58: string;
  usdcMint: string;
  totalUsdcAmount: number;
  existingUsdcUsed: number;
  swapLegs: Array<{
    symbol: string;
    quoteResponse: JupiterQuoteResponse;
  }>;
  reference?: string;
  memo?: string;
  authToken?: string;
  backendBaseUrl?: string;
  onProgress?: (statusText: string) => void;
}

/**
 * Atomic Multi-Asset Split-Pay (Direct-to-Merchant + Jito Bundle):
 * 1) Builds ALL legs BEFORE opening MWA as uniform v0 VersionedTransactions sending
 *    USDC directly to the recipient (100% funded on-chain before signing — zero wallet simulation errors!).
 * 2) Independently verifies EVERY leg client-side (verifyVersionedTransferTx / verifySwapTx)
 *    with strict Jito tip whitelist (<= 0.001 SOL to one of 8 official Jito tip accounts on last leg only).
 * 3) Opens MWA ONCE for a single fast `wallet.signTransactions([...])` approval popup.
 * 4) Closes MWA immediately, then submits the signed legs atomically via Jito Block Engine
 *    (`POST /api/tx/submit-bundle`) so ALL legs execute in the exact same block or NONE do.
 */
export async function signAndSendSplitPayment(
  params: SplitPaymentParams
): Promise<TransferResult> {
  const {
    cluster,
    senderBase58,
    recipientBase58,
    usdcMint,
    existingUsdcUsed,
    swapLegs,
    reference,
    memo,
    authToken,
    backendBaseUrl,
    onProgress,
  } = params;

  if (cluster !== 'mainnet-beta') {
    return {
      success: false,
      signature: '',
      error: 'Atomic Split-Pay is supported on Solana Mainnet only.',
    };
  }
  if (!isValidSolanaAddress(senderBase58)) {
    return { success: false, signature: '', error: 'Connect your wallet before paying.' };
  }
  if (!isValidSolanaAddress(recipientBase58)) {
    return { success: false, signature: '', error: 'Invalid recipient Solana address.' };
  }
  const hasDirectLeg = existingUsdcUsed >= 0.05;
  const totalLegs = swapLegs.length + (hasDirectLeg ? 1 : 0);
  if (totalLegs === 0 || totalLegs > 5) {
    return { success: false, signature: '', error: 'Invalid Split-Pay leg count.' };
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
    const senderClean = senderBase58.trim();
    const recipientClean = recipientBase58.trim();
    const senderPubkey = new PublicKey(senderClean);
    const isBundle = totalLegs >= 2;

    // PHASE 1: Build ALL Direct-to-Merchant v0 transactions BEFORE opening MWA!
    onProgress?.(
      isBundle
        ? `Building ${totalLegs} atomic payment legs...`
        : 'Building swap transaction...'
    );

    const buildPromises: Array<
      Promise<{
        kind: 'direct' | 'swap';
        symbol: string;
        built: {
          transactionBase64: string;
          isVersioned: boolean;
          blockhash: string;
          lastValidBlockHeight: number;
        };
        quoteResponse?: JupiterQuoteResponse;
        isLast: boolean;
      }>
    > = [];

    let legIdx = 0;
    if (hasDirectLeg) {
      const isLast = legIdx === totalLegs - 1;
      legIdx++;
      buildPromises.push(
        buildTransferTxOnBackend(
          {
            cluster: 'mainnet-beta',
            sender: senderClean,
            recipient: recipientClean,
            uiAmount: existingUsdcUsed,
            splMint: usdcMint,
            decimals: 6,
            reference,
            memo,
            asVersioned: true,
            jitoTipLamports: isBundle && isLast ? DEFAULT_JITO_TIP_LAMPORTS : undefined,
          },
          backendBaseUrl
        ).then((built) => ({ kind: 'direct' as const, symbol: 'USDC', built, isLast }))
      );
    }

    for (const leg of swapLegs) {
      const isLast = legIdx === totalLegs - 1;
      legIdx++;
      buildPromises.push(
        buildSwapTxOnBackend(
          {
            cluster: 'mainnet-beta',
            sender: senderClean,
            recipient: recipientClean,
            outputMint: usdcMint,
            quoteResponse: leg.quoteResponse,
            reference,
            memo,
            jitoTipLamports: isBundle && isLast ? DEFAULT_JITO_TIP_LAMPORTS : undefined,
          },
          backendBaseUrl
        ).then((built) => ({
          kind: 'swap' as const,
          symbol: leg.symbol,
          built,
          quoteResponse: leg.quoteResponse,
          isLast,
        }))
      );
    }

    const builtLegs = await Promise.all(buildPromises);

    // Independently verify EVERY built v0 leg before invoking MWA (sequentially to avoid public RPC 429s)
    const allVtxs: VersionedTransaction[] = [];
    for (let i = 0; i < builtLegs.length; i++) {
      const leg = builtLegs[i];
      onProgress?.(`Verifying ${leg.symbol} leg (${i + 1}/${totalLegs})...`);
      const vtx = VersionedTransaction.deserialize(
        Buffer.from(leg.built.transactionBase64, 'base64')
      );
      const allowJitoTip = isBundle && leg.isLast;

      if (leg.kind === 'direct') {
        verifyVersionedTransferTx(
          vtx,
          senderPubkey,
          recipientClean,
          usdcMint,
          existingUsdcUsed,
          6,
          { allowJitoTip }
        );
      } else {
        const q = leg.quoteResponse!;
        const isExactOut = q.swapMode === 'ExactOut';
        const maxIn = BigInt(isExactOut ? (q.otherAmountThreshold || q.inAmount) : q.inAmount);
        const minOut = BigInt(isExactOut ? q.outAmount : (q.otherAmountThreshold || q.outAmount));
        await verifySwapTx(
          vtx,
          senderPubkey,
          recipientClean,
          q.inputMint,
          usdcMint,
          maxIn,
          minOut,
          backendBaseUrl,
          { allowJitoTip }
        );
      }
      allVtxs.push(vtx);
    }

    // PHASE 2: Fast 1-Signature MWA approval (all legs already verified & 100% funded!)
    onProgress?.(
      isBundle
        ? `Approve ${totalLegs}-leg atomic bundle in wallet...`
        : 'Approve payment in wallet...'
    );
    const mwaResult = (await transact(async (wallet: any) => {
      const auth = await authorizeSession(wallet, cluster, authToken);
      const account = auth.accounts?.[0];
      if (!account?.address) {
        throw new Error('Wallet returned no authorized account.');
      }
      const authorizedBase58 = decodeAccountPublicKey(account.address).toBase58();
      if (authorizedBase58 !== senderClean) {
        throw new Error(
          'Active wallet account changed. Please reconnect your wallet and try again.'
        );
      }

      const signedTxs = await wallet.signTransactions({ transactions: allVtxs });
      if (!signedTxs || signedTxs.length !== allVtxs.length) {
        throw new Error('Wallet did not return all signed transactions.');
      }

      const signedBase64s = signedTxs.map((tx: VersionedTransaction) =>
        Buffer.from(tx.serialize()).toString('base64')
      );

      return {
        signedBase64s,
        authToken: auth.auth_token || authToken,
      };
    })) as { signedBase64s: string[]; authToken?: string };

    // PHASE 3: Submit atomically AFTER MWA session has cleanly closed!
    if (mwaResult.signedBase64s.length === 1) {
      onProgress?.('Confirming on Solana...');
      const submitted = await submitSignedTxOnBackend(
        {
          cluster: 'mainnet-beta',
          signedTransactionBase64: mwaResult.signedBase64s[0],
          blockhash: builtLegs[0].built.blockhash,
          lastValidBlockHeight: builtLegs[0].built.lastValidBlockHeight,
        },
        backendBaseUrl
      );
      return {
        success: true,
        signature: submitted.signature,
        signatures: [submitted.signature],
        authToken: mwaResult.authToken,
      };
    }

    onProgress?.('Landing atomic Jito bundle in 1 block...');
    const bundleRes = await submitBundleOnBackend(
      {
        cluster: 'mainnet-beta',
        signedTransactionsBase64: mwaResult.signedBase64s,
      },
      backendBaseUrl
    );

    return {
      success: true,
      signature: bundleRes.signature,
      signatures: bundleRes.signatures,
      bundleId: bundleRes.bundleId,
      authToken: mwaResult.authToken,
    };
  } catch (err: any) {
    return {
      success: false,
      signature: '',
      error: err?.message ?? 'Atomic Split-Pay failed or was rejected.',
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
): Promise<{ signatureBase64: string; walletBase58: string; timestamp?: number }> {
  const transact = await getMwaTransact();
  if (!transact) throw new Error('Wallet adapter unavailable.');

  const ts = Math.floor(Date.now() / 1000);

  const result = await transact(async (wallet: any) => {
    const auth = await authorizeSession(wallet, 'mainnet-beta', authToken);
    const account = auth.accounts?.[0];
    if (!account?.address) throw new Error('No authorized account.');

    const pubkey = decodeAccountPublicKey(account.address);
    const walletAddr = pubkey.toBase58();

    // For create-alert, sign over the wallet address (from MWA, not passed in) + timestamp
    const msg = action === 'create-alert'
      ? `anypay:create-alert:${walletAddr}:${ts}`
      : `anypay:${action}:${identifier}`;
    const msgBytes = new TextEncoder().encode(msg);

    const [signedMsg] = await wallet.signMessages({
      addresses: [account.address],
      payloads: [msgBytes],
    });

    const sig = Buffer.from(signedMsg.slice(-64));
    return {
      signatureBase64: sig.toString('base64'),
      walletBase58: walletAddr,
      timestamp: action === 'create-alert' ? ts : undefined,
    };
  });

  return result as { signatureBase64: string; walletBase58: string; timestamp?: number };
}
