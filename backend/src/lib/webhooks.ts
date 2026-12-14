import crypto from 'node:crypto';
import type { StoredPayment } from './payments.js';

function isUnsafeUrl(raw: string): boolean {
  try {
    const u = new URL(raw);
    const host = u.hostname.toLowerCase();
    if (u.protocol !== 'https:') return true;
    if (host === 'localhost' || host === '127.0.0.1' || host === '::1') return true;
    if (host === '0.0.0.0' || host.endsWith('.local') || host.endsWith('.internal')) return true;
    if (/^10\./.test(host)) return true;
    if (/^172\.(1[6-9]|2\d|3[01])\./.test(host)) return true;
    if (/^192\.168\./.test(host)) return true;
    if (/^169\.254\./.test(host)) return true;
    if (host === 'metadata.google.internal' || host === '169.254.169.254') return true;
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
      const res = await fetch(url, { method: 'POST', headers, body: payload });
      if (res.ok) return true;
    } catch {
      // Retry with backoff
    }
    await new Promise((r) => setTimeout(r, 1000 * (attempt + 1)));
  }

  return false;
}
