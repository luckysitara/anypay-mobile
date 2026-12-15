import 'dotenv/config';
import { createPublicKey, randomBytes, verify as cryptoVerify } from 'crypto';
import fs from 'node:fs';
import path from 'node:path';
import { PublicKey } from '@solana/web3.js';
import express from 'express';
import cors from 'cors';
import QRCode from 'qrcode';
import {
  getLiveRates,
  getTokenPricesByContract,
  getCoinGeckoTokenDetail,
  getOnchainTokenAnalytics,
  getOnchainPoolOhlcv,
  getTrendingSolanaPools,
  getOnchainWalletTrades,
} from './lib/coingecko.js';
import { getJupiterQuote } from './lib/jupiter.js';
import {
  USDC_MINT_BY_CLUSTER,
  buildSwapPaymentTx,
  buildTransferTx,
  checkReferenceConfirmed,
  clearSigCache,
  generateReferenceKey,
  getConnection,
  getWalletActivity,
  getWalletTokenBalances,
  resolveSkrDomain,
  isValidAddress,
  parseCluster,
  submitAndConfirmSignedTx,
  verifyBundleSignaturesOnChain,
  verifySignatureOnChain,
} from './lib/solana.js';
import { submitJitoBundle } from './lib/jito.js';
import {
  createStoredPayment,
  getPaymentCounts,
  getStoredPayment,
  isSignatureUsed,
  listMerchantPayments,
  toPublicPayment,
  updateStoredPayment,
} from './lib/payments.js';
import { isUnsafeUrl, sendMerchantWebhook } from './lib/webhooks.js';
import { checkRateLimit } from './lib/rateLimit.js';
import {
  estimateTransactionFee,
  signAndSendTransaction as koraSignAndSend,
  getKoraStatus,
  KORA_FEE_TOKENS,
} from './lib/kora.js';
import {
  createAlert,
  getAlertsByWallet,
  deleteAlert,
  dismissAlert,
  checkAlerts,
  getAlertCounts,
  toPublicAlert,
  countActiveByWallet,
  VALID_ALERT_TYPES,
  type AlertType,
} from './lib/alerts.js';
import { getPortfolioPnl, fetchOhlcv, searchTokens } from './lib/pnl.js';

const app = express();
const PORT = Number(process.env.PORT || 3088);
const startedAt = Date.now();

app.set('trust proxy', 'loopback');
app.use(cors());
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  next();
});
app.use(express.json({ limit: '1mb' }));

const CURRENCY_SYMBOLS: Record<string, string> = {
  USD: '$',
  NGN: '₦',
  GBP: '£',
  EUR: '€',
  PHP: '₱',
};

function clientIp(req: express.Request): string {
  return req.ip || req.socket.remoteAddress || 'local';
}

function verifyWalletSignature(wallet: string, message: string, signatureBase64: string): boolean {
  try {
    const walletBytes = Buffer.from(new PublicKey(wallet).toBytes());
    const key = createPublicKey({
      key: Buffer.concat([
        Buffer.from('302a300506032b6570032100', 'hex'), // Ed25519 DER prefix
        walletBytes,
      ]),
      format: 'der',
      type: 'spki',
    });
    const sig = Buffer.from(signatureBase64, 'base64');
    const msg = Buffer.from(message, 'utf-8');
    return cryptoVerify(null, msg, key, sig);
  } catch {
    return false;
  }
}

