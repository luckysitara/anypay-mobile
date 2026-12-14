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
import { fetchOhlcv, fetchTokenAnalytics, type TokenAnalytics, type CoinGeckoDetail, type JupiterOnChain } from '../services/api';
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

  if (candles.length < 2) return null;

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
  return `$${n.toFixed(0)}`;
}

function formatPct(n: number): string {
  return `${n >= 0 ? '+' : ''}${n.toFixed(2)}%`;
}

function AnalyticsBadge({ label, value, color }: { label: string; value: string; color?: string }) {
  return (
    <View style={s.analyticsBadge}>
      <Text style={s.analyticsLabel}>{label}</Text>
      <Text style={[s.analyticsValue, color ? { color } : undefined]}>{value}</Text>
    </View>
  );
}

function SellPressureBar({ buys, sells }: { buys: number; sells: number }) {
  const total = buys + sells;
  if (total === 0) return null;
  const buyPct = (buys / total) * 100;
  return (
    <View style={s.pressureWrap}>
      <View style={s.pressureBar}>
        <View style={[s.pressureFill, { width: `${buyPct}%` as any, backgroundColor: Colors.green }]} />
        <View style={[s.pressureFill, { width: `${100 - buyPct}%` as any, backgroundColor: Colors.red }]} />
      </View>
      <View style={s.pressureLabels}>
        <Text style={[s.pressureText, { color: Colors.green }]}>Buys {buys.toLocaleString()}</Text>
        <Text style={[s.pressureText, { color: Colors.red }]}>Sells {sells.toLocaleString()}</Text>
      </View>
    </View>
  );
}

