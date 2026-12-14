import 'dotenv/config';
import express from 'express';
import cors from 'cors';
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
} from './lib/alerts.js';
import { getPortfolioPnl, fetchOhlcv, searchTokens } from './lib/pnl.js';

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

    // First pass: price tokens by symbol from getLiveRates, or Jupiter v2 price
    const enriched = rawTokens.map((t) => {
      const price = rates?.prices[t.symbol];
      const usdPrice =
        price?.usdPrice ??
        t.jupUsdPrice ??
        (t.symbol === 'USDC' || t.symbol === 'USDT' ? 1.0 : 0);
      const change24hPct = price?.change24hPct ?? t.jupChange24hPct ?? 0;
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
  const query = String(req.query.q || '').trim();

  if (!query || query.length < 1) {
    res.status(400).json({ error: 'Search query (q) is required' });
    return;
  }
  if (!checkRateLimit(`search:${clientIp(req)}`, 20, 60_000)) {
    res.status(429).json({ error: 'Rate limit exceeded' });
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
app.post('/api/alerts', async (req, res) => {
  try {
    const {
      walletAddress,
      tokenCoinGeckoId,
      tokenSymbol,
      alertType,
      threshold,
      expoPushToken,
    } = req.body ?? {};

    if (!walletAddress || !tokenCoinGeckoId || !alertType || threshold === undefined) {
      res.status(400).json({
        error: 'walletAddress, tokenCoinGeckoId, alertType, and threshold are required',
      });
      return;
    }

    const alert = createAlert({
      walletAddress,
      tokenCoinGeckoId,
      tokenSymbol: tokenSymbol || tokenCoinGeckoId,
      alertType,
      threshold: Number(threshold),
      expoPushToken: expoPushToken || '',
    });

    res.status(201).json({ alert });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Failed to create alert' });
  }
});

app.get('/api/alerts', (req, res) => {
  const wallet = String(req.query.wallet || '').trim();
  if (!wallet) {
    res.status(400).json({ error: 'wallet query parameter required' });
    return;
  }
  const alerts = getAlertsByWallet(wallet);
  res.json({ alerts });
});

app.delete('/api/alerts/:id', (req, res) => {
  const deleted = deleteAlert(req.params.id);
  if (!deleted) {
    res.status(404).json({ error: 'Alert not found' });
    return;
  }
  res.json({ deleted: true });
});

app.post('/api/alerts/:id/dismiss', (req, res) => {
  const alert = dismissAlert(req.params.id);
  if (!alert) {
    res.status(404).json({ error: 'Alert not found' });
    return;
  }
  res.json({ alert });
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

// 18. Detailed token analytics — CoinGecko (primary) + Jupiter (Solana on-chain supplement)
app.get('/api/tokens/analytics', async (req, res) => {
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
    // Fetch CoinGecko Market, CoinGecko Onchain (Solana DEX/Security/Holders), and Jupiter in parallel
    const [cgDetail, cgOnchain, jupData] = await Promise.all([
      getCoinGeckoTokenDetail(mint).catch(() => null),
      getOnchainTokenAnalytics(mint).catch(() => null),
      (async () => {
        try {
          const jupHeaders: Record<string, string> = { Accept: 'application/json' };
          if (process.env.JUPITER_API_KEY) {
            jupHeaders['x-api-key'] = process.env.JUPITER_API_KEY;
          }
          const jupRes = await fetch(
            `https://api.jup.ag/tokens/v2/search?query=${encodeURIComponent(mint)}`,
            { headers: jupHeaders, signal: AbortSignal.timeout(8000) }
          );
          if (!jupRes.ok) return null;
          const list = (await jupRes.json()) as any[];
          return list.find((t: any) => t?.id === mint) ?? null;
        } catch { return null; }
      })(),
    ]);

    if (!cgDetail && !cgOnchain && !jupData) {
      res.status(404).json({ error: 'Token not found on CoinGecko or Jupiter' });
      return;
    }

    const analytics = {
      mint,
      // --- CoinGecko Market data (primary source) ---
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
      // --- CoinGecko Onchain API (51M+ long-tail DEX pools, GT security score, holders, trades) ---
      onchain: cgOnchain,
      // --- Jupiter on-chain data (Solana-specific supplement) ---
      jupiter: jupData ? {
        holderCount: jupData.holderCount ?? 0,
        liquidity: jupData.liquidity ?? 0,
        mintAuthority: jupData.mintAuthority ?? null,
        freezeAuthority: jupData.freezeAuthority ?? null,
        organicScore: jupData.organicScore ?? 0,
        organicLabel: jupData.organicScoreLabel ?? '',
        isVerified: Boolean(jupData.isVerified),
        tags: jupData.tags ?? [],
        firstPool: jupData.firstPool ?? null,
        createdAt: jupData.createdAt ?? null,
        audit: {
          topHoldersPercentage: jupData.audit?.topHoldersPercentage ?? null,
          devMints: jupData.audit?.devMints ?? null,
        },
        stats5m: { priceChange: jupData.stats5m?.priceChange ?? 0, volume: jupData.stats5m?.volume ?? 0, buys: jupData.stats5m?.buys ?? 0, sells: jupData.stats5m?.sells ?? 0, traders: jupData.stats5m?.traders ?? 0 },
        stats1h: { priceChange: jupData.stats1h?.priceChange ?? 0, volume: jupData.stats1h?.volume ?? 0, buys: jupData.stats1h?.buys ?? 0, sells: jupData.stats1h?.sells ?? 0, traders: jupData.stats1h?.traders ?? 0 },
        stats6h: { priceChange: jupData.stats6h?.priceChange ?? 0, volume: jupData.stats6h?.volume ?? 0, buys: jupData.stats6h?.buys ?? 0, sells: jupData.stats6h?.sells ?? 0, traders: jupData.stats6h?.traders ?? 0 },
        stats24h: { priceChange: jupData.stats24h?.priceChange ?? 0, volume: jupData.stats24h?.volume ?? 0, buys: jupData.stats24h?.buys ?? 0, sells: jupData.stats24h?.sells ?? 0, traders: jupData.stats24h?.traders ?? 0 },
      } : null,
    };

    res.json(analytics);
  } catch (err: any) {
    res.status(502).json({ error: err?.message || 'Failed to fetch token analytics' });
  }
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`AnyPay mobile backend running on http://0.0.0.0:${PORT}`);
});
