import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  View,
  Text,
  ScrollView,
  StyleSheet,
  Pressable,
  ActivityIndicator,
  RefreshControl,
  Dimensions,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import * as Haptics from 'expo-haptics';
import { Colors, Gradients, Shadows } from '../theme/colors';
import { Fonts } from '../theme/typography';
import { TokenBadge } from '../components/TokenBadge';
import { CoinGeckoAttribution } from '../components/CoinGeckoAttribution';
import {
  TrendingUpIcon,
  TrendingDownIcon,
  PieChartIcon,
  CloseIcon,
  ChevronRightIcon,
} from '../components/Icons';
import { useAppStore, getActiveRatePerUsdc } from '../store/useAppStore';
import { fetchOhlcv } from '../services/api';
import { formatTokenQty } from '../types';

const SCREEN_WIDTH = Dimensions.get('window').width;
const CHART_WIDTH = SCREEN_WIDTH - 64;
const CHART_HEIGHT = 120;

function MiniOhlcvChart({ coinGeckoId, overrideUrl }: { coinGeckoId: string; overrideUrl?: string }) {
  const [candles, setCandles] = useState<number[][]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    fetchOhlcv(coinGeckoId, 7, overrideUrl)
      .then((data) => { if (!cancelled) setCandles(data); })
      .catch(() => {})
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [coinGeckoId, overrideUrl]);

  if (loading) {
    return (
      <View style={chartStyles.container}>
        <ActivityIndicator size="small" color={Colors.emerald} />
      </View>
    );
  }

  if (candles.length < 2) {
    return (
      <View style={chartStyles.container}>
        <Text style={chartStyles.noData}>No OHLCV data available</Text>
      </View>
    );
  }

  const closes = candles.map((c) => c[4]);
  const minVal = Math.min(...closes);
  const maxVal = Math.max(...closes);
  const range = maxVal - minVal || 1;
  const isUp = closes[closes.length - 1] >= closes[0];

  const barWidth = Math.max(1, (CHART_WIDTH - 4) / closes.length - 1);

  return (
    <View style={chartStyles.container}>
      <View style={chartStyles.chart}>
        {closes.map((val, i) => {
          const h = ((val - minVal) / range) * (CHART_HEIGHT - 8) + 4;
          return (
            <View
              key={i}
              style={{
                width: barWidth,
                height: h,
                backgroundColor: isUp ? Colors.emerald : Colors.red,
                borderRadius: 1,
                opacity: 0.7 + (i / closes.length) * 0.3,
                alignSelf: 'flex-end',
              }}
            />
          );
        })}
      </View>
      <View style={chartStyles.labels}>
        <Text style={chartStyles.label}>${minVal < 0.01 ? minVal.toFixed(6) : minVal.toFixed(2)}</Text>
        <Text style={chartStyles.label}>7 days</Text>
        <Text style={chartStyles.label}>${maxVal < 0.01 ? maxVal.toFixed(6) : maxVal.toFixed(2)}</Text>
      </View>
    </View>
  );
}

const SYMBOL_TO_CG_ID: Record<string, string> = {
  SOL: 'solana',
  USDC: 'usd-coin',
  USDT: 'tether',
  JUP: 'jupiter-exchange-solana',
  BONK: 'bonk',
  WIF: 'dogwifhat',
  RAY: 'raydium',
  PYTH: 'pyth-network',
  RNDR: 'render-token',
  HNT: 'helium',
  JITO: 'jito-governance-token',
  W: 'wormhole',
  ORCA: 'orca',
  FIDA: 'bonfida',
  MNDE: 'marinade',
};

