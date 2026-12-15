import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Pressable,
  TextInput,
  ActivityIndicator,
  Alert,
  RefreshControl,
  Image,
  FlatList,
  Modal,
} from 'react-native';
import * as Haptics from 'expo-haptics';

import { Colors, Gradients } from '../theme/colors';
import { Fonts } from '../theme/typography';
import { useAppStore } from '../store/useAppStore';
import { CoinGeckoAttribution } from '../components/CoinGeckoAttribution';
import {
  BellIcon,
  SearchIcon,
  TrashIcon,
  TrendingUpIcon,
  TrendingDownIcon,
  CloseIcon,
  ChevronRightIcon,
} from '../components/Icons';
import {
  searchTokens,
  createAlertOnBackend,
  fetchAlerts,
  deleteAlertOnBackend,
  dismissAlertOnBackend,
} from '../services/api';
import { registerForPushNotifications, sendLocalAlertNotification } from '../services/notifications';
import { signAlertAction } from '../services/wallet';
import { syncWatchlistWidget } from '../widgets/syncWidgets';
import type { PriceAlert, AlertType, TokenSearchResult } from '../types';

const ALERT_TYPE_OPTIONS: { value: AlertType; label: string; icon: 'up' | 'down'; hint: string; unit: string }[] = [
  { value: 'price_above', label: 'Price rises above', icon: 'up', hint: 'Notify when price crosses above a target', unit: 'USD' },
  { value: 'price_below', label: 'Price drops below', icon: 'down', hint: 'Notify when price drops below a target', unit: 'USD' },
  { value: 'pct_change_up', label: '24h gain exceeds', icon: 'up', hint: 'Notify when 24h price change exceeds a percentage', unit: '%' },
  { value: 'pct_change_down', label: '24h drop exceeds', icon: 'down', hint: 'Notify when 24h price drops by more than a percentage', unit: '%' },
  { value: 'volume_above', label: 'Volume spike above', icon: 'up', hint: 'Notify when 24h trading volume exceeds a target', unit: 'USD' },
  { value: 'mcap_above', label: 'Market cap above', icon: 'up', hint: 'Notify when market cap rises above a target', unit: 'USD' },
  { value: 'mcap_below', label: 'Market cap below', icon: 'down', hint: 'Notify when market cap drops below a target', unit: 'USD' },
  { value: 'liquidity_below', label: 'DEX liquidity below', icon: 'down', hint: 'CoinGecko Onchain: warn if Solana pool liquidity drops below USD target', unit: 'USD' },
  { value: 'top_holder_above', label: 'Top 10 holders above', icon: 'up', hint: 'CoinGecko Onchain: warn if top 10 wallets hold more than % of supply', unit: '%' },
];