// 1. Health check (RPC slot + latency + API config flags — never exposes secrets!)
app.get('/api/health', async (req, res) => {
  if (!checkRateLimit(`health:${clientIp(req)}`, 20, 60_000)) {
    res.status(429).json({ error: 'Rate limit exceeded' });
    return;
  }
  const t0 = Date.now();
  try {
    const conn = getConnection('mainnet-beta');
    const slot = await conn.getSlot('confirmed');
    const counts = getPaymentCounts();
    res.json({
      status: 'ok',
      uptimeSeconds: Math.floor((Date.now() - startedAt) / 1000),
      rpcLatency: Date.now() - t0,
      slot: Number(slot),
      payments: counts,
      alerts: getAlertCounts(),
      koraFeeTokens: Object.keys(KORA_FEE_TOKENS),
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
  if (!checkRateLimit(`balances:${clientIp(req)}`, 30, 60_000)) {
    res.status(429).json({ error: 'Rate limit exceeded' });
    return;
  }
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
    const [rawTokens, rates, skrDomain] = await Promise.all([
      getWalletTokenBalances(address, cluster),
      getLiveRates().catch(() => null),
      resolveSkrDomain(address, cluster).catch(() => null),
    ]);

    // First pass: price tokens by symbol from CoinGecko live rates, or CoinGecko Onchain batch price
    const enriched = rawTokens.map((t) => {
      const price = rates?.prices[t.symbol];
      const usdPrice =
        price?.usdPrice ??
        t.onchainUsdPrice ??
        (t.symbol === 'USDC' || t.symbol === 'USDT' ? 1.0 : 0);
      const change24hPct = price?.change24hPct ?? 0;
      return {
        symbol: t.symbol,
        name: t.name,
        mintAddress: t.mintAddress,
        logoUri: t.logoUri,
        decimals: t.decimals,
        isNative: t.isNative,
        balance: t.balance,
        safetyStatus: t.safetyStatus,
        safetySummary: t.safetySummary,
        isSeekerGenesisToken: t.isSeekerGenesisToken,
        usdPrice,
        usdBalance: t.balance * usdPrice,
        change24hPct,
      };
    });

    // Second pass: for tokens still at $0, look up by contract address via CoinGecko
    const unpricedMints = enriched
      .filter((t) => t.usdPrice === 0 && !t.isNative && t.balance > 0)
      .map((t) => t.mintAddress);

    if (unpricedMints.length > 0) {
      const contractPrices: Record<string, { usdPrice: number; change24hPct: number }> =
        await getTokenPricesByContract(unpricedMints).catch(() => ({}));
      for (const t of enriched) {
        const cp = contractPrices[t.mintAddress];
        if (t.usdPrice === 0 && cp) {
          t.usdPrice = cp.usdPrice;
          t.usdBalance = t.balance * t.usdPrice;
          t.change24hPct = cp.change24hPct;
        }
      }
    }

    res.json({
      address,
      cluster,
      hasSeekerGenesisToken: enriched.some((t) => t.isSeekerGenesisToken),
      skrDomain,
      tokens: enriched,
      rates: rates ?? undefined,
    });
  } catch (err: any) {
    res.status(502).json({ error: err?.message || 'Failed to fetch balances from Solana RPC' });
  }
});

// 3b. Resolve Seeker .skr username for a Solana wallet address
app.get('/api/wallet/skr', async (req, res) => {
  if (!checkRateLimit(`skr:${clientIp(req)}`, 30, 60_000)) {
    res.status(429).json({ error: 'Rate limit exceeded' });
    return;
  }
  const address = String(req.query.address || '').trim();
  const cluster = parseCluster(String(req.query.cluster || 'mainnet-beta'));
  if (!isValidAddress(address)) {
    res.status(400).json({ error: 'Invalid Solana wallet address' });
    return;
  }
  const skrDomain = await resolveSkrDomain(address, cluster);
  res.json({ address, cluster, skrDomain });
});

// 4. Wallet recent on-chain signatures
app.get('/api/wallet/activity', async (req, res) => {
  if (!checkRateLimit(`activity:${clientIp(req)}`, 30, 60_000)) {
    res.status(429).json({ error: 'Rate limit exceeded' });
    return;
  }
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
  if (!checkRateLimit(`pay-create:${clientIp(req)}`, 20, 60_000)) {
    res.status(429).json({ error: 'Rate limit exceeded' });
    return;
  }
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
    if (!Number.isFinite(amount) || amount <= 0 || amount > 10_000_000) {
      res.status(400).json({ error: 'fiatAmount must be positive and within allowed bounds' });
      return;
    }
    if (!CURRENCY_SYMBOLS[currency]) {
      res.status(400).json({ error: `Unsupported currency: ${currency}` });
      return;
    }

    const cleanWebhook = webhookUrl ? String(webhookUrl).trim() : '';
    if (cleanWebhook && (await isUnsafeUrl(cleanWebhook))) {
      res.status(400).json({ error: 'webhookUrl must be a public HTTPS URL' });
      return;
    }

    const rates = await getLiveRates();
    const ratePerUsdc = rates.ratesPerUsdc[currency];
    if (!ratePerUsdc || ratePerUsdc <= 0) {
      res.status(502).json({ error: `Live rate unavailable for ${currency}` });
      return;
    }

    const rawTip = Number(tipPercent || 0);
    const tipPct = Number.isFinite(rawTip) ? Math.min(Math.max(0, rawTip), 100) : 0;
    const totalFiat = Number((amount * (1 + tipPct / 100)).toFixed(2));
    const usdcAmount = Number((totalFiat / ratePerUsdc).toFixed(6));
    const usdcMint = USDC_MINT_BY_CLUSTER[cluster];
    const id = `ap_${randomBytes(12).toString('hex')}`;
    const referenceKey = generateReferenceKey();
    const now = Date.now();
    const cleanMerchantName = (String(merchantName || 'Merchant').trim() || 'Merchant').slice(0, 80);
    const cleanNote = String(note || '').trim().slice(0, 200);
    const noteText =
      tipPct > 0
        ? [cleanNote, `Includes ${tipPct}% tip`].filter(Boolean).join(' · ')
        : cleanNote;

    const payment = createStoredPayment({
      id,
      referenceKey,
      direction: 'received',
      merchantName: cleanMerchantName,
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
      webhookUrl: cleanWebhook || undefined,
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

    const publicOrigin = (process.env.PUBLIC_BASE_URL || `${req.protocol}://${req.get('host') || 'anypay.kikhaus.com'}`).replace(/\/+$/, '');
    res.status(201).json({
      payment: toPublicPayment(payment),
      solanaPayUrl: `solana:${payment.merchantAddress}?${qs.toString()}`,
      solanaPayTxRequestUrl: `solana:${publicOrigin}/api/solana-pay/${id}`,
    });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Failed to create payment' });
  }
});

app.get('/api/payments', (req, res) => {
  if (!checkRateLimit(`pay-list:${clientIp(req)}`, 30, 60_000)) {
    res.status(429).json({ error: 'Rate limit exceeded' });
    return;
  }
  const merchant = String(req.query.merchant || '').trim();
  if (!isValidAddress(merchant)) {
    res.status(400).json({ error: 'Valid merchant query parameter required' });
    return;
  }
  const payments = listMerchantPayments(merchant).map(toPublicPayment);
  res.json({ payments });
});

app.get('/api/payments/:id', async (req, res) => {
  if (!checkRateLimit(`pay-get:${clientIp(req)}`, 40, 60_000)) {
    res.status(429).json({ error: 'Rate limit exceeded' });
    return;
  }
  const payment = getStoredPayment(req.params.id);
  if (!payment) {
    res.status(404).json({ error: 'Payment not found' });
    return;
  }

  if (payment.status === 'expired') {
    clearSigCache(payment.referenceKey);
  }

  // Live on-chain reference polling on server
  if (payment.status === 'pending' || payment.status === 'confirming') {
    try {
      const check = await checkReferenceConfirmed(
        payment.referenceKey,
        payment.cluster,
        payment.merchantAddress,
        payment.mintAddress || USDC_MINT_BY_CLUSTER[payment.cluster],
        payment.totalUsdcAmount,
        payment.createdAtMillis,
        isSignatureUsed,
      );
      if (check.confirmed && check.signature) {
        const updated = updateStoredPayment(payment.id, {
          status: 'paid',
          txSignature: check.signature,
        })!;
        clearSigCache(payment.referenceKey);
        sendMerchantWebhook(updated).catch(() => {});
        res.json({ payment: toPublicPayment(updated) });
        return;
      } else if (check.found && payment.status === 'pending') {
        const updated = updateStoredPayment(payment.id, { status: 'confirming' })!;
        res.json({ payment: toPublicPayment(updated) });
        return;
      }
    } catch {
      // Return current stored status
    }
  }

  res.json({ payment: toPublicPayment(payment) });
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
  if (!checkRateLimit(`build-tx:${clientIp(req)}`, 25, 60_000)) {
    res.status(429).json({ error: 'Rate limit exceeded' });
    return;
  }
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
      skipSenderAtaCheck,
      asVersioned,
      jitoTipLamports,
      jitoTipAccount,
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
      skipSenderAtaCheck: Boolean(skipSenderAtaCheck),
      asVersioned: Boolean(asVersioned),
      jitoTipLamports: jitoTipLamports !== undefined ? Number(jitoTipLamports) : undefined,
      jitoTipAccount: jitoTipAccount ? String(jitoTipAccount) : undefined,
    });

    res.json(built);
  } catch (err: any) {
    res.status(400).json({ error: err?.message || 'Failed to build transfer transaction' });
  }
});

