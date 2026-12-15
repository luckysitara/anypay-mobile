interface Bucket {
  timestamps: number[];
  expiresAt: number;
}

const buckets = new Map<string, Bucket>();
const MAX_BUCKETS = 10_000;
let lastSweep = Date.now();

function sweepExpired(now: number) {
  if (now - lastSweep < 60_000 && buckets.size < MAX_BUCKETS) return;
  lastSweep = now;
  for (const [k, b] of buckets) {
    if (b.expiresAt <= now) buckets.delete(k);
  }
  // Hard cap if under extreme distinct-key flood
  while (buckets.size > MAX_BUCKETS) {
    const oldest = buckets.keys().next().value;
    if (!oldest) break;
    buckets.delete(oldest);
  }
}

export function checkRateLimit(key: string, maxRequests: number, windowMs: number): boolean {
  const now = Date.now();
  sweepExpired(now);

  const cutoff = now - windowMs;
  const existing = buckets.get(key);
  const list = existing ? existing.timestamps.filter((ts) => ts > cutoff) : [];

  if (list.length >= maxRequests) {
    buckets.set(key, { timestamps: list, expiresAt: now + windowMs });
    return false;
  }

  list.push(now);
  buckets.set(key, { timestamps: list, expiresAt: now + windowMs });
  return true;
}
