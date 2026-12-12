import crypto from 'node:crypto';
import type { StoredPayment } from './payments.js';

export async function sendMerchantWebhook(payment: StoredPayment): Promise<boolean> {
  const url = payment.webhookUrl?.trim();
  if (!url || !/^https?:\/\//i.test(url)) return false;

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