// 8. Build unsigned Jupiter Swap-to-Pay VersionedTransaction server-side
app.post('/api/tx/build-swap', async (req, res) => {
  if (!checkRateLimit(`build-swap:${clientIp(req)}`, 20, 60_000)) {
    res.status(429).json({ error: 'Rate limit exceeded' });
    return;
  }
  try {
    const {
      cluster: rawCluster,
      sender,
      recipient,
      outputMint,
      quoteResponse,
      reference,
      memo,
      jitoTipLamports,
      jitoTipAccount,
    } = req.body ?? {};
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
      reference: reference || undefined,
      memo: memo || undefined,
      jitoTipLamports: jitoTipLamports !== undefined ? Number(jitoTipLamports) : undefined,
      jitoTipAccount: jitoTipAccount ? String(jitoTipAccount) : undefined,
    });

    res.json(built);
  } catch (err: any) {
    res.status(400).json({ error: err?.message || 'Failed to build swap transaction' });
  }
});

// 9. Broadcast & confirm MWA-signed transaction server-side via Helius RPC
app.post('/api/tx/submit', async (req, res) => {
  if (!checkRateLimit(`submit:${clientIp(req)}`, 10, 60_000)) {
    res.status(429).json({ error: 'Rate limit exceeded' });
    return;
  }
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

// 9b. Submit 2–5 signed transactions atomically as a Jito Bundle (all-or-nothing in 1 block)
app.post('/api/tx/submit-bundle', async (req, res) => {
  if (!checkRateLimit(`submit-bundle:${clientIp(req)}`, 10, 60_000)) {
    res.status(429).json({ error: 'Rate limit exceeded' });
    return;
  }
  try {
    const { cluster: rawCluster, signedTransactionsBase64 } = req.body ?? {};
    const cluster = parseCluster(rawCluster);
    if (cluster !== 'mainnet-beta') {
      res.status(400).json({ error: 'Atomic Jito bundles are supported on Solana Mainnet only.' });
      return;
    }
    if (
      !Array.isArray(signedTransactionsBase64) ||
      signedTransactionsBase64.length < 2 ||
      signedTransactionsBase64.length > 5 ||
      signedTransactionsBase64.some((s: unknown) => typeof s !== 'string' || s.length < 64)
    ) {
      res.status(400).json({ error: 'Provide 2 to 5 base64-encoded signed transactions.' });
      return;
    }

    const submitted = await submitJitoBundle(signedTransactionsBase64);
    res.json({
      bundleId: submitted.bundleId,
      signatures: submitted.signatures,
      signature: submitted.signatures[0],
    });
  } catch (err: any) {
    res.status(400).json({ error: err?.message || 'Failed to submit atomic Jito bundle' });
  }
});

// 10. Confirm payment on-chain + trigger webhook
const BASE58_SIG_RE = /^[1-9A-HJ-NP-Za-km-z]{64,96}$/;

app.post('/api/confirm', async (req, res) => {
  if (!checkRateLimit(`confirm:${clientIp(req)}`, 15, 60_000)) {
    res.status(429).json({ error: 'Rate limit exceeded' });
    return;
  }
  try {
    const { paymentId, txSignature, txSignatures } = req.body ?? {};
    const sigList: string[] = Array.isArray(txSignatures) && txSignatures.length > 0
      ? Array.from(new Set(txSignatures.map((s: unknown) => String(s ?? '').trim()).filter(Boolean)))
      : txSignature
        ? [String(txSignature).trim()]
        : [];

    if (!paymentId || sigList.length === 0 || sigList.length > 5) {
      res.status(400).json({ error: 'paymentId and valid txSignature(s) required' });
      return;
    }
    for (const s of sigList) {
      if (!BASE58_SIG_RE.test(s)) {
        res.status(400).json({ error: 'Invalid transaction signature format' });
        return;
      }
    }
    const cleanSig = sigList[0];

    const payment = getStoredPayment(String(paymentId));
    if (!payment) {
      res.status(404).json({ error: 'Payment not found' });
      return;
    }
    if (payment.status === 'paid') {
      res.json({ payment: toPublicPayment(payment) });
      return;
    }
    if (payment.status === 'expired') {
      res.status(400).json({ error: 'Payment link has expired' });
      return;
    }

    for (const s of sigList) {
      if (isSignatureUsed(s)) {
        res.status(400).json({ error: 'This transaction signature has already been used for another payment' });
        return;
      }
    }

    const verified =
      sigList.length > 1
        ? await verifyBundleSignaturesOnChain({
            cluster: payment.cluster,
            txSignatures: sigList,
            expectedReference: payment.referenceKey,
            expectedRecipient: payment.merchantAddress,
            expectedMint: payment.mintAddress || USDC_MINT_BY_CLUSTER[payment.cluster],
            expectedAmount: payment.totalUsdcAmount,
          })
        : await verifySignatureOnChain({
            cluster: payment.cluster,
            txSignature: cleanSig,
            expectedReference: payment.referenceKey,
            expectedRecipient: payment.merchantAddress,
            expectedMint: payment.mintAddress || USDC_MINT_BY_CLUSTER[payment.cluster],
            expectedAmount: payment.totalUsdcAmount,
          });

    if (!verified.confirmed) {
      res.status(400).json({ error: verified.error || 'Transaction not confirmed' });
      return;
    }

    const updated = updateStoredPayment(payment.id, {
      status: 'paid',
      txSignature: cleanSig,
    })!;
    clearSigCache(payment.referenceKey);
    sendMerchantWebhook(updated).catch(() => {});
    res.json({ payment: toPublicPayment(updated) });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Failed to confirm payment' });
  }
});

// 11. Kora paymaster status — check if gasless is available
app.get('/api/kora/status', async (_req, res) => {
  try {
    const status = await getKoraStatus();
    res.json(status);
  } catch (err: any) {
    res.json({ available: false, error: err?.message });
  }
});

// 12. Estimate gas fee in user's token via Kora paymaster
app.post('/api/kora/estimate', async (req, res) => {
  if (!checkRateLimit(`kora-est:${clientIp(req)}`, 20, 60_000)) {
    res.status(429).json({ error: 'Rate limit exceeded' });
    return;
  }
  try {
    const { transaction, feeToken } = req.body ?? {};
    if (!transaction) {
      res.status(400).json({ error: 'transaction (base64) is required' });
      return;
    }

    const feeMint = feeToken || KORA_FEE_TOKENS.USDC;
    const estimate = await estimateTransactionFee(transaction, feeMint);
    res.json(estimate);
  } catch (err: any) {
    res.status(400).json({ error: err?.message || 'Failed to estimate Kora fee' });
  }
});

// 13. Submit user-signed transaction to Kora for co-signing and broadcasting
// Kora pays SOL gas, user has already paid the token fee in-transaction
app.post('/api/kora/send', async (req, res) => {
  if (!checkRateLimit(`kora:${clientIp(req)}`, 5, 60_000)) {
    res.status(429).json({ error: 'Rate limit exceeded' });
    return;
  }
  try {
    const { signedTransaction } = req.body ?? {};
    if (!signedTransaction) {
      res.status(400).json({ error: 'signedTransaction (base64) is required' });
      return;
    }

    const result = await koraSignAndSend(signedTransaction);
    res.json(result);
  } catch (err: any) {
    res.status(400).json({ error: err?.message || 'Kora transaction failed' });
  }
});

// 14. Portfolio PnL — wallet holdings with 24h unrealized PnL breakdown
app.get('/api/wallet/pnl', async (req, res) => {
  if (!checkRateLimit(`pnl:${clientIp(req)}`, 20, 60_000)) {
    res.status(429).json({ error: 'Rate limit exceeded' });
    return;
  }
  const address = String(req.query.address || '').trim();
  const cluster = parseCluster(String(req.query.cluster || 'mainnet-beta'));

  if (!isValidAddress(address)) {
    res.status(400).json({ error: 'Invalid Solana wallet address' });
    return;
  }
  if (!checkRateLimit(`pnl:${address}`, 20, 60_000)) {
    res.status(429).json({ error: 'Rate limit exceeded' });
    return;
  }

  try {
    const pnl = await getPortfolioPnl(address, cluster);
    res.json(pnl);
  } catch (err: any) {
    res.status(502).json({ error: err?.message || 'Failed to compute portfolio PnL' });
  }
});

// 15. OHLCV chart data for a token (CoinGecko coin ID OR Solana Onchain DEX pool)
app.get('/api/tokens/ohlcv', async (req, res) => {
  if (!checkRateLimit(`ohlcv:${clientIp(req)}`, 30, 60_000)) {
    res.status(429).json({ error: 'Rate limit exceeded' });
    return;
  }
  const coinGeckoId = String(req.query.id || '').trim();
  const poolAddress = String(req.query.pool || '').trim();
  const days = Number(req.query.days || 7);

  if (!coinGeckoId && !poolAddress) {
    res.status(400).json({ error: 'CoinGecko token id or Solana pool address is required' });
    return;
  }
  const rateKey = poolAddress || coinGeckoId;
  if (!checkRateLimit(`ohlcv:${rateKey}`, 25, 60_000)) {
    res.status(429).json({ error: 'Rate limit exceeded' });
    return;
  }

  try {
    const data = poolAddress
      ? await getOnchainPoolOhlcv(poolAddress, days)
      : await fetchOhlcv(coinGeckoId, days);
    res.json({
      id: coinGeckoId || poolAddress,
      pool: poolAddress || undefined,
      source: poolAddress ? 'coingecko_onchain' : 'coingecko',
      days,
      candles: data,
    });
  } catch (err: any) {
    res.status(502).json({ error: err?.message || 'Failed to fetch OHLCV data' });
  }
});

// 16. Search tokens on CoinGecko (51M+ tokens)
app.get('/api/tokens/search', async (req, res) => {
  if (!checkRateLimit(`search:${clientIp(req)}`, 30, 60_000)) {
    res.status(429).json({ error: 'Rate limit exceeded' });
    return;
  }
  const query = String(req.query.q || '').trim();

  if (!query || query.length < 1) {
    res.status(400).json({ error: 'Search query (q) is required' });
    return;
  }

  try {
    const results = await searchTokens(query);
    res.json({ query, results });
  } catch (err: any) {
    res.status(502).json({ error: err?.message || 'CoinGecko search failed' });
  }
});

// 17. Price alerts CRUD
const MAX_ACTIVE_ALERTS_PER_WALLET = 50;
const TOKEN_CG_ID_RE = /^(solana:[1-9A-HJ-NP-Za-km-z]{32,44}|[a-z0-9-]{1,64})$/i;
const EXPO_PUSH_TOKEN_RE = /^(ExponentPushToken|ExpoPushToken)\[[A-Za-z0-9_-]{10,64}\]$/;
const usedAlertSignatures = new Map<string, number>();

function consumeAlertSignature(sig: string): boolean {
  const now = Date.now();
  if (usedAlertSignatures.size > 5_000) {
    for (const [k, exp] of usedAlertSignatures) {
      if (exp <= now) usedAlertSignatures.delete(k);
    }
  }
  const existingExp = usedAlertSignatures.get(sig);
  if (existingExp && existingExp > now) return false;
  usedAlertSignatures.set(sig, now + 360_000);
  return true;
}

app.post('/api/alerts', async (req, res) => {
  const ip = clientIp(req);
  if (!checkRateLimit(`alert-create:${ip}`, 10, 60_000)) {
    res.status(429).json({ error: 'Rate limit exceeded' });
    return;
  }

  try {
    const {
      walletAddress,
      tokenCoinGeckoId,
      tokenSymbol,
      alertType,
      threshold,
      expoPushToken,
    } = req.body ?? {};

    const { signature, timestamp } = req.body ?? {};

    if (!walletAddress || !tokenCoinGeckoId || !alertType || threshold === undefined || !signature || !timestamp) {
      res.status(400).json({
        error: 'walletAddress, tokenCoinGeckoId, alertType, threshold, signature, and timestamp are required',
      });
      return;
    }

    const cleanWallet = String(walletAddress).trim();
    if (!isValidAddress(cleanWallet)) {
      res.status(400).json({ error: 'Invalid Solana walletAddress' });
      return;
    }

    const cleanTokenId = String(tokenCoinGeckoId).trim();
    if (!TOKEN_CG_ID_RE.test(cleanTokenId)) {
      res.status(400).json({ error: 'Invalid tokenCoinGeckoId format' });
      return;
    }

    if (!VALID_ALERT_TYPES.has(alertType as AlertType)) {
      res.status(400).json({ error: 'Invalid alertType' });
      return;
    }

    const numThreshold = Number(threshold);
    if (!Number.isFinite(numThreshold) || numThreshold <= 0 || numThreshold > 1e15) {
      res.status(400).json({ error: 'threshold must be a positive finite number' });
      return;
    }

    const cleanPushToken = String(expoPushToken || '').trim();
    if (cleanPushToken && !EXPO_PUSH_TOKEN_RE.test(cleanPushToken)) {
      res.status(400).json({ error: 'Invalid expoPushToken format' });
      return;
    }

    const ts = Number(timestamp);
    const now = Math.floor(Date.now() / 1000);
    if (!Number.isFinite(ts) || Math.abs(now - ts) > 300) {
      res.status(401).json({ error: 'Signature expired (older than 5 minutes)' });
      return;
    }

    const expectedMsg = `anypay:create-alert:${cleanWallet}:${ts}`;
    if (!verifyWalletSignature(cleanWallet, expectedMsg, String(signature))) {
      res.status(401).json({ error: 'Invalid wallet signature' });
      return;
    }

    if (!consumeAlertSignature(String(signature))) {
      res.status(409).json({ error: 'Alert signature already used' });
      return;
    }

    if (countActiveByWallet(cleanWallet) >= MAX_ACTIVE_ALERTS_PER_WALLET) {
      res.status(429).json({ error: `Maximum ${MAX_ACTIVE_ALERTS_PER_WALLET} active alerts per wallet` });
      return;
    }

    const alert = createAlert({
      walletAddress: cleanWallet,
      tokenCoinGeckoId: cleanTokenId,
      tokenSymbol: String(tokenSymbol || cleanTokenId).slice(0, 16),
      alertType: alertType as AlertType,
      threshold: numThreshold,
      expoPushToken: cleanPushToken,
    });

    res.status(201).json({ alert: toPublicAlert(alert) });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Failed to create alert' });
  }
});

app.get('/api/alerts', (req, res) => {
  if (!checkRateLimit(`alert-list:${clientIp(req)}`, 30, 60_000)) {
    res.status(429).json({ error: 'Rate limit exceeded' });
    return;
  }
  const wallet = String(req.query.wallet || '').trim();
  if (!wallet || !isValidAddress(wallet)) {
    res.status(400).json({ error: 'Valid wallet query parameter required' });
    return;
  }
  const alerts = getAlertsByWallet(wallet);
  res.json({ alerts: alerts.map(toPublicAlert) });
});

app.delete('/api/alerts/:id', (req, res) => {
  if (!checkRateLimit(`alert-del:${clientIp(req)}`, 20, 60_000)) {
    res.status(429).json({ error: 'Rate limit exceeded' });
    return;
  }
  const wallet = String(req.query.wallet || req.body?.wallet || '').trim();
  const signature = String(req.query.signature || req.body?.signature || '').trim();
  if (!wallet || !signature) {
    res.status(400).json({ error: 'wallet and signature parameters required' });
    return;
  }
  const expectedMsg = `anypay:delete:${req.params.id}`;
  if (!verifyWalletSignature(wallet, expectedMsg, signature)) {
    res.status(401).json({ error: 'Invalid wallet signature' });
    return;
  }
  const deleted = deleteAlert(req.params.id, wallet);
  if (!deleted) {
    res.status(404).json({ error: 'Alert not found or not owned by this wallet' });
    return;
  }
  res.json({ deleted: true });
});

app.post('/api/alerts/:id/dismiss', (req, res) => {
  if (!checkRateLimit(`alert-dis:${clientIp(req)}`, 20, 60_000)) {
    res.status(429).json({ error: 'Rate limit exceeded' });
    return;
  }
  const wallet = String(req.query.wallet || req.body?.wallet || '').trim();
  const signature = String(req.query.signature || req.body?.signature || '').trim();
  if (!wallet || !signature) {
    res.status(400).json({ error: 'wallet and signature parameters required' });
    return;
  }
  const expectedMsg = `anypay:dismiss:${req.params.id}`;
  if (!verifyWalletSignature(wallet, expectedMsg, signature)) {
    res.status(401).json({ error: 'Invalid wallet signature' });
    return;
  }
  const alert = dismissAlert(req.params.id, wallet);
  if (!alert) {
    res.status(404).json({ error: 'Alert not found or not owned by this wallet' });
    return;
  }
  res.json({ alert: toPublicAlert(alert) });
});

// Send push notification via Expo's push service (works even when app is closed)
async function sendExpoPush(expoPushToken: string, title: string, body: string, data: Record<string, unknown>) {
  try {
    const res = await fetch('https://exp.host/--/api/v2/push/send', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        to: expoPushToken,
        title,
        body,
        sound: 'default',
        priority: 'high',
        data,
      }),
    });
    if (!res.ok) {
      console.error(`[push] Expo push failed: HTTP ${res.status}`);
    }
  } catch (err: any) {
    console.error(`[push] Expo push error: ${err?.message}`);
  }
}

