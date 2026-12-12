import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import { getLiveRates } from './lib/coingecko.js';
import { getJupiterQuote } from './lib/jupiter.js';
import {
  USDC_MINT_BY_CLUSTER,
  buildSwapPaymentTx,
  buildTransferTx,
  checkReferenceConfirmed,
  generateReferenceKey,
  getConnection,
  getWalletActivity,
  getWalletTokenBalances,
  isValidAddress,
  parseCluster,
  submitAndConfirmSignedTx,
  verifySignatureOnChain,
} from './lib/solana.js';
import {
  createStoredPayment,
  getPaymentCounts,
  getStoredPayment,
  listMerchantPayments,
  updateStoredPayment,
} from './lib/payments.js';
import { sendMerchantWebhook } from './lib/webhooks.js';
import { checkRateLimit } from './lib/rateLimit.js';

const app = express();
const PORT = Number(process.env.PORT || 3088);
const startedAt = Date.now();

app.use(cors());
app.use(express.json({ limit: '1mb' }));

const CURRENCY_SYMBOLS: Record<string, string> = {
  USD: '$',
  NGN: '₦',
  GBP: '£',
  EUR: '€',
  PHP: '₱',
};

function clientIp(req: express.Request): string {
  return String(req.headers['x-forwarded-for'] || req.ip || 'local');
}

// 1. Health check (RPC slot + latency + API config flags — never exposes secrets!)
app.get('/api/health', async (_req, res) => {
  const t0 = Date.now();
  try {
    const conn = getConnection('mainnet-beta');
    const slot = await conn.getSlot('confirmed');
    const counts = getPaymentCounts();
    res.json({
      status: 'ok',
      uptimeSeconds: Math.floor((Date.now() - startedAt) / 1000),
      rpcLatency: Date.now() - t0,
      slot,
      payments: counts,
      timestamp: Date.now(),
    });
  } catch (err: any) {
    res.status(503).json({
      status: 'degraded',
      error: err?.message || 'Solana RPC unreachable',
      timestamp: Date.now(),
    });
  }
});

// 2. Live CoinGecko Pro fiat rates + Solana token USD prices (30s server cache)
app.get('/api/rates', async (req, res) => {
  if (!checkRateLimit(`rates:${clientIp(req)}`, 60, 60_000)) {
    res.status(429).json({ error: 'Rate limit exceeded' });
    return;
  }
  try {
    const force = req.query.refresh === 'true';
    const payload = await getLiveRates(force);
    res.json(payload);
  } catch (err: any) {
    res.status(502).json({ error: err?.message || 'Failed to fetch live rates' });
  }
});

// 3. Wallet balances (Helius RPC + live CoinGecko Pro USD enrichment)
app.get('/api/wallet/balances', async (req, res) => {
  const address = String(req.query.address || '').trim();
  const cluster = parseCluster(String(req.query.cluster || 'mainnet-beta'));

  if (!isValidAddress(address)) {
    res.status(400).json({ error: 'Invalid Solana wallet address' });
    return;
  }
  if (!checkRateLimit(`bal:${address}`, 40, 60_000)) {
    res.status(429).json({ error: 'Rate limit exceeded' });
    return;
  }

  try {
    const [rawTokens, rates] = await Promise.all([
      getWalletTokenBalances(address, cluster),
      getLiveRates().catch(() => null),
    ]);

    const enriched = rawTokens.map((t) => {
      const price = rates?.prices[t.symbol];
      const usdPrice =
        price?.usdPrice ?? (t.symbol === 'USDC' || t.symbol === 'USDT' ? 1.0 : 0);
      return {
        ...t,
        usdPrice,
        usdBalance: t.balance * usdPrice,
        change24hPct: price?.change24hPct ?? 0,
      };
    });

    res.json({
      address,
      cluster,
      hasSeekerGenesisToken: enriched.some((t) => t.isSeekerGenesisToken),
      tokens: enriched,
      rates: rates ?? undefined,
    });
  } catch (err: any) {
    res.status(502).json({ error: err?.message || 'Failed to fetch balances from Solana RPC' });
  }
});

// 4. Wallet recent on-chain signatures
app.get('/api/wallet/activity', async (req, res) => {
  const address = String(req.query.address || '').trim();
  const cluster = parseCluster(String(req.query.cluster || 'mainnet-beta'));
  const limit = Number(req.query.limit || 15);

  if (!isValidAddress(address)) {
    res.status(400).json({ error: 'Invalid Solana wallet address' });
    return;
  }

  try {
    const signatures = await getWalletActivity(address, cluster, limit);
    res.json({ address, cluster, signatures });
  } catch (err: any) {
    res.status(502).json({ error: err?.message || 'Failed to fetch wallet activity' });
  }
});

