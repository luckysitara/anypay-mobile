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
import { useAppStore } from '../store/useAppStore';
import { fetchOhlcv, fetchTokenAnalytics, type TokenAnalytics } from '../services/api';
import { formatTokenQty } from '../types';

const SCREEN_WIDTH = Dimensions.get('window').width;
const CHART_WIDTH = SCREEN_WIDTH - 64;
const CHART_HEIGHT = 100;

// --- OHLCV Chart ---
function MiniChart({ coinGeckoId, overrideUrl }: { coinGeckoId: string; overrideUrl?: string }) {
  const [candles, setCandles] = useState<number[][]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let c = false;
    setLoading(true);
    fetchOhlcv(coinGeckoId, 7, overrideUrl)
      .then((d) => { if (!c) setCandles(d); })
      .catch(() => {})
      .finally(() => { if (!c) setLoading(false); });
    return () => { c = true; };
  }, [coinGeckoId, overrideUrl]);

  if (loading) return <ActivityIndicator size="small" color={Colors.emerald} style={{ padding: 20 }} />;
  if (candles.length < 2) return null;

  const closes = candles.map((c) => c[4]);
  const min = Math.min(...closes);
  const max = Math.max(...closes);
  const range = max - min || 1;
  const up = closes[closes.length - 1] >= closes[0];
  const bw = Math.max(1, (CHART_WIDTH - 4) / closes.length - 1);

  return (
    <View>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 1, height: CHART_HEIGHT }}>
        {closes.map((v, i) => (
          <View key={i} style={{
            width: bw, height: ((v - min) / range) * (CHART_HEIGHT - 8) + 4,
            backgroundColor: up ? Colors.emerald : Colors.red,
            borderRadius: 1, opacity: 0.65 + (i / closes.length) * 0.35, alignSelf: 'flex-end',
          }} />
        ))}
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 4 }}>
        <Text style={st.chartLabel}>${min < 0.01 ? min.toFixed(6) : min.toFixed(2)}</Text>
        <Text style={st.chartLabel}>7d</Text>
        <Text style={st.chartLabel}>${max < 0.01 ? max.toFixed(6) : max.toFixed(2)}</Text>
      </View>
    </View>
  );
}

const SYMBOL_TO_CG_ID: Record<string, string> = {
  SOL: 'solana', USDC: 'usd-coin', USDT: 'tether',
  JUP: 'jupiter-exchange-solana', BONK: 'bonk', WIF: 'dogwifhat',
  RAY: 'raydium', PYTH: 'pyth-network', RNDR: 'render-token',
  HNT: 'helium', JITO: 'jito-governance-token', W: 'wormhole',
  ORCA: 'orca', FIDA: 'bonfida', MNDE: 'marinade',
  BP: 'backpack-token', JitoSOL: 'jito-staked-sol',
};

function formatCompact(n: number): string {
  if (n >= 1e9) return `$${(n / 1e9).toFixed(2)}B`;
  if (n >= 1e6) return `$${(n / 1e6).toFixed(2)}M`;
  if (n >= 1e3) return `$${(n / 1e3).toFixed(1)}K`;
  if (n > 0) return `$${n.toFixed(0)}`;
  return '—';
}

function formatPct(n: number): string {
  return `${n >= 0 ? '+' : ''}${n.toFixed(2)}%`;
}