// Background alert checker — polls CoinGecko every 60s, sends push notifications
const ALERT_CHECK_INTERVAL_MS = 60_000;
setInterval(async () => {
  try {
    const triggered = await checkAlerts();
    for (const alert of triggered) {
      let title = `${alert.tokenSymbol} Alert`;
      let body = '';
      const cv = alert.currentValue ?? 0;
      switch (alert.alertType) {
        case 'price_above':
          body = `${alert.tokenSymbol} is above $${alert.threshold.toLocaleString()} — now $${cv.toLocaleString()}`;
          break;
        case 'price_below':
          body = `${alert.tokenSymbol} is below $${alert.threshold.toLocaleString()} — now $${cv.toLocaleString()}`;
          break;
        case 'pct_change_up':
          body = `${alert.tokenSymbol} is up ${cv.toFixed(1)}% in 24h (threshold: +${alert.threshold}%)`;
          break;
        case 'pct_change_down':
          body = `${alert.tokenSymbol} is down ${cv.toFixed(1)}% in 24h (threshold: -${alert.threshold}%)`;
          break;
        case 'volume_above':
          title = `${alert.tokenSymbol} Volume Spike`;
          body = `24h volume hit $${cv.toLocaleString()} (threshold: $${alert.threshold.toLocaleString()})`;
          break;
        case 'mcap_above':
          body = `${alert.tokenSymbol} market cap above $${alert.threshold.toLocaleString()} — now $${cv.toLocaleString()}`;
          break;
        case 'mcap_below':
          body = `${alert.tokenSymbol} market cap below $${alert.threshold.toLocaleString()} — now $${cv.toLocaleString()}`;
          break;
        case 'liquidity_below':
          title = `${alert.tokenSymbol} Liquidity Alert`;
          body = `${alert.tokenSymbol} DEX liquidity dropped below $${alert.threshold.toLocaleString()} — now $${cv.toLocaleString()}`;
          break;
        case 'top_holder_above':
          title = `${alert.tokenSymbol} Whale Concentration Alert`;
          body = `${alert.tokenSymbol} top 10 holders now hold ${cv.toFixed(1)}% (threshold: ${alert.threshold}%)`;
          break;
      }

      if (alert.expoPushToken) {
        await sendExpoPush(alert.expoPushToken, title, body, {
          tokenSymbol: alert.tokenSymbol,
          alertType: alert.alertType,
          threshold: alert.threshold,
          currentPrice: alert.currentValue,
          action: 'swap',
        });
      }

      console.log(`[alerts] triggered: ${alert.tokenSymbol} ${alert.alertType} ${alert.threshold}`);
    }
  } catch (err: any) {
    console.error('[alerts] check failed:', err?.message);
  }
}, ALERT_CHECK_INTERVAL_MS);

