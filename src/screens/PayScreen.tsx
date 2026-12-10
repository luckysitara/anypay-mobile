import React from 'react';
import {
  View,
  Text,
  ScrollView,
  StyleSheet,
  Pressable,
  Linking,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import { Colors } from '../theme/colors';
import { Fonts } from '../theme/typography';
import { Spacing, Radii } from '../theme/spacing';
import { ChalkCard } from '../components/ChalkCard';
import { CoinGeckoAttribution } from '../components/CoinGeckoAttribution';
import { GaslessBadge } from '../components/GaslessBadge';
import { TokenBadge } from '../components/TokenBadge';
import { SafetyPill } from '../components/SafetyPill';
import { useAppStore } from '../store/useAppStore';
import { formatCompactUsd, formatTokenQty } from '../types';

export function PayScreen() {
  const tokens = useAppStore((s) => s.customerTokens);
  const readyCount = tokens.filter((t) => t.safetyStatus !== 'blocked').length;

  return (
    <ScrollView
      style={styles.root}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
    >
      <View style={styles.header}>
        <Text style={styles.title}>Pay with Any Token</Text>
        <Text style={styles.subtitle}>
          Scan a merchant QR or tap phones via NFC. Zero SOL gas needed.
        </Text>
      </View>

      {/* Hero Card */}
      <View style={styles.heroCard}>
        <View style={styles.heroImage}>
          <View style={styles.heroGradient}>
            <Text style={styles.heroIcon}>{'📱'}</Text>
            <Text style={styles.heroText}>Tap to Pay</Text>
            <Text style={styles.heroSubtext}>Contactless NFC + QR</Text>
          </View>
          <View style={styles.nfcPill}>
            <Text style={styles.nfcIcon}>{'📡'}</Text>
            <Text style={styles.nfcLabel}>NFC Tap Ready</Text>
          </View>
        </View>

        <View style={styles.heroActions}>
          <Pressable
            style={styles.primaryButton}
            onPress={() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium)}
          >
            <Text style={styles.primaryButtonIcon}>{'🔍'}</Text>
            <Text style={styles.primaryButtonText}>Scan Merchant QR</Text>
          </Pressable>

          <View style={styles.secondaryRow}>
            <Pressable
              style={styles.secondaryButton}
              onPress={() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)}
            >
              <Text style={styles.secondaryButtonIcon}>{'📋'}</Text>
              <Text style={styles.secondaryButtonText}>Paste Link</Text>
            </Pressable>

            <Pressable
              style={[styles.secondaryButton, styles.sampleButton]}
              onPress={() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)}
            >
              <Text style={styles.secondaryButtonIcon}>{'☕'}</Text>
              <Text style={[styles.secondaryButtonText, styles.sampleButtonText]}>
                Sample Bill
              </Text>
            </Pressable>
          </View>
        </View>
      </View>

      {/* Token Safety Card */}
      <ChalkCard>
        <View style={styles.safetyHeader}>
          <View style={styles.safetyTitleRow}>
            <Text style={styles.shieldIcon}>{'🛡️'}</Text>
            <Text style={styles.safetyTitle}>Wallet Token Safety</Text>
          </View>
          <Text style={styles.safetyCount}>
            {readyCount}/{tokens.length} ready
          </Text>
        </View>

        <Text style={styles.safetyDesc}>
          Verified against {'>'}$25K pool liquidity, {'<'}3% price deviation, and
          mint/freeze authority checks before every swap.
        </Text>

        <View style={styles.attrRow}>
          <CoinGeckoAttribution isOnChainData />
        </View>

        {tokens.map((token, idx) => (
          <React.Fragment key={token.mintAddress}>
            {idx > 0 && <View style={styles.tokenDivider} />}
            <View style={styles.tokenRow}>
              <View style={styles.tokenLeft}>
                <TokenBadge symbol={token.symbol} />
                <View style={styles.tokenInfo}>
                  <View style={styles.tokenNameRow}>
                    <Text style={styles.tokenSymbol}>{token.symbol}</Text>
                    {token.isSeekerGenesisToken && (
                      <Text style={styles.verifiedBadge}>{'✅'}</Text>
                    )}
                    <SafetyPill status={token.safetyStatus} />
                  </View>
                  <Text style={styles.tokenMeta}>
                    Liq {formatCompactUsd(token.poolLiquidityUsd)} {'·'} Dev{' '}
                    {token.priceDeviationPct.toFixed(2)}%
                  </Text>
                </View>
              </View>
              <View style={styles.tokenRight}>
                <Text style={styles.tokenUsd}>
                  ${token.usdBalance.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </Text>
                <Text style={styles.tokenBal}>
                  {formatTokenQty(token.balance)} {token.symbol}
                </Text>
              </View>
            </View>
          </React.Fragment>
        ))}
      </ChalkCard>

      <View style={styles.spacer} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: Colors.paperCanvas,
  },
  content: {
    padding: Spacing.xl,
    gap: Spacing.lg,
  },
  header: {
    gap: 4,
  },
  title: {
    fontFamily: Fonts.bold,
    fontSize: 26,
    color: Colors.espressoInk,
  },
  subtitle: {
    fontFamily: Fonts.regular,
    fontSize: 13,
    color: Colors.graphiteSecondary,
  },
  heroCard: {
    backgroundColor: Colors.chalkSurface,
    borderRadius: Radii.xl,
    borderWidth: 1,
    borderColor: Colors.hairlineBorder,
    overflow: 'hidden',
  },
  heroImage: {
    height: 160,
    backgroundColor: Colors.botanicalEmerald,
    justifyContent: 'center',
    alignItems: 'center',
    position: 'relative',
  },
  heroGradient: {
    alignItems: 'center',
    gap: 4,
  },
  heroIcon: {
    fontSize: 40,
  },
  heroText: {
    fontFamily: Fonts.bold,
    fontSize: 22,
    color: '#FFFFFF',
  },
  heroSubtext: {
    fontFamily: Fonts.regular,
    fontSize: 13,
    color: 'rgba(255,255,255,0.8)',
  },
  nfcPill: {
    position: 'absolute',
    top: 12,
    left: 12,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.sageWash,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: Colors.sageBorder,
    paddingHorizontal: 10,
    paddingVertical: 5,
    gap: 5,
  },
  nfcIcon: {
    fontSize: 12,
  },
  nfcLabel: {
    fontFamily: Fonts.semiBold,
    fontSize: 11,
    color: Colors.emeraldOnWash,
  },
  heroActions: {
    padding: Spacing.xl,
    gap: 10,
  },
  primaryButton: {
    backgroundColor: Colors.botanicalEmerald,
    borderRadius: Radii.md,
    height: 52,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  primaryButtonIcon: {
    fontSize: 18,
  },
  primaryButtonText: {
    fontFamily: Fonts.bold,
    fontSize: 15,
    color: '#FFFFFF',
  },
  secondaryRow: {
    flexDirection: 'row',
    gap: 10,
  },
  secondaryButton: {
    flex: 1,
    height: 48,
    borderRadius: Radii.md,
    borderWidth: 1,
    borderColor: Colors.hairlineBorder,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  sampleButton: {
    borderColor: Colors.sageBorder,
    backgroundColor: Colors.sageWash + '8C',
  },
  secondaryButtonIcon: {
    fontSize: 14,
  },
  secondaryButtonText: {
    fontFamily: Fonts.medium,
    fontSize: 13,
    color: Colors.espressoInk,
  },
  sampleButtonText: {
    color: Colors.emeraldOnWash,
  },
  safetyHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  safetyTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  shieldIcon: {
    fontSize: 18,
  },
  safetyTitle: {
    fontFamily: Fonts.semiBold,
    fontSize: 16,
    color: Colors.espressoInk,
  },
  safetyCount: {
    fontFamily: Fonts.semiBold,
    fontSize: 12,
    color: Colors.botanicalEmerald,
  },
  safetyDesc: {
    fontFamily: Fonts.regular,
    fontSize: 12,
    color: Colors.graphiteSecondary,
    marginTop: 4,
  },
  attrRow: {
    marginTop: 10,
    marginBottom: 12,
  },
  tokenDivider: {
    height: 1,
    backgroundColor: Colors.hairlineBorder,
    marginVertical: 8,
  },
  tokenRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  tokenLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  tokenInfo: {
    flex: 1,
    gap: 2,
  },
  tokenNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  tokenSymbol: {
    fontFamily: Fonts.bold,
    fontSize: 14,
    color: Colors.espressoInk,
  },
  verifiedBadge: {
    fontSize: 12,
  },
  tokenMeta: {
    fontFamily: Fonts.regular,
    fontSize: 11,
    color: Colors.graphiteSecondary,
  },
  tokenRight: {
    alignItems: 'flex-end',
  },
  tokenUsd: {
    fontFamily: Fonts.monoBold,
    fontSize: 14,
    color: Colors.espressoInk,
  },
  tokenBal: {
    fontFamily: Fonts.regular,
    fontSize: 11,
    color: Colors.graphiteSecondary,
  },
  spacer: {
    height: 24,
  },
});
