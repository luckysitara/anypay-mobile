import React, { useState, useMemo } from 'react';
import {
  View,
  Text,
  FlatList,
  ScrollView,
  StyleSheet,
  Pressable,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Colors, Gradients, Shadows } from '../theme/colors';
import { Fonts } from '../theme/typography';
import { StatusChip } from '../components/StatusChip';
import { useAppStore } from '../store/useAppStore';
import type { Payment } from '../types';

type ActivityFilter = 'all' | 'paid' | 'pending' | 'expired';

function timeAgo(millis: number): string {
  const diff = Date.now() - millis;
  const mins = Math.floor(diff / 60_000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}

export function ActivityScreen() {
  const payments = useAppStore((s) => s.payments);
  const [filter, setFilter] = useState<ActivityFilter>('all');

  const settledPayments = useMemo(() => payments.filter((p) => p.status === 'paid'), [payments]);
  const totalUsdc = useMemo(() => settledPayments.reduce((s, p) => s + p.totalUsdcAmount, 0), [settledPayments]);

  const filtered = useMemo(() => {
    if (filter === 'all') return payments;
    if (filter === 'paid') return payments.filter((p) => p.status === 'paid');
    if (filter === 'pending') return payments.filter((p) => p.status === 'pending' || p.status === 'confirming');
    return payments.filter((p) => p.status === 'expired');
  }, [payments, filter]);

  const header = () => (
    <View style={styles.headerWrap}>
      <View style={styles.volumeOuter}>
        <LinearGradient colors={[...Gradients.balanceCard]} style={styles.volumeCard}>
          <Text style={styles.volLabel}>Total Settled</Text>
          <Text style={styles.volAmount}>${totalUsdc.toFixed(2)}</Text>
          <Text style={styles.volMeta}>{settledPayments.length} payment{settledPayments.length !== 1 ? 's' : ''}</Text>
        </LinearGradient>
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterRow}>
        {(['all', 'paid', 'pending', 'expired'] as const).map((f) => {
          const on = filter === f;
          const label = f === 'all' ? 'All' : f === 'paid' ? 'Paid' : f === 'pending' ? 'Pending' : 'Expired';
          return (
            <Pressable key={f} onPress={() => setFilter(f)} style={[styles.filterChip, on && styles.filterOn]}>
              <Text style={[styles.filterText, on && styles.filterTextOn]}>{label}</Text>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );

  const renderPayment = ({ item: p }: { item: Payment }) => (
    <View style={styles.paymentCard}>
      <View style={styles.payRow}>
        <View style={styles.payLeft}>
          <Text style={styles.payNote} numberOfLines={1}>{p.note || p.merchantName}</Text>
          <Text style={styles.payTime}>
            {timeAgo(p.createdAtMillis)} · {p.fiatCurrency.symbol}{p.fiatAmount.toLocaleString()}
          </Text>
        </View>
        <View style={styles.payRight}>
          <Text style={[styles.payUsdc, p.status === 'paid' && styles.payUsdcGreen]}>
            +${p.totalUsdcAmount.toFixed(2)}
          </Text>
          <StatusChip status={p.status} />
        </View>
      </View>
      {p.paidLegs.length > 0 && (
        <View style={styles.legs}>
          {p.paidLegs.map((l, i) => (
            <View key={i} style={styles.legPill}>
              <Text style={styles.legText}>{l.symbol}</Text>
            </View>
          ))}
        </View>
      )}
    </View>
  );

  const empty = () => (
    <View style={styles.empty}>
      <Text style={styles.emptyTitle}>No payments yet</Text>
      <Text style={styles.emptySub}>Create a charge to get started.</Text>
    </View>
  );

  return (
    <FlatList
      style={styles.root}
      contentContainerStyle={styles.content}
      data={filtered}
      keyExtractor={(p) => p.id}
      renderItem={renderPayment}
      ListHeaderComponent={header}
      ListEmptyComponent={empty}
      ListFooterComponent={() => <View style={{ height: 40 }} />}
      showsVerticalScrollIndicator={false}
      ItemSeparatorComponent={() => <View style={{ height: 8 }} />}
    />
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: Colors.bg },
  content: { paddingHorizontal: 20, paddingTop: 12 },
  headerWrap: { gap: 16, marginBottom: 16 },

  volumeOuter: { borderRadius: 24, overflow: 'hidden', ...Shadows.medium },
  volumeCard: { borderRadius: 24, padding: 24 },
  volLabel: { fontFamily: Fonts.medium, fontSize: 14, color: Colors.textSecondary },
  volAmount: { fontFamily: Fonts.extraBold, fontSize: 36, color: Colors.green, marginTop: 4 },
  volMeta: { fontFamily: Fonts.regular, fontSize: 13, color: Colors.textMuted, marginTop: 4 },

  filterRow: { gap: 8 },
  filterChip: {
    paddingHorizontal: 16, paddingVertical: 9, borderRadius: 20,
    backgroundColor: Colors.bgCard, borderWidth: 1, borderColor: Colors.border,
  },
  filterOn: { backgroundColor: Colors.accent, borderColor: Colors.accent },
  filterText: { fontFamily: Fonts.semiBold, fontSize: 13, color: Colors.textSecondary },
  filterTextOn: { color: '#FFFFFF' },

  paymentCard: {
    backgroundColor: Colors.bgCard, borderRadius: 18, padding: 16,
    borderWidth: 1, borderColor: Colors.border,
  },
  payRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  payLeft: { flex: 1, gap: 3 },
  payNote: { fontFamily: Fonts.semiBold, fontSize: 16, color: Colors.textPrimary },
  payTime: { fontFamily: Fonts.regular, fontSize: 13, color: Colors.textMuted },
  payRight: { alignItems: 'flex-end', gap: 4 },
  payUsdc: { fontFamily: Fonts.bold, fontSize: 17, color: Colors.textPrimary },
  payUsdcGreen: { color: Colors.green },
  legs: { flexDirection: 'row', gap: 6, marginTop: 12 },
  legPill: { backgroundColor: Colors.bgCardLight, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  legText: { fontFamily: Fonts.semiBold, fontSize: 12, color: Colors.textSecondary },

  empty: { alignItems: 'center', paddingVertical: 48, gap: 8 },
  emptyTitle: { fontFamily: Fonts.semiBold, fontSize: 18, color: Colors.textPrimary },
  emptySub: { fontFamily: Fonts.regular, fontSize: 14, color: Colors.textSecondary },
});