// 5. Merchant Payments: Create, List, Poll Status
app.post('/api/payments', async (req, res) => {
  try {
    const {
      merchantAddress,
      merchantName,
      fiatAmount,
      fiatCurrencyCode,
      note,
      tipPercent,
      webhookUrl,
      cluster: rawCluster,
    } = req.body ?? {};

    const cluster = parseCluster(rawCluster);
    if (!merchantAddress || !isValidAddress(merchantAddress)) {
      res.status(400).json({ error: 'Valid merchantAddress is required' });
      return;
    }

    const amount = Number(fiatAmount);
    const currency = String(fiatCurrencyCode || 'USD').toUpperCase();
    if (!Number.isFinite(amount) || amount <= 0) {
      res.status(400).json({ error: 'fiatAmount must be positive' });
      return;
    }
    if (!CURRENCY_SYMBOLS[currency]) {
      res.status(400).json({ error: `Unsupported currency: ${currency}` });
      return;
    }

    const rates = await getLiveRates();
    const ratePerUsdc = rates.ratesPerUsdc[currency];
    if (!ratePerUsdc || ratePerUsdc <= 0) {
      res.status(502).json({ error: `Live rate unavailable for ${currency}` });
      return;
    }

    const tipPct = Math.max(0, Number(tipPercent || 0));
    const totalFiat = Number((amount * (1 + tipPct / 100)).toFixed(2));
    const usdcAmount = Number((totalFiat / ratePerUsdc).toFixed(6));
    const usdcMint = USDC_MINT_BY_CLUSTER[cluster];
    const id = `ap_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const referenceKey = generateReferenceKey();
    const now = Date.now();
    const noteText =
      tipPct > 0
        ? [String(note || '').trim(), `Includes ${tipPct}% tip`].filter(Boolean).join(' · ')
        : String(note || '').trim();

    const payment = createStoredPayment({
      id,
      referenceKey,
      direction: 'received',
      merchantName: String(merchantName || 'Merchant').trim() || 'Merchant',
      merchantAddress: merchantAddress.trim(),
      fiatAmount: totalFiat,
      fiatCurrencyCode: currency,
      fiatCurrencySymbol: CURRENCY_SYMBOLS[currency],
      exchangeRatePerUsdc: ratePerUsdc,
      tokenSymbol: 'USDC',
      mintAddress: usdcMint,
      tokenAmount: usdcAmount,
      totalUsdcAmount: usdcAmount,
      note: noteText,
      status: 'pending',
      txSignature: null,
      webhookUrl: webhookUrl ? String(webhookUrl).trim() : undefined,
      cluster,
      createdAtMillis: now,
      expiresAtMillis: now + 15 * 60_000,
    });

    const qs = new URLSearchParams({
      amount: usdcAmount.toFixed(6),
      'spl-token': usdcMint,
      reference: referenceKey,
      label: payment.merchantName,
      message: noteText || `${payment.fiatCurrencySymbol}${totalFiat.toLocaleString()} charge`,
      memo: `anypay:${id}`,
    });

    res.status(201).json({
      payment,
      solanaPayUrl: `solana:${payment.merchantAddress}?${qs.toString()}`,
    });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Failed to create payment' });
  }
});

app.get('/api/payments', (req, res) => {
  const merchant = String(req.query.merchant || '').trim();
  if (!isValidAddress(merchant)) {
    res.status(400).json({ error: 'Valid merchant query parameter required' });
    return;
  }
  const payments = listMerchantPayments(merchant);
  res.json({ payments });
});

app.get('/api/payments/:id', async (req, res) => {
  const payment = getStoredPayment(req.params.id);
  if (!payment) {
    res.status(404).json({ error: 'Payment not found' });
    return;
  }

  // Live on-chain reference polling on server
  if (payment.status === 'pending' || payment.status === 'confirming') {
    try {
      const check = await checkReferenceConfirmed(payment.referenceKey, payment.cluster);
      if (check.confirmed && check.signature) {
        const updated = updateStoredPayment(payment.id, {
          status: 'paid',
          txSignature: check.signature,
        })!;
        sendMerchantWebhook(updated).catch(() => {});
        res.json({ payment: updated });
        return;
      } else if (check.found && payment.status === 'pending') {
        const updated = updateStoredPayment(payment.id, { status: 'confirming' })!;
        res.json({ payment: updated });
        return;
      }
    } catch {
      // Return current stored status
    }
  }

  res.json({ payment });
});

// 6. Live Jupiter Swap v1 Quote (server-side x-api-key)
app.post('/api/quote', async (req, res) => {
  if (!checkRateLimit(`quote:${clientIp(req)}`, 30, 60_000)) {
    res.status(429).json({ error: 'Rate limit exceeded' });
    return;
  }

  try {
    const { inputMint, outputMint, amountBaseUnits, swapMode, slippageBps } = req.body ?? {};
    if (!inputMint || !outputMint || !amountBaseUnits) {
      res.status(400).json({ error: 'Missing inputMint, outputMint, or amountBaseUnits' });
      return;
    }

    const quote = await getJupiterQuote({
      inputMint,
      outputMint,
      amountBaseUnits: String(amountBaseUnits),
      swapMode: swapMode === 'ExactIn' ? 'ExactIn' : 'ExactOut',
      slippageBps: Number(slippageBps || 75),
    });

    res.json({ quote });
  } catch (err: any) {
    res.status(502).json({ error: err?.message || 'Jupiter quote failed' });
  }
});

// 7. Build unsigned direct SOL/SPL transfer transaction server-side via Helius RPC
app.post('/api/tx/build-transfer', async (req, res) => {
  try {
    const {
      cluster: rawCluster,
      sender,
      recipient,
      uiAmount,
      splMint,
      decimals,
      reference,
      memo,
    } = req.body ?? {};

    const cluster = parseCluster(rawCluster);
    if (!sender || !isValidAddress(sender)) {
      res.status(400).json({ error: 'Invalid sender Solana address' });
      return;
    }
    if (!recipient || !isValidAddress(recipient)) {
      res.status(400).json({ error: 'Invalid recipient Solana address' });
      return;
    }

    const amount = Number(uiAmount);
    if (!Number.isFinite(amount) || amount <= 0) {
      res.status(400).json({ error: 'uiAmount must be positive' });
      return;
    }

    const built = await buildTransferTx({
      cluster,
      sender,
      recipient,
      uiAmount: amount,
      splMint: splMint || undefined,
      decimals: typeof decimals === 'number' ? decimals : undefined,
      reference: reference || undefined,
      memo: memo || undefined,
    });

    res.json(built);
  } catch (err: any) {
    res.status(400).json({ error: err?.message || 'Failed to build transfer transaction' });
  }
});

// 8. Build unsigned Jupiter Swap-to-Pay VersionedTransaction server-side
app.post('/api/tx/build-swap', async (req, res) => {
  try {
    const { cluster: rawCluster, sender, recipient, outputMint, quoteResponse } = req.body ?? {};
    const cluster = parseCluster(rawCluster);

    if (!sender || !isValidAddress(sender) || !recipient || !isValidAddress(recipient)) {
      res.status(400).json({ error: 'Valid sender and recipient addresses required' });
      return;
    }
    if (!outputMint || !quoteResponse) {
      res.status(400).json({ error: 'outputMint and quoteResponse required' });
      return;
    }

    const built = await buildSwapPaymentTx({
      cluster,
      sender,
      recipient,
      outputMint,
      quoteResponse,
    });

    res.json(built);
  } catch (err: any) {
    res.status(400).json({ error: err?.message || 'Failed to build swap transaction' });
  }
});

// 9. Broadcast & confirm MWA-signed transaction server-side via Helius RPC
app.post('/api/tx/submit', async (req, res) => {
  try {
    const {
      cluster: rawCluster,
      signedTransactionBase64,
      blockhash,
      lastValidBlockHeight,
    } = req.body ?? {};
    const cluster = parseCluster(rawCluster);

    if (!signedTransactionBase64) {
      res.status(400).json({ error: 'Missing signedTransactionBase64' });
      return;
    }

    const submitted = await submitAndConfirmSignedTx({
      cluster,
      signedTransactionBase64,
      blockhash,
      lastValidBlockHeight: lastValidBlockHeight ? Number(lastValidBlockHeight) : undefined,
    });

    res.json(submitted);
  } catch (err: any) {
    res.status(400).json({ error: err?.message || 'Failed to submit signed transaction' });
  }
});

// 10. Confirm payment on-chain + trigger webhook
app.post('/api/confirm', async (req, res) => {
  try {
    const { paymentId, txSignature } = req.body ?? {};
    if (!paymentId || !txSignature) {
      res.status(400).json({ error: 'paymentId and txSignature required' });
      return;
    }

    const payment = getStoredPayment(paymentId);
    if (!payment) {
      res.status(404).json({ error: 'Payment not found' });
      return;
    }
    if (payment.status === 'paid') {
      res.json({ payment });
      return;
    }

    const verified = await verifySignatureOnChain({
      cluster: payment.cluster,
      txSignature,
      expectedReference: payment.referenceKey,
    });

    if (!verified.confirmed) {
      res.status(400).json({ error: verified.error || 'Transaction not confirmed' });
      return;
    }

    const updated = updateStoredPayment(payment.id, {
      status: 'paid',
      txSignature,
    })!;
    sendMerchantWebhook(updated).catch(() => {});
    res.json({ payment: updated });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Failed to confirm payment' });
  }
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`AnyPay mobile backend running on http://0.0.0.0:${PORT}`);
});