// 20. Wallet Onchain DEX Trades (CoinGecko Onchain Analyst+ API)
app.get('/api/wallet/trades', async (req, res) => {
  if (!checkRateLimit(`trades:${clientIp(req)}`, 30, 60_000)) {
    res.status(429).json({ error: 'Rate limit exceeded' });
    return;
  }
  const address = String(req.query.address || '').trim();
  if (!address || !isValidAddress(address)) {
    res.status(400).json({ error: 'Valid Solana wallet address required' });
    return;
  }
  try {
    const trades = await getOnchainWalletTrades(address);
    res.json({ address, source: 'coingecko_onchain', trades });
  } catch (err: any) {
    res.status(502).json({ error: err?.message || 'Failed to fetch wallet trades' });
  }
});

// 19. Trending Long-Tail Solana DEX Pools (CoinGecko Onchain API)
app.get('/api/tokens/trending', async (req, res) => {
  if (!checkRateLimit(`trending:${clientIp(req)}`, 30, 60_000)) {
    res.status(429).json({ error: 'Rate limit exceeded' });
    return;
  }
  try {
    const pools = await getTrendingSolanaPools();
    res.json({ source: 'coingecko_onchain', pools });
  } catch (err: any) {
    res.status(502).json({ error: err?.message || 'Failed to fetch trending Solana pools' });
  }
});