function generateInsight(cg: any, jup: any, symbol: string, change24h: number): string {
  const parts: string[] = [];

  if (cg) {
    if (Math.abs(change24h) < 0.5) {
      parts.push(`${symbol} has been trading sideways over the past 24h with minimal price movement.`);
    } else if (change24h > 0) {
      parts.push(`${symbol} is up ${change24h.toFixed(1)}% in the last 24 hours.`);
    } else {
      parts.push(`${symbol} has dropped ${Math.abs(change24h).toFixed(1)}% in the last 24 hours.`);
    }

    if (cg.totalVolume > 0) {
      parts.push(`24h trading volume is ${formatCompact(cg.totalVolume)}.`);
    }

    if (cg.priceChange7d && Math.abs(cg.priceChange7d) > 1) {
      const dir7d = cg.priceChange7d > 0 ? 'up' : 'down';
      parts.push(`Over 7 days, ${dir7d} ${Math.abs(cg.priceChange7d).toFixed(1)}%.`);
    }

    if (cg.ath > 0 && cg.currentPrice > 0) {
      const fromAth = ((cg.currentPrice - cg.ath) / cg.ath) * 100;
      if (fromAth < -50) {
        parts.push(`Currently ${Math.abs(fromAth).toFixed(0)}% below its all-time high of $${cg.ath < 0.01 ? cg.ath.toFixed(6) : cg.ath.toFixed(2)}.`);
      }
    }
  }

  if (jup) {
    const h24 = jup.stats24h;
    if (h24 && h24.buys > 0 && h24.sells > 0) {
      const ratio = h24.buys / h24.sells;
      if (ratio > 1.5) parts.push(`Strong buy pressure — ${h24.buys.toLocaleString()} buys vs ${h24.sells.toLocaleString()} sells.`);
      else if (ratio < 0.67) parts.push(`Heavy sell pressure — ${h24.sells.toLocaleString()} sells vs ${h24.buys.toLocaleString()} buys.`);
      else parts.push(`Balanced trading with ${h24.buys.toLocaleString()} buys and ${h24.sells.toLocaleString()} sells.`);
    }

    if (jup.liquidity > 0 && jup.liquidity < 50000) {
      parts.push('Low liquidity — price can swing easily on small trades.');
    }

    if (jup.audit?.topHoldersPercentage > 60) {
      parts.push(`Top holders own ${jup.audit.topHoldersPercentage.toFixed(0)}% of supply — high concentration risk.`);
    }

    if (jup.mintAuthority) {
      parts.push('Mint authority is active — new tokens can be minted.');
    }

    if (jup.freezeAuthority) {
      parts.push('Freeze authority is active — tokens can be frozen.');
    }
  }

  if (parts.length === 0) {
    return `Limited data available for ${symbol}. This token may be new or have low trading activity.`;
  }

  return parts.join(' ');
}

