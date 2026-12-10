import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { Colors } from '../theme/colors';
import { Fonts } from '../theme/typography';
import type { TokenSafetyStatus } from '../types';

interface Props {
  status: TokenSafetyStatus;
}

const safetyConfig: Record<TokenSafetyStatus, { bg: string; text: string; label: string }> = {
  verified_safe: { bg: Colors.sageWash, text: Colors.emeraldOnWash, label: 'Safe' },
  caution: { bg: Colors.amberWash, text: Colors.amberOnWash, label: 'Caution' },
  blocked: { bg: Colors.crimsonWash, text: Colors.crimsonOnWash, label: 'Blocked' },
};

export function SafetyPill({ status }: Props) {
  const config = safetyConfig[status];
  return (
    <View style={[styles.pill, { backgroundColor: config.bg }]}>
      <Text style={[styles.label, { color: config.text }]}>{config.label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  pill: {
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  label: {
    fontFamily: Fonts.semiBold,
    fontSize: 10,
  },
});
