import crypto from 'node:crypto';
import db from './db.js';
import {
  getConfig,
  getOnchainTokenPrices,
  getOnchainTokenAnalytics,
} from './coingecko.js';

export type AlertType =
  | 'price_above'
  | 'price_below'
  | 'pct_change_up'
  | 'pct_change_down'
  | 'volume_above'
  | 'mcap_above'
  | 'mcap_below'
  | 'liquidity_below'
  | 'top_holder_above';

export const VALID_ALERT_TYPES = new Set<AlertType>([
  'price_above',
  'price_below',
  'pct_change_up',
  'pct_change_down',
  'volume_above',
  'mcap_above',
  'mcap_below',
  'liquidity_below',
  'top_holder_above',
]);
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

const insertStmt = db.prepare(`
  INSERT INTO alerts
    (id, walletAddress, tokenCoinGeckoId, tokenSymbol, alertType,
     threshold, currentValue, status, createdAtMillis, triggeredAtMillis, expoPushToken)
  VALUES
    (@id, @walletAddress, @tokenCoinGeckoId, @tokenSymbol, @alertType,
     @threshold, @currentValue, @status, @createdAtMillis, @triggeredAtMillis, @expoPushToken)
`);

const getByWalletStmt = db.prepare(
  'SELECT * FROM alerts WHERE walletAddress = ? ORDER BY createdAtMillis DESC'
);
const getByIdStmt = db.prepare('SELECT * FROM alerts WHERE id = ?');
const deleteStmt = db.prepare('DELETE FROM alerts WHERE id = ?');
const dismissStmt = db.prepare("UPDATE alerts SET status = 'dismissed' WHERE id = ?");
const getActiveStmt = db.prepare("SELECT * FROM alerts WHERE status = 'active'");
const getTriggeredStmt = db.prepare("SELECT * FROM alerts WHERE status = 'triggered'");
const triggerStmt = db.prepare(
  "UPDATE alerts SET status = 'triggered', currentValue = ?, triggeredAtMillis = ? WHERE id = ?"
);
const updateValueStmt = db.prepare('UPDATE alerts SET currentValue = ? WHERE id = ?');
const countAllStmt = db.prepare('SELECT COUNT(*) as total FROM alerts');
const countActiveStmt = db.prepare("SELECT COUNT(*) as cnt FROM alerts WHERE status = 'active'");
const countTriggeredStmt = db.prepare("SELECT COUNT(*) as cnt FROM alerts WHERE status = 'triggered'");

function rowToAlert(row: any): PriceAlert {
  return {
    id: row.id,
    walletAddress: row.walletAddress,
    tokenCoinGeckoId: row.tokenCoinGeckoId,
    tokenSymbol: row.tokenSymbol,
    alertType: row.alertType,
    threshold: row.threshold,
    currentValue: row.currentValue ?? null,
    status: row.status,
    createdAtMillis: row.createdAtMillis,
    triggeredAtMillis: row.triggeredAtMillis ?? null,
    expoPushToken: row.expoPushToken,
  };
}

function sanitizeSymbol(raw: string): string {
  return raw.replace(/[^A-Za-z0-9]/g, '').slice(0, 12).toUpperCase();
}

export function toPublicAlert(alert: PriceAlert): Omit<PriceAlert, 'expoPushToken'> {
  const { expoPushToken, ...rest } = alert;
  return rest;
}

const countActiveByWalletStmt = db.prepare(
  "SELECT COUNT(*) as cnt FROM alerts WHERE walletAddress = ? AND status = 'active'"
);

export function countActiveByWallet(walletAddress: string): number {
  return (countActiveByWalletStmt.get(walletAddress) as any).cnt;
}

export function createAlert(params: {
  walletAddress: string;
  tokenCoinGeckoId: string;
  tokenSymbol: string;
  alertType: AlertType;
  threshold: number;
  expoPushToken: string;
}): PriceAlert {
  const id = `alert_${crypto.randomBytes(10).toString('hex')}`;
  const alert: PriceAlert = {
    id,
    walletAddress: params.walletAddress,
    tokenCoinGeckoId: params.tokenCoinGeckoId.toLowerCase(),
    tokenSymbol: sanitizeSymbol(params.tokenSymbol),
    alertType: params.alertType,
    threshold: params.threshold,
    currentValue: null,
    status: 'active',
    createdAtMillis: Date.now(),
    triggeredAtMillis: null,
    expoPushToken: params.expoPushToken,
  };
  insertStmt.run(alert);
  return alert;
}

export function getAlertsByWallet(walletAddress: string): PriceAlert[] {
  return (getByWalletStmt.all(walletAddress) as any[]).map(rowToAlert);
}

export function getAlertById(id: string): PriceAlert | null {
  const row = getByIdStmt.get(id) as any;
  return row ? rowToAlert(row) : null;
}

export function deleteAlert(id: string, walletAddress: string): boolean {
  const alert = getAlertById(id);
  if (!alert || alert.walletAddress !== walletAddress) return false;
  const result = deleteStmt.run(id);
  return result.changes > 0;
}

export function dismissAlert(id: string, walletAddress: string): PriceAlert | null {
  const alert = getAlertById(id);
  if (!alert || alert.walletAddress !== walletAddress) return null;
  dismissStmt.run(id);
  return { ...alert, status: 'dismissed' };
}

export function getTriggeredAlerts(): PriceAlert[] {
  return (getTriggeredStmt.all() as any[]).map(rowToAlert);
}

