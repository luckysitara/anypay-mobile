import React, { useState, useMemo, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  FlatList,
  StyleSheet,
  Pressable,
  ActivityIndicator,
  RefreshControl,
  Alert,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import * as Haptics from 'expo-haptics';
import { Colors, Gradients, Shadows } from '../theme/colors';
import { Fonts } from '../theme/typography';
import { CoinGeckoAttribution } from '../components/CoinGeckoAttribution';
import { TokenBadge } from '../components/TokenBadge';
import { useAppStore } from '../store/useAppStore';
import { shortenAddress } from '../services/wallet';
import type { WalletToken } from '../types';
import { formatTokenQty } from '../types';

export function WalletScreen() {
  const walletSession = useAppStore((s) => s.walletSession);
  const tokens = useAppStore((s) => s.customerTokens);
  const rates = useAppStore((s) => s.rates);
  const isConnecting = useAppStore((s) => s.isConnectingWallet);
  const walletError = useAppStore((s) => s.walletError);
  const connectRealWallet = useAppStore((s) => s.connectRealWallet);
  const refreshTokens = useAppStore((s) => s.refreshTokens);
  const refreshRates = useAppStore((s) => s.refreshRates);

  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    if (walletSession.connected) refreshTokens();
  }, [walletSession.connected]);

  useEffect(() => {
    if (walletError) Alert.alert('Wallet', walletError);
  }, [walletError]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await Promise.all([refreshTokens(), refreshRates()]);
    setRefreshing(false);
  }, []);

  const totalUsd = useMemo(() => tokens.reduce((s, t) => s + t.usdBalance, 0), [tokens]);
  const weightedDelta = useMemo(
    () => tokens.reduce((s, t) => s + t.usdBalance * (t.change24hPct / 100), 0),
    [tokens]
  );
  const deltaPct = totalUsd > 0 ? (weightedDelta / totalUsd) * 100 : 0;
  const isUp = weightedDelta >= 0;

  const sortedTokens = useMemo(
    () => [...tokens].sort((a, b) => b.usdBalance - a.usdBalance),
    [tokens]
  );

  const handleConnect = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    connectRealWallet();
  };

  const renderHeader = () => (
    <View style={styles.headerWrap}>
      {!walletSession.connected ? (
        <View style={styles.connectCard}>
          <LinearGradient
            colors={[...Gradients.balanceCard]}
            style={styles.connectGradient}
          >
            <Text style={styles.connectTitle}>Connect Wallet</Text>
            <Text style={styles.connectSub}>
              Link your Solana wallet to view balances and pay with any token
            </Text>
            <Pressable style={styles.connectBtn} onPress={handleConnect} disabled={isConnecting}>
              <LinearGradient
                colors={[...Gradients.accent]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
                style={styles.gradientBtn}
              >
                {isConnecting ? (
                  <ActivityIndicator color="#FFFFFF" />
                ) : (
                  <Text style={styles.btnText}>Connect</Text>
                )}
              </LinearGradient>
            </Pressable>
          </LinearGradient>
        </View>
      ) : (
        <View style={styles.balanceOuter}>
          <LinearGradient
            colors={[...Gradients.balanceCard]}
            style={styles.balanceCard}
          >
            <View style={styles.walletIdRow}>
              <View style={styles.walletPill}>
                <View style={styles.walletDot} />
                <Text style={styles.walletLabel}>{walletSession.walletLabel || 'Wallet'}</Text>
              </View>
              <Text style={styles.walletAddr}>{shortenAddress(walletSession.publicKeyBase58)}</Text>
            </View>

            <Text style={styles.balance}>
              ${totalUsd.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </Text>

            <View style={styles.deltaRow}>
              <View style={[styles.deltaPill, { backgroundColor: isUp ? Colors.greenBg : Colors.redBg }]}>
                <Text style={[styles.deltaText, { color: isUp ? Colors.green : Colors.red }]}>
                  {isUp ? '+' : ''}{deltaPct.toFixed(1)}%
                </Text>
              </View>
              <Text style={styles.deltaLabel}>24h</Text>
            </View>

            <View style={styles.actions}>
              <Pressable style={styles.actionBtn}>
                <LinearGradient
                  colors={[...Gradients.accent]}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 0 }}
                  style={styles.actionGradient}
                >
                  <Text style={styles.actionText}>Send</Text>
                </LinearGradient>
              </Pressable>
              <Pressable style={styles.actionBtnOutline}>
                <Text style={styles.actionTextOutline}>Receive</Text>
              </Pressable>
            </View>
          </LinearGradient>
        </View>
      )}

      {tokens.length > 0 && (
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>Assets</Text>
          <CoinGeckoAttribution sourceStatus={rates.sourceLabel} />
        </View>
      )}
    </View>
  );

  const renderToken = ({ item: t }: { item: WalletToken }) => {
    const up = t.change24hPct >= 0;
    return (
      <View style={styles.tokenRow}>
        <TokenBadge symbol={t.symbol} logoUri={t.logoUri} size={44} />
        <View style={styles.tokenInfo}>
          <Text style={styles.tokenName}>{t.symbol}</Text>
          <Text style={styles.tokenSub}>{t.name}</Text>
        </View>
        <View style={styles.tokenVal}>
          <Text style={styles.tokenUsd}>
            ${t.usdBalance < 0.01 ? t.usdBalance.toFixed(4) : t.usdBalance.toFixed(2)}
          </Text>
          <Text style={[styles.tokenChange, { color: up ? Colors.green : Colors.red }]}>
            {up ? '+' : ''}{t.change24hPct.toFixed(1)}%
          </Text>
        </View>
      </View>
    );
  };

  return (
    <FlatList
      style={styles.root}
      contentContainerStyle={styles.content}
      data={sortedTokens}
      keyExtractor={(t) => t.mintAddress}
      renderItem={renderToken}
      ListHeaderComponent={renderHeader}
      ListFooterComponent={() => <View style={{ height: 40 }} />}
      showsVerticalScrollIndicator={false}
      ItemSeparatorComponent={() => <View style={styles.sep} />}
      refreshControl={
        <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={Colors.accent} colors={[Colors.accent]} />
      }
    />
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: Colors.bg },
  content: { paddingHorizontal: 20, paddingTop: 12 },
  headerWrap: { gap: 20, marginBottom: 8 },

  connectCard: { borderRadius: 24, overflow: 'hidden', ...Shadows.medium },
  connectGradient: { padding: 28, alignItems: 'center', gap: 14, borderRadius: 24 },
  connectTitle: { fontFamily: Fonts.bold, fontSize: 24, color: Colors.white },
  connectSub: { fontFamily: Fonts.regular, fontSize: 15, color: Colors.textSecondary, textAlign: 'center', lineHeight: 22 },
  connectBtn: { width: '100%', marginTop: 4 },
  gradientBtn: { height: 52, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  btnText: { fontFamily: Fonts.bold, fontSize: 16, color: '#FFFFFF' },

  balanceOuter: { borderRadius: 24, overflow: 'hidden', ...Shadows.medium },
  balanceCard: { padding: 24, borderRadius: 24, gap: 4 },
  walletIdRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
  walletPill: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    backgroundColor: 'rgba(255,255,255,0.08)', borderRadius: 20,
    paddingHorizontal: 10, paddingVertical: 5,
  },
  walletDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: Colors.green },
  walletLabel: { fontFamily: Fonts.medium, fontSize: 12, color: 'rgba(255,255,255,0.7)' },
  walletAddr: { fontFamily: Fonts.mono, fontSize: 11, color: 'rgba(255,255,255,0.4)' },

  balance: { fontFamily: Fonts.extraBold, fontSize: 42, color: Colors.white, letterSpacing: -1 },

  deltaRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 2 },
  deltaPill: { borderRadius: 8, paddingHorizontal: 8, paddingVertical: 3 },
  deltaText: { fontFamily: Fonts.semiBold, fontSize: 13 },
  deltaLabel: { fontFamily: Fonts.regular, fontSize: 12, color: 'rgba(255,255,255,0.5)' },

  actions: { flexDirection: 'row', gap: 10, marginTop: 18 },
  actionBtn: { flex: 1, borderRadius: 14, overflow: 'hidden' },
  actionGradient: { height: 46, alignItems: 'center', justifyContent: 'center', borderRadius: 14 },
  actionText: { fontFamily: Fonts.bold, fontSize: 15, color: '#FFFFFF' },
  actionBtnOutline: {
    flex: 1, height: 46, borderRadius: 14, alignItems: 'center', justifyContent: 'center',
    borderWidth: 1, borderColor: 'rgba(255,255,255,0.12)',
  },
  actionTextOutline: { fontFamily: Fonts.semiBold, fontSize: 15, color: Colors.white },

  sectionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  sectionTitle: { fontFamily: Fonts.bold, fontSize: 18, color: Colors.textPrimary },

  tokenRow: {
    flexDirection: 'row', alignItems: 'center', gap: 14,
    paddingVertical: 14, paddingHorizontal: 16,
    backgroundColor: Colors.bgCard, borderRadius: 16,
    borderWidth: 1, borderColor: Colors.border,
  },
  sep: { height: 8 },
  tokenInfo: { flex: 1, gap: 2 },
  tokenName: { fontFamily: Fonts.bold, fontSize: 16, color: Colors.textPrimary },
  tokenSub: { fontFamily: Fonts.regular, fontSize: 12, color: Colors.textMuted },
  tokenVal: { alignItems: 'flex-end', gap: 2 },
  tokenUsd: { fontFamily: Fonts.bold, fontSize: 16, color: Colors.textPrimary },
  tokenChange: { fontFamily: Fonts.medium, fontSize: 12 },
});
