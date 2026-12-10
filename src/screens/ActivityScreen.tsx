import React, { useState, useMemo } from 'react';
import {
  View,
  Text,
  FlatList,
  ScrollView,
  StyleSheet,
  Pressable,
} from 'react-native';
import { Colors } from '../theme/colors';
import { Fonts } from '../theme/typography';
import { Spacing, Radii } from '../theme/spacing';
import { ChalkCard } from '../components/ChalkCard';
import { StatusChip } from '../components/StatusChip';
import { useAppStore } from '../store/useAppStore';
import type { Payment, PaymentStatus } from '../types';

type ActivityFilter = 'all' | 'paid' | 'pending' | 'expired';

const FILTERS: { key: ActivityFilter; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'paid', label: 'Paid' },
  { key: 'pending', label: 'Awaiting' },
  { key: 'expired', label: 'Expired' },
];

function formatTime(millis: number): string {
  const d = new Date(millis);
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const hours = d.getHours();
  const mins = d.getMinutes().toString().padStart(2, '0');
  const ampm = hours >= 12 ? 'PM' : 'AM';
  const h = hours % 12 || 12;
  return `${months[d.getMonth()]} ${d.getDate()} · ${h}:${mins} ${ampm}`;
}

export function ActivityScreen() {
  const payments = useAppStore((s) => s.payments);
  const [filter, setFilter] = useState<ActivityFilter>('all');

  const settledPayments = useMemo(
    () => payments.filter((p) => p.status === 'paid'),
    [payments]
  );
  const totalSettledUsdc = useMemo(
    () => settledPayments.reduce((sum, p) => sum + p.totalUsdcAmount, 0),
    [settledPayments]
  );

  const filtered = useMemo(() => {
    if (filter === 'all') return payments;
    if (filter === 'paid') return payments.filter((p) => p.status === 'paid');
    if (filter === 'pending')
      return payments.filter((p) => p.status === 'pending' || p.status === 'confirming');
    return payments.filter((p) => p.status === 'expired');
  }, [payments, filter]);

  const renderHeader = () => (
    <View style={styles.headerContainer}>
      {/* Volume Summary */}
      <View style={styles.summaryCard}>
        <View style={styles.summaryContent}>
          <View style={styles.summaryLeft}>
            <Text style={styles.summaryLabel}>Settled USDC Volume</Text>
            <Text style={styles.summaryAmount}>
              ${totalSettledUsdc.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} USDC
            </Text>
            <Text style={styles.summaryMeta}>
              {settledPayments.length} confirmed {'·'} Stored in local SQLite
            </Text>
          </View>
          <View style={styles.summaryIcon}>
            <Text style={styles.summaryIconText}>{'🧾'}</Text>
          </View>
        </View>
      </View>

      {/* Filter Chips */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.filterStrip}
      >
        {FILTERS.map((f) => {
          const selected = filter === f.key;
          return (
            <Pressable
              key={f.key}
              onPress={() => setFilter(f.key)}
              style={[styles.filterChip, selected && styles.filterChipSelected]}
            >
              <Text style={[styles.filterLabel, selected && styles.filterLabelSelected]}>
                {f.label}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );

  const renderPayment = ({ item: payment }: { item: Payment }) => (
    <ChalkCard>
      <View style={styles.paymentRow}>
        <View style={styles.paymentLeft}>
          <Text style={styles.paymentTitle} numberOfLines={1}>
            {payment.note || payment.merchantName}
          </Text>
          <Text style={styles.paymentMeta}>
            {formatTime(payment.createdAtMillis)} {'·'}{' '}
            {payment.fiatCurrency.symbol}
            {payment.fiatAmount.toLocaleString('en-US')}
          </Text>
        </View>
        <View style={styles.paymentRight}>
          <Text
            style={[
              styles.paymentUsdc,
              payment.status === 'paid' && styles.paymentUsdcPaid,
            ]}
          >
            +${payment.totalUsdcAmount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </Text>
          <StatusChip status={payment.status} />
        </View>
      </View>

      {payment.paidLegs.length > 0 && (
        <View style={styles.legsRow}>
          {payment.paidLegs.map((leg, idx) => (
            <View key={idx} style={styles.legChip}>
              <Text style={styles.legLabel}>
                {leg.symbol} ({leg.swapMode})
              </Text>
            </View>
          ))}
          {payment.paidLegs.length > 1 && (
            <View style={styles.dustChip}>
              <Text style={styles.dustLabel}>Dust Combined</Text>
            </View>
          )}
        </View>
      )}
    </ChalkCard>
  );

  const renderEmpty = () => (
    <ChalkCard>
      <View style={styles.emptyContent}>
        <Text style={styles.emptyIcon}>{'🧾'}</Text>
        <Text style={styles.emptyTitle}>No receipts in this view yet</Text>
        <Text style={styles.emptySubtitle}>
          Create a merchant charge or complete a customer tap-to-pay checkout to
          see live receipts here.
        </Text>
      </View>
    </ChalkCard>
  );

  return (
    <FlatList
      style={styles.root}
      contentContainerStyle={styles.content}
      data={filtered}
      keyExtractor={(p) => p.id}
      renderItem={renderPayment}
      ListHeaderComponent={renderHeader}
      ListEmptyComponent={renderEmpty}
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
    gap: 12,
  },
  headerContainer: {
    gap: 12,
  },
  summaryCard: {
    backgroundColor: Colors.chalkSurface,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: Colors.hairlineBorder,
    padding: Spacing.xl,
  },
  summaryContent: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  summaryLeft: {
    flex: 1,
    gap: 4,
  },
  summaryLabel: {
    fontFamily: Fonts.medium,
    fontSize: 12,
    color: Colors.graphiteSecondary,
  },
  summaryAmount: {
    fontFamily: Fonts.extraBold,
    fontSize: 28,
    color: Colors.botanicalEmerald,
  },
  summaryMeta: {
    fontFamily: Fonts.regular,
    fontSize: 12,
    color: Colors.graphiteSecondary,
  },
  summaryIcon: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: Colors.sageWash,
    alignItems: 'center',
    justifyContent: 'center',
  },
  summaryIconText: {
    fontSize: 22,
  },
  filterStrip: {
    gap: 8,
    paddingVertical: 2,
  },
  filterChip: {
    height: 36,
    paddingHorizontal: 16,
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
    fontSize: 12,
    color: Colors.espressoInk,
  },
  filterLabelSelected: {
    color: '#FFFFFF',
  },
  paymentRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  paymentLeft: {
    flex: 1,
    gap: 2,
  },
  paymentTitle: {
    fontFamily: Fonts.semiBold,
    fontSize: 15,
    color: Colors.espressoInk,
  },
  paymentMeta: {
    fontFamily: Fonts.regular,
    fontSize: 12,
    color: Colors.graphiteSecondary,
  },
  paymentRight: {
    alignItems: 'flex-end',
    gap: 4,
  },
  paymentUsdc: {
    fontFamily: Fonts.monoBold,
    fontSize: 15,
    color: Colors.espressoInk,
  },
  paymentUsdcPaid: {
    color: Colors.botanicalEmerald,
  },
  legsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 10,
  },
  legChip: {
    backgroundColor: Colors.alabasterWell,
    borderRadius: 999,
    paddingHorizontal: 9,
    paddingVertical: 3,
  },
  legLabel: {
    fontFamily: Fonts.medium,
    fontSize: 11,
    color: Colors.graphiteSecondary,
  },
  dustChip: {
    backgroundColor: Colors.sageWash,
    borderRadius: 999,
    paddingHorizontal: 9,
    paddingVertical: 3,
  },
  dustLabel: {
    fontFamily: Fonts.semiBold,
    fontSize: 11,
    color: Colors.emeraldOnWash,
  },
  emptyContent: {
    alignItems: 'center',
    paddingVertical: 24,
    gap: 8,
  },
  emptyIcon: {
    fontSize: 36,
  },
  emptyTitle: {
    fontFamily: Fonts.semiBold,
    fontSize: 16,
    color: Colors.espressoInk,
  },
  emptySubtitle: {
    fontFamily: Fonts.regular,
    fontSize: 13,
    color: Colors.graphiteSecondary,
    textAlign: 'center',
  },
  spacer: {
    height: 24,
  },
});
