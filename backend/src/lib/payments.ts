import fs from 'node:fs';
import path from 'node:path';
import { Cluster } from './solana.js';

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

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DATA_FILE = path.join(DATA_DIR, 'payments.json');

let store: Record<string, StoredPayment> = {};

function loadStore() {
  try {
    if (fs.existsSync(DATA_FILE)) {
      const raw = fs.readFileSync(DATA_FILE, 'utf-8');
      store = JSON.parse(raw);
    }
  } catch {
    store = {};
  }
}

function saveStore() {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(DATA_FILE, JSON.stringify(store, null, 2), 'utf-8');
  } catch {
    // Non-fatal
  }
}

loadStore();

export function createStoredPayment(payment: StoredPayment): StoredPayment {
  store[payment.id] = payment;
  saveStore();
  return payment;
}

export function getStoredPayment(id: string): StoredPayment | null {
  const p = store[id];
  if (!p) return null;
  if (p.status === 'pending' && p.expiresAtMillis > 0 && Date.now() > p.expiresAtMillis) {
    p.status = 'expired';
    saveStore();
  }
  return p;
}

export function updateStoredPayment(
  id: string,
  patch: Partial<StoredPayment>
): StoredPayment | null {
  const existing = store[id];
  if (!existing) return null;
  const updated = { ...existing, ...patch };
  store[id] = updated;
  saveStore();
  return updated;
}

export function listMerchantPayments(merchantAddress: string): StoredPayment[] {
  const now = Date.now();
  let dirty = false;
  const rows: StoredPayment[] = [];

  for (const p of Object.values(store)) {
    if (p.merchantAddress === merchantAddress) {
      if (p.status === 'pending' && p.expiresAtMillis > 0 && now > p.expiresAtMillis) {
        p.status = 'expired';
        dirty = true;
      }
      rows.push(p);
    }
  }

  if (dirty) saveStore();
  return rows.sort((a, b) => b.createdAtMillis - a.createdAtMillis);
}

export function getPaymentCounts() {
  const all = Object.values(store);
  const pending = all.filter((p) => p.status === 'pending' || p.status === 'confirming').length;
  return { total: all.length, pending };
}
