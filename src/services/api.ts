import axios from 'axios';
import type { FiatCurrency, Payment, RateSnapshot } from '../types';

const DEFAULT_TIMEOUT = 10_000;

function client(baseUrl: string) {
  return axios.create({
    baseURL: baseUrl.replace(/\/+$/, ''),
    timeout: DEFAULT_TIMEOUT,
  });
}

export async function fetchHealth(baseUrl: string): Promise<string> {
  const res = await client(baseUrl).get('/api/health');
  return res.data.status === 'ok'
    ? `Healthy · RPC ${res.data.rpcLatency}ms`
    : 'Backend returned non-OK status';
}

export async function fetchRates(baseUrl: string): Promise<RateSnapshot> {
  const res = await client(baseUrl).get('/api/rates');
  return {
    ratesPerUsdc: res.data.ratesPerUsdc,
    sourceLabel: res.data.source ?? 'CoinGecko',
    isLiveFromCoinGecko: true,
    updatedAtMillis: Date.now(),
  };
}

export async function createPayment(
  baseUrl: string,
  params: {
    merchantAddress: string;
    fiatAmount: number;
    fiatCurrencyCode: string;
    exchangeRatePerUsdc: number;
    usdcAmount: number;
    note: string;
    merchantName: string;
    webhookUrl?: string;
    splitConfig?: { label: string; walletAddress: string; percent: number }[];
  }
): Promise<Payment> {
  const res = await client(baseUrl).post('/api/payments', {
    merchant: params.merchantAddress,
    amount: params.usdcAmount,
    note: params.note,
    merchantName: params.merchantName,
    webhookUrl: params.webhookUrl,
    splitConfig: params.splitConfig,
  });
  return res.data;
}

export async function getPaymentStatus(
  baseUrl: string,
  paymentId: string
): Promise<{ status: string; txSignature?: string }> {
  const res = await client(baseUrl).get(`/api/payments/${paymentId}`);
  return { status: res.data.status, txSignature: res.data.txSignature };
}

export async function requestAuthNonce(
  baseUrl: string,
  publicKey: string
): Promise<string> {
  const res = await client(baseUrl).post('/api/auth/nonce', { publicKey });
  return res.data.nonce;
}

export async function verifyAuthSignature(
  baseUrl: string,
  params: { publicKey: string; signature: string; nonce: string }
): Promise<{ token: string; expiresAt: number }> {
  const res = await client(baseUrl).post('/api/auth/verify', params);
  return res.data;
}
