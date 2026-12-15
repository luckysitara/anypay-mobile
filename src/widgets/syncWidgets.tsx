import React from 'react';
import { Platform } from 'react-native';
import { requestWidgetUpdate } from 'react-native-android-widget';
import { PortfolioWidget } from './PortfolioWidget';
import { WatchlistWidget } from './WatchlistWidget';
import {
  buildPortfolioDataFromState,
  buildWatchlistDataFromAlerts,
  DEFAULT_PORTFOLIO,
  DEFAULT_WATCHLIST,
} from './widgetTaskHandler';

/**
 * Push the latest in-app portfolio state straight to any pinned Android
 * PortfolioWidget instances (no need to wait for the 30-min OS schedule).
 */
export function syncPortfolioWidget(state: any): void {
  if (Platform.OS !== 'android') return;
  try {
    const data = buildPortfolioDataFromState(state) || DEFAULT_PORTFOLIO;
    requestWidgetUpdate({
      widgetName: 'PortfolioWidget',
      renderWidget: () => <PortfolioWidget data={data} />,
      widgetNotFound: () => {},
    }).catch(() => {});
  } catch {
    // Non-fatal if widget host is unavailable
  }
}

/**
 * Push the latest alerts straight to any pinned Android WatchlistWidget instances.
 */
export function syncWatchlistWidget(state: any): void {
  if (Platform.OS !== 'android') return;
  try {
    const alerts = Array.isArray(state?.alerts) ? state.alerts : [];
    const data = state?.walletSession?.connected
      ? buildWatchlistDataFromAlerts(alerts, state)
      : DEFAULT_WATCHLIST;
    requestWidgetUpdate({
      widgetName: 'WatchlistWidget',
      renderWidget: () => <WatchlistWidget data={data} />,
      widgetNotFound: () => {},
    }).catch(() => {});
  } catch {
    // Non-fatal
  }
}
