import React, { useState, useRef, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Pressable,
  Dimensions,
  ActivityIndicator,
  Image,
  Animated,
  PanResponder,
  StatusBar,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Path, Rect } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { Colors, Gradients } from '../theme/colors';
import { Fonts } from '../theme/typography';
import { useAppStore } from '../store/useAppStore';
import { AnyPayLogo } from '../components/AnyPayLogo';
import {
  ScanIcon,
  SwapVerticalIcon,
  StoreIcon,
  BellIcon,
  TrendingUpIcon,
  ShieldCheckIcon,
  WalletIcon,
  GlobeIcon,
  PieChartIcon,
} from '../components/Icons';

const { width: SCREEN_W } = Dimensions.get('window');
const STAGE_W = Math.min(SCREEN_W, 420);
const STAGE_H = 350;

const TOKEN_LOGOS = {
  SOL: 'https://assets.coingecko.com/coins/images/4128/small/solana.png',
  USDC: 'https://assets.coingecko.com/coins/images/6319/small/usdc.png',
  USDT: 'https://assets.coingecko.com/coins/images/325/small/Tether.png',
  SKR: 'https://coin-images.coingecko.com/coins/images/70974/large/seeker-logo.jpg?1764922774',
  BONK: 'https://assets.coingecko.com/coins/images/28600/small/bonk.jpg',
  JUP: 'https://assets.coingecko.com/coins/images/34188/small/jup.png',
};

interface SlideMeta {
  pillLabel: string;
  title: string;
  subtitle: string;
}

const SLIDES: SlideMeta[] = [
  {
    pillLabel: 'AnyPay, Simplified',
    title: 'Pay With Any Token,\nSettle in USDC',
    subtitle:
      'Scan a QR or tap phones over NFC. Pay with SOL, SKR, or auto-split multiple tokens while merchants receive exact USDC.',
  },
  {
    pillLabel: 'Powered by CoinGecko',
    title: 'Live Market Intel\nIn Your Pocket',
    subtitle:
      'Track live PnL, inspect DEX security before you buy, set smart price alerts, and pin live widgets to your home screen.',
  },
  {
    pillLabel: 'Verified & Non-Custodial',
    title: 'Your Keys.\nInstant Solana Speed.',
    subtitle:
      'Every transfer and swap is verified independently on Solana before you sign. Built for Seeker, Phantom, and Solflare.',
  },
];

function TokenOrb({
  uri,
  fallback,
  fallbackBg,
  size,
  top,
  left,
}: {
  uri: string;
  fallback: string;
  fallbackBg: string;
  size: number;
  top: number;
  left: number;
}) {
  const [failed, setFailed] = useState(false);
  return (
    <View
      style={[
        styles.orbOuter,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          top,
          left,
          backgroundColor: failed ? fallbackBg : '#FFFFFF',
        },
      ]}
    >
      {failed ? (
        <Text style={[styles.orbFallbackText, { fontSize: Math.round(size * 0.34) }]}>
          {fallback}
        </Text>
      ) : (
        <Image
          source={{ uri }}
          style={{
            width: size - 6,
            height: size - 6,
            borderRadius: (size - 6) / 2,
          }}
          onError={() => setFailed(true)}
        />
      )}
    </View>
  );
}

function BadgeOrb({
  label,
  sub,
  bg,
  textColor,
  size,
  top,
  left,
}: {
  label: string;
  sub?: string;
  bg: string;
  textColor: string;
  size: number;
  top: number;
  left: number;
}) {
  return (
    <View
      style={[
        styles.orbOuter,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          top,
          left,
          backgroundColor: bg,
        },
      ]}
    >
      <Text
        style={[
          styles.badgeOrbMain,
          { color: textColor, fontSize: size >= 66 ? 13 : 11 },
        ]}
        numberOfLines={1}
      >
        {label}
      </Text>
      {sub ? (
        <Text style={[styles.badgeOrbSub, { color: textColor }]} numberOfLines={1}>
          {sub}
        </Text>
      ) : null}
    </View>
  );
}