export function AlertsScreen() {
  const walletSession = useAppStore((s) => s.walletSession);
  const settings = useAppStore((s) => s.settings);

  const [alerts, setAlerts] = useState<PriceAlert[]>([]);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [pushToken, setPushToken] = useState<string | null>(null);

  // Create alert modal
  const [createOpen, setCreateOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<TokenSearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [selectedToken, setSelectedToken] = useState<TokenSearchResult | null>(null);
  const [alertType, setAlertType] = useState<AlertType>('price_above');
  const [thresholdInput, setThresholdInput] = useState('');
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    registerForPushNotifications().then(setPushToken);
  }, []);

  const loadAlerts = useCallback(async () => {
    if (!walletSession.connected || !walletSession.publicKeyBase58) return;
    setLoading(true);
    try {
      const data = await fetchAlerts(walletSession.publicKeyBase58, settings.backendBaseUrl);
      setAlerts(data);
      syncWatchlistWidget({ ...useAppStore.getState(), alerts: data });

      // Fire local notifications for newly triggered alerts
      const triggered = data.filter((a) => a.status === 'triggered');
      for (const a of triggered) {
        if (a.currentValue !== null) {
          await sendLocalAlertNotification({
            tokenSymbol: a.tokenSymbol,
            alertType: a.alertType,
            threshold: a.threshold,
            currentPrice: a.currentValue,
          });
        }
      }
    } catch {
      // Silently fail — will show empty
    } finally {
      setLoading(false);
    }
  }, [walletSession.connected, walletSession.publicKeyBase58, settings.backendBaseUrl]);

  useEffect(() => {
    loadAlerts();
  }, [loadAlerts]);

  // Poll alerts every 60s
  useEffect(() => {
    if (!walletSession.connected) return;
    const interval = setInterval(loadAlerts, 60_000);
    return () => clearInterval(interval);
  }, [walletSession.connected, loadAlerts]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await loadAlerts();
    setRefreshing(false);
  }, [loadAlerts]);

  const handleSearch = useCallback(
    async (query: string) => {
      setSearchQuery(query);
      if (query.trim().length < 2) {
        setSearchResults([]);
        return;
      }
      setSearching(true);
      try {
        const results = await searchTokens(query.trim(), settings.backendBaseUrl);
        setSearchResults(results);
      } catch {
        setSearchResults([]);
      } finally {
        setSearching(false);
      }
    },
    [settings.backendBaseUrl]
  );

  const handleSelectToken = (token: TokenSearchResult) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setSelectedToken(token);
    setSearchQuery('');
    setSearchResults([]);
  };

  const handleCreateAlert = async () => {
    if (!selectedToken || !walletSession.publicKeyBase58) return;
    const threshold = parseFloat(thresholdInput);
    if (!Number.isFinite(threshold) || threshold <= 0) {
      Alert.alert('Invalid Threshold', 'Enter a valid price threshold.');
      return;
    }

    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    setCreating(true);

    try {
      const isOnchainCondition =
        alertType === 'liquidity_below' || alertType === 'top_holder_above';
      const tokenIdForBackend =
        isOnchainCondition && selectedToken.mintAddress
          ? `solana:${selectedToken.mintAddress}`
          : selectedToken.id;

      const { signatureBase64, walletBase58, timestamp } = await signAlertAction(
        'create-alert',
        walletSession.publicKeyBase58!
      );

      await createAlertOnBackend(
        {
          walletAddress: walletBase58,
          tokenCoinGeckoId: tokenIdForBackend,
          tokenSymbol: selectedToken.symbol.toUpperCase(),
          alertType,
          threshold,
          expoPushToken: pushToken || '',
          signature: signatureBase64,
          timestamp,
        },
        settings.backendBaseUrl
      );

      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setCreateOpen(false);
      setSelectedToken(null);
      setThresholdInput('');
      setAlertType('price_above');
      await loadAlerts();
    } catch (err: any) {
      Alert.alert('Failed', err?.message || 'Could not create alert.');
    } finally {
      setCreating(false);
    }
  };

  const handleDeleteAlert = async (alertId: string) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    Alert.alert('Delete Alert', 'Remove this price alert?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            const { signatureBase64, walletBase58 } = await signAlertAction('delete', alertId);
            await deleteAlertOnBackend(alertId, walletBase58, signatureBase64, settings.backendBaseUrl);
            setAlerts((prev) => prev.filter((a) => a.id !== alertId));
          } catch (e: any) {
            Alert.alert('Error', e?.message || 'Failed to delete alert');
          }
        },
      },
    ]);
  };

  const handleDismissAlert = async (alert: PriceAlert) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    try {
      const { signatureBase64, walletBase58 } = await signAlertAction('dismiss', alert.id);
      await dismissAlertOnBackend(alert.id, walletBase58, signatureBase64, settings.backendBaseUrl);
      setAlerts((prev) =>
        prev.map((a) => (a.id === alert.id ? { ...a, status: 'dismissed' } : a))
      );
    } catch (e: any) {
      Alert.alert('Error', e?.message || 'Failed to dismiss alert');
    }
  };

  const activeAlerts = useMemo(() => alerts.filter((a) => a.status === 'active'), [alerts]);
  const triggeredAlerts = useMemo(() => alerts.filter((a) => a.status === 'triggered'), [alerts]);

  if (!walletSession.connected) {
    return (
      <View style={styles.emptyContainer}>
        <BellIcon size={48} color={Colors.textMuted} />
        <Text style={styles.emptyTitle}>Connect Wallet</Text>
        <Text style={styles.emptySubtext}>
          Connect your Solana wallet to set alerts on 51M+ tokens
        </Text>
      </View>
    );
  }

  return (
    <View style={styles.root}>
      <ScrollView
        style={styles.root}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={Colors.emerald}
            colors={[Colors.emerald]}
          />
        }
      >
        {/* Header with create button */}
        <View style={styles.headerRow}>
          <View>
            <Text style={styles.sectionTitle}>Alerts</Text>
            <Text style={styles.sectionSub}>
              {alerts.length} alert{alerts.length !== 1 ? 's' : ''} · 51M+ tokens
            </Text>
          </View>
          <Pressable
            onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
              setCreateOpen(true);
            }}
            style={({ pressed }) => [styles.createBtn, pressed && { opacity: 0.8 }]}
          >
            <Text style={styles.createBtnText}>+ New Alert</Text>
          </Pressable>
        </View>

        {/* Triggered alerts */}
        {triggeredAlerts.length > 0 && (
          <View style={styles.section}>
            <Text style={styles.groupLabel}>Triggered</Text>
            {triggeredAlerts.map((alert) => (
              <AlertCard
                key={alert.id}
                alert={alert}
                onDelete={() => handleDeleteAlert(alert.id)}
                onDismiss={() => handleDismissAlert(alert)}
              />
            ))}
          </View>
        )}

        {/* Active alerts */}
        {activeAlerts.length > 0 && (
          <View style={styles.section}>
            <Text style={styles.groupLabel}>Active</Text>
            {activeAlerts.map((alert) => (
              <AlertCard
                key={alert.id}
                alert={alert}
                onDelete={() => handleDeleteAlert(alert.id)}
              />
            ))}
          </View>
        )}

        {/* Empty state */}
        {alerts.length === 0 && !loading && (
          <View style={styles.emptyCard}>
            <BellIcon size={40} color={Colors.textMuted} />
            <Text style={styles.emptyCardTitle}>No alerts yet</Text>
            <Text style={styles.emptyCardSub}>
              Tap "+ New Alert" to watch any token's price
            </Text>
          </View>
        )}

        {loading && alerts.length === 0 && (
          <View style={styles.loadingWrap}>
            <ActivityIndicator size="large" color={Colors.emerald} />
          </View>
        )}

        <View style={{ marginTop: 16 }}>
          <CoinGeckoAttribution variant="banner" isOnChainData />
        </View>
      </ScrollView>

      {/* Create Alert Modal */}
      <Modal
        visible={createOpen}
        animationType="slide"
        onRequestClose={() => setCreateOpen(false)}
      >
        <View style={styles.modalRoot}>
          <View style={styles.modalHeader}>
            <Text style={styles.modalTitle}>New Price Alert</Text>
            <Pressable
              onPress={() => setCreateOpen(false)}
              hitSlop={10}
              style={({ pressed }) => pressed && { opacity: 0.6 }}
            >
              <CloseIcon size={22} color={Colors.textPrimary} />
            </Pressable>
          </View>

          <ScrollView style={styles.modalBody} keyboardShouldPersistTaps="handled">
            {/* Token search */}
            <Text style={styles.fieldLabel}>Token</Text>
            {selectedToken ? (
              <Pressable
                onPress={() => setSelectedToken(null)}
                style={({ pressed }) => [styles.selectedTokenRow, pressed && { opacity: 0.8 }]}
              >
                {selectedToken.thumb ? (
                  <Image source={{ uri: selectedToken.thumb }} style={styles.tokenThumb} />
                ) : (
                  <View style={[styles.tokenThumb, { backgroundColor: Colors.bgCardLight }]} />
                )}
                <View style={{ flex: 1 }}>
                  <Text style={styles.tokenName}>{selectedToken.name}</Text>
                  <Text style={styles.tokenSymbol}>{selectedToken.symbol.toUpperCase()}</Text>
                </View>
                <CloseIcon size={16} color={Colors.textMuted} />
              </Pressable>
            ) : (
              <View style={styles.searchWrap}>
                <SearchIcon size={18} color={Colors.textMuted} />
                <TextInput
                  style={styles.searchInput}
                  placeholder="Search 51M+ tokens..."
                  placeholderTextColor={Colors.textMuted}
                  value={searchQuery}
                  onChangeText={handleSearch}
                  autoCapitalize="none"
                  autoCorrect={false}
                />
                {searching && <ActivityIndicator size="small" color={Colors.emerald} />}
              </View>
            )}

            {/* Search results */}
            {searchResults.length > 0 && !selectedToken && (
              <View style={styles.searchResults}>
                {searchResults.map((token) => (
                  <Pressable
                    key={token.id}
                    onPress={() => handleSelectToken(token)}
                    style={({ pressed }) => [
                      styles.searchResultRow,
                      pressed && { backgroundColor: Colors.bgCardLight },
                    ]}
                  >
                    {token.thumb ? (
                      <Image source={{ uri: token.thumb }} style={styles.tokenThumb} />
                    ) : (
                      <View style={[styles.tokenThumb, { backgroundColor: Colors.bgCardLight }]} />
                    )}
                    <View style={{ flex: 1 }}>
                      <Text style={styles.tokenName} numberOfLines={1}>
                        {token.name}
                      </Text>
                      <Text style={styles.tokenSymbol}>
                        {token.symbol.toUpperCase()}
                        {token.market_cap_rank
                          ? ` · #${token.market_cap_rank}`
                          : token.isOnchain
                          ? ' · Solana DEX'
                          : ''}
                      </Text>
                    </View>
                    <ChevronRightIcon size={14} color={Colors.textMuted} />
                  </Pressable>
                ))}
              </View>
            )}

            {/* Alert type selector */}
            <Text style={[styles.fieldLabel, { marginTop: 20 }]}>Condition</Text>
            <View style={styles.typeGrid}>
              {ALERT_TYPE_OPTIONS.map((opt) => {
                const active = alertType === opt.value;
                return (
                  <Pressable
                    key={opt.value}
                    onPress={() => {
                      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                      setAlertType(opt.value);
                    }}
                    style={[
                      styles.typePill,
                      active && styles.typePillActive,
                    ]}
                  >
                    {opt.icon === 'up' ? (
                      <TrendingUpIcon
                        size={14}
                        color={active ? Colors.white : Colors.textSecondary}
                      />
                    ) : (
                      <TrendingDownIcon
                        size={14}
                        color={active ? Colors.white : Colors.textSecondary}
                      />
                    )}
                    <Text
                      style={[
                        styles.typePillText,
                        active && styles.typePillTextActive,
                      ]}
                    >
                      {opt.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            {(() => {
              const sel = ALERT_TYPE_OPTIONS.find((o) => o.value === alertType);
              return sel ? <Text style={styles.conditionHint}>{sel.hint}</Text> : null;
            })()}

            {/* Threshold input */}
            <Text style={[styles.fieldLabel, { marginTop: 20 }]}>
              Threshold ({ALERT_TYPE_OPTIONS.find((o) => o.value === alertType)?.unit ?? 'USD'})
            </Text>
            <View style={styles.thresholdWrap}>
              <Text style={styles.dollarSign}>
                {alertType.includes('pct') || alertType === 'top_holder_above' ? '%' : '$'}
              </Text>
              <TextInput
                style={styles.thresholdInput}
                placeholder={
                  alertType === 'top_holder_above'
                    ? '60'
                    : alertType.includes('pct')
                    ? '5.0'
                    : '0.00'
                }
                placeholderTextColor={Colors.textMuted}
                value={thresholdInput}
                onChangeText={setThresholdInput}
                keyboardType="decimal-pad"
              />
            </View>

            {/* Create button */}
            <Pressable
              onPress={handleCreateAlert}
              disabled={!selectedToken || !thresholdInput || creating}
              style={({ pressed }) => [
                styles.confirmBtn,
                (!selectedToken || !thresholdInput) && styles.confirmBtnDisabled,
                pressed && { opacity: 0.85 },
              ]}
            >
              {creating ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <Text style={styles.confirmBtnText}>Create Alert</Text>
              )}
            </Pressable>
          </ScrollView>
        </View>
      </Modal>
    </View>
  );
}

function AlertCard({
  alert,
  onDelete,
  onDismiss,
}: {
  alert: PriceAlert;
  onDelete: () => void;
  onDismiss?: () => void;
}) {
  const isTriggered = alert.status === 'triggered';
  const isUp = alert.alertType.includes('above') || alert.alertType === 'pct_change_up';
  const conditionText = (() => {
    switch (alert.alertType) {
      case 'price_above': return `Price > $${alert.threshold.toLocaleString()}`;
      case 'price_below': return `Price < $${alert.threshold.toLocaleString()}`;
      case 'pct_change_up': return `24h change > +${alert.threshold}%`;
      case 'pct_change_down': return `24h change < -${alert.threshold}%`;
      case 'volume_above': return `24h vol > $${alert.threshold.toLocaleString()}`;
      case 'mcap_above': return `MCap > $${alert.threshold.toLocaleString()}`;
      case 'mcap_below': return `MCap < $${alert.threshold.toLocaleString()}`;
      case 'liquidity_below': return `DEX Liq < $${alert.threshold.toLocaleString()}`;
      case 'top_holder_above': return `Top 10 Holders > ${alert.threshold}%`;
      default: return `${alert.alertType} ${alert.threshold}`;
    }
  })();
  const currentText = (() => {
    if (alert.currentValue == null) return null;
    if (alert.alertType.includes('pct') || alert.alertType === 'top_holder_above') {
      return `Now: ${alert.currentValue.toFixed(1)}%`;
    }
    return `Now: $${alert.currentValue.toLocaleString()}`;
  })();

  return (
    <View style={[styles.alertCard, isTriggered && styles.alertCardTriggered]}>
      <View style={styles.alertCardLeft}>
        <View
          style={[
            styles.alertIconWrap,
            { backgroundColor: isUp ? Colors.greenBg : Colors.redBg },
          ]}
        >
          {isUp ? (
            <TrendingUpIcon size={16} color={Colors.green} />
          ) : (
            <TrendingDownIcon size={16} color={Colors.red} />
          )}
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.alertTokenSymbol}>{alert.tokenSymbol}</Text>
          <Text style={styles.alertCondition}>{conditionText}</Text>
          {currentText ? <Text style={styles.alertCurrent}>{currentText}</Text> : null}
        </View>
      </View>

      <View style={styles.alertActions}>
        {isTriggered && onDismiss && (
          <Pressable
            onPress={onDismiss}
            style={({ pressed }) => [styles.dismissBtn, pressed && { opacity: 0.7 }]}
          >
            <Text style={styles.dismissBtnText}>Dismiss</Text>
          </Pressable>
        )}
        <Pressable
          onPress={onDelete}
          hitSlop={8}
          style={({ pressed }) => pressed && { opacity: 0.6 }}
        >
          <TrashIcon size={18} color={Colors.red} />
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: Colors.bg,
  },
  content: {
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 100,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  sectionTitle: {
    fontFamily: Fonts.bold,
    fontSize: 22,
    color: Colors.textPrimary,
    letterSpacing: -0.3,
  },
  sectionSub: {
    fontFamily: Fonts.regular,
    fontSize: 13,
    color: Colors.textMuted,
    marginTop: 2,
  },
  createBtn: {
    backgroundColor: Colors.emerald,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 12,
  },
  createBtnText: {
    fontFamily: Fonts.semiBold,
    fontSize: 14,
    color: '#FFFFFF',
  },
  section: {
    marginBottom: 20,
  },
  groupLabel: {
    fontFamily: Fonts.semiBold,
    fontSize: 14,
    color: Colors.textMuted,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    marginBottom: 10,
  },

  // Alert card
  alertCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: Colors.bgCard,
    borderRadius: 14,
    padding: 14,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  alertCardTriggered: {
    borderColor: Colors.emerald,
    borderWidth: 1.5,
    backgroundColor: Colors.greenBg,
  },
  alertCardLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    gap: 12,
  },
  alertIconWrap: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  alertTokenSymbol: {
    fontFamily: Fonts.bold,
    fontSize: 16,
    color: Colors.textPrimary,
  },
  alertCondition: {
    fontFamily: Fonts.medium,
    fontSize: 13,
    color: Colors.textSecondary,
    marginTop: 1,
  },
  alertCurrent: {
    fontFamily: Fonts.mono,
    fontSize: 12,
    color: Colors.emerald,
    marginTop: 2,
  },
  alertActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  dismissBtn: {
    backgroundColor: Colors.emerald,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
  },
  dismissBtnText: {
    fontFamily: Fonts.semiBold,
    fontSize: 12,
    color: '#FFFFFF',
  },

  // Empty states
  emptyContainer: {
    flex: 1,
    backgroundColor: Colors.bg,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 40,
    gap: 12,
  },
  emptyTitle: {
    fontFamily: Fonts.bold,
    fontSize: 20,
    color: Colors.textPrimary,
    textAlign: 'center',
  },
  emptySubtext: {
    fontFamily: Fonts.regular,
    fontSize: 14,
    color: Colors.textMuted,
    textAlign: 'center',
    lineHeight: 20,
  },
  emptyCard: {
    backgroundColor: Colors.bgCard,
    borderRadius: 16,
    padding: 32,
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    borderColor: Colors.border,
    marginTop: 20,
  },
  emptyCardTitle: {
    fontFamily: Fonts.semiBold,
    fontSize: 16,
    color: Colors.textPrimary,
  },
  emptyCardSub: {
    fontFamily: Fonts.regular,
    fontSize: 13,
    color: Colors.textMuted,
    textAlign: 'center',
  },
  loadingWrap: {
    paddingVertical: 40,
    alignItems: 'center',
  },

  // Modal
  modalRoot: {
    flex: 1,
    backgroundColor: Colors.bg,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingTop: 54,
    paddingBottom: 16,
    backgroundColor: Colors.bgCard,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
  },
  modalTitle: {
    fontFamily: Fonts.bold,
    fontSize: 20,
    color: Colors.textPrimary,
  },
  modalBody: {
    flex: 1,
    paddingHorizontal: 16,
    paddingTop: 20,
  },
  fieldLabel: {
    fontFamily: Fonts.semiBold,
    fontSize: 13,
    color: Colors.textSecondary,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginBottom: 8,
  },

  // Search
  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.bgInput,
    borderRadius: 12,
    paddingHorizontal: 12,
    gap: 8,
  },
  searchInput: {
    flex: 1,
    fontFamily: Fonts.regular,
    fontSize: 15,
    color: Colors.textPrimary,
    paddingVertical: 14,
  },
  searchResults: {
    backgroundColor: Colors.bgCard,
    borderRadius: 12,
    marginTop: 8,
    borderWidth: 1,
    borderColor: Colors.border,
    overflow: 'hidden',
  },
  searchResultRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 12,
    gap: 10,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
  },
  tokenThumb: {
    width: 32,
    height: 32,
    borderRadius: 16,
  },
  tokenName: {
    fontFamily: Fonts.semiBold,
    fontSize: 15,
    color: Colors.textPrimary,
  },
  tokenSymbol: {
    fontFamily: Fonts.regular,
    fontSize: 12,
    color: Colors.textMuted,
    marginTop: 1,
  },

  // Selected token
  selectedTokenRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.bgCard,
    borderRadius: 12,
    padding: 12,
    gap: 10,
    borderWidth: 1,
    borderColor: Colors.emerald,
  },

  // Alert type
  typeGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  typePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: Colors.bgCard,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  typePillActive: {
    backgroundColor: Colors.emerald,
    borderColor: Colors.emerald,
  },
  typePillText: {
    fontFamily: Fonts.semiBold,
    fontSize: 12,
    color: Colors.textSecondary,
  },
  typePillTextActive: {
    color: '#FFFFFF',
  },
  conditionHint: {
    fontFamily: Fonts.regular,
    fontSize: 12,
    color: Colors.textMuted,
    marginTop: 6,
    lineHeight: 16,
  },

  // Threshold
  thresholdWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.bgInput,
    borderRadius: 12,
    paddingHorizontal: 14,
  },
  dollarSign: {
    fontFamily: Fonts.bold,
    fontSize: 20,
    color: Colors.textMuted,
    marginRight: 4,
  },
  thresholdInput: {
    flex: 1,
    fontFamily: Fonts.bold,
    fontSize: 24,
    color: Colors.textPrimary,
    paddingVertical: 14,
  },

  // Confirm
  confirmBtn: {
    backgroundColor: Colors.emerald,
    borderRadius: 14,
    paddingVertical: 16,
    alignItems: 'center',
    marginTop: 28,
    marginBottom: 40,
  },
  confirmBtnDisabled: {
    opacity: 0.4,
  },
  confirmBtnText: {
    fontFamily: Fonts.bold,
    fontSize: 16,
    color: '#FFFFFF',
  },
});
