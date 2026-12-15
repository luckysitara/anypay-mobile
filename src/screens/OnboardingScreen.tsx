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
  Easing,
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

const { width: SCREEN_W, height: SCREEN_H } = Dimensions.get('window');
const STAGE_W = Math.min(SCREEN_W, 400);
const STAGE_H = Math.min(340, Math.max(270, Math.round(SCREEN_H * 0.40)));
const SLIDE_DURATION_MS = 4200;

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
    title: 'Pay & Settle\nWith Any Token',
    subtitle:
      'Scan a QR or tap phones over NFC. Pay with SOL, SKR, or auto-split multiple tokens — and settle in stablecoins or any Solana token.',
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
      pointerEvents="none"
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
      pointerEvents="none"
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
  return (
    <View pointerEvents="none" style={[styles.darkChip, { top, left }]}>
      {children}
    </View>
  );
}

function OrbitalBackdrop() {
  return (
    <Svg
      width={STAGE_W}
      height={STAGE_H}
      viewBox="0 0 380 350"
      style={StyleSheet.absoluteFill}
      pointerEvents="none"
    >
      {/* Concentric rounded orbital tracks */}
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
      <Path
        d="M54 68 Q54 83 68 83 Q54 83 54 98 Q54 83 40 83 Q54 83 54 68 Z"
        fill="#FFFFFF"
      />
      <Path
        d="M242 28 Q242 54 260 54 Q242 54 242 80 Q242 54 224 54 Q242 54 242 28 Z"
        fill="#FFFFFF"
      />
      <Path
        d="M246 210 Q246 220 255 220 Q246 220 246 230 Q246 220 237 220 Q246 220 246 210 Z"
        fill="#FFFFFF"
      />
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
  const progressAnim = useRef(new Animated.Value(0)).current;

  const jumpToPage = (target: number) => {
    const next = ((target % SLIDES.length) + SLIDES.length) % SLIDES.length;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setPage(next);
  };

  // Auto-play animated story progress bar + smooth slide transition, looping 0 -> 1 -> 2 -> 0
  useEffect(() => {
    fadeAnim.setValue(0.35);
    slideAnim.setValue(10);
    progressAnim.setValue(0);

    const entrance = Animated.parallel([
      Animated.timing(fadeAnim, {
        toValue: 1,
        duration: 280,
        useNativeDriver: true,
      }),
      Animated.spring(slideAnim, {
        toValue: 0,
        friction: 8,
        tension: 70,
        useNativeDriver: true,
      }),
    ]);
    entrance.start();

    if (isConnecting) {
      return () => {
        entrance.stop();
      };
    }

    const barAnim = Animated.timing(progressAnim, {
      toValue: 1,
      duration: SLIDE_DURATION_MS,
      easing: Easing.linear,
      useNativeDriver: false,
    });

    barAnim.start(({ finished }) => {
      if (finished) {
        setPage((prev) => (prev + 1) % SLIDES.length);
      }
    });

    return () => {
      entrance.stop();
      barAnim.stop();
    };
  }, [page, isConnecting, fadeAnim, slideAnim, progressAnim]);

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
  const sx = (x: number) => (x / 380) * STAGE_W;
  const sy = (y: number) => (y / 350) * STAGE_H;

  const activeBarWidth = progressAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ['0%', '100%'],
  });

  return (
    <View style={styles.root}>
      <StatusBar barStyle="dark-content" backgroundColor="#CCF7E5" />

      {/* Seamless mint-emerald top wash fading smoothly into pure white */}
      <LinearGradient
        colors={['#CCF7E5', '#E3FBF0', '#F5FEFA', '#FFFFFF', '#FFFFFF']}
        locations={[0, 0.24, 0.45, 0.62, 1]}
        start={{ x: 0.5, y: 0 }}
        end={{ x: 0.5, y: 1 }}
        style={StyleSheet.absoluteFill}
        pointerEvents="none"
      />

      {/* Top 3-Segment Auto-Filling Story Progress Bar */}
      <View style={[styles.topHeader, { paddingTop: insets.top + 14 }]}>
        <View style={styles.progressRow}>
          {SLIDES.map((_, idx) => (
            <Pressable
              key={idx}
              onPress={() => jumpToPage(idx)}
              hitSlop={10}
              style={styles.progressTrack}
            >
              {idx < page ? (
                <View style={[styles.progressFill, { width: '100%' }]} />
              ) : idx === page ? (
                <Animated.View style={[styles.progressFill, { width: activeBarWidth }]} />
              ) : null}
            </Pressable>
          ))}
        </View>
        <Pressable
          onPress={handleSkip}
          hitSlop={10}
          style={({ pressed }) => [styles.topSkipBtn, pressed && { opacity: 0.6 }]}
        >
          <Text style={styles.topSkipText}>Skip</Text>
        </Pressable>
      </View>

      {/* Centerpiece Orbital Stage (tap left/right halves to step manually) */}
      <View style={styles.stageWrap}>
        <Animated.View
          style={[
            styles.stage,
            {
              opacity: fadeAnim,
              transform: [{ translateY: slideAnim }],
            },
          ]}
        >
          <OrbitalBackdrop />

          {/* Slide-specific floating orbs & dark emerald icon chips */}
          {page === 0 ? (
            <>
              <TokenOrb uri={TOKEN_LOGOS.SOL} fallback="SOL" fallbackBg="#111827" size={72} top={sy(54)} left={sx(88)} />
              <TokenOrb uri={TOKEN_LOGOS.USDC} fallback="USDC" fallbackBg="#2775CA" size={54} top={sy(94)} left={sx(192)} />
              <TokenOrb uri={TOKEN_LOGOS.SKR} fallback="SKR" fallbackBg="#09BE74" size={48} top={sy(72)} left={sx(282)} />
              <TokenOrb uri={TOKEN_LOGOS.BONK} fallback="BONK" fallbackBg="#F59E0B" size={54} top={sy(224)} left={sx(52)} />
              <TokenOrb uri={TOKEN_LOGOS.JUP} fallback="JUP" fallbackBg="#7C5CFF" size={54} top={sy(208)} left={sx(122)} />
              <TokenOrb uri={TOKEN_LOGOS.USDT} fallback="USDT" fallbackBg="#26A17B" size={64} top={sy(208)} left={sx(264)} />

              <DarkChip top={sy(144)} left={sx(34)}>
                <ScanIcon size={17} color="#FFFFFF" />
              </DarkChip>
              <DarkChip top={sy(154)} left={sx(298)}>
                <StoreIcon size={17} color="#FFFFFF" />
              </DarkChip>
              <DarkChip top={sy(258)} left={sx(176)}>
                <SwapVerticalIcon size={17} color="#FFFFFF" />
              </DarkChip>
            </>
          ) : page === 1 ? (
            <>
              <BadgeOrb label="$1,482" sub="+4.1%" bg="#FFFFFF" textColor="#059B5E" size={72} top={sy(54)} left={sx(88)} />
              <TokenOrb uri={TOKEN_LOGOS.SKR} fallback="SKR" fallbackBg="#09BE74" size={54} top={sy(94)} left={sx(192)} />
              <BadgeOrb label="GT 94" sub="Safe" bg="#E6F9F0" textColor="#047857" size={50} top={sy(72)} left={sx(280)} />
              <BadgeOrb label=".skr" bg="#111827" textColor="#14F195" size={52} top={sy(224)} left={sx(54)} />
              <TokenOrb uri={TOKEN_LOGOS.SOL} fallback="SOL" fallbackBg="#111827" size={54} top={sy(208)} left={sx(122)} />
              <BadgeOrb label="51M+" sub="Tokens" bg="#EDE9FE" textColor="#6D28D9" size={64} top={sy(208)} left={sx(264)} />

              <DarkChip top={sy(144)} left={sx(34)}>
                <BellIcon size={17} color="#FFFFFF" />
              </DarkChip>
              <DarkChip top={sy(154)} left={sx(298)}>
                <TrendingUpIcon size={17} color="#FFFFFF" />
              </DarkChip>
              <DarkChip top={sy(258)} left={sx(176)}>
                <PieChartIcon size={17} color="#FFFFFF" />
              </DarkChip>
            </>
          ) : (
            <>
              <BadgeOrb label="Seeker" sub="Vault" bg="#064E3B" textColor="#FFFFFF" size={72} top={sy(54)} left={sx(88)} />
              <BadgeOrb label="Phantom" bg="#7C5CFF" textColor="#FFFFFF" size={54} top={sy(94)} left={sx(192)} />
              <BadgeOrb label="Solflare" bg="#F59E0B" textColor="#FFFFFF" size={50} top={sy(72)} left={sx(280)} />
              <TokenOrb uri={TOKEN_LOGOS.SOL} fallback="SOL" fallbackBg="#111827" size={52} top={sy(224)} left={sx(54)} />
              <TokenOrb uri={TOKEN_LOGOS.USDC} fallback="USDC" fallbackBg="#2775CA" size={54} top={sy(208)} left={sx(122)} />
              <BadgeOrb label="0 Keys" sub="in APK" bg="#E6F9F0" textColor="#047857" size={64} top={sy(208)} left={sx(264)} />

              <DarkChip top={sy(144)} left={sx(34)}>
                <ShieldCheckIcon size={17} color="#FFFFFF" />
              </DarkChip>
              <DarkChip top={sy(154)} left={sx(298)}>
                <WalletIcon size={17} color="#FFFFFF" />
              </DarkChip>
              <DarkChip top={sy(258)} left={sx(176)}>
                <GlobeIcon size={17} color="#FFFFFF" />
              </DarkChip>
            </>
          )}

          {/* Center White Floating Brand Pill */}
          <View pointerEvents="none" style={[styles.centerPillWrap, { top: sy(140) }]}>
            <View style={styles.centerPill}>
              <AnyPayLogo size={30} />
              <Text style={styles.centerPillText}>{slide.pillLabel}</Text>
            </View>
          </View>

          {/* Invisible left/right story tap zones strictly inside the stage */}
          <View style={styles.storyTapOverlay}>
            <Pressable style={styles.storyTapHalf} onPress={() => jumpToPage(page - 1)} />
            <Pressable style={styles.storyTapHalf} onPress={() => jumpToPage(page + 1)} />
          </View>
        </Animated.View>
      </View>

      {/* Bottom Copy + Always-Available Capsule CTA */}
      <View style={[styles.bottomSection, { paddingBottom: Math.max(insets.bottom + 18, 28) }]}>
        <Animated.View style={[styles.copyBlock, { opacity: fadeAnim }]}>
          <Text style={styles.headline}>{slide.title}</Text>
          <Text style={styles.subtitle}>{slide.subtitle}</Text>
        </Animated.View>

        <View style={styles.ctaWrap}>
          <Pressable
            onPress={handleConnect}
            disabled={isConnecting}
            style={({ pressed }) => [
              styles.ctaShadow,
              pressed && { opacity: 0.9, transform: [{ scale: 0.98 }] },
            ]}
          >
            <LinearGradient
              colors={[...Gradients.accent]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 0 }}
              style={styles.ctaPill}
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
        </View>
      </View>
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
    zIndex: 20,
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
    borderRadius: 999,
    backgroundColor: Colors.emeraldDark,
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

  stageWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  stage: {
    width: STAGE_W,
    height: STAGE_H,
    position: 'relative',
  },
  storyTapOverlay: {
    ...StyleSheet.absoluteFillObject,
    flexDirection: 'row',
    zIndex: 10,
  },
  storyTapHalf: {
    flex: 1,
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
    gap: 24,
    zIndex: 20,
  },
  copyBlock: {
    alignItems: 'center',
    gap: 10,
  },
  headline: {
    fontFamily: Fonts.extraBold,
    fontSize: 29,
    lineHeight: 36,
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
    maxWidth: 324,
  },

  ctaWrap: {
    alignItems: 'center',
    gap: 8,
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
    minWidth: 236,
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
