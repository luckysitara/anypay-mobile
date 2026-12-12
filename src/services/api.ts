import axios from 'axios';
import type { RateSnapshot } from '../types';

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
    ? `Healthy${res.data.rpcLatency != null ? ` · RPC ${res.data.rpcLatency}ms` : ''}`
    : 'Backend returned non-OK status';
}

export async function fetchRates(baseUrl: string): Promise<RateSnapshot> {
  const res = await client(baseUrl).get('/api/rates');
  return {
    ratesPerUsdc: res.data.ratesPerUsdc,
    sourceLabel: res.data.source ?? 'Backend Live',
    isLiveFromCoinGecko: true,
    updatedAtMillis: Date.now(),
  };
}

export async function registerPaymentOnBackend(
  baseUrl: string,
  params: {
    merchantAddress: string;
    referenceKey: string;
    usdcAmount: number;
    fiatAmount: number;
    fiatCurrencyCode: string;
    note: string;
    merchantName: string;
    webhookUrl?: string;
  }
): Promise<{ id?: string; status?: string }> {
  const res = await client(baseUrl).post('/api/payments', {
    merchant: params.merchantAddress,
    reference: params.referenceKey,
    amount: params.usdcAmount,
    fiatAmount: params.fiatAmount,
    fiatCurrency: params.fiatCurrencyCode,
    note: params.note,
    merchantName: params.merchantName,
    webhookUrl: params.webhookUrl || undefined,
  });
  return res.data ?? {};
}

export async function getPaymentStatus(
  baseUrl: string,
  paymentId: string
): Promise<{ status: string; txSignature?: string }> {
  const res = await client(baseUrl).get(`/api/payments/${paymentId}`);
  return { status: res.data.status, txSignature: res.data.txSignature };
}