// 18. Detailed token analytics — 100% CoinGecko Market + CoinGecko Onchain (Solana DEX/Security/Holders/Trades)
app.get('/api/tokens/analytics', async (req, res) => {
  if (!checkRateLimit(`analytics:${clientIp(req)}`, 20, 60_000)) {
    res.status(429).json({ error: 'Rate limit exceeded' });
    return;
  }
  const mint = String(req.query.mint || '').trim();
  if (!mint) {
    res.status(400).json({ error: 'mint query parameter is required' });
    return;
  }
  if (!checkRateLimit(`analytics:${mint}`, 30, 60_000)) {
    res.status(429).json({ error: 'Rate limit exceeded' });
    return;
  }

  try {
    // Fetch CoinGecko Market and CoinGecko Onchain (Solana DEX/Security/Holders/Trades) in parallel
    const [cgDetail, cgOnchain] = await Promise.all([
      getCoinGeckoTokenDetail(mint).catch(() => null),
      getOnchainTokenAnalytics(mint).catch(() => null),
    ]);

    if (!cgDetail && !cgOnchain) {
      res.status(404).json({ error: 'Token not found on CoinGecko or CoinGecko Onchain' });
      return;
    }

    const analytics = {
      mint,
      // --- CoinGecko Market data ---
      coingecko: cgDetail ? {
        id: cgDetail.id,
        symbol: cgDetail.symbol,
        name: cgDetail.name,
        image: cgDetail.image,
        currentPrice: cgDetail.currentPrice,
        marketCap: cgDetail.marketCap,
        marketCapRank: cgDetail.marketCapRank,
        fdv: cgDetail.fdv,
        totalVolume: cgDetail.totalVolume,
        circulatingSupply: cgDetail.circulatingSupply,
        totalSupply: cgDetail.totalSupply,
        maxSupply: cgDetail.maxSupply,
        ath: cgDetail.ath,
        athDate: cgDetail.athDate,
        atl: cgDetail.atl,
        atlDate: cgDetail.atlDate,
        priceChange1h: cgDetail.priceChange1h,
        priceChange24h: cgDetail.priceChange24h,
        priceChange7d: cgDetail.priceChange7d,
        priceChange14d: cgDetail.priceChange14d,
        priceChange30d: cgDetail.priceChange30d,
        priceChange1y: cgDetail.priceChange1y,
        high24h: cgDetail.high24h,
        low24h: cgDetail.low24h,
        sentimentUp: cgDetail.sentimentUp,
        sentimentDown: cgDetail.sentimentDown,
        watchlistUsers: cgDetail.watchlistUsers,
        description: cgDetail.description,
        categories: cgDetail.categories,
      } : null,
      // --- CoinGecko Onchain API (51M+ long-tail DEX pools, GT security score, holders, live trades) ---
      onchain: cgOnchain,
    };

    res.json(analytics);
  } catch (err: any) {
    res.status(502).json({ error: err?.message || 'Failed to fetch token analytics' });
  }
});

// Mint info endpoint — returns which program owns a mint (Token vs Token-2022)
const mintOwnerCache = new Map<string, string>();
const MAX_MINT_OWNER_CACHE = 2_000;

app.get('/api/mint-info', async (req, res) => {
  const ip = clientIp(req);
  if (!checkRateLimit(`mint-info:${ip}`, 30, 60_000)) {
    res.status(429).json({ error: 'Rate limit exceeded' });
    return;
  }

  const mint = String(req.query.mint || '').trim();
  if (!mint || !isValidAddress(mint)) {
    res.status(400).json({ error: 'Valid Solana mint query parameter required' });
    return;
  }

  const cached = mintOwnerCache.get(mint);
  if (cached) {
    res.json({ owner: cached });
    return;
  }

  try {
    const { getConnection } = await import('./lib/solana.js');
    const conn = getConnection('mainnet-beta');
    const info = await conn.getAccountInfo(new PublicKey(mint), 'confirmed');
    if (!info) {
      res.status(404).json({ error: 'Mint not found' });
      return;
    }
    const owner = info.owner.toBase58();
    if (mintOwnerCache.size >= MAX_MINT_OWNER_CACHE) {
      const oldest = mintOwnerCache.keys().next().value;
      if (oldest) mintOwnerCache.delete(oldest);
    }
    mintOwnerCache.set(mint, owner);
    res.json({ owner });
  } catch (err: any) {
    res.status(502).json({ error: err?.message || 'Failed to fetch mint info' });
  }
});

// --- Solana Pay Transaction Request Spec (GET metadata + POST dynamic swap/transfer tx) ---
// Allows ANY external wallet (Phantom, Solflare, Jupiter Mobile, etc.) to scan a merchant QR
// and pay with whatever funded token they hold — settled in USDC to the merchant!
const ICON_PATH = path.resolve(process.cwd(), '../src/assets/icon.png');
app.get('/icon.png', (_req, res) => {
  if (fs.existsSync(ICON_PATH)) {
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.sendFile(ICON_PATH);
    return;
  }
  res.status(404).end();
});

