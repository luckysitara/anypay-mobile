import { Transaction, VersionedTransaction } from '@solana/web3.js';
import { getConnection } from './solana.js';

/**
 * Official Jito Mainnet Block Engine tip accounts
 * Verified live via getTipAccounts on mainnet.block-engine.jito.wtf
 */
export const JITO_TIP_ACCOUNTS = [
  '96gYZGLnJYVFmbjzopPSU6QiEV5fGqZNyN9nmNhvrZU5',
  'HFqU5x63VTqvQss8hp11i4wVV8bD44PvwucfZ2bU7gRe',
  'Cw8CFyM9FkoMi7K7Crf6HNQqf4uEMzpKw6QNghXLvLkY',
  'ADaUMid9yfUytqMBgopwjb2DTLSokTSzL1zt6iGPaS49',
  'DfXygSm4jCyNCybVYYK6DwvWqjKee8pbDmJGcLWNDXjh',
  'ADuUkR4vqLUMWXxW9gh6D6L8pMSawimctcNZ5pGwDcEt',
  'DttWaMuVvTiduZRnguLF7jNxTgiMBZ1hyAumKUiL2KRL',
  '3AVi9Tg9Uo68tJfuvoKvqKNWKkC5wPdSSdeBnizKZ6jT',
] as const;

export const JITO_TIP_ACCOUNT_SET = new Set<string>(JITO_TIP_ACCOUNTS);
export const DEFAULT_JITO_TIP_LAMPORTS = 100_000; // 0.0001 SOL (~$0.015)
export const MAX_JITO_TIP_LAMPORTS = 1_000_000;   // 0.001 SOL hard cap

const JITO_BUNDLE_ENDPOINTS = [
  'https://mainnet.block-engine.jito.wtf/api/v1/bundles',
  'https://ny.mainnet.block-engine.jito.wtf/api/v1/bundles',
  'https://amsterdam.mainnet.block-engine.jito.wtf/api/v1/bundles',
  'https://frankfurt.mainnet.block-engine.jito.wtf/api/v1/bundles',
];

const BASE58_ALPHABET = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';

function encodeBase58(bytes: Uint8Array): string {
  if (bytes.length === 0) return '';
  const digits = [0];
  for (let i = 0; i < bytes.length; i++) {
    let carry = bytes[i];
    for (let j = 0; j < digits.length; j++) {
      carry += digits[j] << 8;
      digits[j] = carry % 58;
      carry = (carry / 58) | 0;
    }
    while (carry > 0) {
      digits.push(carry % 58);
      carry = (carry / 58) | 0;
    }
  }
  let out = '';
  for (let i = 0; i < bytes.length && bytes[i] === 0; i++) out += '1';
  for (let i = digits.length - 1; i >= 0; i--) out += BASE58_ALPHABET[digits[i]];
  return out;
}

export function isValidJitoTipAccount(address?: string): boolean {
  return typeof address === 'string' && JITO_TIP_ACCOUNT_SET.has(address.trim());
}

export function pickJitoTipAccount(): string {
  return JITO_TIP_ACCOUNTS[Math.floor(Math.random() * JITO_TIP_ACCOUNTS.length)];
}

export function extractSignedTxSignature(signedTxBase64: string): string {
  const raw = Buffer.from(signedTxBase64, 'base64');
  if (raw.length === 0 || raw.length > 2048) {
    throw new Error('Invalid signed transaction size.');
  }

  let sigBytes: Uint8Array | null = null;
  try {
    const vtx = VersionedTransaction.deserialize(raw);
    sigBytes = vtx.signatures[0] ?? null;
  } catch {
    const legacy = Transaction.from(raw);
    sigBytes = legacy.signature ?? null;
  }

  if (!sigBytes || sigBytes.length !== 64 || sigBytes.every((b) => b === 0)) {
    throw new Error('Bundle contains an unsigned transaction.');
  }

  return encodeBase58(sigBytes);
}

