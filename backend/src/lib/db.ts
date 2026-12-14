import Database from 'better-sqlite3';
import path from 'node:path';
import fs from 'node:fs';

const DATA_DIR = path.resolve(process.cwd(), 'data');
fs.mkdirSync(DATA_DIR, { recursive: true });

const DB_PATH = path.join(DATA_DIR, 'anypay.db');

const db = new Database(DB_PATH);

db.pragma('journal_mode = WAL');
db.pragma('busy_timeout = 5000');

db.exec(`
  CREATE TABLE IF NOT EXISTS payments (
    id TEXT PRIMARY KEY,
    referenceKey TEXT NOT NULL,
    direction TEXT NOT NULL DEFAULT 'received',
    merchantName TEXT NOT NULL,
    merchantAddress TEXT NOT NULL,
    fiatAmount REAL NOT NULL,
    fiatCurrencyCode TEXT NOT NULL,
    fiatCurrencySymbol TEXT NOT NULL,
    exchangeRatePerUsdc REAL NOT NULL,
    tokenSymbol TEXT NOT NULL,
    mintAddress TEXT,
    tokenAmount REAL NOT NULL,
    totalUsdcAmount REAL NOT NULL,
    note TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'pending',
    txSignature TEXT,
    webhookUrl TEXT,
    cluster TEXT NOT NULL DEFAULT 'mainnet-beta',
    createdAtMillis INTEGER NOT NULL,
    expiresAtMillis INTEGER NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_payments_merchant ON payments(merchantAddress);
  CREATE INDEX IF NOT EXISTS idx_payments_status ON payments(status);

  CREATE TABLE IF NOT EXISTS alerts (
    id TEXT PRIMARY KEY,
    walletAddress TEXT NOT NULL,
    tokenCoinGeckoId TEXT NOT NULL,
    tokenSymbol TEXT NOT NULL,
    alertType TEXT NOT NULL,
    threshold REAL NOT NULL,
    currentValue REAL,
    status TEXT NOT NULL DEFAULT 'active',
    createdAtMillis INTEGER NOT NULL,
    triggeredAtMillis INTEGER,
    expoPushToken TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_alerts_wallet ON alerts(walletAddress);
  CREATE INDEX IF NOT EXISTS idx_alerts_status ON alerts(status);
`);

// Log and clear duplicate txSignatures before creating unique index
const dupes = db.prepare(`
  SELECT txSignature, GROUP_CONCAT(id) as ids, COUNT(*) as cnt
  FROM payments WHERE txSignature IS NOT NULL
  GROUP BY txSignature HAVING cnt > 1
`).all() as any[];
if (dupes.length > 0) {
  for (const d of dupes) {
    console.warn(`[db] duplicate txSignature ${d.txSignature} on payments: ${d.ids}`);
  }
  db.exec(`
    UPDATE payments SET txSignature = NULL
      WHERE rowid NOT IN (
        SELECT MAX(rowid) FROM payments WHERE txSignature IS NOT NULL GROUP BY txSignature
      ) AND txSignature IS NOT NULL
  `);
}
db.exec(`CREATE UNIQUE INDEX IF NOT EXISTS idx_payments_txsig ON payments(txSignature) WHERE txSignature IS NOT NULL`);

export default db;
