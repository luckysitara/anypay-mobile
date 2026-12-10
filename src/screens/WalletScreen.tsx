import React, { useState, useMemo } from 'react';
import {
  View,
  Text,
  FlatList,
  StyleSheet,
  Pressable,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import { Colors, tokenColor } from '../theme/colors';
import { Fonts } from '../theme/typography';
import { Spacing, Radii } from '../theme/spacing';
import { ChalkCard } from '../components/ChalkCard';
import { CoinGeckoAttribution } from '../components/CoinGeckoAttribution';
import { SafetyPill } from '../components/SafetyPill';
import { useAppStore } from '../store/useAppStore';
import { shortenAddress, demoConnectResult } from '../services/wallet';
import type { WalletToken } from '../types';
import { formatTokenQty } from '../types';

type AssetFilter = 'all' | 'verified' | 'over5';

export function WalletScreen() {
  const walletSession = useAppStore((s) => s.walletSession);
  const tokens = useAppStore((s) => s.customerTokens);
  const selectedCurrency = useAppStore((s) => s.selectedCurrency);
  const rates = useAppStore((s) => s.rates);
  const isRefreshingRates = useAppStore((s) => s.isRefreshingRates);
  const setWalletSession = useAppStore((s) => s.setWalletSession);
  const setIsConnectingWallet = useAppStore((s) => s.setIsConnectingWallet);

  const [assetFilter, setAssetFilter] = useState<AssetFilter>('all');

  const totalUsd = useMemo(() => tokens.reduce((sum, t) => sum + t.usdBalance, 0), [tokens]);
  const weightedDelta = useMemo(
    () => tokens.reduce((sum, t) => sum + t.usdBalance * (t.change24hPct / 100), 0),
    [tokens]
  );
  const deltaPct = totalUsd > 0 ? (weightedDelta / totalUsd) * 100 : 0;
  const isUp = weightedDelta >= 0;

  const displayedTokens = useMemo(() => {
    let filtered = tokens;
    if (assetFilter === 'verified') filtered = tokens.filter((t) => t.safetyStatus !== 'blocked');
    if (assetFilter === 'over5') filtered = tokens.filter((t) => t.usdBalance >= 5);
    return filtered.sort((a, b) => b.usdBalance - a.usdBalance);
  }, [tokens, assetFilter]);

  const ratePerUsdc = rates.ratesPerUsdc[selectedCurrency.code] ?? selectedCurrency.fallbackRatePerUsdc;

  const handleConnectDemo = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    const result = demoConnectResult();
    setWalletSession({
      connected: true,
      publicKeyBase58: result.publicKeyBase58,
      walletLabel: result.walletLabel,
      authToken: result.authToken,
      isNonceAuthenticated: true,
      sessionExpiresAtMillis: Date.now() + 86_400_000,
      hasSeekerGenesisToken: true,
    });
  };

  const renderHeader = () => (
    <View style={styles.headerContainer}>
      {/* Portfolio Hero Card */}
      <View style={styles.heroCard}>
        {!walletSession.connected ? (
          <View style={styles.disconnectedContent}>
            <View style={styles.walletIconCircle}>
              <Text style={styles.walletIconText}>{'💳'}</Text>
            </View>
            <Text style={styles.connectTitle}>Connect Your Solana Wallet</Text>
            <Text style={styles.connectSubtitle}>
              View live SPL balances, send assets to friends, receive via QR, and
              pay gaslessly via Mobile Wallet Adapter.
            </Text>
            <Pressable style={styles.connectButton} onPress={handleConnectDemo}>
              <Text style={styles.connectButtonIcon}>{'💳'}</Text>
              <Text style={styles.connectButtonText}>Connect Wallet (MWA)</Text>
            </Pressable>
          </View>
        ) : (
          <View style={styles.connectedContent}>
            {/* Identity Strip */}
            <View style={styles.identityRow}>
              <View style={styles.identityLeft}>
                <Text style={styles.walletName}>
                  {walletSession.walletLabel || 'Solana Wallet'}
                </Text>
                {walletSession.hasSeekerGenesisToken && (
                  <View style={styles.skrBadge}>
                    <Text style={styles.skrBadgeText}>{'✅'} SKR</Text>
                  </View>
                )}
              </View>
              <Pressable
                style={styles.addressPill}
                onPress={() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)}
              >
                <Text style={styles.addressText}>
                  {shortenAddress(walletSession.publicKeyBase58)}
                </Text>
                <Text style={styles.copyIcon}>{'📋'}</Text>
              </Pressable>
            </View>

            {/* Portfolio Balance */}
            <Text style={styles.balanceAmount}>
              ${totalUsd.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </Text>

            {/* 24h PnL */}
            <View style={styles.pnlRow}>
              <View style={[styles.pnlPill, { backgroundColor: isUp ? Colors.sageWash : Colors.crimsonWash }]}>
                <Text style={styles.pnlArrow}>{isUp ? '↗️' : '↘️'}</Text>
                <Text
                  style={[
                    styles.pnlText,
                    { color: isUp ? Colors.emeraldOnWash : Colors.crimsonOnWash },
                  ]}
                >
                  {isUp ? '+' : ''}${weightedDelta.toFixed(2)} ({isUp ? '+' : ''}{deltaPct.toFixed(2)}%)
                </Text>
              </View>
              <Text style={styles.pnlLabel}>24h</Text>
            </View>

            {/* Quick Actions */}
            <View style={styles.quickActions}>
              {[
                { label: 'Send', icon: '⬆️', highlighted: true },
                { label: 'Receive', icon: '⬇️', highlighted: false },
                { label: 'Pay', icon: '🔍', highlighted: false },
                { label: isRefreshingRates ? 'Syncing' : 'Refresh', icon: '↻', highlighted: false },
              ].map((action) => (
                <Pressable
                  key={action.label}
                  style={styles.quickActionItem}
                  onPress={() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)}
                >
                  <View
                    style={[
                      styles.quickActionCircle,
                      action.highlighted && styles.quickActionCircleHighlighted,
                    ]}
                  >
                    <Text style={styles.quickActionIcon}>{action.icon}</Text>
                  </View>
                  <Text style={styles.quickActionLabel}>{action.label}</Text>
                </Pressable>
              ))}
            </View>

            <CoinGeckoAttribution sourceStatus={rates.sourceLabel} />
          </View>
        )}
      </View>

      {/* Filter Header */}
      <View style={styles.filterHeader}>
        <Text style={styles.assetsTitle}>Assets ({displayedTokens.length})</Text>
        <View style={styles.filterRow}>
          {([
            { key: 'all', label: 'All' },
            { key: 'verified', label: 'Verified' },
            { key: 'over5', label: 'Over $5' },
          ] as const).map((f) => {
            const selected = assetFilter === f.key;
            return (
              <Pressable
                key={f.key}
                onPress={() => setAssetFilter(f.key)}
                style={[styles.filterChip, selected && styles.filterChipSelected]}
              >
                <Text style={[styles.filterLabel, selected && styles.filterLabelSelected]}>
                  {f.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>
    </View>
  );

  const renderToken = ({ item: token }: { item: WalletToken }) => {
    const isTokenUp = token.change24hPct >= 0;
    const accent = tokenColor(token.symbol);

    return (
      <ChalkCard style={styles.tokenCard}>
        <View style={styles.tokenRow}>
          <View style={styles.tokenLeft}>
            <View
              style={[
                styles.tokenBadge,
                {
                  backgroundColor: accent + '24',
                  borderColor: accent + '59',
                },
              ]}
            >
              <Text style={[styles.tokenBadgeLabel, { color: accent }]}>
                {token.symbol.slice(0, 3)}
              </Text>
            </View>
            <View style={styles.tokenInfo}>
              <View style={styles.tokenNameRow}>
                <Text style={styles.tokenName}>{token.name}</Text>
                {token.safetyStatus === 'blocked' && <SafetyPill status="blocked" />}
              </View>
              <View style={styles.tokenPriceRow}>
                <Text style={styles.tokenPrice}>
                  ${token.usdPrice < 0.01 ? token.usdPrice.toFixed(6) : token.usdPrice.toFixed(2)}
                </Text>
                <Text
                  style={[
                    styles.tokenChange,
                    { color: isTokenUp ? Colors.botanicalEmerald : Colors.crimsonAccent },
                  ]}
                >
                  {isTokenUp ? '+' : ''}{token.change24hPct.toFixed(2)}%
                </Text>
              </View>
            </View>
          </View>
          <View style={styles.tokenRight}>
            <Text style={styles.tokenUsd}>
              ${token.usdBalance.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </Text>
            <Text style={styles.tokenBal}>
              {formatTokenQty(token.balance)} {token.symbol}
            </Text>
          </View>
        </View>
      </ChalkCard>
    );
  };

  return (
    <FlatList
      style={styles.root}
      contentContainerStyle={styles.content}
      data={displayedTokens}
      keyExtractor={(t) => t.mintAddress}
      renderItem={renderToken}
      ListHeaderComponent={renderHeader}
      ListFooterComponent={() => <View style={styles.spacer} />}
      showsVerticalScrollIndicator={false}
    />
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: Colors.paperCanvas,
  },
  content: {
    padding: Spacing.xl,
    gap: 14,
  },
  headerContainer: {
    gap: 14,
  },
  heroCard: {
    backgroundColor: Colors.chalkSurface,
    borderRadius: Radii.xl,
    borderWidth: 1,
    borderColor: Colors.hairlineBorder,
    padding: Spacing.xl,
  },
  disconnectedContent: {
    alignItems: 'center',
    gap: 12,
  },
  walletIconCircle: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: Colors.sageWash,
    alignItems: 'center',
    justifyContent: 'center',
  },
  walletIconText: {
    fontSize: 24,
  },
  connectTitle: {
    fontFamily: Fonts.bold,
    fontSize: 20,
    color: Colors.espressoInk,
    textAlign: 'center',
  },
  connectSubtitle: {
    fontFamily: Fonts.regular,
    fontSize: 13,
    color: Colors.graphiteSecondary,
    textAlign: 'center',
  },
  connectButton: {
    backgroundColor: Colors.botanicalEmerald,
    borderRadius: Radii.md,
    height: 50,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    width: '100%',
    gap: 8,
  },
  connectButtonIcon: {
    fontSize: 16,
  },
  connectButtonText: {
    fontFamily: Fonts.bold,
    fontSize: 14,
    color: '#FFFFFF',
  },
  connectedContent: {
    alignItems: 'center',
    gap: 10,
  },
  identityRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    width: '100%',
  },
  identityLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  walletName: {
    fontFamily: Fonts.bold,
    fontSize: 14,
    color: Colors.espressoInk,
  },
  skrBadge: {
    backgroundColor: Colors.sageWash,
    borderRadius: 999,
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  skrBadgeText: {
    fontFamily: Fonts.bold,
    fontSize: 10,
    color: Colors.emeraldOnWash,
  },
  addressPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.alabasterWell,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: Colors.hairlineBorder,
    paddingHorizontal: 10,
    paddingVertical: 5,
    gap: 5,
  },
  addressText: {
    fontFamily: Fonts.mono,
    fontSize: 11,
    color: Colors.espressoInk,
  },
  copyIcon: {
    fontSize: 11,
  },
  balanceAmount: {
    fontFamily: Fonts.extraBold,
    fontSize: 44,
    color: Colors.espressoInk,
    marginTop: 8,
  },
  pnlRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  pnlPill: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
    gap: 4,
  },
  pnlArrow: {
    fontSize: 12,
  },
  pnlText: {
    fontFamily: Fonts.monoBold,
    fontSize: 12,
  },
  pnlLabel: {
    fontFamily: Fonts.regular,
    fontSize: 12,
    color: Colors.graphiteSecondary,
  },
  quickActions: {
    flexDirection: 'row',
    justifyContent: 'space-evenly',
    width: '100%',
    marginVertical: 10,
  },
  quickActionItem: {
    alignItems: 'center',
    gap: 6,
  },
  quickActionCircle: {
    width: 54,
    height: 54,
    borderRadius: 27,
    backgroundColor: Colors.sageWash,
    borderWidth: 1,
    borderColor: Colors.sageBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickActionCircleHighlighted: {
    backgroundColor: Colors.botanicalEmerald,
    borderColor: Colors.botanicalEmerald,
  },
  quickActionIcon: {
    fontSize: 20,
  },
  quickActionLabel: {
    fontFamily: Fonts.semiBold,
    fontSize: 12,
    color: Colors.espressoInk,
  },
  filterHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  assetsTitle: {
    fontFamily: Fonts.bold,
    fontSize: 20,
    color: Colors.espressoInk,
  },
  filterRow: {
    flexDirection: 'row',
    gap: 6,
  },
  filterChip: {
    height: 32,
    paddingHorizontal: 10,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: Colors.hairlineBorder,
    backgroundColor: Colors.chalkSurface,
    justifyContent: 'center',
  },
  filterChipSelected: {
    backgroundColor: Colors.botanicalEmerald,
    borderColor: Colors.botanicalEmerald,
  },
  filterLabel: {
    fontFamily: Fonts.semiBold,
    fontSize: 11,
    color: Colors.graphiteSecondary,
  },
  filterLabelSelected: {
    color: '#FFFFFF',
  },
  tokenCard: {
    marginBottom: 0,
  },
  tokenRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  tokenLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    flex: 1,
  },
  tokenBadge: {
    width: 42,
    height: 42,
    borderRadius: 21,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tokenBadgeLabel: {
    fontFamily: Fonts.bold,
    fontSize: 12,
  },
  tokenInfo: {
    flex: 1,
    gap: 2,
  },
  tokenNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  tokenName: {
    fontFamily: Fonts.semiBold,
    fontSize: 15,
    color: Colors.espressoInk,
  },
  tokenPriceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  tokenPrice: {
    fontFamily: Fonts.mono,
    fontSize: 12,
    color: Colors.graphiteSecondary,
  },
  tokenChange: {
    fontFamily: Fonts.monoBold,
    fontSize: 12,
  },
  tokenRight: {
    alignItems: 'flex-end',
  },
  tokenUsd: {
    fontFamily: Fonts.monoBold,
    fontSize: 15,
    color: Colors.espressoInk,
  },
  tokenBal: {
    fontFamily: Fonts.regular,
    fontSize: 11,
    color: Colors.graphiteSecondary,
  },
  spacer: {
    height: 24,
  },
});
