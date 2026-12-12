import React from 'react';
import { Text, StyleSheet, Linking, Pressable } from 'react-native';
import { Colors } from '../theme/colors';
import { Fonts } from '../theme/typography';

interface Props {
  isOnChainData?: boolean;
  sourceStatus?: string;
}

export function CoinGeckoAttribution({ isOnChainData = false, sourceStatus }: Props) {
  const label = isOnChainData ? 'Solana RPC & CoinGecko' : 'CoinGecko';
  const url = 'https://www.coingecko.com';

  return (
    <Pressable
      onPress={() => Linking.openURL(url)}
      style={({ pressed }) => [styles.container, pressed && { opacity: 0.6 }]}
    >
      <Text style={styles.label}>
        Rates by <Text style={styles.brand}>{label}</Text>
        {sourceStatus ? ` · ${sourceStatus}` : ''}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: {
    alignSelf: 'flex-start',
    paddingVertical: 2,
  },
  label: {
    fontFamily: Fonts.regular,
    fontSize: 11,
    color: Colors.textMuted,
  },
  brand: {
    fontFamily: Fonts.semiBold,
    color: Colors.textSecondary,
  },
});