export function PortfolioPnlScreen({ onClose }: { onClose: () => void }) {
  const tokens = useAppStore((s) => s.customerTokens);
  const portfolioPnl = useAppStore((s) => s.portfolioPnl);
  const isLoadingPnl = useAppStore((s) => s.isLoadingPnl);
  const hideBalances = useAppStore((s) => s.hideBalances);
  const settings = useAppStore((s) => s.settings);
  const refreshPnl = useAppStore((s) => s.refreshPnl);
  const refreshTokens = useAppStore((s) => s.refreshTokens);
  const [refreshing, setRefreshing] = useState(false);
  const [expandedToken, setExpandedToken] = useState<string | null>(null);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await Promise.all([refreshPnl(), refreshTokens()]);
    setRefreshing(false);
  }, [refreshPnl, refreshTokens]);

  const totalUsd = useMemo(() => tokens.reduce((s, t) => s + t.usdBalance, 0), [tokens]);

  const displayTokens = useMemo(() => {
    if (portfolioPnl?.tokens?.length) {
      return portfolioPnl.tokens;
    }
    return tokens
      .filter((t) => t.usdBalance > 0 || t.balance > 0)
      .sort((a, b) => b.usdBalance - a.usdBalance)
      .map((t) => ({
        symbol: t.symbol,
        name: t.name,
        mintAddress: t.mintAddress,
        logoUri: t.logoUri,
        balance: t.balance,
        usdPrice: t.usdPrice,
        usdBalance: t.usdBalance,
        change24hPct: t.change24hPct,
        pnl24hUsd: t.usdBalance * (t.change24hPct / 100),
      }));
  }, [portfolioPnl, tokens]);

  const pnlUsd = portfolioPnl?.unrealisedPnl24hUsd ?? displayTokens.reduce((s, t) => s + t.pnl24hUsd, 0);
  const pnlPct = portfolioPnl?.unrealisedPnl24hPct ?? (totalUsd > 0 ? (pnlUsd / (totalUsd - pnlUsd)) * 100 : 0);
  const isUp = pnlUsd >= 0;

  const gainers = useMemo(() => displayTokens.filter((t) => t.change24hPct > 0).sort((a, b) => b.change24hPct - a.change24hPct), [displayTokens]);
  const losers = useMemo(() => displayTokens.filter((t) => t.change24hPct < 0).sort((a, b) => a.change24hPct - b.change24hPct), [displayTokens]);

  return (
    <View style={s.root}>
      {/* Header */}
      <View style={s.header}>
        <View style={s.headerLeft}>
          <PieChartIcon size={20} color={Colors.emeraldDark} />
          <Text style={s.headerTitle}>Portfolio & PnL</Text>
        </View>
        <Pressable
          onPress={onClose}
          style={({ pressed }) => [s.closeBtn, pressed && { opacity: 0.6 }]}
        >
          <CloseIcon size={18} color={Colors.textSecondary} />
        </Pressable>
      </View>

      <ScrollView
        style={s.scroll}
        contentContainerStyle={s.scrollContent}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={Colors.emerald} colors={[Colors.emerald]} />
        }
      >
        {/* Portfolio Summary Card */}
        <LinearGradient
          colors={[...Gradients.emeraldCard]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={s.summaryCard}
        >
          <Text style={s.summaryLabel}>Total Portfolio Value</Text>
          <Text style={s.summaryBalance}>
            {hideBalances ? '••••••' : `$${(portfolioPnl?.totalPortfolioUsd ?? totalUsd).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
          </Text>
          <View style={s.pnlRow}>
            <View style={[s.pnlPill, { backgroundColor: isUp ? 'rgba(255,255,255,0.22)' : 'rgba(224,62,69,0.3)' }]}>
              {isUp ? <TrendingUpIcon size={14} color="#FFFFFF" /> : <TrendingDownIcon size={14} color="#FFFFFF" />}
              <Text style={s.pnlPillText}>
                {hideBalances ? '••••' : `${isUp ? '+' : ''}$${Math.abs(pnlUsd).toFixed(2)} (${isUp ? '+' : ''}${pnlPct.toFixed(1)}%)`}
              </Text>
            </View>
            <Text style={s.pnlPeriod}>24h Unrealised PnL</Text>
          </View>
          {isLoadingPnl ? <ActivityIndicator size="small" color="#FFFFFF" style={{ marginTop: 4 }} /> : null}
        </LinearGradient>

        {/* Movers Summary */}
        {(gainers.length > 0 || losers.length > 0) ? (
          <View style={s.moversRow}>
            {gainers.length > 0 ? (
              <View style={[s.moverCard, { borderColor: Colors.emeraldBg }]}>
                <TrendingUpIcon size={14} color={Colors.green} />
                <Text style={s.moverTitle}>Top Gainer</Text>
                <Text style={[s.moverSymbol, { color: Colors.green }]}>{gainers[0].symbol}</Text>
                <Text style={[s.moverPct, { color: Colors.green }]}>+{gainers[0].change24hPct.toFixed(1)}%</Text>
              </View>
            ) : null}
            {losers.length > 0 ? (
              <View style={[s.moverCard, { borderColor: 'rgba(224,62,69,0.15)' }]}>
                <TrendingDownIcon size={14} color={Colors.red} />
                <Text style={s.moverTitle}>Top Loser</Text>
                <Text style={[s.moverSymbol, { color: Colors.red }]}>{losers[0].symbol}</Text>
                <Text style={[s.moverPct, { color: Colors.red }]}>{losers[0].change24hPct.toFixed(1)}%</Text>
              </View>
            ) : null}
          </View>
        ) : null}

        {/* All Holdings */}
        <View style={s.section}>
          <Text style={s.sectionTitle}>Holdings</Text>
          <View style={s.holdingsCard}>
            {displayTokens.map((t, idx) => {
              const up = t.change24hPct >= 0;
              const isExpanded = expandedToken === t.mintAddress;
              const cgId = SYMBOL_TO_CG_ID[t.symbol];
              return (
                <View key={t.mintAddress}>
                  <Pressable
                    onPress={() => {
                      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                      setExpandedToken(isExpanded ? null : t.mintAddress);
                    }}
                    style={({ pressed }) => [
                      s.holdingRow,
                      idx > 0 && s.rowBorder,
                      pressed && { opacity: 0.78 },
                    ]}
                  >
                    <TokenBadge symbol={t.symbol} logoUri={t.logoUri} size={38} />
                    <View style={s.holdingInfo}>
                      <Text style={s.holdingSymbol}>{t.symbol}</Text>
                      <Text style={s.holdingName}>{hideBalances ? '••••' : `${formatTokenQty(t.balance)} ${t.symbol}`}</Text>
                    </View>
                    <View style={s.holdingRight}>
                      <Text style={s.holdingUsd}>
                        {hideBalances ? '••••' : `$${t.usdBalance.toFixed(2)}`}
                      </Text>
                      <View style={s.holdingPnlRow}>
                        <Text style={[s.holdingPnl, { color: up ? Colors.green : Colors.red }]}>
                          {up ? '+' : ''}{t.change24hPct.toFixed(1)}%
                        </Text>
                        <Text style={[s.holdingPnlUsd, { color: up ? Colors.green : Colors.red }]}>
                          {hideBalances ? '' : ` ${up ? '+' : ''}$${Math.abs(t.pnl24hUsd).toFixed(2)}`}
                        </Text>
                      </View>
                    </View>
                    <ChevronRightIcon size={14} color={Colors.textMuted} />
                  </Pressable>
                  {isExpanded && cgId ? (
                    <View style={s.chartWrap}>
                      <Text style={s.chartTitle}>7-Day OHLCV — {t.symbol}</Text>
                      <MiniOhlcvChart coinGeckoId={cgId} overrideUrl={settings.backendBaseUrl} />
                      <View style={s.chartMeta}>
                        <Text style={s.chartMetaText}>Price: ${t.usdPrice < 0.01 ? t.usdPrice.toFixed(6) : t.usdPrice.toFixed(2)}</Text>
                        <CoinGeckoAttribution variant="inline" sourceStatus="CoinGecko" />
                      </View>
                    </View>
                  ) : isExpanded && !cgId ? (
                    <View style={s.chartWrap}>
                      <Text style={s.chartNoData}>OHLCV chart not available for {t.symbol}</Text>
                    </View>
                  ) : null}
                </View>
              );
            })}
          </View>
        </View>

        {/* CoinGecko Attribution */}
        <CoinGeckoAttribution variant="banner" />

        <View style={{ height: 32 }} />
      </ScrollView>
    </View>
  );
}

const chartStyles = StyleSheet.create({
  container: {
    height: CHART_HEIGHT + 24,
    justifyContent: 'center',
    alignItems: 'center',
  },
  chart: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 1,
    height: CHART_HEIGHT,
    width: CHART_WIDTH,
  },
  labels: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    width: CHART_WIDTH,
    marginTop: 4,
  },
  label: {
    fontFamily: Fonts.mono,
    fontSize: 10,
    color: Colors.textMuted,
  },
  noData: {
    fontFamily: Fonts.regular,
    fontSize: 12,
    color: Colors.textMuted,
  },
});

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: Colors.bg },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
  },
  headerLeft: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  headerTitle: { fontFamily: Fonts.bold, fontSize: 18, color: Colors.textPrimary },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: Colors.bgCardLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scroll: { flex: 1 },
  scrollContent: { paddingHorizontal: 16, paddingTop: 16, gap: 16 },

  summaryCard: {
    borderRadius: 22,
    padding: 20,
    gap: 8,
  },
  summaryLabel: { fontFamily: Fonts.semiBold, fontSize: 13, color: 'rgba(255,255,255,0.8)' },
  summaryBalance: { fontFamily: Fonts.extraBold, fontSize: 34, color: '#FFFFFF', letterSpacing: -0.8 },
  pnlRow: { flexDirection: 'row', alignItems: 'center', gap: 10, flexWrap: 'wrap' },
  pnlPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  pnlPillText: { fontFamily: Fonts.bold, fontSize: 13, color: '#FFFFFF' },
  pnlPeriod: { fontFamily: Fonts.medium, fontSize: 12, color: 'rgba(255,255,255,0.7)' },

  moversRow: { flexDirection: 'row', gap: 12 },
  moverCard: {
    flex: 1,
    backgroundColor: Colors.bgCard,
    borderRadius: 16,
    borderWidth: 1,
    padding: 14,
    alignItems: 'center',
    gap: 4,
    ...Shadows.soft,
  },
  moverTitle: { fontFamily: Fonts.medium, fontSize: 11, color: Colors.textMuted },
  moverSymbol: { fontFamily: Fonts.bold, fontSize: 16 },
  moverPct: { fontFamily: Fonts.bold, fontSize: 14 },

  section: { gap: 10 },
  sectionTitle: { fontFamily: Fonts.bold, fontSize: 16, color: Colors.textPrimary, paddingHorizontal: 2 },

  holdingsCard: {
    backgroundColor: Colors.bgCard,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: Colors.border,
    overflow: 'hidden',
    ...Shadows.soft,
  },
  holdingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 13,
  },
  rowBorder: { borderTopWidth: 1, borderTopColor: Colors.border },
  holdingInfo: { flex: 1, gap: 2 },
  holdingSymbol: { fontFamily: Fonts.bold, fontSize: 15, color: Colors.textPrimary },
  holdingName: { fontFamily: Fonts.regular, fontSize: 12, color: Colors.textMuted },
  holdingRight: { alignItems: 'flex-end', gap: 2, marginRight: 4 },
  holdingUsd: { fontFamily: Fonts.bold, fontSize: 15, color: Colors.textPrimary },
  holdingPnlRow: { flexDirection: 'row', alignItems: 'center' },
  holdingPnl: { fontFamily: Fonts.semiBold, fontSize: 12 },
  holdingPnlUsd: { fontFamily: Fonts.regular, fontSize: 11 },

  chartWrap: {
    paddingHorizontal: 14,
    paddingBottom: 14,
    gap: 6,
    borderTopWidth: 1,
    borderTopColor: Colors.border,
    backgroundColor: Colors.bgCardLight,
  },
  chartTitle: { fontFamily: Fonts.semiBold, fontSize: 12, color: Colors.textSecondary, paddingTop: 10 },
  chartMeta: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  chartMetaText: { fontFamily: Fonts.mono, fontSize: 11, color: Colors.textMuted },
  chartNoData: { fontFamily: Fonts.regular, fontSize: 12, color: Colors.textMuted, paddingVertical: 16, textAlign: 'center' },
});
