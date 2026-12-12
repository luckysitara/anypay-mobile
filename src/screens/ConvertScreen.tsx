import React, { useState, useMemo, useCallback } from 'react';
import {
  View,
  Text,
  ScrollView,
  StyleSheet,
  Pressable,
  TextInput,
  RefreshControl,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import { useNavigation } from '@react-navigation/native';
import type { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import type { RootTabParamList } from '../../App';
import { Colors, Gradients, Shadows } from '../theme/colors';
import { Fonts } from '../theme/typography';
import { TokenBadge } from '../components/TokenBadge';
import { CoinGeckoAttribution } from '../components/CoinGeckoAttribution';
import { CheckIcon, CopyIcon, SwapVerticalIcon } from '../components/Icons';
import {
  CALCULATOR_SYMBOLS,
  useAppStore,
  getActiveRatePerUsdc,
} from '../store/useAppStore';
import {
  FIAT_CURRENCIES,
  FiatCurrency,
  formatFiatAmount,
  formatTokenQty,
} from '../types';
import { KNOWN_MINTS } from '../services/solana';

const TOKEN_LOGOS: Record<string, string> = Object.fromEntries(
  Object.values(KNOWN_MINTS).map((t) => [t.symbol, t.logoUri])
);

const CRYPTO_PRESETS: Record<string, number[]> = {
  SOL: [0.1, 0.5, 1, 5, 10],
  USDC: [5, 10, 25, 100, 500],
  USDT: [5, 10, 25, 100, 500],
  BONK: [100000, 500000, 1000000, 5000000],
  JUP: [10, 50, 100, 500, 1000],
  WIF: [5, 10, 25, 100, 250],
};

const FIAT_PRESETS: Record<string, number[]> = {
  USD: [10, 25, 50, 100, 500],
  NGN: [5000, 10000, 25000, 50000, 100000],
  GBP: [10, 25, 50, 100, 250],
  EUR: [10, 25, 50, 100, 250],
  PHP: [500, 1000, 2500, 5000, 10000],
};

export function ConvertScreen() {
  const navigation = useNavigation<BottomTabNavigationProp<RootTabParamList>>();
  const rates = useAppStore((s) => s.rates);
  const marketPrices = useAppStore((s) => s.marketPrices);
  const isRefreshingRates = useAppStore((s) => s.isRefreshingRates);
  const refreshRates = useAppStore((s) => s.refreshRates);
  const setSelectedCurrency = useAppStore((s) => s.setSelectedCurrency);
  const setAmountInput = useAppStore((s) => s.setAmountInput);

  const [direction, setDirection] = useState<'cryptoToFiat' | 'fiatToCrypto'>('cryptoToFiat');
  const [selectedCrypto, setSelectedCrypto] = useState<string>('SOL');
  const [selectedFiat, setSelectedFiat] = useState<FiatCurrency>(FIAT_CURRENCIES[1]); // NGN default or USD
  const [inputValue, setInputValue] = useState<string>('1');
  const [refreshing, setRefreshing] = useState(false);
  const [copied, setCopied] = useState(false);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await refreshRates();
    setRefreshing(false);
  }, [refreshRates]);

  const tokenUsdPrice = useMemo(() => {
    if (selectedCrypto === 'USDC' || selectedCrypto === 'USDT') return 1.0;
    return marketPrices[selectedCrypto]?.usdPrice ?? 0;
  }, [selectedCrypto, marketPrices]);

  const tokenChange24h = marketPrices[selectedCrypto]?.change24hPct ?? 0;
  const fiatPerUsdc = getActiveRatePerUsdc(rates, selectedFiat);
  const numericInput = parseFloat(inputValue) || 0;

  // Computed outputs
  const usdEquivalent = useMemo(() => {
    if (direction === 'cryptoToFiat') {
      return numericInput * tokenUsdPrice;
    }
    return fiatPerUsdc > 0 ? numericInput / fiatPerUsdc : 0;
  }, [direction, numericInput, tokenUsdPrice, fiatPerUsdc]);

  const convertedResult = useMemo(() => {
    if (direction === 'cryptoToFiat') {
      return usdEquivalent * fiatPerUsdc;
    }
    return tokenUsdPrice > 0 ? usdEquivalent / tokenUsdPrice : 0;
  }, [direction, usdEquivalent, fiatPerUsdc, tokenUsdPrice]);

  const unitRateText = useMemo(() => {
    if (tokenUsdPrice <= 0 || fiatPerUsdc <= 0) {
      return isRefreshingRates ? 'Loading live CoinGecko Pro rate...' : 'Pull down to load live rate';
    }
    const oneTokenInFiat = tokenUsdPrice * fiatPerUsdc;
    return `1 ${selectedCrypto} ≈ ${formatFiatAmount(selectedFiat, oneTokenInFiat)}`;
  }, [selectedCrypto, selectedFiat, tokenUsdPrice, fiatPerUsdc, isRefreshingRates]);

  const handleFlip = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    setDirection((d) => (d === 'cryptoToFiat' ? 'fiatToCrypto' : 'cryptoToFiat'));
    if (convertedResult > 0) {
      setInputValue(
        direction === 'cryptoToFiat'
          ? String(Number(convertedResult.toFixed(2)))
          : formatTokenQty(convertedResult).replace(/,/g, '')
      );
    }
  };

  const handleCopySummary = async () => {
    const summary =
      direction === 'cryptoToFiat'
        ? `${formatTokenQty(numericInput)} ${selectedCrypto} = ${formatFiatAmount(selectedFiat, convertedResult)}`
        : `${formatFiatAmount(selectedFiat, numericInput)} = ${formatTokenQty(convertedResult)} ${selectedCrypto}`;
    await Clipboard.setStringAsync(summary);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleUseInCharge = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    const fiatAmt = direction === 'cryptoToFiat' ? convertedResult : numericInput;
    if (fiatAmt <= 0) return;
    setSelectedCurrency(selectedFiat);
    setAmountInput(fiatAmt.toFixed(2));
    navigation.navigate('Charge');
  };

  const presets =
    direction === 'cryptoToFiat'
      ? (CRYPTO_PRESETS[selectedCrypto] ?? [1, 5, 10, 50])
      : (FIAT_PRESETS[selectedFiat.code] ?? [10, 25, 50, 100]);

  return (
    <KeyboardAvoidingView
      style={styles.root}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView
        style={styles.root}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={Colors.emerald}
            colors={[Colors.emerald]}
          />
        }
      >
        <View style={styles.headerRow}>
          <View>
            <Text style={styles.title}>Converter</Text>
            <Text style={styles.subtitle}>Live Crypto ↔ Fiat Calculator</Text>
          </View>
          <View style={styles.rateChip}>
            <View style={styles.liveDot} />
            <Text style={styles.rateChipText}>
              {isRefreshingRates ? 'Updating' : 'Live'}
            </Text>
          </View>
        </View>

        {/* Crypto Selector */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.selectorStrip}
        >
          {CALCULATOR_SYMBOLS.map((sym) => {
            const active = selectedCrypto === sym;
            return (
              <Pressable
                key={sym}
                onPress={() => {
                  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                  setSelectedCrypto(sym);
                }}
                style={({ pressed }) => [
                  styles.selectorChip,
                  active && styles.selectorChipActive,
                  pressed && { opacity: 0.78 },
                ]}
              >
                <TokenBadge symbol={sym} logoUri={TOKEN_LOGOS[sym]} size={20} />
                <Text style={[styles.selectorText, active && styles.selectorTextActive]}>
                  {sym}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

        {/* Fiat Selector */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.selectorStrip}
        >
          {FIAT_CURRENCIES.map((c) => {
            const active = selectedFiat.code === c.code;
            return (
              <Pressable
                key={c.code}
                onPress={() => {
                  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                  setSelectedFiat(c);
                }}
                style={({ pressed }) => [
                  styles.fiatChip,
                  active && styles.fiatChipActive,
                  pressed && { opacity: 0.78 },
                ]}
              >
                <Text style={[styles.fiatText, active && styles.fiatTextActive]}>
                  {c.symbol} {c.code}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

        {/* Bidirectional Calculator Stack */}
        <View style={styles.calcStack}>
          {/* FROM Card */}
          <View style={styles.ioCard}>
            <View style={styles.ioTopRow}>
              <Text style={styles.ioLabel}>
                From ({direction === 'cryptoToFiat' ? selectedCrypto : selectedFiat.code})
              </Text>
              {numericInput > 0 ? (
                <Pressable
                  onPress={() => setInputValue('')}
                  style={({ pressed }) => [pressed && { opacity: 0.6 }]}
                >
                  <Text style={styles.clearLink}>Clear</Text>
                </Pressable>
              ) : null}
            </View>
            <View style={styles.ioInputRow}>
              {direction === 'fiatToCrypto' ? (
                <Text style={styles.ioPrefix}>{selectedFiat.symbol}</Text>
              ) : null}
              <TextInput
                style={styles.ioInput}
                value={inputValue}
                onChangeText={(t) => setInputValue(t.replace(/[^0-9.]/g, ''))}
                placeholder="0"
                placeholderTextColor={Colors.textMuted}
                keyboardType="decimal-pad"
                returnKeyType="done"
                selectionColor={Colors.emerald}
              />
              <View style={styles.unitBadge}>
                <Text style={styles.unitBadgeText}>
                  {direction === 'cryptoToFiat' ? selectedCrypto : selectedFiat.code}
                </Text>
              </View>
            </View>
          </View>

          {/* Center Flip Button */}
          <Pressable
            onPress={handleFlip}
            style={({ pressed }) => [styles.flipBtn, pressed && { transform: [{ scale: 0.94 }] }]}
          >
            <SwapVerticalIcon size={20} color={Colors.textOnAccent} />
          </Pressable>

          {/* TO Card */}
          <View style={[styles.ioCard, styles.ioOutputCard]}>
            <View style={styles.ioTopRow}>
              <Text style={styles.ioLabel}>
                To ({direction === 'cryptoToFiat' ? selectedFiat.code : selectedCrypto})
              </Text>
              {tokenUsdPrice > 0 ? (
                <Text
                  style={[
                    styles.changeBadge,
                    { color: tokenChange24h >= 0 ? Colors.emerald : Colors.red },
                  ]}
                >
                  {selectedCrypto} 24h: {tokenChange24h >= 0 ? '+' : ''}
                  {tokenChange24h.toFixed(1)}%
                </Text>
              ) : null}
            </View>
            <View style={styles.ioInputRow}>
              <Text style={styles.outputValue} numberOfLines={1} adjustsFontSizeToFit>
                {direction === 'cryptoToFiat'
                  ? formatFiatAmount(selectedFiat, convertedResult)
                  : `${formatTokenQty(convertedResult)} ${selectedCrypto}`}
              </Text>
            </View>
            <Text style={styles.unitRateLine}>{unitRateText}</Text>
          </View>
        </View>

        {/* Quick Presets */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.presetStrip}
        >
          {presets.map((val) => (
            <Pressable
              key={val}
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                setInputValue(String(val));
              }}
              style={({ pressed }) => [
                styles.presetPill,
                numericInput === val && styles.presetPillActive,
                pressed && { opacity: 0.78 },
              ]}
            >
              <Text
                style={[
                  styles.presetPillText,
                  numericInput === val && { color: Colors.emerald },
                ]}
              >
                {direction === 'cryptoToFiat'
                  ? `${val.toLocaleString()} ${selectedCrypto}`
                  : `${selectedFiat.symbol}${val.toLocaleString()}`}
              </Text>
            </Pressable>
          ))}
        </ScrollView>

        {/* Action Row: Copy + Use in Charge */}
        <View style={styles.actionRow}>
          <Pressable
            onPress={handleCopySummary}
            style={({ pressed }) => [styles.copyBtn, pressed && { opacity: 0.75 }]}
          >
            {copied ? (
              <CheckIcon size={16} color={Colors.emerald} />
            ) : (
              <CopyIcon size={16} color={Colors.textPrimary} />
            )}
            <Text style={styles.copyBtnText}>{copied ? 'Copied' : 'Copy'}</Text>
          </Pressable>

          <Pressable
            disabled={usdEquivalent <= 0}
            onPress={handleUseInCharge}
            style={({ pressed }) => [{ flex: 1 }, pressed && usdEquivalent > 0 && { opacity: 0.88 }]}
          >
            <LinearGradient
              colors={
                usdEquivalent > 0 ? [...Gradients.accent] : [Colors.bgCardLight, Colors.bgCardLight]
              }
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 0 }}
              style={styles.chargeActionBtn}
            >
              <Text
                style={[
                  styles.chargeActionText,
                  usdEquivalent <= 0 && { color: Colors.textMuted },
                ]}
              >
                Use in Merchant Charge
              </Text>
            </LinearGradient>
          </Pressable>
        </View>

        {/* Multi-Currency Conversion Table */}
        <View style={styles.tableCard}>
          <Text style={styles.tableTitle}>
            {usdEquivalent > 0
              ? `${direction === 'cryptoToFiat' ? `${formatTokenQty(numericInput)} ${selectedCrypto}` : formatFiatAmount(selectedFiat, numericInput)} across currencies`
              : 'All Supported Currencies'}
          </Text>
          {FIAT_CURRENCIES.map((c, idx) => {
            const cRate = getActiveRatePerUsdc(rates, c);
            const val = usdEquivalent * cRate;
            return (
              <View key={c.code} style={[styles.tableRow, idx > 0 && styles.tableBorder]}>
                <View style={styles.tableLeft}>
                  <Text style={styles.tableCode}>{c.code}</Text>
                  <Text style={styles.tableName}>{c.name}</Text>
                </View>
                <Text style={styles.tableVal}>{formatFiatAmount(c, val)}</Text>
              </View>
            );
          })}
        </View>

        <CoinGeckoAttribution sourceStatus={rates.sourceLabel} />
        <View style={{ height: 30 }} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: Colors.bg },
  content: { paddingHorizontal: 16, paddingTop: 10, gap: 14 },

  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  title: { fontFamily: Fonts.bold, fontSize: 22, color: Colors.textPrimary },
  subtitle: { fontFamily: Fonts.regular, fontSize: 12, color: Colors.textMuted, marginTop: 2 },
  rateChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: Colors.emeraldBg,
    borderRadius: 999,
    paddingHorizontal: 11,
    paddingVertical: 5,
  },
  liveDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: Colors.emerald },
  rateChipText: { fontFamily: Fonts.semiBold, fontSize: 11, color: Colors.emerald },

  selectorStrip: { gap: 8 },
  selectorChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: Colors.bgCard,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  selectorChipActive: { backgroundColor: Colors.emerald, borderColor: Colors.emerald },
  selectorText: { fontFamily: Fonts.bold, fontSize: 13, color: Colors.textPrimary },
  selectorTextActive: { color: Colors.textOnAccent },

  fiatChip: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: Colors.bgCard,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  fiatChipActive: { backgroundColor: Colors.violetBg, borderColor: Colors.violet },
  fiatText: { fontFamily: Fonts.semiBold, fontSize: 12, color: Colors.textSecondary },
  fiatTextActive: { color: Colors.violet, fontFamily: Fonts.bold },

  calcStack: { position: 'relative', gap: 10 },
  ioCard: {
    backgroundColor: Colors.bgCard,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: 18,
    gap: 8,
    ...Shadows.soft,
  },
  ioOutputCard: {
    borderColor: 'rgba(9,190,116,0.30)',
    backgroundColor: '#EBFBF3',
  },
  ioTopRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  ioLabel: { fontFamily: Fonts.medium, fontSize: 12, color: Colors.textSecondary },
  clearLink: { fontFamily: Fonts.semiBold, fontSize: 12, color: Colors.emerald },
  changeBadge: { fontFamily: Fonts.semiBold, fontSize: 11 },
  ioInputRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  ioPrefix: { fontFamily: Fonts.extraBold, fontSize: 30, color: Colors.textPrimary },
  ioInput: {
    flex: 1,
    fontFamily: Fonts.extraBold,
    fontSize: 34,
    color: Colors.textPrimary,
    padding: 0,
  },
  unitBadge: {
    backgroundColor: Colors.bgCardLight,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  unitBadgeText: { fontFamily: Fonts.bold, fontSize: 13, color: Colors.emerald },
  outputValue: {
    fontFamily: Fonts.extraBold,
    fontSize: 34,
    color: Colors.emeraldDark,
    letterSpacing: -0.5,
  },
  unitRateLine: { fontFamily: Fonts.mono, fontSize: 12, color: Colors.textSecondary, marginTop: 2 },

  flipBtn: {
    alignSelf: 'center',
    marginVertical: -22,
    zIndex: 10,
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: Colors.emerald,
    borderWidth: 4,
    borderColor: Colors.bg,
    alignItems: 'center',
    justifyContent: 'center',
    ...Shadows.glow,
  },

  presetStrip: { gap: 8 },
  presetPill: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 12,
    backgroundColor: Colors.bgCard,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  presetPillActive: { borderColor: Colors.emerald, backgroundColor: Colors.emeraldBg },
  presetPillText: { fontFamily: Fonts.semiBold, fontSize: 12, color: Colors.textSecondary },

  actionRow: { flexDirection: 'row', gap: 10 },
  copyBtn: {
    width: 102,
    height: 50,
    borderRadius: 16,
    backgroundColor: Colors.bgCard,
    borderWidth: 1,
    borderColor: Colors.borderLight,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  copyBtnText: { fontFamily: Fonts.semiBold, fontSize: 14, color: Colors.textPrimary },
  chargeActionBtn: {
    height: 50,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chargeActionText: { fontFamily: Fonts.bold, fontSize: 15, color: Colors.textOnAccent },

  tableCard: {
    backgroundColor: Colors.bgCard,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: 16,
    gap: 10,
  },
  tableTitle: { fontFamily: Fonts.bold, fontSize: 14, color: Colors.textPrimary, marginBottom: 2 },
  tableRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingTop: 10,
  },
  tableBorder: { borderTopWidth: 1, borderTopColor: Colors.border },
  tableLeft: { gap: 1 },
  tableCode: { fontFamily: Fonts.bold, fontSize: 13, color: Colors.textPrimary },
  tableName: { fontFamily: Fonts.regular, fontSize: 11, color: Colors.textMuted },
  tableVal: { fontFamily: Fonts.monoBold, fontSize: 14, color: Colors.textPrimary },
});