// --- Token Detail Panel ---
function TokenDetail({ mint, symbol, change24h, overrideUrl }: { mint: string; symbol: string; change24h: number; overrideUrl?: string }) {
  const [data, setData] = useState<TokenAnalytics | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let c = false;
    setLoading(true);
    fetchTokenAnalytics(mint, overrideUrl)
      .then((r) => { if (!c) setData(r); })
      .finally(() => { if (!c) setLoading(false); });
    return () => { c = true; };
  }, [mint, overrideUrl]);

  const cgId = SYMBOL_TO_CG_ID[symbol];
  const cg = data?.coingecko;
  const jup = data?.jupiter;
  const insight = !loading ? generateInsight(cg, jup, symbol, change24h) : '';

  return (
    <View style={st.detail}>
      {/* Chart */}
      {cgId ? (
        <View style={st.detailSection}>
          <MiniChart coinGeckoId={cgId} overrideUrl={overrideUrl} />
          <CoinGeckoAttribution variant="inline" sourceStatus="CoinGecko" />
        </View>
      ) : null}

      {/* Market Insight */}
      {loading ? (
        <View style={st.insightBox}>
          <ActivityIndicator size="small" color={Colors.emerald} />
        </View>
      ) : (
        <View style={st.insightBox}>
          <Text style={st.insightTitle}>Market Insight</Text>
          <Text style={st.insightText}>{insight}</Text>
        </View>
      )}

      {/* Key Metrics */}
      {!loading && (cg || jup) ? (
        <View style={st.metricsGrid}>
          {cg?.marketCap ? <Metric label="Market Cap" value={formatCompact(cg.marketCap)} source="CoinGecko" /> : null}
          {cg?.totalVolume ? <Metric label="24h Volume" value={formatCompact(cg.totalVolume)} source="CoinGecko" /> : null}
          {jup?.liquidity ? <Metric label="Liquidity" value={formatCompact(jup.liquidity)} source="Jupiter" /> : null}
          {jup?.holderCount ? <Metric label="Holders" value={jup.holderCount.toLocaleString()} source="Jupiter" /> : null}
          {cg?.fdv ? <Metric label="FDV" value={formatCompact(cg.fdv)} source="CoinGecko" /> : null}
          {cg?.marketCapRank ? <Metric label="CG Rank" value={`#${cg.marketCapRank}`} source="CoinGecko" /> : null}
          {cg?.high24h ? <Metric label="24h High" value={`$${cg.high24h < 0.01 ? cg.high24h.toFixed(6) : cg.high24h.toFixed(2)}`} source="CoinGecko" /> : null}
          {cg?.low24h ? <Metric label="24h Low" value={`$${cg.low24h < 0.01 ? cg.low24h.toFixed(6) : cg.low24h.toFixed(2)}`} source="CoinGecko" /> : null}

          {/* Price changes */}
          {cg?.priceChange7d ? <Metric label="7d Change" value={formatPct(cg.priceChange7d)} color={cg.priceChange7d >= 0 ? Colors.green : Colors.red} source="CoinGecko" /> : null}
          {cg?.priceChange30d ? <Metric label="30d Change" value={formatPct(cg.priceChange30d)} color={cg.priceChange30d >= 0 ? Colors.green : Colors.red} source="CoinGecko" /> : null}

          {/* ATH */}
          {cg?.ath ? <Metric label="All-Time High" value={`$${cg.ath < 0.01 ? cg.ath.toFixed(6) : cg.ath.toFixed(2)}`} color={Colors.green} source="CoinGecko" /> : null}

          {/* On-chain data */}
          {jup?.audit?.topHoldersPercentage != null ? (
            <Metric
              label="Top Holders"
              value={`${jup.audit.topHoldersPercentage.toFixed(1)}%`}
              color={jup.audit.topHoldersPercentage > 50 ? Colors.red : Colors.green}
              source="Jupiter"
            />
          ) : null}
          {jup ? (
            <Metric
              label="Mint Auth."
              value={jup.mintAuthority ? 'Active' : 'Revoked'}
              color={jup.mintAuthority ? '#FFA500' : Colors.green}
              source="Jupiter"
            />
          ) : null}
          {jup ? (
            <Metric
              label="Freeze Auth."
              value={jup.freezeAuthority ? 'Active' : 'Revoked'}
              color={jup.freezeAuthority ? Colors.red : Colors.green}
              source="Jupiter"
            />
          ) : null}

          {/* Buy/Sell pressure */}
          {jup?.stats24h && (jup.stats24h.buys > 0 || jup.stats24h.sells > 0) ? (
            <>
              <Metric label="24h Buys" value={jup.stats24h.buys.toLocaleString()} color={Colors.green} source="Jupiter" />
              <Metric label="24h Sells" value={jup.stats24h.sells.toLocaleString()} color={Colors.red} source="Jupiter" />
              {jup.stats24h.traders > 0 ? <Metric label="Traders" value={jup.stats24h.traders.toLocaleString()} source="Jupiter" /> : null}
            </>
          ) : null}

          {/* Supply */}
          {cg?.circulatingSupply ? <Metric label="Circulating" value={formatCompact(cg.circulatingSupply).replace('$', '')} source="CoinGecko" /> : null}
        </View>
      ) : null}

      {/* Tags / Categories */}
      {cg?.categories?.length ? (
        <View style={st.tagsRow}>
          {cg.categories.slice(0, 4).map((c: string) => (
            <View key={c} style={st.tag}><Text style={st.tagText}>{c}</Text></View>
          ))}
        </View>
      ) : jup?.tags?.length ? (
        <View style={st.tagsRow}>
          {jup.isVerified ? <View style={[st.tag, { backgroundColor: Colors.emeraldBg }]}><Text style={[st.tagText, { color: Colors.green }]}>Verified</Text></View> : null}
          {jup.tags.filter((t: string) => t !== 'verified').slice(0, 3).map((t: string) => (
            <View key={t} style={st.tag}><Text style={st.tagText}>{t}</Text></View>
          ))}
        </View>
      ) : null}

      {/* Pool age */}
      {jup?.firstPool ? (
        <Text style={st.poolText}>First pool: {new Date(jup.firstPool).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' })}</Text>
      ) : null}
    </View>
  );
}

function Metric({ label, value, color, source }: { label: string; value: string; color?: string; source?: string }) {
  return (
    <View style={st.metric}>
      <Text style={st.metricLabel}>{label}</Text>
      <Text style={[st.metricValue, color ? { color } : undefined]}>{value}</Text>
      {source ? <Text style={st.metricSource}>{source}</Text> : null}
    </View>
  );
}

