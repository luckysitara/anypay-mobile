import crypto from 'node:crypto';
import type { StoredPayment } from './payments.js';

function isUnsafeUrl(raw: string): boolean {
  try {
    const u = new URL(raw);
    if (u.protocol !== 'https:') return true;
    const host = u.hostname.replace(/^\[|\]$/g, '').toLowerCase();
    if (host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) return true;
    if (/^127\./.test(host) || host === '0.0.0.0') return true;
    if (/^10\./.test(host)) return true;
    if (/^172\.(1[6-9]|2\d|3[01])\./.test(host)) return true;
    if (/^192\.168\./.test(host)) return true;
    if (/^169\.254\./.test(host)) return true;
    if (/^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(host)) return true;
    if (host === '::1' || host.startsWith('::ffff:127.') || host.startsWith('::ffff:10.')) return true;
    if (host.startsWith('fc') || host.startsWith('fd') || host.startsWith('fe80')) return true;
    if (host.endsWith('.nip.io') || host.endsWith('.sslip.io') || host.endsWith('.xip.io')) return true;
    if (host === 'metadata.google.internal') return true;
    return false;
  } catch {
    return true;
  }
}

export async function sendMerchantWebhook(payment: StoredPayment): Promise<boolean> {
  const url = payment.webhookUrl?.trim();
  if (!url || !/^https:\/\//i.test(url)) return false;
  if (isUnsafeUrl(url)) return false;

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
