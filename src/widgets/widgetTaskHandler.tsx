import React from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { WidgetTaskHandlerProps } from 'react-native-android-widget';
import { PortfolioWidget, type PortfolioData } from './PortfolioWidget';
import { WatchlistWidget, type WatchlistData } from './WatchlistWidget';

const STORAGE_KEY = 'anypay-mobile-storage-v3';

// Known raster PNG/JPG CoinGecko logos for instant fallback in widgets
// (Android's BitmapFactory in ImageWidget supports PNG/JPG/WebP, not SVG)
const SYMBOL_LOGOS: Record<string, string> = {
  SOL: 'https://assets.coingecko.com/coins/images/4128/small/solana.png',
  USDC: 'https://assets.coingecko.com/coins/images/6319/small/usdc.png',
  USDT: 'https://assets.coingecko.com/coins/images/325/small/Tether.png',
  SKR: 'https://coin-images.coingecko.com/coins/images/70974/large/seeker-logo.jpg?1764922774',
  JUP: 'https://assets.coingecko.com/coins/images/34188/small/jup.png',
  BONK: 'https://assets.coingecko.com/coins/images/28600/small/bonk.jpg',
  WIF: 'https://assets.coingecko.com/coins/images/33566/small/dogwifhat.jpg',
  RAY: 'https://assets.coingecko.com/coins/images/13928/small/PSigc4ie_400x400.jpg',
  PYTH: 'https://assets.coingecko.com/coins/images/31924/small/pyth.png',
  RNDR: 'https://assets.coingecko.com/coins/images/11636/small/rndr.png',
  HNT: 'https://assets.coingecko.com/coins/images/4284/small/Helium_HNT.png',
  JITO: 'https://assets.coingecko.com/coins/images/33228/small/jto.png',
  JTO: 'https://assets.coingecko.com/coins/images/33228/small/jto.png',
  ORCA: 'https://assets.coingecko.com/coins/images/17547/small/Orca_Logo.png',
  MNDE: 'https://assets.coingecko.com/coins/images/18867/small/MNDE.png',
};

function sanitizeWidgetLogoUri(uri: unknown, symbol?: string): string | undefined {
  if (typeof uri === 'string') {
    const clean = uri.trim();
    if (/^https?:\/\//i.test(clean) && !/\.svg(\?|$)/i.test(clean)) {
      return clean;
    }
  }
  const sym = (symbol || '').trim().toUpperCase();
  return sym ? SYMBOL_LOGOS[sym] : undefined;
}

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

function nowTimeLabel(): string {
  return new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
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

export function buildPortfolioDataFromState(state: any): PortfolioData | null {
  const wallet = state?.walletSession;
  if (!wallet?.connected || !wallet?.publicKeyBase58) return null;

  const pnl = state.portfolioPnl;
  if (pnl && Array.isArray(pnl.tokens)) {
    return {
      totalUsd: formatUsd(pnl.totalPortfolioUsd || 0),
      pnl24h: `${(pnl.unrealisedPnl24hUsd || 0) >= 0 ? '+' : '-'}${formatUsd(Math.abs(pnl.unrealisedPnl24hUsd || 0))}`,
      pnlPct: formatPct(pnl.unrealisedPnl24hPct || 0),
      isPositive: (pnl.unrealisedPnl24hUsd || 0) >= 0,
      tokens: pnl.tokens.slice(0, 3).map((t: any) => ({
        symbol: t.symbol,
        logoUri: sanitizeWidgetLogoUri(t.logoUri, t.symbol),
        usdBalance: formatUsd(t.usdBalance || 0),
        changePct: formatPct(t.change24hPct || 0),
        isUp: (t.change24hPct || 0) >= 0,
      })),
      walletShort: wallet.skrDomain || shortenAddr(wallet.publicKeyBase58),
      updatedAt: nowTimeLabel(),
    };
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
      logoUri: sanitizeWidgetLogoUri(t.logoUri, t.symbol),
      usdBalance: formatUsd(t.usdBalance),
      changePct: formatPct(t.change24hPct || 0),
      isUp: (t.change24hPct || 0) >= 0,
    })),
    walletShort: wallet.skrDomain || shortenAddr(wallet.publicKeyBase58),
    updatedAt: nowTimeLabel(),
  };
}

