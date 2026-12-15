import db from './db.js';
import type { Cluster } from './solana.js';

export type PaymentStatus = 'pending' | 'confirming' | 'paid' | 'expired';

export interface StoredPayment {
  id: string;
  referenceKey: string;
  direction: 'received' | 'sent';
  merchantName: string;
  merchantAddress: string;
  fiatAmount: number;
  fiatCurrencyCode: string;
  fiatCurrencySymbol: string;
  exchangeRatePerUsdc: number;
  tokenSymbol: string;
  mintAddress?: string;
  tokenAmount: number;
  totalUsdcAmount: number;
  note: string;
  status: PaymentStatus;
  txSignature: string | null;
  webhookUrl?: string;
  cluster: Cluster;
  createdAtMillis: number;
  expiresAtMillis: number;
}

const insertStmt = db.prepare(`
  INSERT OR REPLACE INTO payments
    (id, referenceKey, direction, merchantName, merchantAddress,
     fiatAmount, fiatCurrencyCode, fiatCurrencySymbol, exchangeRatePerUsdc,
     tokenSymbol, mintAddress, tokenAmount, totalUsdcAmount, note,
     status, txSignature, webhookUrl, cluster, createdAtMillis, expiresAtMillis)
  VALUES
    (@id, @referenceKey, @direction, @merchantName, @merchantAddress,
     @fiatAmount, @fiatCurrencyCode, @fiatCurrencySymbol, @exchangeRatePerUsdc,
     @tokenSymbol, @mintAddress, @tokenAmount, @totalUsdcAmount, @note,
     @status, @txSignature, @webhookUrl, @cluster, @createdAtMillis, @expiresAtMillis)
`);

const getByIdStmt = db.prepare('SELECT * FROM payments WHERE id = ?');
const updateStatusStmt = db.prepare('UPDATE payments SET status = ? WHERE id = ?');
const updateStmt = db.prepare(`
  UPDATE payments SET
    status = @status, txSignature = @txSignature, note = @note,
    tokenSymbol = @tokenSymbol, tokenAmount = @tokenAmount,
    totalUsdcAmount = @totalUsdcAmount
  WHERE id = @id
`);
const listByMerchantStmt = db.prepare(
  'SELECT * FROM payments WHERE merchantAddress = ? ORDER BY createdAtMillis DESC'
);
const countAllStmt = db.prepare('SELECT COUNT(*) as total FROM payments');
const countPendingStmt = db.prepare(
  "SELECT COUNT(*) as cnt FROM payments WHERE status IN ('pending', 'confirming')"
);
const getByTxSigStmt = db.prepare(
  "SELECT id FROM payments WHERE txSignature = ? AND status = 'paid' LIMIT 1"
);

function rowToPayment(row: any): StoredPayment {
  return {
    ...row,
    mintAddress: row.mintAddress ?? undefined,
    webhookUrl: row.webhookUrl ?? undefined,
  };
}

export function createStoredPayment(payment: StoredPayment): StoredPayment {
  insertStmt.run({
    ...payment,
    mintAddress: payment.mintAddress ?? null,
    webhookUrl: payment.webhookUrl ?? null,
    txSignature: payment.txSignature ?? null,
  });
  return payment;
}

export function getStoredPayment(id: string): StoredPayment | null {
  const row = getByIdStmt.get(id) as any;
  if (!row) return null;
  if (row.status === 'pending' && row.expiresAtMillis > 0 && Date.now() > row.expiresAtMillis) {
    updateStatusStmt.run('expired', id);
    row.status = 'expired';
  }
  return rowToPayment(row);
}

export function updateStoredPayment(
  id: string,
  patch: Partial<StoredPayment>
): StoredPayment | null {
  const existing = getByIdStmt.get(id) as any;
  if (!existing) return null;
  const merged = { ...existing, ...patch };
  updateStmt.run({
    id,
    status: merged.status,
    txSignature: merged.txSignature ?? null,
    note: merged.note,
    tokenSymbol: merged.tokenSymbol,
    tokenAmount: merged.tokenAmount,
    totalUsdcAmount: merged.totalUsdcAmount,
  });
  return rowToPayment(merged);
}

export function listMerchantPayments(merchantAddress: string): StoredPayment[] {
  const rows = listByMerchantStmt.all(merchantAddress) as any[];
  const now = Date.now();
  for (const row of rows) {
    if (row.status === 'pending' && row.expiresAtMillis > 0 && now > row.expiresAtMillis) {
      updateStatusStmt.run('expired', row.id);
      row.status = 'expired';
    }
  }
  return rows.map(rowToPayment);
}

export function isSignatureUsed(txSignature: string): boolean {
  return !!getByTxSigStmt.get(txSignature);
}

export function toPublicPayment(payment: StoredPayment): Omit<StoredPayment, 'webhookUrl'> {
  const { webhookUrl: _webhookUrl, ...rest } = payment;
  return rest;
}

export function getPaymentCounts() {
  const total = (countAllStmt.get() as any).total;
  const pending = (countPendingStmt.get() as any).cnt;
  return { total, pending };
}
