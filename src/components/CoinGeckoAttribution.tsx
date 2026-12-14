import React from 'react';
import { View, Text, Image, StyleSheet, Linking, Pressable } from 'react-native';
import { Colors } from '../theme/colors';
import { Fonts } from '../theme/typography';

const COINGECKO_LOGO_URI =
  'https://static.coingecko.com/s/coingecko-logo-8903d34ce19ca4be1c81f0db30e924571dedbb9b220d9f219c2d2c03468dd523.png';
const COINGECKO_URL = 'https://www.coingecko.com';
const COINGECKO_API_URL = 'https://www.coingecko.com/en/api';

interface Props {
  isOnChainData?: boolean;
  sourceStatus?: string;
  variant?: 'inline' | 'badge' | 'banner';
}

export function CoinGeckoAttribution({
  isOnChainData = false,
  sourceStatus,
  variant = 'inline',
}: Props) {
  const url = isOnChainData ? COINGECKO_URL : COINGECKO_API_URL;

  if (variant === 'banner') {
    return (
      <Pressable
        onPress={() => Linking.openURL(url)}
        style={({ pressed }) => [styles.banner, pressed && { opacity: 0.8 }]}
      >
        <Image source={{ uri: COINGECKO_LOGO_URI }} style={styles.bannerLogo} resizeMode="contain" />
        <View style={styles.bannerTextWrap}>
          <Text style={styles.bannerTitle}>Powered by CoinGecko API</Text>
          <Text style={styles.bannerSub}>
            {isOnChainData
              ? 'On-chain data provided by CoinGecko'
              : 'Price data provided by CoinGecko'}
          </Text>
        </View>
      </Pressable>
    );
  }

  if (variant === 'badge') {
    return (
      <Pressable
        onPress={() => Linking.openURL(url)}
        style={({ pressed }) => [styles.badge, pressed && { opacity: 0.7 }]}
      >
        <Image source={{ uri: COINGECKO_LOGO_URI }} style={styles.badgeLogo} resizeMode="contain" />
        <Text style={styles.badgeText}>Powered by CoinGecko</Text>
      </Pressable>
    );
  }

  return (
    <Pressable
      onPress={() => Linking.openURL(url)}
      style={({ pressed }) => [styles.inline, pressed && { opacity: 0.6 }]}
    >
      <Image source={{ uri: COINGECKO_LOGO_URI }} style={styles.inlineLogo} resizeMode="contain" />
      <Text style={styles.inlineText}>
        {sourceStatus ? `${sourceStatus}` : 'CoinGecko'}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  inline: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 2,
  },
  inlineLogo: {
    width: 14,
    height: 14,
    borderRadius: 7,
  },
  inlineText: {
    fontFamily: Fonts.medium,
    fontSize: 10,
    color: Colors.textMuted,
  },

  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: Colors.bgCardLight,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  badgeLogo: {
    width: 18,
    height: 18,
    borderRadius: 9,
  },
  badgeText: {
    fontFamily: Fonts.semiBold,
    fontSize: 11,
    color: Colors.textSecondary,
  },

  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#F0FDF4',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(9,190,116,0.18)',
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  bannerLogo: {
    width: 36,
    height: 36,
    borderRadius: 18,
  },
  bannerTextWrap: {
    flex: 1,
    gap: 2,
  },
  bannerTitle: {
    fontFamily: Fonts.bold,
    fontSize: 14,
    color: Colors.textPrimary,
  },
  bannerSub: {
    fontFamily: Fonts.regular,
    fontSize: 12,
    color: Colors.textSecondary,
  },
});