export function getAlertCounts() {
  return {
    total: (countAllStmt.get() as any).total,
    active: (countActiveStmt.get() as any).cnt,
    triggered: (countTriggeredStmt.get() as any).cnt,
  };
}

export async function checkAlerts(): Promise<PriceAlert[]> {
  const active = (getActiveStmt.all() as any[]).map(rowToAlert);
  if (active.length === 0) return [];

  const uniqueIds = [...new Set(active.map((a) => a.tokenCoinGeckoId))];
  const standardIds = uniqueIds.filter((id) => !id.startsWith('solana:'));
  const onchainMints = uniqueIds
    .filter((id) => id.startsWith('solana:'))
    .map((id) => id.slice('solana:'.length));

  const BATCH_SIZE = 200;
  const dataMap: Record<
    string,
    { price: number; pct24h?: number; vol24h?: number; mcap?: number; liquidity?: number; top10Pct?: number }
  > = {};
  const { baseUrl, headers } = getConfig();

  for (let i = 0; i < standardIds.length; i += BATCH_SIZE) {
    const batch = standardIds.slice(i, i + BATCH_SIZE);
    const url = `${baseUrl}/simple/price?ids=${batch.map(encodeURIComponent).join(',')}&vs_currencies=usd&include_24hr_change=true&include_24hr_vol=true&include_market_cap=true`;
    try {
      const res = await fetch(url, { headers });
      if (!res.ok) continue;
      const json = (await res.json()) as Record<string, Record<string, number>>;
      for (const [id, d] of Object.entries(json)) {
        if (typeof d.usd === 'number') {
          dataMap[id] = {
            price: d.usd,
            pct24h: d.usd_24h_change,
            vol24h: d.usd_24h_vol,
            mcap: d.usd_market_cap,
          };
        }
      }
    } catch {
      // Skip batch on error
    }
  }

  // Evaluate long-tail Solana tokens via CoinGecko Onchain API
  if (onchainMints.length > 0) {
    try {
      const ocPrices = await getOnchainTokenPrices(onchainMints);
      for (const [mint, oc] of Object.entries(ocPrices)) {
        if (oc.usdPrice > 0) {
          dataMap[`solana:${mint}`] = {
            price: oc.usdPrice,
            pct24h: oc.change24hPct,
            vol24h: oc.volume24hUsd,
            mcap: oc.marketCapUsd,
            liquidity: oc.totalReserveUsd,
          };
        }
      }
    } catch {
      // Skip onchain batch on error
    }
  }

  // For any alerts watching top-10 holder concentration or DEX liquidity on Solana mints,
  // enrich via CoinGecko Onchain /tokens/{mint}/info + top_pools
  const onchainDeepIds = [
    ...new Set(
      active
        .filter((a) => a.alertType === 'liquidity_below' || a.alertType === 'top_holder_above')
        .map((a) => a.tokenCoinGeckoId)
    ),
  ];
  for (const id of onchainDeepIds) {
    const mint = id.startsWith('solana:') ? id.slice('solana:'.length) : id;
    if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(mint)) continue;
    try {
      const oc = await getOnchainTokenAnalytics(mint);
      if (oc) {
        dataMap[id] = {
          ...(dataMap[id] ?? { price: oc.priceUsd }),
          price: dataMap[id]?.price || oc.priceUsd,
          liquidity: oc.totalReserveUsd,
          top10Pct: oc.top10HoldersPct ?? undefined,
        };
      }
    } catch {
      // Skip
    }
  }

  const triggered: PriceAlert[] = [];
  const now = Date.now();

  for (const alert of active) {
    const d = dataMap[alert.tokenCoinGeckoId];
    if (!d) continue;

    let shouldTrigger = false;
    let currentVal = d.price;
    switch (alert.alertType) {
      case 'price_above':
        shouldTrigger = d.price >= alert.threshold;
        break;
      case 'price_below':
        shouldTrigger = d.price <= alert.threshold;
        break;
      case 'pct_change_up':
        if (d.pct24h != null) { shouldTrigger = d.pct24h >= alert.threshold; currentVal = d.pct24h; }
        break;
      case 'pct_change_down':
        if (d.pct24h != null) { shouldTrigger = d.pct24h <= -alert.threshold; currentVal = d.pct24h; }
        break;
      case 'volume_above':
        if (d.vol24h != null) { shouldTrigger = d.vol24h >= alert.threshold; currentVal = d.vol24h; }
        break;
      case 'mcap_above':
        if (d.mcap != null) { shouldTrigger = d.mcap >= alert.threshold; currentVal = d.mcap; }
        break;
      case 'mcap_below':
        if (d.mcap != null) { shouldTrigger = d.mcap <= alert.threshold; currentVal = d.mcap; }
        break;
      case 'liquidity_below':
        if (d.liquidity != null && d.liquidity > 0) {
          shouldTrigger = d.liquidity <= alert.threshold;
          currentVal = d.liquidity;
        }
        break;
      case 'top_holder_above':
        if (d.top10Pct != null) {
          shouldTrigger = d.top10Pct >= alert.threshold;
          currentVal = d.top10Pct;
        }
        break;
    }

    if (shouldTrigger) {
      triggerStmt.run(currentVal, now, alert.id);
      alert.status = 'triggered';
      alert.currentValue = currentVal;
      alert.triggeredAtMillis = now;
      triggered.push(alert);
    } else {
      updateValueStmt.run(d.price, alert.id);
    }
  }

  return triggered;
}
