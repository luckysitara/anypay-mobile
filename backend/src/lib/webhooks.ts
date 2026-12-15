import crypto from 'node:crypto';
import dns from 'node:dns/promises';
import net from 'node:net';
import type { StoredPayment } from './payments.js';

function isPrivateIpv4(parts: number[]): boolean {
  if (parts[0] === 0) return true;                                       // 0.0.0.0/8
  if (parts[0] === 10) return true;                                      // 10.0.0.0/8
  if (parts[0] === 100 && parts[1] >= 64 && parts[1] <= 127) return true; // 100.64.0.0/10 CGNAT
  if (parts[0] === 127) return true;                                     // 127.0.0.0/8 loopback
  if (parts[0] === 169 && parts[1] === 254) return true;                 // 169.254.0.0/16 link-local / IMDS
  if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return true; // 172.16.0.0/12
  if (parts[0] === 192 && parts[1] === 0 && parts[2] === 0) return true; // 192.0.0.0/24 IETF
  if (parts[0] === 192 && parts[1] === 0 && parts[2] === 2) return true; // 192.0.2.0/24 TEST-NET-1
  if (parts[0] === 192 && parts[1] === 168) return true;                 // 192.168.0.0/16
  if (parts[0] === 198 && (parts[1] === 18 || parts[1] === 19)) return true; // 198.18.0.0/15 benchmarking
  if (parts[0] === 198 && parts[1] === 51 && parts[2] === 100) return true;  // 198.51.100.0/24 TEST-NET-2
  if (parts[0] === 203 && parts[1] === 0 && parts[2] === 113) return true;   // 203.0.113.0/24 TEST-NET-3
  if (parts[0] >= 224) return true;                                      // 224.0.0.0/4 multicast + 240.0.0.0/4 reserved + broadcast
  return false;
}

function expandIpv6(ip: string): number[] {
  // Handle dotted IPv4 suffix (e.g. ::ffff:127.0.0.1)
  let normalized = ip;
  const v4Suffix = ip.match(/(\d+)\.(\d+)\.(\d+)\.(\d+)$/);
  if (v4Suffix) {
    const [, a, b, c, d] = v4Suffix.map(Number);
    const hi = ((a << 8) | b).toString(16);
    const lo = ((c << 8) | d).toString(16);
    normalized = ip.slice(0, v4Suffix.index) + `${hi}:${lo}`;
  }
  const halves = normalized.split('::');
  const left = halves[0] ? halves[0].split(':') : [];
  const right = halves.length > 1 && halves[1] ? halves[1].split(':') : [];
  const fill = 8 - left.length - right.length;
  const groups = [...left, ...Array(Math.max(0, fill)).fill('0'), ...right];
  return groups.map((g) => parseInt(g, 16) || 0);
}

function isPrivateIp(ip: string): boolean {
  if (net.isIPv4(ip)) {
    return isPrivateIpv4(ip.split('.').map(Number));
  }
  if (net.isIPv6(ip)) {
    const groups = expandIpv6(ip.toLowerCase());
    const allZero = groups.every((g) => g === 0);
    if (allZero) return true;
    // ::1
    if (groups.slice(0, 7).every((g) => g === 0) && groups[7] === 1) return true;
    // fe80::/10 link-local
    if ((groups[0] & 0xffc0) === 0xfe80) return true;
    // fc00::/7 unique local
    if ((groups[0] & 0xfe00) === 0xfc00) return true;
    // ::ffff:0:0/96 IPv4-mapped — extract IPv4 from last two groups
    if (groups[0] === 0 && groups[1] === 0 && groups[2] === 0 && groups[3] === 0 &&
        groups[4] === 0 && groups[5] === 0xffff) {
      const a = (groups[6] >> 8) & 0xff, b = groups[6] & 0xff;
      const c = (groups[7] >> 8) & 0xff, d = groups[7] & 0xff;
      return isPrivateIpv4([a, b, c, d]);
    }
    // 64:ff9b::/96 NAT64 — extract IPv4 from last two groups
    if (groups[0] === 0x64 && groups[1] === 0xff9b &&
        groups.slice(2, 6).every((g) => g === 0)) {
      const a = (groups[6] >> 8) & 0xff, b = groups[6] & 0xff;
      const c = (groups[7] >> 8) & 0xff, d = groups[7] & 0xff;
      return isPrivateIpv4([a, b, c, d]);
    }
    return false;
  }
  return true;
}

export async function isUnsafeUrl(raw: string): Promise<boolean> {
  try {
    if (!raw || raw.length > 512) return true;
    const u = new URL(raw);
    if (u.protocol !== 'https:') return true;
    if (u.username || u.password) return true;
    const host = u.hostname.replace(/^\[|\]$/g, '').toLowerCase();
    if (
      !host ||
      host === 'localhost' ||
      host.endsWith('.localhost') ||
      host.endsWith('.local') ||
      host.endsWith('.internal')
    ) {
      return true;
    }

    // Resolve DNS and check all resulting IPs
    let addresses: string[];
    if (net.isIP(host)) {
      addresses = [host];
    } else {
      try {
        const results = await dns.lookup(host, { all: true });
        addresses = results.map((r) => r.address);
      } catch {
        return true;
      }
    }

    if (addresses.length === 0) return true;
    for (const addr of addresses) {
      if (isPrivateIp(addr)) return true;
    }
    return false;
  } catch {
    return true;
  }
}

export async function sendMerchantWebhook(payment: StoredPayment): Promise<boolean> {
  const url = payment.webhookUrl?.trim();
  if (!url || !/^https:\/\//i.test(url)) return false;
  if (await isUnsafeUrl(url)) return false;

  const payload = JSON.stringify({
    event: 'payment.confirmed',
    destination: url,
    paymentId: payment.id,
    referenceKey: payment.referenceKey,
    merchantAddress: payment.merchantAddress,
    merchantName: payment.merchantName,
    fiatAmount: payment.fiatAmount,
    fiatCurrency: payment.fiatCurrencyCode,
    usdcAmount: payment.totalUsdcAmount,
    txSignature: payment.txSignature,
    cluster: payment.cluster,
    timestamp: Date.now(),
  });

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };

  const secret = (process.env.WEBHOOK_SECRET || '').trim();
  if (secret) {
    headers['X-AnyPay-Signature'] = crypto
      .createHmac('sha256', secret)
      .update(payload)
      .digest('hex');
  }

  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      // Re-validate DNS before each attempt to narrow DNS-rebinding windows
      if (await isUnsafeUrl(url)) return false;
      const res = await fetch(url, {
        method: 'POST',
        headers,
        body: payload,
        redirect: 'error',
        signal: AbortSignal.timeout(8_000),
      });
      if (res.ok) return true;
    } catch {
      // Retry with backoff
    }
    await new Promise((r) => setTimeout(r, 1000 * (attempt + 1)));
  }

  return false;
}
