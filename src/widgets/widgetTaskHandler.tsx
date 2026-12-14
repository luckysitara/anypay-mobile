import React from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { WidgetTaskHandlerProps } from 'react-native-android-widget';
import { PortfolioWidget } from './PortfolioWidget';

const STORAGE_KEY = 'anypay-mobile-storage-v3';

function shortenAddr(addr: string): string {
  if (!addr || addr.length < 8) return addr || '—';
  return `${addr.slice(0, 4)}...${addr.slice(-4)}`;
}

function formatUsd(n: number): string {
  return `$${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function formatPct(n: number): string {
  const sign = n >= 0 ? '+' : '';
  return `${sign}${n.toFixed(2)}%`;
}

async function getPortfolioData() {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    if (!raw) return null;

    const parsed = JSON.parse(raw);
    const state = parsed?.state;
    if (!state) return null;

    const wallet = state.walletSession;
    const backendUrl = state.settings?.backendBaseUrl || 'https://anypay.kikhaus.com';
    const cluster = state.settings?.cluster || 'mainnet-beta';

    if (!wallet?.connected || !wallet?.publicKeyBase58) return null;

    // Try fetching fresh PnL from backend (Hermes-safe AbortController timeout)
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 8000);
      const res = await fetch(
        `${backendUrl}/api/wallet/pnl?address=${wallet.publicKeyBase58}&cluster=${cluster}`,
        { signal: controller.signal }
      );
      clearTimeout(timer);
      if (res.ok) {
        const pnl = await res.json();
        return {
          totalUsd: formatUsd(pnl.totalPortfolioUsd),
          pnl24h: `${pnl.unrealisedPnl24hUsd >= 0 ? '+' : '-'}${formatUsd(Math.abs(pnl.unrealisedPnl24hUsd))}`,
          pnlPct: formatPct(pnl.unrealisedPnl24hPct),
          isPositive: pnl.unrealisedPnl24hUsd >= 0,
          tokens: (pnl.tokens || []).slice(0, 3).map((t: any) => ({
            symbol: t.symbol,
            usdBalance: formatUsd(t.usdBalance),
            changePct: formatPct(t.change24hPct),
            isUp: t.change24hPct >= 0,
          })),
          walletShort: wallet.skrDomain || shortenAddr(wallet.publicKeyBase58),
          updatedAt: new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' }),
        };
      }
    } catch {
      // Backend unreachable — fall back to cached data
    }

    // Fallback: use cached store data
    const tokens = (state.customerTokens || [])
      .filter((t: any) => t.usdBalance > 0.01)
      .sort((a: any, b: any) => b.usdBalance - a.usdBalance)
      .slice(0, 3);

    const totalUsd = (state.customerTokens || []).reduce(
      (sum: number, t: any) => sum + (t.usdBalance || 0),
      0
    );

    return {
      totalUsd: formatUsd(totalUsd),
      pnl24h: '+$0.00',
      pnlPct: '+0.00%',
      isPositive: true,
      tokens: tokens.map((t: any) => ({
        symbol: t.symbol,
        usdBalance: formatUsd(t.usdBalance),
        changePct: formatPct(t.change24hPct || 0),
        isUp: (t.change24hPct || 0) >= 0,
      })),
      walletShort: wallet.skrDomain || shortenAddr(wallet.publicKeyBase58),
      updatedAt: new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' }),
    };
  } catch {
    return null;
  }
}

const DEFAULT_DATA = {
  totalUsd: '$0.00',
  pnl24h: '+$0.00',
  pnlPct: '+0.00%',
  isPositive: true,
  tokens: [],
  walletShort: 'Connect wallet',
  updatedAt: new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' }),
};

export async function widgetTaskHandler(props: WidgetTaskHandlerProps) {
  const widgetInfo = props.widgetInfo;
  const widgetAction = props.widgetAction;

  switch (widgetAction) {
    case 'WIDGET_ADDED':
    case 'WIDGET_UPDATE':
    case 'WIDGET_RESIZED': {
      const data = (await getPortfolioData()) || DEFAULT_DATA;
      props.renderWidget(<PortfolioWidget data={data} />);
      break;
    }

    case 'WIDGET_DELETED':
      break;

    case 'WIDGET_CLICK':
      // clickAction="OPEN_APP" handles this automatically
      break;

    default:
      break;
  }
}
