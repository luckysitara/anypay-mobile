import React from 'react';
import { Text, StyleSheet, Linking, Pressable } from 'react-native';
import { Colors } from '../theme/colors';
import { Fonts } from '../theme/typography';

interface Props {
  isOnChainData?: boolean;
  sourceStatus?: string;
}

export function CoinGeckoAttribution({ isOnChainData = false, sourceStatus }: Props) {
  const label = isOnChainData ? 'GeckoTerminal' : 'CoinGecko';
  const url = isOnChainData
    ? 'https://www.geckoterminal.com/solana'
    : 'https://www.coingecko.com';

  return (
    <Pressable onPress={() => Linking.openURL(url)} style={styles.container}>
      <Text style={styles.label}>
        Data by <Text style={styles.brand}>{label}</Text>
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
    color: Colors.mutedStone,
  },
  brand: {
    fontFamily: Fonts.semiBold,
    color: Colors.graphiteSecondary,
  },
});
