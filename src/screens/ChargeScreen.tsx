import React, { useRef, useState, useMemo } from 'react';
import {
  View,
  Text,
  ScrollView,
  StyleSheet,
  Pressable,
  TextInput,
  Share,
  Alert,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import * as Haptics from 'expo-haptics';
import QRCode from 'react-native-qrcode-svg';
import { Colors, Gradients, Shadows } from '../theme/colors';
import { Fonts } from '../theme/typography';
import { CoinGeckoAttribution } from '../components/CoinGeckoAttribution';
import { GaslessBadge } from '../components/GaslessBadge';
import {
  useAppStore,
  getParsedFiatAmount,
  getActiveRatePerUsdc,
  getComputedUsdcEquivalent,
} from '../store/useAppStore';
import { FIAT_CURRENCIES, formatFiatAmount } from '../types';

function buildSolanaPayUrl(
  recipientAddress: string,
  usdcAmount: number,
  label: string,
  message: string,
  memo: string
): string {
  const usdcMint = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
  const params = new URLSearchParams();
  params.set('amount', usdcAmount.toFixed(6));
  params.set('spl-token', usdcMint);
  if (label) params.set('label', label);
  if (message) params.set('message', message);
  if (memo) params.set('memo', memo);
  return `solana:${recipientAddress}?${params.toString()}`;
}

export function ChargeScreen() {
  const selectedCurrency = useAppStore((s) => s.selectedCurrency);
  const amountInput = useAppStore((s) => s.amountInput);
  const settings = useAppStore((s) => s.settings);
  const rates = useAppStore((s) => s.rates);
  const isRefreshingRates = useAppStore((s) => s.isRefreshingRates);
  const walletSession = useAppStore((s) => s.walletSession);
  const chargeNote = useAppStore((s) => s.chargeNote);
  const setSelectedCurrency = useAppStore((s) => s.setSelectedCurrency);
  const setChargeNote = useAppStore((s) => s.setChargeNote);
  const onKeypadDigit = useAppStore((s) => s.onKeypadDigit);
  const onKeypadClear = useAppStore((s) => s.onKeypadClear);
  const addPayment = useAppStore((s) => s.addPayment);
  const inputRef = useRef<TextInput>(null);

  const [showQr, setShowQr] = useState(false);

  const state = useAppStore.getState();
  const parsedAmount = getParsedFiatAmount(state);
  const ratePerUsdc = getActiveRatePerUsdc(state);
  const usdcEquivalent = getComputedUsdcEquivalent(state);

  const recipientAddress = settings.merchantWalletAddress || walletSession.publicKeyBase58;

  const solanaPayUrl = useMemo(() => {
    if (!recipientAddress || usdcEquivalent <= 0) return '';
    return buildSolanaPayUrl(
      recipientAddress, usdcEquivalent,
      settings.merchantName,
      chargeNote || `${formatFiatAmount(selectedCurrency, parsedAmount)} charge`,
      `anypay:${Date.now()}`
    );
  }, [recipientAddress, usdcEquivalent, settings.merchantName, chargeNote, selectedCurrency, parsedAmount]);

  const handleAmountChange = (text: string) => {
    const cleaned = text.replace(/[^0-9.]/g, '');
    if (cleaned.split('.').length > 2) return;
    const parts = cleaned.split('.');
    if (parts[1] && parts[1].length > 2) return;
    onKeypadClear();
    for (const ch of cleaned) onKeypadDigit(ch);
  };

  const handleCharge = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
    if (!recipientAddress) {
      Alert.alert('No Wallet', 'Connect your wallet or set a merchant address in Settings.');
      return;
    }
    if (parsedAmount <= 0) return;
    setShowQr(true);
    addPayment({
      id: `ap_${Date.now()}`,
      referenceKey: Math.random().toString(36).slice(2, 16),
      merchantName: settings.merchantName,
      merchantAddress: recipientAddress,
      fiatAmount: parsedAmount,
      fiatCurrency: selectedCurrency,
      exchangeRatePerUsdc: ratePerUsdc,
      baseUsdcAmount: usdcEquivalent,
      totalUsdcAmount: usdcEquivalent,
      tipPercent: 0,
      tipUsdcAmount: 0,
      note: chargeNote,
      status: 'pending',
      splits: [],
      paidLegs: [],
      txSignature: null,
      webhookStatus: 'not_sent',
      createdAtMillis: Date.now(),
    });
  };

  const handleShare = async () => {
    if (!solanaPayUrl) return;
    try {
      await Share.share({
        message: `Pay ${formatFiatAmount(selectedCurrency, parsedAmount)} (${usdcEquivalent.toFixed(2)} USDC) via AnyPay:\n${solanaPayUrl}`,
      });
    } catch {}
  };

  const handleNewCharge = () => {
    setShowQr(false);
    onKeypadClear();
    setChargeNote('');
  };

  if (showQr && solanaPayUrl) {
    return (
      <ScrollView style={styles.root} contentContainerStyle={styles.qrContent} showsVerticalScrollIndicator={false}>
        <View style={styles.qrCard}>
          <Text style={styles.qrTitle}>Scan to Pay</Text>
          <Text style={styles.qrSub}>{settings.merchantName}</Text>

          <View style={styles.qrFrame}>
            <QRCode value={solanaPayUrl} size={200} backgroundColor="#FFFFFF" color="#1A1A2E" />
          </View>

          <View style={styles.qrAmountRow}>
            <Text style={styles.qrFiat}>{formatFiatAmount(selectedCurrency, parsedAmount)}</Text>
            <Text style={styles.qrUsdc}>{usdcEquivalent.toFixed(2)} USDC</Text>
          </View>

          {chargeNote ? <Text style={styles.qrNote}>{chargeNote}</Text> : null}
          <GaslessBadge />
        </View>

        <View style={styles.qrActions}>
          <Pressable style={{ flex: 1 }} onPress={handleShare}>
            <LinearGradient
              colors={[...Gradients.accent]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 0 }}
              style={styles.gradientBtn}
            >
              <Text style={styles.gradientBtnText}>Share Link</Text>
            </LinearGradient>
          </Pressable>
          <Pressable style={styles.outlineBtn} onPress={handleNewCharge}>
            <Text style={styles.outlineBtnText}>New Charge</Text>
          </Pressable>
        </View>

        <CoinGeckoAttribution sourceStatus={rates.sourceLabel} />
        <View style={{ height: 40 }} />
      </ScrollView>
    );
  }

  return (
    <ScrollView style={styles.root} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
      {/* Currency selector */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.currencyStrip}>
        {FIAT_CURRENCIES.map((c) => {
          const selected = c.code === selectedCurrency.code;
          return (
            <Pressable
              key={c.code}
              onPress={() => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); setSelectedCurrency(c); }}
              style={[styles.currencyChip, selected && styles.currencyChipActive]}
            >
              <Text style={[styles.currencyText, selected && styles.currencyTextActive]}>
                {c.symbol} {c.code}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>

      {/* Amount input card */}
      <Pressable style={styles.amountCard} onPress={() => inputRef.current?.focus()}>
        <Text style={styles.toLabel}>{settings.merchantName}</Text>
        <View style={styles.amountRow}>
          <Text style={styles.symbol}>{selectedCurrency.symbol}</Text>
          <TextInput
            ref={inputRef}
            style={styles.amountInput}
            value={amountInput === '0' ? '' : amountInput}
            onChangeText={handleAmountChange}
            placeholder="0"
            placeholderTextColor={Colors.textMuted}
            keyboardType="decimal-pad"
            maxLength={10}
            selectionColor={Colors.accent}
          />
        </View>
      </Pressable>

      {/* Note */}
      <TextInput
        style={styles.noteInput}
        value={chargeNote}
        onChangeText={setChargeNote}
        placeholder="Add a note (optional)"
        placeholderTextColor={Colors.textMuted}
        maxLength={64}
        returnKeyType="done"
      />

      {/* Info rows */}
      <View style={styles.infoSection}>
        <View style={styles.infoRow}>
          <Text style={styles.infoLabel}>Merchant receives</Text>
          <Text style={styles.infoValue}>{usdcEquivalent.toFixed(2)} USDC</Text>
        </View>
        <View style={styles.infoRow}>
          <Text style={styles.infoLabel}>Exchange rate</Text>
          <Text style={styles.infoValueMuted}>
            1 USDC = {selectedCurrency.symbol}{ratePerUsdc.toFixed(2)}
          </Text>
        </View>
        <CoinGeckoAttribution sourceStatus={isRefreshingRates ? 'Updating...' : rates.sourceLabel} />
      </View>

      {/* Charge button */}
      <Pressable disabled={parsedAmount <= 0} onPress={handleCharge}>
        <LinearGradient
          colors={parsedAmount > 0 ? [...Gradients.accent] : [Colors.bgCard, Colors.bgCard]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 0 }}
          style={[styles.chargeBtn, parsedAmount <= 0 && styles.chargeBtnOff]}
        >
          <Text style={[styles.chargeBtnText, parsedAmount <= 0 && { color: Colors.textMuted }]}>
            {parsedAmount > 0 ? `Charge ${formatFiatAmount(selectedCurrency, parsedAmount)}` : 'Enter amount'}
          </Text>
        </LinearGradient>
      </Pressable>

      <View style={{ height: 40 }} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: Colors.bg },
  content: { paddingHorizontal: 20, paddingTop: 12, gap: 18 },
  qrContent: { paddingHorizontal: 20, paddingTop: 20, gap: 20, alignItems: 'center' },

  currencyStrip: { gap: 8 },
  currencyChip: {
    paddingHorizontal: 16, paddingVertical: 10, borderRadius: 20,
    backgroundColor: Colors.bgCard, borderWidth: 1, borderColor: Colors.border,
  },
  currencyChipActive: { backgroundColor: Colors.accent, borderColor: Colors.accent },
  currencyText: { fontFamily: Fonts.semiBold, fontSize: 14, color: Colors.textSecondary },
  currencyTextActive: { color: '#FFFFFF' },

  amountCard: {
    backgroundColor: Colors.bgCard, borderRadius: 24, borderWidth: 1, borderColor: Colors.border,
    paddingHorizontal: 24, paddingVertical: 28, ...Shadows.soft,
  },
  toLabel: { fontFamily: Fonts.medium, fontSize: 13, color: Colors.textMuted, marginBottom: 8 },
  amountRow: { flexDirection: 'row', alignItems: 'baseline' },
  symbol: { fontFamily: Fonts.extraBold, fontSize: 40, color: Colors.textPrimary, marginRight: 2 },
  amountInput: {
    flex: 1, fontFamily: Fonts.extraBold, fontSize: 52,
    color: Colors.textPrimary, padding: 0, includeFontPadding: false,
  },

  noteInput: {
    height: 48, borderRadius: 14, backgroundColor: Colors.bgCard,
    borderWidth: 1, borderColor: Colors.border,
    paddingHorizontal: 16, fontFamily: Fonts.regular, fontSize: 15, color: Colors.textPrimary,
  },

  infoSection: { gap: 10, paddingHorizontal: 4 },
  infoRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  infoLabel: { fontFamily: Fonts.regular, fontSize: 14, color: Colors.textMuted },
  infoValue: { fontFamily: Fonts.bold, fontSize: 15, color: Colors.green },
  infoValueMuted: { fontFamily: Fonts.medium, fontSize: 14, color: Colors.textSecondary },

  chargeBtn: { height: 56, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  chargeBtnOff: { borderWidth: 1, borderColor: Colors.border },
  chargeBtnText: { fontFamily: Fonts.bold, fontSize: 17, color: '#FFFFFF' },

  qrCard: {
    backgroundColor: Colors.bgCard, borderRadius: 28, padding: 28,
    alignItems: 'center', gap: 12, width: '100%',
    borderWidth: 1, borderColor: Colors.border, ...Shadows.medium,
  },
  qrTitle: { fontFamily: Fonts.bold, fontSize: 22, color: Colors.white },
  qrSub: { fontFamily: Fonts.medium, fontSize: 14, color: Colors.textSecondary },
  qrFrame: { padding: 16, borderRadius: 16, backgroundColor: '#FFFFFF', marginVertical: 8 },
  qrAmountRow: { alignItems: 'center', gap: 4 },
  qrFiat: { fontFamily: Fonts.extraBold, fontSize: 30, color: Colors.white },
  qrUsdc: { fontFamily: Fonts.semiBold, fontSize: 16, color: Colors.green },
  qrNote: { fontFamily: Fonts.regular, fontSize: 14, color: Colors.textSecondary },

  qrActions: { flexDirection: 'row', gap: 12, width: '100%' },
  gradientBtn: { height: 50, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  gradientBtnText: { fontFamily: Fonts.bold, fontSize: 16, color: '#FFFFFF' },
  outlineBtn: {
    flex: 1, height: 50, borderRadius: 16,
    borderWidth: 1, borderColor: Colors.borderLight, alignItems: 'center', justifyContent: 'center',
  },
  outlineBtnText: { fontFamily: Fonts.semiBold, fontSize: 16, color: Colors.textPrimary },
});