// --- Main Screen ---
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

  const totalUsd = useMemo(() => tokens.reduce((sum, t) => sum + t.usdBalance, 0), [tokens]);

  const displayTokens = useMemo(() => {
    const pnlMap = new Map<string, { pnl24hUsd: number; change24hPct: number }>();
    if (portfolioPnl?.tokens?.length) {
      for (const pt of portfolioPnl.tokens) {
        pnlMap.set(pt.mintAddress, { pnl24hUsd: pt.pnl24hUsd, change24hPct: pt.change24hPct });
      }
    }
    return tokens
      .filter((t) => t.usdBalance > 0 || t.balance > 0)
      .sort((a, b) => b.usdBalance - a.usdBalance)
      .map((t) => {
        const pnlData = pnlMap.get(t.mintAddress);
        return {
          symbol: t.symbol, name: t.name, mintAddress: t.mintAddress,
          logoUri: t.logoUri, balance: t.balance, usdPrice: t.usdPrice,
          usdBalance: t.usdBalance,
          change24hPct: pnlData?.change24hPct ?? t.change24hPct,
          pnl24hUsd: pnlData?.pnl24hUsd ?? t.usdBalance * (t.change24hPct / 100),
        };
      });
  }, [portfolioPnl, tokens]);

  const pnlUsd = displayTokens.reduce((sum, t) => sum + t.pnl24hUsd, 0);
  const pnlPct = totalUsd > 0 ? (pnlUsd / (totalUsd - pnlUsd)) * 100 : 0;
  const isUp = pnlUsd >= 0;

  return (
    <View style={st.root}>
      {/* Header */}
      <View style={st.header}>
        <View style={st.headerLeft}>
          <PieChartIcon size={20} color={Colors.emeraldDark} />
          <Text style={st.headerTitle}>Portfolio & PnL</Text>
        </View>
        <Pressable onPress={onClose} style={({ pressed }) => [st.closeBtn, pressed && { opacity: 0.6 }]}>
          <CloseIcon size={18} color={Colors.textSecondary} />
        </Pressable>
      </View>

      <ScrollView
        style={st.scroll}
        contentContainerStyle={st.scrollContent}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={Colors.emerald} colors={[Colors.emerald]} />}
      >
        {/* Summary */}
        <LinearGradient colors={[...Gradients.emeraldCard]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={st.summary}>
          <Text style={st.summaryLabel}>Total Portfolio Value</Text>
          <Text style={st.summaryBal}>
            {hideBalances ? '••••••' : `$${totalUsd.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
          </Text>
          <View style={st.summaryPnlRow}>
            <View style={[st.summaryPill, { backgroundColor: isUp ? 'rgba(255,255,255,0.22)' : 'rgba(224,62,69,0.3)' }]}>
              {isUp ? <TrendingUpIcon size={13} color="#FFF" /> : <TrendingDownIcon size={13} color="#FFF" />}
              <Text style={st.summaryPillText}>
                {hideBalances ? '••••' : `${isUp ? '+' : ''}$${Math.abs(pnlUsd).toFixed(2)} (${isUp ? '+' : ''}${isFinite(pnlPct) ? pnlPct.toFixed(1) : '0.0'}%)`}
              </Text>
            </View>
            <Text style={st.summaryPeriod}>24h Unrealised PnL</Text>
          </View>
          {isLoadingPnl ? <ActivityIndicator size="small" color="#FFF" style={{ marginTop: 4 }} /> : null}
        </LinearGradient>

        {/* Holdings */}
        <Text style={st.sectionTitle}>{displayTokens.length} Holdings</Text>
        <View style={st.holdingsCard}>
          {displayTokens.map((t, i) => {
            const up = t.change24hPct >= 0;
            const expanded = expandedToken === t.mintAddress;
            return (
              <View key={t.mintAddress}>
                <Pressable
                  onPress={() => {
                    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                    setExpandedToken(expanded ? null : t.mintAddress);
                  }}
                  style={({ pressed }) => [st.row, i > 0 && st.rowBorder, pressed && { opacity: 0.78 }]}
                >
                  <TokenBadge symbol={t.symbol} logoUri={t.logoUri} size={40} />
                  <View style={st.rowInfo}>
                    <Text style={st.rowSymbol}>{t.symbol}</Text>
                    <Text style={st.rowBalance}>{hideBalances ? '••••' : `${formatTokenQty(t.balance)} ${t.symbol}`}</Text>
                  </View>
                  <View style={st.rowRight}>
                    <Text style={st.rowUsd}>{hideBalances ? '••••' : `$${t.usdBalance.toFixed(2)}`}</Text>
                    <Text style={[st.rowPct, { color: up ? Colors.green : Colors.red }]}>
                      {up ? '▲' : '▼'} {Math.abs(t.change24hPct).toFixed(1)}%
                      {!hideBalances && t.pnl24hUsd !== 0 ? ` ${up ? '+' : ''}$${Math.abs(t.pnl24hUsd).toFixed(2)}` : ''}
                    </Text>
                  </View>
                </Pressable>
                {expanded ? (
                  <TokenDetail
                    mint={t.mintAddress}
                    symbol={t.symbol}
                    change24h={t.change24hPct}
                    overrideUrl={settings.backendBaseUrl}
                  />
                ) : null}
              </View>
            );
          })}
        </View>

        <CoinGeckoAttribution variant="banner" />
        <View style={{ height: 32 }} />
      </ScrollView>
    </View>
  );
}

const st = StyleSheet.create({
  root: { flex: 1, backgroundColor: Colors.bg },
  header: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingHorizontal: 20, paddingTop: 16, paddingBottom: 12,
    borderBottomWidth: 1, borderBottomColor: Colors.border,
  },
  headerLeft: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  headerTitle: { fontFamily: Fonts.bold, fontSize: 18, color: Colors.textPrimary },
  closeBtn: { width: 34, height: 34, borderRadius: 17, backgroundColor: Colors.bgCardLight, alignItems: 'center', justifyContent: 'center' },
  scroll: { flex: 1 },
  scrollContent: { paddingHorizontal: 16, paddingTop: 16, gap: 14 },

  // Summary
  summary: { borderRadius: 22, padding: 20, gap: 6 },
  summaryLabel: { fontFamily: Fonts.semiBold, fontSize: 13, color: 'rgba(255,255,255,0.8)' },
  summaryBal: { fontFamily: Fonts.extraBold, fontSize: 34, color: '#FFF', letterSpacing: -0.8 },
  summaryPnlRow: { flexDirection: 'row', alignItems: 'center', gap: 10, flexWrap: 'wrap' },
  summaryPill: { flexDirection: 'row', alignItems: 'center', gap: 5, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5 },
  summaryPillText: { fontFamily: Fonts.bold, fontSize: 13, color: '#FFF' },
  summaryPeriod: { fontFamily: Fonts.medium, fontSize: 12, color: 'rgba(255,255,255,0.7)' },

  // Holdings
  sectionTitle: { fontFamily: Fonts.bold, fontSize: 16, color: Colors.textPrimary, paddingHorizontal: 2 },
  holdingsCard: {
    backgroundColor: Colors.bgCard, borderRadius: 20, borderWidth: 1,
    borderColor: Colors.border, overflow: 'hidden', ...Shadows.soft,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 14 },
  rowBorder: { borderTopWidth: 1, borderTopColor: Colors.border },
  rowInfo: { flex: 1, gap: 2 },
  rowSymbol: { fontFamily: Fonts.bold, fontSize: 15, color: Colors.textPrimary },
  rowBalance: { fontFamily: Fonts.regular, fontSize: 12, color: Colors.textMuted },
  rowRight: { alignItems: 'flex-end', gap: 2 },
  rowUsd: { fontFamily: Fonts.bold, fontSize: 15, color: Colors.textPrimary },
  rowPct: { fontFamily: Fonts.semiBold, fontSize: 12 },

  // Expanded Detail
  detail: {
    borderTopWidth: 1, borderTopColor: Colors.border,
    backgroundColor: Colors.bgCardLight, paddingHorizontal: 14, paddingVertical: 14, gap: 12,
  },
  detailSection: { gap: 6 },

  // Market Insight
  insightBox: {
    backgroundColor: Colors.bg, borderRadius: 12, padding: 14, gap: 6,
  },
  insightTitle: { fontFamily: Fonts.bold, fontSize: 13, color: Colors.textPrimary },
  insightText: { fontFamily: Fonts.regular, fontSize: 13, color: Colors.textSecondary, lineHeight: 19 },

  // Metrics Grid
  metricsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  metric: {
    backgroundColor: Colors.bg, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 8,
    minWidth: (SCREEN_WIDTH - 72) / 2 - 4, gap: 1,
  },
  metricLabel: { fontFamily: Fonts.medium, fontSize: 10, color: Colors.textMuted },
  metricValue: { fontFamily: Fonts.bold, fontSize: 14, color: Colors.textPrimary },
  metricSource: { fontFamily: Fonts.regular, fontSize: 9, color: Colors.textMuted, opacity: 0.6 },

  // Tags
  tagsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  tag: { backgroundColor: Colors.bg, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3 },
  tagText: { fontFamily: Fonts.medium, fontSize: 10, color: Colors.textMuted },

  poolText: { fontFamily: Fonts.regular, fontSize: 11, color: Colors.textMuted },

  // Chart
  chartLabel: { fontFamily: Fonts.mono, fontSize: 10, color: Colors.textMuted },
});