function TokenAnalyticsPanel({ mint, overrideUrl }: { mint: string; overrideUrl?: string }) {
  const [data, setData] = useState<TokenAnalytics | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    fetchTokenAnalytics(mint, overrideUrl)
      .then((res) => { if (!cancelled) setData(res); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [mint, overrideUrl]);

  if (loading) {
    return (
      <View style={s.analyticsLoading}>
        <ActivityIndicator size="small" color={Colors.emerald} />
        <Text style={s.analyticsLoadingText}>Loading analytics...</Text>
      </View>
    );
  }

  if (!data || (!data.coingecko && !data.jupiter)) {
    return (
      <View style={s.analyticsLoading}>
        <Text style={s.analyticsLoadingText}>Analytics unavailable for this token</Text>
      </View>
    );
  }

  const cg = data.coingecko;
  const jup = data.jupiter;
  const h24 = jup?.stats24h;
  const sellPressure = h24 && h24.sells > 0 && h24.buys > 0
    ? h24.sells > h24.buys ? 'High' : h24.sells > h24.buys * 0.7 ? 'Moderate' : 'Low'
    : null;

  return (
    <View style={s.analyticsPanel}>
      {/* CoinGecko Market Data (primary) */}
      {cg ? (
        <>
          <View style={s.analyticsSectionHeader}>
            <Text style={s.analyticsSectionTitle}>Market Data</Text>
            <CoinGeckoAttribution variant="inline" sourceStatus="CoinGecko" />
          </View>
          <View style={s.analyticsGrid}>
            <AnalyticsBadge label="Market Cap" value={cg.marketCap > 0 ? formatCompact(cg.marketCap) : '—'} />
            <AnalyticsBadge label="FDV" value={cg.fdv > 0 ? formatCompact(cg.fdv) : '—'} />
            <AnalyticsBadge label="24h Volume" value={cg.totalVolume > 0 ? formatCompact(cg.totalVolume) : '—'} />
            {cg.marketCapRank ? <AnalyticsBadge label="CG Rank" value={`#${cg.marketCapRank}`} /> : null}
          </View>

          {/* Price Changes from CoinGecko */}
          <Text style={s.analyticsSectionTitle}>Price Changes</Text>
          <View style={s.analyticsGrid}>
            <AnalyticsBadge label="1h" value={formatPct(cg.priceChange1h)} color={cg.priceChange1h >= 0 ? Colors.green : Colors.red} />
            <AnalyticsBadge label="24h" value={formatPct(cg.priceChange24h)} color={cg.priceChange24h >= 0 ? Colors.green : Colors.red} />
            <AnalyticsBadge label="7d" value={formatPct(cg.priceChange7d)} color={cg.priceChange7d >= 0 ? Colors.green : Colors.red} />
            <AnalyticsBadge label="30d" value={formatPct(cg.priceChange30d)} color={cg.priceChange30d >= 0 ? Colors.green : Colors.red} />
          </View>

          {/* ATH / ATL */}
          <Text style={s.analyticsSectionTitle}>All-Time High / Low</Text>
          <View style={s.analyticsGrid}>
            <AnalyticsBadge label="ATH" value={cg.ath > 0 ? `$${cg.ath < 0.01 ? cg.ath.toFixed(6) : cg.ath.toFixed(2)}` : '—'} color={Colors.green} />
            <AnalyticsBadge label="ATL" value={cg.atl > 0 ? `$${cg.atl < 0.01 ? cg.atl.toFixed(6) : cg.atl.toFixed(2)}` : '—'} color={Colors.red} />
            <AnalyticsBadge label="24h High" value={cg.high24h > 0 ? `$${cg.high24h < 0.01 ? cg.high24h.toFixed(6) : cg.high24h.toFixed(2)}` : '—'} />
            <AnalyticsBadge label="24h Low" value={cg.low24h > 0 ? `$${cg.low24h < 0.01 ? cg.low24h.toFixed(6) : cg.low24h.toFixed(2)}` : '—'} />
          </View>

          {/* Supply */}
          <Text style={s.analyticsSectionTitle}>Supply</Text>
          <View style={s.analyticsGrid}>
            <AnalyticsBadge label="Circulating" value={cg.circulatingSupply > 0 ? formatCompact(cg.circulatingSupply).replace('$', '') : '—'} />
            <AnalyticsBadge label="Total" value={cg.totalSupply ? formatCompact(cg.totalSupply).replace('$', '') : '—'} />
            <AnalyticsBadge label="Max" value={cg.maxSupply ? formatCompact(cg.maxSupply).replace('$', '') : '∞'} />
          </View>

          {/* Community Sentiment */}
          {cg.sentimentUp > 0 || cg.sentimentDown > 0 ? (
            <>
              <Text style={s.analyticsSectionTitle}>Community Sentiment</Text>
              <SellPressureBar buys={Math.round(cg.sentimentUp)} sells={Math.round(cg.sentimentDown)} />
              {cg.watchlistUsers > 0 ? (
                <Text style={s.watchlistText}>{cg.watchlistUsers.toLocaleString()} watchlist users on CoinGecko</Text>
              ) : null}
            </>
          ) : null}

          {/* Categories */}
          {cg.categories.length > 0 ? (
            <View style={s.tagsRow}>
              {cg.categories.slice(0, 5).map((cat) => (
                <View key={cat} style={s.tag}><Text style={s.tagText}>{cat}</Text></View>
              ))}
            </View>
          ) : null}
        </>
      ) : null}

      {/* Jupiter On-Chain Data (Solana supplement) */}
      {jup ? (
        <>
          <View style={[s.analyticsSectionHeader, { marginTop: cg ? 8 : 0 }]}>
            <Text style={s.analyticsSectionTitle}>On-Chain Data</Text>
            <Text style={s.sourceLabel}>Jupiter</Text>
          </View>

          {/* Liquidity & Holders */}
          <View style={s.analyticsGrid}>
            <AnalyticsBadge label="Liquidity" value={jup.liquidity > 0 ? formatCompact(jup.liquidity) : '—'} />
            <AnalyticsBadge label="Holders" value={jup.holderCount > 0 ? jup.holderCount.toLocaleString() : '—'} />
            <AnalyticsBadge
              label="Top Holders"
              value={jup.audit.topHoldersPercentage != null ? `${jup.audit.topHoldersPercentage.toFixed(1)}%` : '—'}
              color={jup.audit.topHoldersPercentage != null && jup.audit.topHoldersPercentage > 50 ? Colors.red : undefined}
            />
            <AnalyticsBadge
              label="Organic Score"
              value={jup.organicScore > 0 ? `${jup.organicScore.toFixed(0)} (${jup.organicLabel || '—'})` : '—'}
              color={jup.organicScore >= 70 ? Colors.green : jup.organicScore >= 40 ? '#FFA500' : Colors.red}
            />
          </View>

          {/* Authorities */}
          <Text style={s.analyticsSectionTitle}>Authorities</Text>
          <View style={s.analyticsGrid}>
            <AnalyticsBadge
              label="Mint Authority"
              value={jup.mintAuthority ? 'Active' : 'Revoked'}
              color={jup.mintAuthority ? '#FFA500' : Colors.green}
            />
            <AnalyticsBadge
              label="Freeze Authority"
              value={jup.freezeAuthority ? 'Active' : 'Revoked'}
              color={jup.freezeAuthority ? Colors.red : Colors.green}
            />
            <AnalyticsBadge label="Dev Mints" value={jup.audit.devMints != null ? String(jup.audit.devMints) : '—'} />
          </View>

          {/* Trading Activity */}
          {h24 && (h24.buys > 0 || h24.sells > 0) ? (
            <>
              <Text style={s.analyticsSectionTitle}>24h Trading Activity</Text>
              <View style={s.analyticsGrid}>
                <AnalyticsBadge label="Volume" value={h24.volume > 0 ? formatCompact(h24.volume) : '—'} />
                <AnalyticsBadge label="Traders" value={h24.traders > 0 ? h24.traders.toLocaleString() : '—'} />
                {sellPressure ? (
                  <AnalyticsBadge
                    label="Sell Pressure"
                    value={sellPressure}
                    color={sellPressure === 'High' ? Colors.red : sellPressure === 'Moderate' ? '#FFA500' : Colors.green}
                  />
                ) : null}
              </View>
              <SellPressureBar buys={h24.buys} sells={h24.sells} />
            </>
          ) : null}

          {/* Pool Age */}
          {jup.firstPool ? (
            <View style={s.poolAge}>
              <Text style={s.analyticsLabel}>First Pool</Text>
              <Text style={s.analyticsValue}>{new Date(jup.firstPool).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' })}</Text>
            </View>
          ) : null}

          {/* Tags */}
          {jup.tags.length > 0 ? (
            <View style={s.tagsRow}>
              {jup.isVerified ? <View style={[s.tag, { backgroundColor: Colors.emeraldBg }]}><Text style={[s.tagText, { color: Colors.green }]}>Verified</Text></View> : null}
              {jup.tags.filter(t => t !== 'verified').slice(0, 4).map((tag) => (
                <View key={tag} style={s.tag}><Text style={s.tagText}>{tag}</Text></View>
              ))}
            </View>
          ) : null}
        </>
      ) : null}
    </View>
  );
}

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
    // Always use customerTokens (latest priced data from wallet balances)
    // Merge PnL-specific data from portfolioPnl if available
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
          symbol: t.symbol,
          name: t.name,
          mintAddress: t.mintAddress,
          logoUri: t.logoUri,
          balance: t.balance,
          usdPrice: t.usdPrice,
          usdBalance: t.usdBalance,
          change24hPct: pnlData?.change24hPct ?? t.change24hPct,
          pnl24hUsd: pnlData?.pnl24hUsd ?? t.usdBalance * (t.change24hPct / 100),
        };
      });
  }, [portfolioPnl, tokens]);

  const pnlUsd = portfolioPnl?.unrealisedPnl24hUsd ?? displayTokens.reduce((s, t) => s + t.pnl24hUsd, 0);
  const pnlPct = portfolioPnl?.unrealisedPnl24hPct ?? (totalUsd > 0 ? (pnlUsd / (totalUsd - pnlUsd)) * 100 : 0);
  const isUp = pnlUsd >= 0;

  const gainers = useMemo(() => displayTokens.filter((t) => t.change24hPct > 0).sort((a, b) => b.change24hPct - a.change24hPct), [displayTokens]);
  const losers = useMemo(() => displayTokens.filter((t) => t.change24hPct < 0).sort((a, b) => a.change24hPct - b.change24hPct), [displayTokens]);

  return (
    <View style={s.root}>
      <View style={s.header}>
        <View style={s.headerLeft}>
          <PieChartIcon size={20} color={Colors.emeraldDark} />
          <Text style={s.headerTitle}>Portfolio & PnL</Text>
        </View>
        <Pressable onPress={onClose} style={({ pressed }) => [s.closeBtn, pressed && { opacity: 0.6 }]}>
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
            {hideBalances ? '••••••' : `$${totalUsd.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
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
                <TokenBadge symbol={gainers[0].symbol} logoUri={gainers[0].logoUri} size={28} />
                <Text style={[s.moverSymbol, { color: Colors.green }]}>{gainers[0].symbol}</Text>
                <Text style={[s.moverPct, { color: Colors.green }]}>+{gainers[0].change24hPct.toFixed(1)}%</Text>
              </View>
            ) : null}
            {losers.length > 0 ? (
              <View style={[s.moverCard, { borderColor: 'rgba(224,62,69,0.15)' }]}>
                <TrendingDownIcon size={14} color={Colors.red} />
                <Text style={s.moverTitle}>Top Loser</Text>
                <TokenBadge symbol={losers[0].symbol} logoUri={losers[0].logoUri} size={28} />
                <Text style={[s.moverSymbol, { color: Colors.red }]}>{losers[0].symbol}</Text>
                <Text style={[s.moverPct, { color: Colors.red }]}>{losers[0].change24hPct.toFixed(1)}%</Text>
              </View>
            ) : null}
          </View>
        ) : null}

        {/* All Holdings */}
        <View style={s.section}>
          <Text style={s.sectionTitle}>Holdings</Text>
          <Text style={s.sectionSub}>Tap any token for detailed analytics</Text>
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
                  {isExpanded ? (
                    <View style={s.expandedWrap}>
                      {/* OHLCV Chart */}
                      {cgId ? (
                        <View style={s.chartSection}>
                          <Text style={s.chartTitle}>7-Day Price Chart — {t.symbol}</Text>
                          <MiniOhlcvChart coinGeckoId={cgId} overrideUrl={settings.backendBaseUrl} />
                          <View style={s.chartMeta}>
                            <Text style={s.chartMetaText}>Price: ${t.usdPrice < 0.01 ? t.usdPrice.toFixed(6) : t.usdPrice.toFixed(2)}</Text>
                            <CoinGeckoAttribution variant="inline" sourceStatus="CoinGecko" />
                          </View>
                        </View>
                      ) : null}

                      {/* Jupiter Analytics */}
                      <TokenAnalyticsPanel mint={t.mintAddress} overrideUrl={settings.backendBaseUrl} />
                    </View>
                  ) : null}
                </View>
              );
            })}
          </View>
        </View>

        <CoinGeckoAttribution variant="banner" />
        <View style={{ height: 32 }} />
      </ScrollView>
    </View>
  );
}

const chartStyles = StyleSheet.create({
  container: { height: CHART_HEIGHT + 24, justifyContent: 'center', alignItems: 'center' },
  chart: { flexDirection: 'row', alignItems: 'flex-end', gap: 1, height: CHART_HEIGHT, width: CHART_WIDTH },
  labels: { flexDirection: 'row', justifyContent: 'space-between', width: CHART_WIDTH, marginTop: 4 },
  label: { fontFamily: Fonts.mono, fontSize: 10, color: Colors.textMuted },
});

const s = StyleSheet.create({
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
  scrollContent: { paddingHorizontal: 16, paddingTop: 16, gap: 16 },

  summaryCard: { borderRadius: 22, padding: 20, gap: 8 },
  summaryLabel: { fontFamily: Fonts.semiBold, fontSize: 13, color: 'rgba(255,255,255,0.8)' },
  summaryBalance: { fontFamily: Fonts.extraBold, fontSize: 34, color: '#FFFFFF', letterSpacing: -0.8 },
  pnlRow: { flexDirection: 'row', alignItems: 'center', gap: 10, flexWrap: 'wrap' },
  pnlPill: { flexDirection: 'row', alignItems: 'center', gap: 5, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5 },
  pnlPillText: { fontFamily: Fonts.bold, fontSize: 13, color: '#FFFFFF' },
  pnlPeriod: { fontFamily: Fonts.medium, fontSize: 12, color: 'rgba(255,255,255,0.7)' },

  moversRow: { flexDirection: 'row', gap: 12 },
  moverCard: {
    flex: 1, backgroundColor: Colors.bgCard, borderRadius: 16, borderWidth: 1,
    padding: 14, alignItems: 'center', gap: 4, ...Shadows.soft,
  },
  moverTitle: { fontFamily: Fonts.medium, fontSize: 11, color: Colors.textMuted },
  moverSymbol: { fontFamily: Fonts.bold, fontSize: 16 },
  moverPct: { fontFamily: Fonts.bold, fontSize: 14 },

  section: { gap: 6 },
  sectionTitle: { fontFamily: Fonts.bold, fontSize: 16, color: Colors.textPrimary, paddingHorizontal: 2 },
  sectionSub: { fontFamily: Fonts.regular, fontSize: 12, color: Colors.textMuted, paddingHorizontal: 2 },

  holdingsCard: {
    backgroundColor: Colors.bgCard, borderRadius: 20, borderWidth: 1,
    borderColor: Colors.border, overflow: 'hidden', ...Shadows.soft,
  },
  holdingRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingVertical: 13 },
  rowBorder: { borderTopWidth: 1, borderTopColor: Colors.border },
  holdingInfo: { flex: 1, gap: 2 },
  holdingSymbol: { fontFamily: Fonts.bold, fontSize: 15, color: Colors.textPrimary },
  holdingName: { fontFamily: Fonts.regular, fontSize: 12, color: Colors.textMuted },
  holdingRight: { alignItems: 'flex-end', gap: 2, marginRight: 4 },
  holdingUsd: { fontFamily: Fonts.bold, fontSize: 15, color: Colors.textPrimary },
  holdingPnlRow: { flexDirection: 'row', alignItems: 'center' },
  holdingPnl: { fontFamily: Fonts.semiBold, fontSize: 12 },
  holdingPnlUsd: { fontFamily: Fonts.regular, fontSize: 11 },

  expandedWrap: {
    borderTopWidth: 1, borderTopColor: Colors.border,
    backgroundColor: Colors.bgCardLight,
  },
  chartSection: { paddingHorizontal: 14, paddingTop: 10, gap: 6 },
  chartTitle: { fontFamily: Fonts.semiBold, fontSize: 12, color: Colors.textSecondary },
  chartMeta: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  chartMetaText: { fontFamily: Fonts.mono, fontSize: 11, color: Colors.textMuted },

  // Analytics Panel
  analyticsPanel: { paddingHorizontal: 14, paddingVertical: 12, gap: 10 },
  analyticsSectionTitle: { fontFamily: Fonts.bold, fontSize: 13, color: Colors.textPrimary, marginTop: 4 },
  analyticsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  analyticsBadge: {
    backgroundColor: Colors.bg, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 7,
    minWidth: (SCREEN_WIDTH - 80) / 2 - 4, gap: 2,
  },
  analyticsLabel: { fontFamily: Fonts.medium, fontSize: 10, color: Colors.textMuted },
  analyticsValue: { fontFamily: Fonts.bold, fontSize: 13, color: Colors.textPrimary },
  analyticsSectionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  sourceLabel: { fontFamily: Fonts.medium, fontSize: 10, color: Colors.textMuted, backgroundColor: Colors.bg, borderRadius: 4, paddingHorizontal: 6, paddingVertical: 2 },
  watchlistText: { fontFamily: Fonts.regular, fontSize: 11, color: Colors.textMuted, marginTop: 2 },
  analyticsLoading: { padding: 20, alignItems: 'center', gap: 8 },
  analyticsLoadingText: { fontFamily: Fonts.regular, fontSize: 12, color: Colors.textMuted },

  // Sell pressure bar
  pressureWrap: { gap: 4 },
  pressureBar: { flexDirection: 'row', height: 6, borderRadius: 3, overflow: 'hidden', backgroundColor: Colors.border },
  pressureFill: { height: 6 },
  pressureLabels: { flexDirection: 'row', justifyContent: 'space-between' },
  pressureText: { fontFamily: Fonts.medium, fontSize: 10 },

  poolAge: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    backgroundColor: Colors.bg, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 7,
  },

  tagsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 4 },
  tag: { backgroundColor: Colors.bg, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3 },
  tagText: { fontFamily: Fonts.medium, fontSize: 10, color: Colors.textMuted },
});
