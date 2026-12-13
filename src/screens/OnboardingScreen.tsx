import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Pressable,
  Dimensions,
  ActivityIndicator,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { Colors, Gradients } from '../theme/colors';
import { Fonts } from '../theme/typography';
import { useAppStore } from '../store/useAppStore';
import { AnyPayLogo } from '../components/AnyPayLogo';
import {
  ScanIcon,
  GlobeIcon,
  BellIcon,
  ShieldCheckIcon,
} from '../components/Icons';

const { width } = Dimensions.get('window');

const FEATURES = [
  {
    icon: ScanIcon,
    title: 'Pay with Any Token',
    desc: 'Scan a QR code, pay with SOL, USDC, BONK — any SPL token. Merchants receive exact USDC.',
  },
  {
    icon: GlobeIcon,
    title: 'Global Fiat Pricing',
    desc: 'Merchants price in NGN, USD, GBP, EUR, or PHP. Live rates from CoinGecko keep it accurate.',
  },
  {
    icon: BellIcon,
    title: 'Price Alerts',
    desc: 'Set alerts on 51M+ tokens. Get notified when price crosses your threshold, then one-tap swap.',
  },
  {
    icon: ShieldCheckIcon,
    title: 'Gasless Transfers',
    desc: 'Pay gas fees in USDC — no SOL balance needed. Powered by Kora paymaster on Solana.',
  },
];

export function OnboardingScreen() {
  const insets = useSafeAreaInsets();
  const connectRealWallet = useAppStore((s) => s.connectRealWallet);
  const completeOnboarding = useAppStore((s) => s.completeOnboarding);
  const isConnecting = useAppStore((s) => s.isConnectingWallet);

  const [page, setPage] = useState(0);

  const handleConnect = async () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    await connectRealWallet();
    completeOnboarding();
  };

  const handleSkip = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    completeOnboarding();
  };

  return (
    <View style={[styles.root, { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
      {/* Hero Section */}
      <LinearGradient
        colors={Gradients.emeraldCard}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={styles.hero}
      >
        <AnyPayLogo size={56} />
        <Text style={styles.heroTitle}>AnyPay</Text>
        <Text style={styles.heroSubtitle}>
          Pay with any token.{'\n'}Merchants receive USDC.
        </Text>
      </LinearGradient>

      {/* Feature Cards */}
      <View style={styles.features}>
        {FEATURES.map((f, i) => {
          const Icon = f.icon;
          return (
            <View key={i} style={styles.featureRow}>
              <View style={styles.featureIconBox}>
                <Icon size={20} color={Colors.emerald} />
              </View>
              <View style={styles.featureTextBox}>
                <Text style={styles.featureTitle}>{f.title}</Text>
                <Text style={styles.featureDesc}>{f.desc}</Text>
              </View>
            </View>
          );
        })}
      </View>

      {/* CTA Section */}
      <View style={styles.ctaSection}>
        <Pressable
          onPress={handleConnect}
          disabled={isConnecting}
          style={({ pressed }) => [styles.connectBtn, pressed && { opacity: 0.9 }]}
        >
          <LinearGradient
            colors={Gradients.accent}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 0 }}
            style={styles.connectGradient}
          >
            {isConnecting ? (
              <ActivityIndicator color="#FFFFFF" size="small" />
            ) : (
              <Text style={styles.connectText}>Connect Wallet</Text>
            )}
          </LinearGradient>
        </Pressable>

        <Pressable
          onPress={handleSkip}
          style={({ pressed }) => [styles.skipBtn, pressed && { opacity: 0.7 }]}
        >
          <Text style={styles.skipText}>Explore first</Text>
        </Pressable>

        <Text style={styles.footerNote}>
          Works with Seed Vault, Phantom, and Solflare
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: Colors.bg,
  },
  hero: {
    alignItems: 'center',
    paddingVertical: 40,
    paddingHorizontal: 24,
    borderBottomLeftRadius: 28,
    borderBottomRightRadius: 28,
  },
  heroTitle: {
    fontFamily: Fonts.extraBold,
    fontSize: 32,
    color: '#FFFFFF',
    marginTop: 12,
    letterSpacing: -0.5,
  },
  heroSubtitle: {
    fontFamily: Fonts.medium,
    fontSize: 16,
    color: 'rgba(255,255,255,0.88)',
    textAlign: 'center',
    marginTop: 8,
    lineHeight: 23,
  },
  features: {
    flex: 1,
    paddingHorizontal: 20,
    paddingTop: 24,
    gap: 16,
  },
  featureRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 14,
  },
  featureIconBox: {
    width: 42,
    height: 42,
    borderRadius: 12,
    backgroundColor: Colors.emeraldBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  featureTextBox: {
    flex: 1,
    paddingTop: 2,
  },
  featureTitle: {
    fontFamily: Fonts.semiBold,
    fontSize: 15,
    color: Colors.textPrimary,
    letterSpacing: -0.1,
  },
  featureDesc: {
    fontFamily: Fonts.regular,
    fontSize: 13,
    color: Colors.textSecondary,
    lineHeight: 19,
    marginTop: 2,
  },
  ctaSection: {
    paddingHorizontal: 20,
    paddingBottom: 16,
    alignItems: 'center',
  },
  connectBtn: {
    width: '100%',
    borderRadius: 14,
    overflow: 'hidden',
  },
  connectGradient: {
    paddingVertical: 16,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 14,
  },
  connectText: {
    fontFamily: Fonts.bold,
    fontSize: 17,
    color: '#FFFFFF',
    letterSpacing: -0.2,
  },
  skipBtn: {
    paddingVertical: 14,
  },
  skipText: {
    fontFamily: Fonts.semiBold,
    fontSize: 15,
    color: Colors.textMuted,
  },
  footerNote: {
    fontFamily: Fonts.regular,
    fontSize: 12,
    color: Colors.textMuted,
    marginBottom: 4,
  },
});
