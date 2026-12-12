import React, { useState, useMemo, useCallback } from 'react';
import {
  View,
  Text,
  FlatList,
  ScrollView,
  StyleSheet,
  Pressable,
  RefreshControl,
  Linking,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import * as Haptics from 'expo-haptics';
import { useNavigation } from '@react-navigation/native';
import type { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import type { RootTabParamList } from '../../App';
import { Colors, Gradients, Shadows } from '../theme/colors';
import { Fonts } from '../theme/typography';
import { StatusChip } from '../components/StatusChip';
import { ReceiptModal } from '../components/ReceiptModal';
import { ExternalLinkIcon } from '../components/Icons';
import { useAppStore } from '../store/useAppStore';
import { Payment, formatTokenQty, getExplorerTxUrl } from '../types';
import { checkReferenceOnChain, OnChainSignatureSummary } from '../services/solana';
import { shortenAddress } from '../services/wallet';

type ActivityFilter = 'all' | 'received' | 'sent' | 'pending' | 'onchain';

function timeAgo(millis: number): string {
  const diff = Math.max(0, Date.now() - millis);
  const mins = Math.floor(diff / 60_000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}

export function ActivityScreen() {
  const navigation = useNavigation<BottomTabNavigationProp<RootTabParamList>>();
  const payments = useAppStore((s) => s.payments);
  const onChainSignatures = useAppStore((s) => s.onChainSignatures);
  const settings = useAppStore((s) => s.settings);
  const walletSession = useAppStore((s) => s.walletSession);
  const updatePayment = useAppStore((s) => s.updatePayment);
  const refreshOnChainActivity = useAppStore((s) => s.refreshOnChainActivity);

  const [filter, setFilter] = useState<ActivityFilter>('all');
  const [refreshing, setRefreshing] = useState(false);
  const [selectedReceipt, setSelectedReceipt] = useState<Payment | null>(null);

  const settledReceived = useMemo(
    () => payments.filter((p) => p.direction === 'received' && p.status === 'paid'),
    [payments]
  );
  const totalSettledUsdc = useMemo(
    () => settledReceived.reduce((s, p) => s + p.totalUsdcAmount, 0),
    [settledReceived]
  );

  const filteredPayments = useMemo(() => {
    if (filter === 'all') return payments;
    if (filter === 'received') return payments.filter((p) => p.direction === 'received');
    if (filter === 'sent') return payments.filter((p) => p.direction === 'sent');
    if (filter === 'pending') {
      return payments.filter((p) => p.status === 'pending' || p.status === 'confirming');
    }
    return [];
  }, [payments, filter]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      const pendingCharges = payments.filter(
        (p) => p.direction === 'received' && (p.status === 'pending' || p.status === 'confirming')
      );
      await Promise.all([
        ...pendingCharges.map(async (p) => {
          if (p.expiresAtMillis && Date.now() > p.expiresAtMillis) {
            updatePayment(p.id, { status: 'expired' });
            return;
          }
          const check = await checkReferenceOnChain(
            p.referenceKey,
            p.cluster,
            settings.customRpcUrl
          );
          if (check.confirmed && check.signature) {
            updatePayment(p.id, { status: 'paid', txSignature: check.signature });
          } else if (check.found && p.status === 'pending') {
            updatePayment(p.id, { status: 'confirming' });
          }
        }),
        refreshOnChainActivity(),
      ]);
    } finally {
      setRefreshing(false);
    }
  }, [payments, settings.customRpcUrl, updatePayment, refreshOnChainActivity]);

  const header = () => (
    <View style={styles.headerWrap}>
      <View style={styles.volumeOuter}>
        <LinearGradient colors={[...Gradients.balanceCard]} style={styles.volumeCard}>
          <Text style={styles.volLabel}>Settled Merchant Volume</Text>
          <Text style={styles.volAmount}>${totalSettledUsdc.toFixed(2)}</Text>
          <Text style={styles.volMeta}>
            {settledReceived.length} confirmed charge{settledReceived.length === 1 ? '' : 's'} ·{' '}
            {payments.length} total record{payments.length === 1 ? '' : 's'}
          </Text>
        </LinearGradient>
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.filterRow}
      >
        {(
          [
            { key: 'all', label: 'All' },
            { key: 'received', label: 'Charges' },
            { key: 'sent', label: 'Sent' },
            { key: 'pending', label: 'Pending' },
            { key: 'onchain', label: 'On-Chain' },
          ] as const
        ).map(({ key, label }) => {
          const on = filter === key;
          return (
            <Pressable
              key={key}
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                setFilter(key);
              }}
              style={({ pressed }) => [
                styles.filterChip,
                on && styles.filterOn,
                pressed && { opacity: 0.78 },
              ]}
            >
              <Text style={[styles.filterText, on && styles.filterTextOn]}>{label}</Text>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );

  const renderPayment = ({ item: p }: { item: Payment }) => {
    const isSent = p.direction === 'sent';
    return (
      <Pressable
        onPress={() => {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
          setSelectedReceipt(p);
        }}
        style={({ pressed }) => [styles.paymentCard, pressed && { opacity: 0.8 }]}
      >
        <View style={styles.payRow}>
          <View style={styles.payLeft}>
            <Text style={styles.payNote} numberOfLines={1}>
              {p.note || (isSent ? `To ${p.merchantName}` : p.merchantName)}
            </Text>
            <Text style={styles.payTime}>
              {timeAgo(p.createdAtMillis)} · {isSent ? 'Sent' : 'Charge'} ·{' '}
              {p.cluster === 'devnet' ? 'Devnet' : 'Mainnet'}
            </Text>
          </View>
          <View style={styles.payRight}>
            <Text
              style={[
                styles.payUsdc,
                !isSent && p.status === 'paid' && styles.payUsdcGreen,
              ]}
            >
              {isSent ? '-' : '+'}
              {formatTokenQty(p.tokenAmount)} {p.tokenSymbol}
            </Text>
            <StatusChip status={p.status} />
          </View>
        </View>
      </Pressable>
    );
  };

  const renderOnChain = ({ item: tx }: { item: OnChainSignatureSummary }) => (
    <Pressable
      onPress={() => Linking.openURL(getExplorerTxUrl(tx.signature, settings.cluster))}
      style={({ pressed }) => [styles.paymentCard, pressed && { opacity: 0.8 }]}
    >
      <View style={styles.payRow}>
        <View style={styles.payLeft}>
          <Text style={styles.monoSig}>{shortenAddress(tx.signature, 8)}</Text>
          <Text style={styles.payTime}>
            {timeAgo(tx.blockTimeMillis)}
            {tx.memo ? ` · ${tx.memo}` : ''}
          </Text>
        </View>
        <View style={styles.onChainRight}>
          <View
            style={[
              styles.txPill,
              { backgroundColor: tx.err ? Colors.redBg : Colors.greenBg },
            ]}
          >
            <Text style={[styles.txPillText, { color: tx.err ? Colors.red : Colors.emerald }]}>
              {tx.err ? 'Failed' : 'Confirmed'}
            </Text>
          </View>
          <ExternalLinkIcon size={15} color={Colors.emerald} />
        </View>
      </View>
    </Pressable>
  );

  const empty = () => {
    if (filter === 'onchain') {
      return (
        <View style={styles.empty}>
          <Text style={styles.emptyTitle}>
            {walletSession.connected ? 'No On-Chain Transactions Found' : 'Wallet Not Connected'}
          </Text>
          <Text style={styles.emptySub}>
            {walletSession.connected
              ? `Pull down to refresh recent Solana ${settings.cluster === 'devnet' ? 'Devnet' : 'Mainnet'} signatures.`
              : 'Connect your wallet on Home to inspect live on-chain transaction history.'}
          </Text>
          {!walletSession.connected ? (
            <Pressable
              onPress={() => navigation.navigate('Home')}
              style={({ pressed }) => [styles.emptyCta, pressed && { opacity: 0.85 }]}
            >
              <Text style={styles.emptyCtaText}>Go to Home</Text>
            </Pressable>
          ) : null}
        </View>
      );
    }

    return (
      <View style={styles.empty}>
        <Text style={styles.emptyTitle}>No activity yet</Text>
        <Text style={styles.emptySub}>
          Create a merchant charge or send a payment to see verified receipts here.
        </Text>
        <Pressable
          onPress={() => navigation.navigate('Charge')}
          style={({ pressed }) => [styles.emptyCta, pressed && { opacity: 0.85 }]}
        >
          <Text style={styles.emptyCtaText}>Create a Charge</Text>
        </Pressable>
      </View>
    );
  };

  return (
    <View style={styles.root}>
      {filter === 'onchain' ? (
        <FlatList
          style={styles.root}
          contentContainerStyle={styles.content}
          data={onChainSignatures}
          keyExtractor={(tx) => tx.signature}
          renderItem={renderOnChain}
          ListHeaderComponent={header}
          ListEmptyComponent={empty}
          ListFooterComponent={() => <View style={{ height: 36 }} />}
          showsVerticalScrollIndicator={false}
          ItemSeparatorComponent={() => <View style={{ height: 8 }} />}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              tintColor={Colors.emerald}
            />
          }
        />
      ) : (
        <FlatList
          style={styles.root}
          contentContainerStyle={styles.content}
          data={filteredPayments}
          keyExtractor={(p) => p.id}
          renderItem={renderPayment}
          ListHeaderComponent={header}
          ListEmptyComponent={empty}
          ListFooterComponent={() => <View style={{ height: 36 }} />}
          showsVerticalScrollIndicator={false}
          ItemSeparatorComponent={() => <View style={{ height: 8 }} />}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              tintColor={Colors.emerald}
            />
          }
        />
      )}

      <ReceiptModal payment={selectedReceipt} onClose={() => setSelectedReceipt(null)} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: Colors.bg },
  content: { paddingHorizontal: 16, paddingTop: 10 },
  headerWrap: { gap: 14, marginBottom: 14 },

  volumeOuter: {
    borderRadius: 22,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: Colors.borderLight,
    ...Shadows.medium,
  },
  volumeCard: { borderRadius: 22, padding: 22 },
  volLabel: { fontFamily: Fonts.medium, fontSize: 13, color: Colors.onDarkSecondary },
  volAmount: { fontFamily: Fonts.extraBold, fontSize: 34, color: Colors.emerald, marginTop: 4 },
  volMeta: { fontFamily: Fonts.regular, fontSize: 13, color: Colors.onDarkMuted, marginTop: 4 },

  filterRow: { gap: 8 },
  filterChip: {
    paddingHorizontal: 15,
    paddingVertical: 8,
    borderRadius: 20,
    backgroundColor: Colors.bgCard,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  filterOn: { backgroundColor: Colors.emerald, borderColor: Colors.emerald },
  filterText: { fontFamily: Fonts.semiBold, fontSize: 13, color: Colors.textSecondary },
  filterTextOn: { color: Colors.textOnAccent, fontFamily: Fonts.bold },

  paymentCard: {
    backgroundColor: Colors.bgCard,
    borderRadius: 18,
    padding: 15,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  payRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12 },
  payLeft: { flex: 1, gap: 3 },
  payNote: { fontFamily: Fonts.semiBold, fontSize: 15, color: Colors.textPrimary },
  monoSig: { fontFamily: Fonts.mono, fontSize: 13, color: Colors.textPrimary },
  payTime: { fontFamily: Fonts.regular, fontSize: 12, color: Colors.textMuted },
  payRight: { alignItems: 'flex-end', gap: 5 },
  payUsdc: { fontFamily: Fonts.bold, fontSize: 15, color: Colors.textPrimary },
  payUsdcGreen: { color: Colors.emerald },
  onChainRight: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  txPill: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3 },
  txPillText: { fontFamily: Fonts.semiBold, fontSize: 11 },

  empty: {
    alignItems: 'center',
    paddingVertical: 40,
    paddingHorizontal: 20,
    gap: 10,
    backgroundColor: Colors.bgCard,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  emptyTitle: { fontFamily: Fonts.bold, fontSize: 17, color: Colors.textPrimary },
  emptySub: {
    fontFamily: Fonts.regular,
    fontSize: 13,
    color: Colors.textSecondary,
    textAlign: 'center',
    lineHeight: 20,
  },
  emptyCta: {
    marginTop: 6,
    backgroundColor: Colors.emerald,
    paddingHorizontal: 20,
    paddingVertical: 11,
    borderRadius: 12,
  },
  emptyCtaText: { fontFamily: Fonts.bold, fontSize: 14, color: Colors.textOnAccent },
});