app.get('/api/solana-pay/:id', (req, res) => {
  if (!checkRateLimit(`solpay-get:${clientIp(req)}`, 40, 60_000)) {
    res.status(429).json({ error: 'Rate limit exceeded' });
    return;
  }
  const payment = getStoredPayment(req.params.id);
  if (!payment) {
    res.status(404).json({ error: 'Payment not found' });
    return;
  }
  const publicOrigin = (
    process.env.PUBLIC_BASE_URL ||
    `${req.protocol}://${req.get('host') || 'anypay.kikhaus.com'}`
  ).replace(/\/+$/, '');
  res.json({
    label: `${payment.merchantName} (AnyPay)`,
    icon: `${publicOrigin}/icon.png`,
  });
});

app.post('/api/solana-pay/:id', async (req, res) => {
  if (!checkRateLimit(`solpay-post:${clientIp(req)}`, 15, 60_000)) {
    res.status(429).json({ error: 'Rate limit exceeded' });
    return;
  }
  try {
    const account = String(req.body?.account || '').trim();
    if (!account || !isValidAddress(account)) {
      res.status(400).json({ error: 'Valid buyer Solana account is required' });
      return;
    }

    const payment = getStoredPayment(req.params.id);
    if (!payment) {
      res.status(404).json({ error: 'Payment not found' });
      return;
    }
    if (payment.status === 'paid') {
      res.status(400).json({ error: 'This invoice has already been paid' });
      return;
    }
    if (payment.status === 'expired') {
      res.status(400).json({ error: 'This payment link has expired' });
      return;
    }

    const usdcMint = payment.mintAddress || USDC_MINT_BY_CLUSTER[payment.cluster];
    const targetUsdc = payment.totalUsdcAmount;
    const memo = `anypay:${payment.id}`;

    // Inspect buyer's live balances on chain
    const [rawTokens, rates] = await Promise.all([
      getWalletTokenBalances(account, payment.cluster),
      getLiveRates().catch(() => null),
    ]);

    const usdcHolding = rawTokens.find((t) => t.mintAddress === usdcMint);
    if (usdcHolding && usdcHolding.balance >= targetUsdc) {
      const built = await buildTransferTx({
        cluster: payment.cluster,
        sender: account,
        recipient: payment.merchantAddress,
        uiAmount: targetUsdc,
        splMint: usdcMint,
        decimals: 6,
        reference: payment.referenceKey,
        memo,
      });
      res.json({
        transaction: built.transactionBase64,
        message: `Pay ${payment.fiatCurrencySymbol}${payment.fiatAmount.toLocaleString()} (${targetUsdc.toFixed(2)} USDC) to ${payment.merchantName}`,
      });
      return;
    }

    // If buyer lacks USDC on Mainnet, automatically build a Jupiter ExactOut Swap-to-Pay
    // from their best funded token (SOL, SKR, BONK, USDT, etc.) settled directly in USDC!
    if (payment.cluster === 'mainnet-beta') {
      const SOL_GAS_RESERVE = 0.003;
      const priced = rawTokens
        .filter((t) => t.mintAddress !== usdcMint && t.balance > 0)
        .map((t) => {
          const usableBalance = t.isNative ? Math.max(t.balance - SOL_GAS_RESERVE, 0) : t.balance;
          const usdPrice =
            rates?.prices[t.symbol]?.usdPrice ??
            t.onchainUsdPrice ??
            (t.symbol === 'USDT' ? 1.0 : 0);
          return { ...t, usableBalance, usableUsd: usableBalance * usdPrice };
        })
        .filter((t) => t.usableUsd >= targetUsdc * 1.015)
        .sort((a, b) => b.usableUsd - a.usableUsd);

      const outBaseUnits = String(Math.round(targetUsdc * 1_000_000));

      for (const candidate of priced.slice(0, 3)) {
        try {
          const quote = await getJupiterQuote({
            inputMint: candidate.mintAddress,
            outputMint: usdcMint,
            amountBaseUnits: outBaseUnits,
            swapMode: 'ExactOut',
            slippageBps: 100,
          });
          const maxInUi = Number(quote.otherAmountThreshold || quote.inAmount) / Math.pow(10, candidate.decimals);
          if (!Number.isFinite(maxInUi) || maxInUi > candidate.usableBalance) continue;

          const built = await buildSwapPaymentTx({
            cluster: 'mainnet-beta',
            sender: account,
            recipient: payment.merchantAddress,
            outputMint: usdcMint,
            quoteResponse: quote,
            reference: payment.referenceKey,
            memo,
          });

          res.json({
            transaction: built.transactionBase64,
            message: `Pay ${payment.fiatCurrencySymbol}${payment.fiatAmount.toLocaleString()} (${targetUsdc.toFixed(2)} USDC) to ${payment.merchantName} using ${candidate.symbol}`,
          });
          return;
        } catch {
          // Try next funded token
        }
      }
    }

    res.status(400).json({
      error: `Insufficient single-token balance for ${targetUsdc.toFixed(2)} USDC. Hold ≥ ${targetUsdc.toFixed(2)} USDC (or ~$${(targetUsdc * 1.02).toFixed(2)} in SOL/any liquid token), or scan with AnyPay Split-Pay.`,
    });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Failed to build Solana Pay transaction' });
  }
});

