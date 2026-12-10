import React from 'react';
import { View, Text, StyleSheet, Linking, Pressable } from 'react-native';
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
    <Pressable
      onPress={() => Linking.openURL(url)}
      style={styles.container}
    >
      <Text style={styles.geckoEmoji}>{'🦎'}</Text>
      <Text style={styles.label}>
        Powered by{' '}
        <Text style={styles.brandName}>{label}</Text>
      </Text>
      {sourceStatus ? (
        <Text style={styles.status}>{' · '}{sourceStatus}</Text>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.alabasterWell,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
    alignSelf: 'flex-start',
    gap: 5,
  },
  geckoEmoji: {
    fontSize: 13,
  },
  label: {
    fontFamily: Fonts.medium,
    fontSize: 11,
    color: Colors.graphiteSecondary,
  },
  brandName: {
    fontFamily: Fonts.bold,
    color: Colors.espressoInk,
  },
  status: {
    fontFamily: Fonts.regular,
    fontSize: 10,
    color: Colors.mutedStone,
  },
});