function DarkChip({
  top,
  left,
  children,
}: {
  top: number;
  left: number;
  children: React.ReactNode;
}) {
  return <View style={[styles.darkChip, { top, left }]}>{children}</View>;
}

function OrbitalBackdrop() {
  return (
    <Svg
      width={STAGE_W}
      height={STAGE_H}
      viewBox="0 0 380 350"
      style={StyleSheet.absoluteFill}
    >
      {/* Concentric rounded orbital tracks (matching reference geometry) */}
      <Rect
        x="82"
        y="124"
        width="216"
        height="88"
        rx="44"
        fill="none"
        stroke="rgba(255,255,255,0.75)"
        strokeWidth="1.5"
      />
      <Rect
        x="46"
        y="94"
        width="288"
        height="148"
        rx="74"
        fill="none"
        stroke="rgba(255,255,255,0.58)"
        strokeWidth="1.5"
      />
      <Rect
        x="12"
        y="62"
        width="356"
        height="212"
        rx="106"
        fill="none"
        stroke="rgba(255,255,255,0.40)"
        strokeWidth="1.4"
      />

      {/* Crisp white 4-point sparkles */}
      {/* Top-left sparkle */}
      <Path
        d="M54 68 Q54 83 68 83 Q54 83 54 98 Q54 83 40 83 Q54 83 54 68 Z"
        fill="#FFFFFF"
      />
      {/* Top-right large sparkle */}
      <Path
        d="M242 28 Q242 54 260 54 Q242 54 242 80 Q242 54 224 54 Q242 54 242 28 Z"
        fill="#FFFFFF"
      />
      {/* Bottom-center small sparkle */}
      <Path
        d="M246 210 Q246 220 255 220 Q246 220 246 230 Q246 220 237 220 Q246 220 246 210 Z"
        fill="#FFFFFF"
      />
      {/* Bottom-left small sparkle */}
      <Path
        d="M122 252 Q122 263 131 263 Q122 263 122 274 Q122 263 113 263 Q122 263 122 252 Z"
        fill="#FFFFFF"
      />

      {/* Curved swooping white arrow pointing up to the center pill */}
      <Path
        d="M258 256 C228 260 198 242 188 214"
        fill="none"
        stroke="#FFFFFF"
        strokeWidth="5"
        strokeLinecap="round"
      />
      <Path
        d="M178 220 L185 204 L199 216 Z"
        fill="none"
        stroke="#FFFFFF"
        strokeWidth="3.2"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

export function OnboardingScreen() {
  const insets = useSafeAreaInsets();
  const connectRealWallet = useAppStore((s) => s.connectRealWallet);
  const completeOnboarding = useAppStore((s) => s.completeOnboarding);
  const isConnecting = useAppStore((s) => s.isConnectingWallet);

  const [page, setPage] = useState(0);
  const fadeAnim = useRef(new Animated.Value(1)).current;
  const slideAnim = useRef(new Animated.Value(0)).current;

  const goToPage = (nextPage: number) => {
    const clamped = Math.max(0, Math.min(SLIDES.length - 1, nextPage));
    if (clamped === page) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setPage(clamped);
  };

  useEffect(() => {
    fadeAnim.setValue(0.35);
    slideAnim.setValue(10);
    Animated.parallel([
      Animated.timing(fadeAnim, {
        toValue: 1,
        duration: 240,
        useNativeDriver: true,
      }),
      Animated.spring(slideAnim, {
        toValue: 0,
        friction: 8,
        tension: 70,
        useNativeDriver: true,
      }),
    ]).start();
  }, [page, fadeAnim, slideAnim]);

  const pageRef = useRef(page);
  pageRef.current = page;

  const panResponder = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_evt, gesture) =>
        Math.abs(gesture.dx) > 18 && Math.abs(gesture.dx) > Math.abs(gesture.dy),
      onPanResponderRelease: (_evt, gesture) => {
        if (gesture.dx < -40 && pageRef.current < SLIDES.length - 1) {
          goToPage(pageRef.current + 1);
        } else if (gesture.dx > 40 && pageRef.current > 0) {
          goToPage(pageRef.current - 1);
        }
      },
    })
  ).current;

  const handleConnect = async () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    await connectRealWallet();
    completeOnboarding();
  };

  const handleSkip = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    completeOnboarding();
  };

  const slide = SLIDES[page];
  const isLast = page === SLIDES.length - 1;

  // Responsive horizontal scaling factor for orbital coordinates (base 380px)
  const sx = (x: number) => (x / 380) * STAGE_W;

  return (
    <View style={styles.root} {...panResponder.panHandlers}>
      <StatusBar barStyle="dark-content" backgroundColor="#D2F8E8" />

      {/* Seamless mint-emerald top wash fading smoothly into pure white */}
      <LinearGradient
        colors={['#CCF7E5', '#E3FBF0', '#F5FEFA', '#FFFFFF', '#FFFFFF']}
        locations={[0, 0.24, 0.45, 0.62, 1]}
        start={{ x: 0.5, y: 0 }}
        end={{ x: 0.5, y: 1 }}
        style={StyleSheet.absoluteFill}
      />

      {/* Top 3-Segment Story Progress Bar */}
      <View style={[styles.topHeader, { paddingTop: insets.top + 14 }]}>
        <View style={styles.progressRow}>
          {SLIDES.map((_, idx) => (
            <Pressable
              key={idx}
              onPress={() => goToPage(idx)}
              hitSlop={10}
              style={styles.progressTrack}
            >
              <View
                style={[
                  styles.progressFill,
                  idx <= page && styles.progressFillActive,
                ]}
              />
            </Pressable>
          ))}
        </View>
        {!isLast ? (
          <Pressable
            onPress={handleSkip}
            hitSlop={10}
            style={({ pressed }) => [styles.topSkipBtn, pressed && { opacity: 0.6 }]}
          >
            <Text style={styles.topSkipText}>Skip</Text>
          </Pressable>
        ) : (
          <View style={styles.topSkipSpacer} />
        )}
      </View>

      {/* Centerpiece Orbital Stage */}
      <Animated.View
        style={[
          styles.stageWrap,
          {
            opacity: fadeAnim,
            transform: [{ translateY: slideAnim }],
          },
        ]}
      >
        <View style={styles.stage}>
          <OrbitalBackdrop />

          {/* Slide-specific floating orbs & dark emerald icon chips */}
          {page === 0 ? (
            <>
              <TokenOrb uri={TOKEN_LOGOS.SOL} fallback="SOL" fallbackBg="#111827" size={76} top={58} left={sx(88)} />
              <TokenOrb uri={TOKEN_LOGOS.USDC} fallback="USDC" fallbackBg="#2775CA" size={56} top={98} left={sx(192)} />
              <TokenOrb uri={TOKEN_LOGOS.SKR} fallback="SKR" fallbackBg="#09BE74" size={50} top={74} left={sx(282)} />
              <TokenOrb uri={TOKEN_LOGOS.BONK} fallback="BONK" fallbackBg="#F59E0B" size={56} top={228} left={sx(52)} />
              <TokenOrb uri={TOKEN_LOGOS.JUP} fallback="JUP" fallbackBg="#7C5CFF" size={56} top={212} left={sx(122)} />
              <TokenOrb uri={TOKEN_LOGOS.USDT} fallback="USDT" fallbackBg="#26A17B" size={68} top={210} left={sx(264)} />

              <DarkChip top={146} left={sx(34)}>
                <ScanIcon size={17} color="#FFFFFF" />
              </DarkChip>
              <DarkChip top={156} left={sx(298)}>
                <StoreIcon size={17} color="#FFFFFF" />
              </DarkChip>
              <DarkChip top={262} left={sx(176)}>
                <SwapVerticalIcon size={17} color="#FFFFFF" />
              </DarkChip>
            </>
          ) : page === 1 ? (
            <>
              <BadgeOrb label="$1,482" sub="+4.1%" bg="#FFFFFF" textColor="#059B5E" size={76} top={58} left={sx(88)} />
              <TokenOrb uri={TOKEN_LOGOS.SKR} fallback="SKR" fallbackBg="#09BE74" size={56} top={98} left={sx(192)} />
              <BadgeOrb label="GT 94" sub="Safe" bg="#E6F9F0" textColor="#047857" size={52} top={74} left={sx(280)} />
              <BadgeOrb label=".skr" bg="#111827" textColor="#14F195" size={54} top={228} left={sx(54)} />
              <TokenOrb uri={TOKEN_LOGOS.SOL} fallback="SOL" fallbackBg="#111827" size={56} top={212} left={sx(122)} />
              <BadgeOrb label="51M+" sub="Tokens" bg="#EDE9FE" textColor="#6D28D9" size={68} top={210} left={sx(264)} />

              <DarkChip top={146} left={sx(34)}>
                <BellIcon size={17} color="#FFFFFF" />
              </DarkChip>
              <DarkChip top={156} left={sx(298)}>
                <TrendingUpIcon size={17} color="#FFFFFF" />
              </DarkChip>
              <DarkChip top={262} left={sx(176)}>
                <PieChartIcon size={17} color="#FFFFFF" />
              </DarkChip>
            </>
          ) : (
            <>
              <BadgeOrb label="Seeker" sub="Vault" bg="#064E3B" textColor="#FFFFFF" size={76} top={58} left={sx(88)} />
              <BadgeOrb label="Phantom" bg="#7C5CFF" textColor="#FFFFFF" size={56} top={98} left={sx(192)} />
              <BadgeOrb label="Solflare" bg="#F59E0B" textColor="#FFFFFF" size={52} top={74} left={sx(280)} />
              <TokenOrb uri={TOKEN_LOGOS.SOL} fallback="SOL" fallbackBg="#111827" size={54} top={228} left={sx(54)} />
              <TokenOrb uri={TOKEN_LOGOS.USDC} fallback="USDC" fallbackBg="#2775CA" size={56} top={212} left={sx(122)} />
              <BadgeOrb label="0 Keys" sub="in APK" bg="#E6F9F0" textColor="#047857" size={68} top={210} left={sx(264)} />

              <DarkChip top={146} left={sx(34)}>
                <ShieldCheckIcon size={17} color="#FFFFFF" />
              </DarkChip>
              <DarkChip top={156} left={sx(298)}>
                <WalletIcon size={17} color="#FFFFFF" />
              </DarkChip>
              <DarkChip top={262} left={sx(176)}>
                <GlobeIcon size={17} color="#FFFFFF" />
              </DarkChip>
            </>
          )}

          {/* Center White Floating Brand Pill (with real AnyPayLogo) */}
          <View style={styles.centerPillWrap}>
            <View style={styles.centerPill}>
              <AnyPayLogo size={30} />
              <Text style={styles.centerPillText}>{slide.pillLabel}</Text>
            </View>
          </View>
        </View>
      </Animated.View>

      {/* Bottom Copy + Capsule CTA */}
      <Animated.View
        style={[
          styles.bottomSection,
          {
            paddingBottom: Math.max(insets.bottom + 18, 28),
            opacity: fadeAnim,
          },
        ]}
      >
        <View style={styles.copyBlock}>
          <Text style={styles.headline}>{slide.title}</Text>
          <Text style={styles.subtitle}>{slide.subtitle}</Text>
        </View>

        <View style={styles.ctaWrap}>
          {isLast ? (
            <>
              <Pressable
                onPress={handleConnect}
                disabled={isConnecting}
                style={({ pressed }) => [styles.ctaShadow, pressed && { opacity: 0.9, transform: [{ scale: 0.98 }] }]}
              >
                <LinearGradient
                  colors={[...Gradients.accent]}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 0 }}
                  style={[styles.ctaPill, { minWidth: 236 }]}
                >
                  {isConnecting ? (
                    <ActivityIndicator color="#FFFFFF" size="small" />
                  ) : (
                    <Text style={styles.ctaText}>Connect Wallet  →</Text>
                  )}
                </LinearGradient>
              </Pressable>

              <Pressable
                onPress={handleSkip}
                style={({ pressed }) => [styles.exploreBtn, pressed && { opacity: 0.65 }]}
              >
                <Text style={styles.exploreText}>Explore first</Text>
              </Pressable>
            </>
          ) : (
            <Pressable
              onPress={() => goToPage(page + 1)}
              style={({ pressed }) => [styles.ctaShadow, pressed && { opacity: 0.9, transform: [{ scale: 0.98 }] }]}
            >
              <LinearGradient
                colors={[...Gradients.accent]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
                style={styles.ctaPill}
              >
                <Text style={styles.ctaText}>Next  →</Text>
              </LinearGradient>
            </Pressable>
          )}
        </View>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#FFFFFF',
  },
  topHeader: {
    paddingHorizontal: 22,
    gap: 10,
  },
  progressRow: {
    flexDirection: 'row',
    gap: 8,
    width: '100%',
  },
  progressTrack: {
    flex: 1,
    height: 4,
    borderRadius: 999,
    backgroundColor: 'rgba(5, 155, 94, 0.16)',
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    width: '0%',
    borderRadius: 999,
    backgroundColor: Colors.emeraldDark,
  },
  progressFillActive: {
    width: '100%',
  },
  topSkipBtn: {
    alignSelf: 'flex-end',
    paddingVertical: 2,
    paddingHorizontal: 4,
  },
  topSkipText: {
    fontFamily: Fonts.semiBold,
    fontSize: 13,
    color: Colors.emeraldDark,
  },
  topSkipSpacer: {
    height: 22,
  },

  stageWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stage: {
    width: STAGE_W,
    height: STAGE_H,
    position: 'relative',
  },

  orbOuter: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 3,
    borderColor: '#FFFFFF',
    shadowColor: '#059B5E',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.14,
    shadowRadius: 12,
    elevation: 5,
  },
  orbFallbackText: {
    fontFamily: Fonts.extraBold,
    color: '#FFFFFF',
  },
  badgeOrbMain: {
    fontFamily: Fonts.extraBold,
    letterSpacing: -0.3,
  },
  badgeOrbSub: {
    fontFamily: Fonts.semiBold,
    fontSize: 9,
    opacity: 0.85,
  },

  darkChip: {
    position: 'absolute',
    width: 48,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#065F46',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#064E3B',
    shadowOffset: { width: 0, height: 5 },
    shadowOpacity: 0.24,
    shadowRadius: 10,
    elevation: 5,
  },

  centerPillWrap: {
    position: 'absolute',
    top: 142,
    left: 0,
    right: 0,
    alignItems: 'center',
  },
  centerPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#FFFFFF',
    paddingVertical: 11,
    paddingLeft: 14,
    paddingRight: 22,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(9,190,116,0.12)',
    shadowColor: '#059B5E',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.14,
    shadowRadius: 20,
    elevation: 7,
  },
  centerPillText: {
    fontFamily: Fonts.bold,
    fontSize: 17,
    color: Colors.textPrimary,
    letterSpacing: -0.3,
  },

  bottomSection: {
    paddingHorizontal: 28,
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 28,
  },
  copyBlock: {
    alignItems: 'center',
    gap: 12,
  },
  headline: {
    fontFamily: Fonts.extraBold,
    fontSize: 30,
    lineHeight: 37,
    color: Colors.textPrimary,
    textAlign: 'center',
    letterSpacing: -0.7,
  },
  subtitle: {
    fontFamily: Fonts.regular,
    fontSize: 15,
    lineHeight: 22,
    color: Colors.textSecondary,
    textAlign: 'center',
    maxWidth: 320,
  },

  ctaWrap: {
    alignItems: 'center',
    gap: 10,
  },
  ctaShadow: {
    borderRadius: 999,
    shadowColor: '#09BE74',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.28,
    shadowRadius: 16,
    elevation: 6,
  },
  ctaPill: {
    minWidth: 176,
    height: 54,
    paddingHorizontal: 32,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ctaText: {
    fontFamily: Fonts.bold,
    fontSize: 16,
    color: '#FFFFFF',
    letterSpacing: -0.2,
  },
  exploreBtn: {
    paddingVertical: 8,
    paddingHorizontal: 16,
  },
  exploreText: {
    fontFamily: Fonts.semiBold,
    fontSize: 14,
    color: Colors.textMuted,
  },
});