// --- Web Checkout Page (shareable merchant payment link) ---
app.get('/pay/:id', async (req, res) => {
  if (!checkRateLimit(`pay-page:${clientIp(req)}`, 40, 60_000)) {
    res.status(429).send('Too many requests');
    return;
  }

  const nonce = randomBytes(16).toString('base64');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader(
    'Content-Security-Policy',
    `default-src 'none'; style-src 'unsafe-inline'; img-src 'self' data:; script-src 'nonce-${nonce}'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'`
  );

  const payment = getStoredPayment(req.params.id);
  if (!payment) {
    res.status(404).send('<!DOCTYPE html><html><head><title>Not Found</title></head><body style="font-family:system-ui;text-align:center;padding:60px 20px;background:#0a0f14;color:#fff"><h1>Payment Not Found</h1><p>This payment link has expired or does not exist.</p></body></html>');
    return;
  }

  const qs = new URLSearchParams({
    amount: payment.tokenAmount.toFixed(6),
    'spl-token': payment.mintAddress || USDC_MINT_BY_CLUSTER[payment.cluster],
    reference: payment.referenceKey,
    label: payment.merchantName,
    message: payment.note || `${payment.fiatCurrencySymbol}${payment.fiatAmount} charge`,
    memo: `anypay:${payment.id}`,
  });
  const solanaPayUrl = `solana:${payment.merchantAddress}?${qs.toString()}`;
  const qrSvg =
    payment.status === 'pending' || payment.status === 'confirming'
      ? await QRCode.toString(solanaPayUrl, {
          type: 'svg',
          width: 280,
          margin: 1,
          color: { dark: '#0a0f14', light: '#ffffff' },
        })
      : '';
  const safeTxSig =
    payment.txSignature && BASE58_SIG_RE.test(payment.txSignature) ? payment.txSignature : null;

  res.send(`<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8"/>
<meta name="viewport" content="width=device-width,initial-scale=1"/>
<title>Pay ${escHtml(payment.fiatCurrencySymbol)}${escHtml(payment.fiatAmount.toLocaleString())} to ${escHtml(payment.merchantName)} — AnyPay</title>
<style>
*{margin:0;padding:0;box-sizing:border-box}
body{font-family:system-ui,-apple-system,sans-serif;background:#0a0f14;color:#e8edf2;min-height:100vh;display:flex;flex-direction:column;align-items:center;padding:24px 16px}
.card{background:#141a22;border:1px solid #1e2a36;border-radius:24px;padding:28px 24px;max-width:400px;width:100%;text-align:center}
.logo{font-size:28px;font-weight:800;background:linear-gradient(135deg,#34d399,#8b5cf6);-webkit-background-clip:text;-webkit-text-fill-color:transparent;margin-bottom:4px}
.merchant{font-size:20px;font-weight:700;margin:12px 0 4px}
.amount-fiat{font-size:36px;font-weight:800;color:#34d399}
.amount-usdc{font-size:15px;color:#8b9baf;margin:4px 0 16px}
.note{font-size:14px;color:#8b9baf;margin-bottom:16px;font-style:italic}
.qr-wrap{background:#fff;border-radius:16px;padding:16px;display:inline-block;margin:16px 0}
.qr-wrap svg{width:280px;height:280px;display:block}
.status{display:inline-block;padding:6px 16px;border-radius:999px;font-size:13px;font-weight:700;text-transform:uppercase;letter-spacing:.5px;margin:16px 0}
.pending{background:rgba(251,191,36,.15);color:#fbbf24}
.paid{background:rgba(52,211,153,.15);color:#34d399}
.expired{background:rgba(239,68,68,.15);color:#ef4444}
.pay-btn{display:block;width:100%;padding:16px;border:none;border-radius:14px;background:linear-gradient(135deg,#34d399,#059669);color:#fff;font-size:17px;font-weight:700;cursor:pointer;text-decoration:none;margin-top:12px;transition:opacity .15s}
.pay-btn:hover{opacity:.88}
.pay-btn:active{opacity:.75}
.divider{height:1px;background:#1e2a36;margin:20px 0}
.footer{font-size:12px;color:#5a6a7a;margin-top:20px}
.footer a{color:#34d399;text-decoration:none}
.tx-link{display:block;margin-top:12px;color:#34d399;font-size:14px;text-decoration:none;word-break:break-all}
.check{font-size:48px;margin:16px 0}
.expired-msg{font-size:48px;margin:16px 0}
</style>
</head>
<body>
<div class="card">
  <div class="logo">AnyPay</div>
  <div class="merchant">${escHtml(payment.merchantName)}</div>
  <div class="amount-fiat">${escHtml(payment.fiatCurrencySymbol)}${escHtml(payment.fiatAmount.toLocaleString())}</div>
  <div class="amount-usdc">${escHtml(payment.tokenAmount.toFixed(2))} USDC on Solana</div>
  ${payment.note ? `<div class="note">${escHtml(payment.note)}</div>` : ''}

  <div id="status-area">
    ${payment.status === 'paid' ? `
      <div class="check">&#10003;</div>
      <span class="status paid">Paid</span>
      ${safeTxSig ? `<a class="tx-link" href="https://solscan.io/tx/${encodeURIComponent(safeTxSig)}" target="_blank" rel="noopener noreferrer">View on Solscan &rarr;</a>` : ''}
    ` : payment.status === 'expired' ? `
      <div class="expired-msg">&#9202;</div>
      <span class="status expired">Expired</span>
    ` : `
      <div class="qr-wrap" aria-label="Solana Pay QR Code">${qrSvg}</div>
      <span class="status pending" id="status-badge">Awaiting Payment</span>
      <a class="pay-btn" href="${escHtml(solanaPayUrl)}">Open in Wallet</a>
    `}
  </div>

  <div class="divider"></div>
  <div class="footer">
    Powered by <a href="https://github.com/luckysitara/anypay-mobile" rel="noopener noreferrer">AnyPay</a> &middot; Solana Pay
  </div>
</div>

${payment.status === 'pending' || payment.status === 'confirming' ? `
<script nonce="${nonce}">
(function poll(){
  const paymentId = ${JSON.stringify(payment.id)};
  const sigRe = /^[1-9A-HJ-NP-Za-km-z]{64,96}$/;
  function renderStatus(kind, txSig) {
    const area = document.getElementById('status-area');
    if (!area) return;
    area.replaceChildren();
    const icon = document.createElement('div');
    icon.className = kind === 'paid' ? 'check' : 'expired-msg';
    icon.textContent = kind === 'paid' ? '\\u2713' : '\\u23F2';
    const badge = document.createElement('span');
    badge.className = 'status ' + kind;
    badge.textContent = kind === 'paid' ? 'Paid' : 'Expired';
    area.appendChild(icon);
    area.appendChild(badge);
    if (kind === 'paid' && typeof txSig === 'string' && sigRe.test(txSig)) {
      const a = document.createElement('a');
      a.className = 'tx-link';
      a.href = 'https://solscan.io/tx/' + encodeURIComponent(txSig);
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.textContent = 'View on Solscan \\u2192';
      area.appendChild(a);
    }
  }
  function tick() {
    setTimeout(async () => {
      try {
        const r = await fetch('/api/payments/' + encodeURIComponent(paymentId));
        if (!r.ok) { tick(); return; }
        const d = await r.json();
        if (d.payment && d.payment.status === 'paid') {
          renderStatus('paid', d.payment.txSignature);
        } else if (d.payment && d.payment.status === 'expired') {
          renderStatus('expired');
        } else {
          tick();
        }
      } catch (e) { tick(); }
    }, 3000);
  }
  tick();
})();
</script>
` : ''}
</body>
</html>`);
});

function escHtml(s: string): string {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

app.listen(PORT, '0.0.0.0', () => {
  console.log(`AnyPay mobile backend running on http://0.0.0.0:${PORT}`);
});