async function jitoRpc(endpoint: string, method: string, params: unknown[]) {
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
    signal: AbortSignal.timeout(8000),
  });
  const text = await res.text();
  let json: any = null;
  try {
    json = JSON.parse(text);
  } catch {
    // non-JSON response
  }
  if (!res.ok) {
    const msg = json?.error?.message || `HTTP ${res.status}`;
    throw new Error(msg);
  }
  if (json?.error) {
    throw new Error(json.error.message || JSON.stringify(json.error));
  }
  return json?.result;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Submits 2–5 signed Solana Mainnet transactions as an atomic Jito Bundle.
 * All transactions execute in order in the EXACT same block, or NONE execute.
 */
export async function submitJitoBundle(signedTransactionsBase64: string[]): Promise<{
  bundleId: string;
  signatures: string[];
}> {
  if (!Array.isArray(signedTransactionsBase64) || signedTransactionsBase64.length < 2) {
    throw new Error('Atomic bundle requires at least 2 signed transactions.');
  }
  if (signedTransactionsBase64.length > 5) {
    throw new Error('Jito bundles support a maximum of 5 transactions.');
  }

  const signatures = signedTransactionsBase64.map(extractSignedTxSignature);

  // 1. Submit to Jito Block Engine (failover across regional endpoints on 429/transient issues)
  let bundleId = '';
  let usedEndpoint = JITO_BUNDLE_ENDPOINTS[0];
  let lastErr: any;

  for (const endpoint of JITO_BUNDLE_ENDPOINTS) {
    try {
      const result = await jitoRpc(endpoint, 'sendBundle', [
        signedTransactionsBase64,
        { encoding: 'base64' },
      ]);
      if (typeof result === 'string' && result.length > 0) {
        bundleId = result;
        usedEndpoint = endpoint;
        break;
      }
    } catch (err: any) {
      lastErr = err;
    }
  }

  if (!bundleId) {
    throw new Error(
      `Jito Block Engine rejected bundle (${lastErr?.message || 'temporarily busy'}). 0 funds moved — please retry.`
    );
  }

  // 2. Poll BOTH Solana RPC signature statuses & Jito getBundleStatuses until all legs confirm atomically
  const conn = getConnection('mainnet-beta');
  const maxAttempts = 22; // ~33 seconds

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    await sleep(attempt === 0 ? 1200 : 1500);

    // Authoritative check on Solana mainnet via Helius RPC
    try {
      const statusRes = await conn.getSignatureStatuses(signatures, {
        searchTransactionHistory: true,
      });
      const vals = statusRes.value;
      if (vals.length === signatures.length) {
        const failed = vals.find((v) => v && v.err);
        if (failed) {
          throw new Error(
            `Atomic bundle failed on-chain (${JSON.stringify(failed.err)}). 0 funds moved.`
          );
        }
        const allConfirmed = vals.every(
          (v) =>
            v &&
            !v.err &&
            (v.confirmationStatus === 'confirmed' || v.confirmationStatus === 'finalized')
        );
        if (allConfirmed) {
          return { bundleId, signatures };
        }
      }
    } catch (err: any) {
      if (String(err?.message || '').includes('Atomic bundle failed on-chain')) {
        throw err;
      }
    }

    // Secondary status check via Jito Block Engine
    if (attempt % 2 === 1) {
      try {
        const jitoStatus = await jitoRpc(usedEndpoint, 'getBundleStatuses', [[bundleId]]);
        const entry = Array.isArray(jitoStatus?.value) ? jitoStatus.value[0] : null;
        if (entry) {
          const hasErr = entry.err && !('Ok' in entry.err);
          if (hasErr) {
            throw new Error(
              `Jito bundle rejected on-chain (${JSON.stringify(entry.err)}). 0 funds moved.`
            );
          }
          if (
            entry.confirmation_status === 'confirmed' ||
            entry.confirmation_status === 'finalized'
          ) {
            return { bundleId, signatures };
          }
        }
      } catch (err: any) {
        if (String(err?.message || '').includes('Jito bundle rejected')) {
          throw err;
        }
      }
    }
  }

  throw new Error(
    'Atomic Jito bundle did not land before blockhash expiry (0 funds moved). Please try again.'
  );
}
