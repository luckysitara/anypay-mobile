import React from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { WidgetTaskHandlerProps } from 'react-native-android-widget';
import { PortfolioWidget } from './PortfolioWidget';
import { WatchlistWidget } from './WatchlistWidget';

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

function formatPrice(p: number): string {
  if (!p || p <= 0) return '$0.00';
  if (p >= 1) return `$${p.toFixed(2)}`;
  if (p >= 0.01) return `$${p.toFixed(4)}`;
  return `$${p.toFixed(6)}`;
}

async function getStoreState() {
  const raw = await AsyncStorage.getItem(STORAGE_KEY);
  if (!raw) return null;
  const parsed = JSON.parse(raw);
  return parsed?.state || null;
}

function getBackendUrl(state: any): string {
  return state?.settings?.backendBaseUrl || 'https://anypay.kikhaus.com';
}

async function fetchWithTimeout(url: string, ms = 8000): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  try {
    const res = await fetch(url, { signal: controller.signal });
    return res;
  } finally {
    clearTimeout(timer);
  }
}

async function getPortfolioData() {
  try {
    const state = await getStoreState();
    if (!state) return null;

    const wallet = state.walletSession;
    const backendUrl = getBackendUrl(state);
    const cluster = state.settings?.cluster || 'mainnet-beta';

    if (!wallet?.connected || !wallet?.publicKeyBase58) return null;

    try {
      const res = await fetchWithTimeout(
        `${backendUrl}/api/wallet/pnl?address=${wallet.publicKeyBase58}&cluster=${cluster}`
      );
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
      // fall through
    }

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

async function getWatchlistData() {
  try {
    const state = await getStoreState();
    if (!state) return null;

    const wallet = state.walletSession;
    const backendUrl = getBackendUrl(state);

    if (!wallet?.connected || !wallet?.publicKeyBase58) return null;

    try {
      const res = await fetchWithTimeout(
        `${backendUrl}/api/alerts?wallet=${wallet.publicKeyBase58}`
      );
      if (res.ok) {
        const data = await res.json();
        const alerts = (data.alerts || []) as any[];
        const active = alerts.filter((a: any) => a.status === 'active');
        const triggered = alerts.filter((a: any) => a.status === 'triggered');

        const displayAlerts = [...triggered, ...active].slice(0, 4).map((a: any) => {
          const current = a.currentValue || 0;
          const threshold = a.threshold || 0;
          const pctDiff = threshold > 0 ? ((current - threshold) / threshold) * 100 : 0;
          const isAbove = a.alertType === 'price_above';

          return {
            tokenSymbol: a.tokenSymbol,
            alertType: isAbove ? 'above' as const : 'below' as const,
            threshold: formatPrice(threshold),
            currentPrice: formatPrice(current),
            distance: a.status === 'triggered' ? 'Triggered!' : `${Math.abs(pctDiff).toFixed(1)}% away`,
            isTriggered: a.status === 'triggered',
          };
        });

        return {
          alerts: displayAlerts,
          activeCount: active.length,
          triggeredCount: triggered.length,
          updatedAt: new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' }),
        };
      }
    } catch {
      // fall through
    }

    return null;
  } catch {
    return null;
  }
}

const DEFAULT_PORTFOLIO = {
  totalUsd: '$0.00',
  pnl24h: '+$0.00',
  pnlPct: '+0.00%',
  isPositive: true,
  tokens: [],
  walletShort: 'Connect wallet',
  updatedAt: new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' }),
};

const DEFAULT_WATCHLIST = {
  alerts: [],
  activeCount: 0,
  triggeredCount: 0,
  updatedAt: new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' }),
};

export async function widgetTaskHandler(props: WidgetTaskHandlerProps) {
  const widgetName = props.widgetInfo.widgetName;
  const widgetAction = props.widgetAction;

  switch (widgetAction) {
    case 'WIDGET_ADDED':
    case 'WIDGET_UPDATE':
    case 'WIDGET_RESIZED': {
      if (widgetName === 'WatchlistWidget') {
        const data = (await getWatchlistData()) || DEFAULT_WATCHLIST;
        props.renderWidget(<WatchlistWidget data={data} />);
      } else {
        const data = (await getPortfolioData()) || DEFAULT_PORTFOLIO;
        props.renderWidget(<PortfolioWidget data={data} />);
      }
      break;
    }

    case 'WIDGET_DELETED':
      break;

    case 'WIDGET_CLICK':
      break;

    default:
      break;
  }
}
