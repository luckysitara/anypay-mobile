import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { Colors } from '../theme/colors';
import { Fonts } from '../theme/typography';
import type { PaymentStatus } from '../types';

interface Props {
  status: PaymentStatus;
}

const statusConfig: Record<PaymentStatus, { bg: string; text: string; label: string }> = {
  paid: { bg: Colors.greenBg, text: Colors.green, label: 'Confirmed' },
  confirming: { bg: Colors.amberBg, text: Colors.amber, label: 'Confirming' },
  pending: { bg: Colors.amberBg, text: Colors.amber, label: 'Pending' },
  expired: { bg: Colors.redBg, text: Colors.red, label: 'Expired' },
};

export function StatusChip({ status }: Props) {
  const config = statusConfig[status];
  return (
    <View style={[styles.chip, { backgroundColor: config.bg }]}>
      <Text style={[styles.label, { color: config.text }]}>{config.label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  chip: {
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 3,
  },
  label: {
    fontFamily: Fonts.semiBold,
    fontSize: 11,
  },
});
