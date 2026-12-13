import fs from 'node:fs';
import path from 'node:path';
import { getConfig } from './coingecko.js';

export type AlertType = 'price_above' | 'price_below' | 'liquidity_above' | 'liquidity_below';
export type AlertStatus = 'active' | 'triggered' | 'dismissed';

export interface PriceAlert {
  id: string;
  walletAddress: string;
  tokenCoinGeckoId: string;
  tokenSymbol: string;
  alertType: AlertType;
  threshold: number;
  currentValue: number | null;
  status: AlertStatus;
  createdAtMillis: number;
  triggeredAtMillis: number | null;
  expoPushToken: string;
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DATA_FILE = path.join(DATA_DIR, 'alerts.json');

let store: Record<string, PriceAlert> = {};

function loadStore() {
  try {
    if (fs.existsSync(DATA_FILE)) {
      store = JSON.parse(fs.readFileSync(DATA_FILE, 'utf-8'));
    }
  } catch {
    store = {};
  }
}

function saveStore() {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(DATA_FILE, JSON.stringify(store, null, 2), 'utf-8');
  } catch {}
}

loadStore();

export function createAlert(params: {
  walletAddress: string;
  tokenCoinGeckoId: string;
  tokenSymbol: string;
  alertType: AlertType;
  threshold: number;
  expoPushToken: string;
}): PriceAlert {
  const id = `alert_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const alert: PriceAlert = {
    id,
    walletAddress: params.walletAddress,
    tokenCoinGeckoId: params.tokenCoinGeckoId.toLowerCase(),
    tokenSymbol: params.tokenSymbol.toUpperCase(),
    alertType: params.alertType,
    threshold: params.threshold,
    currentValue: null,
    status: 'active',
    createdAtMillis: Date.now(),
    triggeredAtMillis: null,
    expoPushToken: params.expoPushToken,
  };
  store[id] = alert;
  saveStore();
  return alert;
}

export function getAlertsByWallet(walletAddress: string): PriceAlert[] {
  return Object.values(store)
    .filter((a) => a.walletAddress === walletAddress)
    .sort((a, b) => b.createdAtMillis - a.createdAtMillis);
}

export function deleteAlert(id: string): boolean {
  if (!store[id]) return false;
  delete store[id];
  saveStore();
  return true;
}

export function dismissAlert(id: string): PriceAlert | null {
  const alert = store[id];
  if (!alert) return null;
  alert.status = 'dismissed';
  saveStore();
  return alert;
}

export function getTriggeredAlerts(): PriceAlert[] {
  return Object.values(store).filter((a) => a.status === 'triggered');
}

export function getAlertCounts() {
  const all = Object.values(store);
  return {
    total: all.length,
    active: all.filter((a) => a.status === 'active').length,
    triggered: all.filter((a) => a.status === 'triggered').length,
  };
}

/**
 * Check all active alerts against live CoinGecko prices.
 * Batches token IDs to minimize API calls (max 250 per request).
 * Returns newly triggered alerts.
 */
export async function checkAlerts(): Promise<PriceAlert[]> {
  const active = Object.values(store).filter((a) => a.status === 'active');
  if (active.length === 0) return [];

  const uniqueIds = [...new Set(active.map((a) => a.tokenCoinGeckoId))];

  // CoinGecko simple/price supports up to ~250 ids per request
  const BATCH_SIZE = 200;
  const priceMap: Record<string, number> = {};
  const { baseUrl, headers } = getConfig();

  for (let i = 0; i < uniqueIds.length; i += BATCH_SIZE) {
    const batch = uniqueIds.slice(i, i + BATCH_SIZE);
    const url = `${baseUrl}/simple/price?ids=${batch.join(',')}&vs_currencies=usd`;
    try {
      const res = await fetch(url, { headers });
      if (!res.ok) continue;
      const json = (await res.json()) as Record<string, Record<string, number>>;
      for (const [id, data] of Object.entries(json)) {
        if (typeof data.usd === 'number') {
          priceMap[id] = data.usd;
        }
      }
    } catch {
      // Skip batch on error, don't block other batches
    }
  }

  const triggered: PriceAlert[] = [];
  const now = Date.now();

  for (const alert of active) {
    const price = priceMap[alert.tokenCoinGeckoId];
    if (price === undefined) continue;

    alert.currentValue = price;

    let shouldTrigger = false;
    switch (alert.alertType) {
      case 'price_above':
        shouldTrigger = price >= alert.threshold;
        break;
      case 'price_below':
        shouldTrigger = price <= alert.threshold;
        break;
      case 'liquidity_above':
      case 'liquidity_below':
        // Liquidity alerts use the same price field for now;
        // a dedicated liquidity endpoint can be added later
        break;
    }

    if (shouldTrigger) {
      alert.status = 'triggered';
      alert.triggeredAtMillis = now;
      triggered.push(alert);
    }
  }

  if (triggered.length > 0) saveStore();
  return triggered;
}
