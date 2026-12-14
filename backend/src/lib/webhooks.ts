import crypto from 'node:crypto';
import dns from 'node:dns/promises';
import net from 'node:net';
import type { StoredPayment } from './payments.js';

function isPrivateIp(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const parts = ip.split('.').map(Number);
    if (parts[0] === 127) return true;
    if (parts[0] === 10) return true;
    if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return true;
    if (parts[0] === 192 && parts[1] === 168) return true;
    if (parts[0] === 169 && parts[1] === 254) return true;
    if (parts[0] === 100 && parts[1] >= 64 && parts[1] <= 127) return true;
    if (parts[0] === 0) return true;
    return false;
  }
  if (net.isIPv6(ip)) {
    const normalized = ip.toLowerCase();
    if (normalized === '::1' || normalized === '::') return true;
    if (normalized.startsWith('fc') || normalized.startsWith('fd')) return true;
    if (normalized.startsWith('fe80')) return true;
    // ::ffff: mapped IPv4 — extract and check
    const v4match = normalized.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    if (v4match) return isPrivateIp(v4match[1]);
    // hex form of ::ffff:7f00:1 etc
    if (normalized.startsWith('::ffff:')) {
      const hex = normalized.slice(7).replace(':', '');
      const num = parseInt(hex, 16);
      const a = (num >> 24) & 0xff, b = (num >> 16) & 0xff;
      return isPrivateIp(`${a}.${b}.${(num >> 8) & 0xff}.${num & 0xff}`);
    }
    return false;
  }
  return true;
}

async function isUnsafeUrl(raw: string): Promise<boolean> {
  try {
    const u = new URL(raw);
    if (u.protocol !== 'https:') return true;
    const host = u.hostname.replace(/^\[|\]$/g, '').toLowerCase();
    if (host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) return true;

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
      const res = await fetch(url, { method: 'POST', headers, body: payload, redirect: 'manual' });
      if (res.ok) return true;
    } catch {
      // Retry with backoff
    }
    await new Promise((r) => setTimeout(r, 1000 * (attempt + 1)));
  }

  return false;
}
