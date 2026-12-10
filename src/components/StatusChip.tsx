import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { Colors } from '../theme/colors';
import { Fonts } from '../theme/typography';
import type { PaymentStatus } from '../types';

interface Props {
  status: PaymentStatus;
}

const statusConfig: Record<PaymentStatus, { bg: string; text: string; label: string }> = {
  paid: { bg: Colors.sageWash, text: Colors.emeraldOnWash, label: 'Paid' },
  confirming: { bg: Colors.amberWash, text: Colors.amberOnWash, label: 'Confirming' },
  pending: { bg: Colors.amberWash, text: Colors.amberOnWash, label: 'Pending' },
  expired: { bg: Colors.crimsonWash, text: Colors.crimsonOnWash, label: 'Expired' },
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