function buildLogoLookup(state: any): Record<string, string> {
  const map: Record<string, string> = { ...SYMBOL_LOGOS };
  for (const t of state?.customerTokens || []) {
    const sym = String(t?.symbol || '').toUpperCase();
    const logo = sanitizeWidgetLogoUri(t?.logoUri, sym);
    if (sym && logo) map[sym] = logo;
  }
  for (const [sym, info] of Object.entries<any>(state?.marketPrices || {})) {
    const logo = sanitizeWidgetLogoUri(info?.logoUri, sym);
    if (sym && logo) map[sym.toUpperCase()] = logo;
  }
  return map;
}

export function buildWatchlistDataFromAlerts(alerts: any[], state?: any): WatchlistData {
  const logoMap = buildLogoLookup(state);
  const active = alerts.filter((a: any) => a.status === 'active');
  const triggered = alerts.filter((a: any) => a.status === 'triggered');

  const displayAlerts = [...triggered, ...active].slice(0, 4).map((a: any) => {
    const current = a.currentValue || 0;
    const threshold = a.threshold || 0;
    const pctDiff = threshold > 0 ? ((current - threshold) / threshold) * 100 : 0;
    const isAbove =
      a.alertType === 'price_above' ||
      a.alertType === 'pct_change_up' ||
      a.alertType === 'volume_above' ||
      a.alertType === 'mcap_above' ||
      a.alertType === 'top_holder_above';
    const sym = String(a.tokenSymbol || '').toUpperCase();

    return {
      tokenSymbol: sym || 'TOKEN',
      logoUri: logoMap[sym],
      alertType: isAbove ? ('above' as const) : ('below' as const),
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
    updatedAt: nowTimeLabel(),
  };
}

async function getPortfolioData(): Promise<PortfolioData | null> {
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
            logoUri: sanitizeWidgetLogoUri(t.logoUri, t.symbol),
            usdBalance: formatUsd(t.usdBalance),
            changePct: formatPct(t.change24hPct),
            isUp: t.change24hPct >= 0,
          })),
          walletShort: wallet.skrDomain || shortenAddr(wallet.publicKeyBase58),
          updatedAt: nowTimeLabel(),
        };
      }
    } catch {
      // fall through to cached state
    }

    return buildPortfolioDataFromState(state);
  } catch {
    return null;
  }
}

async function getWatchlistData(): Promise<WatchlistData | null> {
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
        return buildWatchlistDataFromAlerts(data.alerts || [], state);
      }
    } catch {
      // fall through to cached alerts
    }

    if (Array.isArray(state.alerts)) {
      return buildWatchlistDataFromAlerts(state.alerts, state);
    }

    return null;
  } catch {
    return null;
  }
}

export const DEFAULT_PORTFOLIO: PortfolioData = {
  totalUsd: '$0.00',
  pnl24h: '+$0.00',
  pnlPct: '+0.00%',
  isPositive: true,
  tokens: [],
  walletShort: 'Connect wallet',
  updatedAt: nowTimeLabel(),
};

export const DEFAULT_WATCHLIST: WatchlistData = {
  alerts: [],
  activeCount: 0,
  triggeredCount: 0,
  updatedAt: nowTimeLabel(),
};

async function renderWidgetFresh(props: WidgetTaskHandlerProps) {
  const widgetName = props.widgetInfo.widgetName;
  if (widgetName === 'WatchlistWidget') {
    const data = (await getWatchlistData()) || DEFAULT_WATCHLIST;
    props.renderWidget(<WatchlistWidget data={data} />);
  } else {
    const data = (await getPortfolioData()) || DEFAULT_PORTFOLIO;
    props.renderWidget(<PortfolioWidget data={data} />);
  }
}

export async function widgetTaskHandler(props: WidgetTaskHandlerProps) {
  const widgetAction = props.widgetAction;

  switch (widgetAction) {
    case 'WIDGET_ADDED':
    case 'WIDGET_UPDATE':
    case 'WIDGET_RESIZED': {
      await renderWidgetFresh(props);
      break;
    }

    case 'WIDGET_CLICK': {
      if (props.clickAction === 'REFRESH') {
        await renderWidgetFresh(props);
      }
      break;
    }

    case 'WIDGET_DELETED':
    default:
      break;
  }
}
