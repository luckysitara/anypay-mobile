import React, { useState, useEffect, useMemo } from 'react';
import {
  View,
  Text,
  ScrollView,
  StyleSheet,
  Pressable,
  TextInput,
  Share,
  Alert,
  ActivityIndicator,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import QRCode from 'react-native-qrcode-svg';
import { useNavigation } from '@react-navigation/native';
import type { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import type { RootTabParamList } from '../../App';
import { Colors, Gradients, Shadows } from '../theme/colors';
import { Fonts } from '../theme/typography';
import { CoinGeckoAttribution } from '../components/CoinGeckoAttribution';
import { KeypadButton } from '../components/KeypadButton';
import { ReceiptModal } from '../components/ReceiptModal';
import { CheckIcon, CopyIcon, ShareIcon } from '../components/Icons';
import {
  useAppStore,
  getParsedFiatAmount,
  getActiveRatePerUsdc,
} from '../store/useAppStore';
import {
  FIAT_CURRENCIES,
  Payment,
  USDC_MINT_BY_CLUSTER,
  formatFiatAmount,
} from '../types';
import { generateReferenceKey, isValidSolanaAddress } from '../services/wallet';
import { checkReferenceOnChain } from '../services/solana';
import * as api from '../services/api';

function buildSolanaPayUrl(params: {
  recipientAddress: string;
  usdcAmount: number;
  usdcMint: string;
  referenceKey: string;
  label: string;
  message: string;
  memo: string;
}): string {
  const qs = new URLSearchParams();
  qs.set('amount', params.usdcAmount.toFixed(6));
  qs.set('spl-token', params.usdcMint);
  qs.set('reference', params.referenceKey);
  if (params.label) qs.set('label', params.label);
  if (params.message) qs.set('message', params.message);
  if (params.memo) qs.set('memo', params.memo);
  return `solana:${params.recipientAddress}?${qs.toString()}`;
}

export function ChargeScreen() {
  const navigation = useNavigation<BottomTabNavigationProp<RootTabParamList>>();
  const selectedCurrency = useAppStore((s) => s.selectedCurrency);
  const amountInput = useAppStore((s) => s.amountInput);
  const settings = useAppStore((s) => s.settings);
  const rates = useAppStore((s) => s.rates);
  const isRefreshingRates = useAppStore((s) => s.isRefreshingRates);
  const walletSession = useAppStore((s) => s.walletSession);
  const chargeNote = useAppStore((s) => s.chargeNote);
  const payments = useAppStore((s) => s.payments);

  const setSelectedCurrency = useAppStore((s) => s.setSelectedCurrency);
  const setChargeNote = useAppStore((s) => s.setChargeNote);
  const onKeypadDigit = useAppStore((s) => s.onKeypadDigit);
  const onKeypadBackspace = useAppStore((s) => s.onKeypadBackspace);
  const onKeypadClear = useAppStore((s) => s.onKeypadClear);
  const addPayment = useAppStore((s) => s.addPayment);
  const updatePayment = useAppStore((s) => s.updatePayment);
  const refreshTokens = useAppStore((s) => s.refreshTokens);

  const [activeChargeId, setActiveChargeId] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);
  const [receiptPayment, setReceiptPayment] = useState<Payment | null>(null);

  const activeCharge = useMemo(
    () => (activeChargeId ? payments.find((p) => p.id === activeChargeId) ?? null : null),
    [activeChargeId, payments]
  );

  const parsedAmount = getParsedFiatAmount(amountInput);
  const ratePerUsdc = getActiveRatePerUsdc(rates, selectedCurrency);
  const usdcEquivalent = ratePerUsdc > 0 ? parsedAmount / ratePerUsdc : 0;

  const recipientAddress = settings.merchantWalletAddress.trim() || walletSession.publicKeyBase58;
  const usdcMint = USDC_MINT_BY_CLUSTER[settings.cluster];

  const activeSolanaPayUrl = useMemo(() => {
    if (!activeCharge) return '';
    return buildSolanaPayUrl({
      recipientAddress: activeCharge.merchantAddress,
      usdcAmount: activeCharge.tokenAmount,
      usdcMint: activeCharge.mintAddress || USDC_MINT_BY_CLUSTER[activeCharge.cluster],
      referenceKey: activeCharge.referenceKey,
      label: activeCharge.merchantName,
      message:
        activeCharge.note ||
        `${formatFiatAmount(activeCharge.fiatCurrency, activeCharge.fiatAmount)} charge`,
      memo: `anypay:${activeCharge.id}`,
    });
  }, [activeCharge]);

  // Poll Solana RPC on-chain for confirmation via Solana Pay reference key
  useEffect(() => {
    if (!activeCharge || activeCharge.status === 'paid' || activeCharge.status === 'expired') {
      return;
    }

    let cancelled = false;
    const poll = async () => {
      if (cancelled) return;
      if (activeCharge.expiresAtMillis && Date.now() > activeCharge.expiresAtMillis) {
        updatePayment(activeCharge.id, { status: 'expired' });
        return;
      }

      const check = await checkReferenceOnChain(
        activeCharge.referenceKey,
        activeCharge.cluster,
        settings.customRpcUrl
      );
      if (cancelled) return;

      if (check.confirmed && check.signature) {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        updatePayment(activeCharge.id, {
          status: 'paid',
          txSignature: check.signature,
        });
        refreshTokens();
      } else if (check.found && activeCharge.status === 'pending') {
        updatePayment(activeCharge.id, { status: 'confirming' });
      }
    };

    const interval = setInterval(poll, 3000);
    poll();
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [
    activeCharge?.id,
    activeCharge?.status,
    activeCharge?.referenceKey,
    activeCharge?.cluster,
    activeCharge?.expiresAtMillis,
    settings.customRpcUrl,
    updatePayment,
    refreshTokens,
  ]);

  const handleCharge = async () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
    if (!recipientAddress || !isValidSolanaAddress(recipientAddress)) {
      Alert.alert(
        'Merchant Wallet Required',
        'Connect your wallet or enter a valid Merchant Wallet Address in Settings before creating a charge.',
        [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Open Settings', onPress: () => navigation.navigate('Settings') },
        ]
      );
      return;
    }
    if (parsedAmount <= 0 || usdcEquivalent <= 0) return;

    const paymentId = `ap_${Date.now()}`;
    const referenceKey = generateReferenceKey();
    const now = Date.now();

    const newPayment: Payment = {
      id: paymentId,
      referenceKey,
      direction: 'received',
      merchantName: settings.merchantName.trim() || 'Merchant',
      merchantAddress: recipientAddress,
      fiatAmount: parsedAmount,
      fiatCurrency: selectedCurrency,
      exchangeRatePerUsdc: ratePerUsdc,
      tokenSymbol: 'USDC',
      mintAddress: usdcMint,
      tokenAmount: Number(usdcEquivalent.toFixed(6)),
      totalUsdcAmount: Number(usdcEquivalent.toFixed(6)),
      note: chargeNote.trim(),
      status: 'pending',
      txSignature: null,
      cluster: settings.cluster,
      createdAtMillis: now,
      expiresAtMillis: now + 15 * 60_000, // 15-minute checkout window
    };

    addPayment(newPayment);
    setActiveChargeId(paymentId);

    // Register with optional merchant backend if configured
    if (settings.backendBaseUrl.trim()) {
      api
        .registerPaymentOnBackend(settings.backendBaseUrl.trim(), {
          merchantAddress: recipientAddress,
          referenceKey,
          usdcAmount: newPayment.tokenAmount,
          fiatAmount: newPayment.fiatAmount,
          fiatCurrencyCode: selectedCurrency.code,
          note: newPayment.note,
          merchantName: newPayment.merchantName,
          webhookUrl: settings.defaultWebhookUrl.trim() || undefined,
        })
        .catch(() => {
          // On-chain Solana Pay polling continues even if optional backend is unreachable
        });
    }
  };

  const handleCopyLink = async () => {
    if (!activeSolanaPayUrl) return;
    await Clipboard.setStringAsync(activeSolanaPayUrl);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 1800);
  };

  const handleShare = async () => {
    if (!activeSolanaPayUrl || !activeCharge) return;
    try {
      await Share.share({
        message: `Pay ${formatFiatAmount(activeCharge.fiatCurrency, activeCharge.fiatAmount)} (${activeCharge.tokenAmount.toFixed(2)} USDC) to ${activeCharge.merchantName}:\n${activeSolanaPayUrl}`,
      });
    } catch {
      // Dismissed
    }
  };

  const handleNewCharge = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setActiveChargeId(null);
    onKeypadClear();
    setChargeNote('');
  };

  if (activeCharge && activeSolanaPayUrl) {
    const isPaid = activeCharge.status === 'paid';
    const isExpired = activeCharge.status === 'expired';

    return (
      <ScrollView
        style={styles.root}
        contentContainerStyle={styles.qrContent}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.qrCard}>
          <Text style={styles.qrTitle}>
            {isPaid ? 'Payment Confirmed' : isExpired ? 'Request Expired' : 'Scan to Pay'}
          </Text>
          <Text style={styles.qrSub}>{activeCharge.merchantName}</Text>

          {isPaid ? (
            <View style={styles.confirmedCircle}>
              <CheckIcon size={44} color={Colors.green} strokeWidth={3} />
            </View>
          ) : (
            <View style={styles.qrFrame}>
              <QRCode
                value={activeSolanaPayUrl}
                size={204}
                backgroundColor="#FFFFFF"
                color="#1A1A2E"
              />
            </View>
          )}

          <View style={styles.qrAmountRow}>
            <Text style={styles.qrFiat}>
              {formatFiatAmount(activeCharge.fiatCurrency, activeCharge.fiatAmount)}
            </Text>
            <Text style={styles.qrUsdc}>{activeCharge.tokenAmount.toFixed(2)} USDC</Text>
          </View>

          {activeCharge.note ? <Text style={styles.qrNote}>{activeCharge.note}</Text> : null}

          <View style={styles.watcherRow}>
            {!isPaid && !isExpired ? (
              <>
                <ActivityIndicator size="small" color={Colors.accent} />
                <Text style={styles.watcherText}>
                  {activeCharge.status === 'confirming'
                    ? 'Confirming transaction on Solana...'
                    : `Listening on Solana ${activeCharge.cluster === 'devnet' ? 'Devnet' : 'Mainnet'}...`}
                </Text>
              </>
            ) : isPaid ? (
              <Text style={[styles.watcherText, { color: Colors.green }]}>
                Settled on-chain · Verified via Solana Pay reference
              </Text>
            ) : (
              <Text style={[styles.watcherText, { color: Colors.red }]}>
                Checkout timed out after 15 minutes
              </Text>
            )}
          </View>
        </View>

        <View style={styles.qrActions}>
          {isPaid ? (
            <Pressable
              style={({ pressed }) => [{ flex: 1 }, pressed && { opacity: 0.85 }]}
              onPress={() => setReceiptPayment(activeCharge)}
            >
              <LinearGradient
                colors={[...Gradients.greenAccent]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
                style={styles.gradientBtn}
              >
                <Text style={styles.gradientBtnText}>View Receipt</Text>
              </LinearGradient>
            </Pressable>
          ) : (
            <>
              <Pressable
                style={({ pressed }) => [styles.iconActionBtn, pressed && { opacity: 0.7 }]}
                onPress={handleCopyLink}
              >
                {copiedLink ? (
                  <CheckIcon size={17} color={Colors.green} />
                ) : (
                  <CopyIcon size={17} color={Colors.textPrimary} />
                )}
                <Text style={styles.outlineBtnText}>{copiedLink ? 'Copied' : 'Copy'}</Text>
              </Pressable>
              <Pressable
                style={({ pressed }) => [{ flex: 1 }, pressed && { opacity: 0.85 }]}
                onPress={handleShare}
              >
                <LinearGradient
                  colors={[...Gradients.accent]}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 0 }}
                  style={styles.gradientBtn}
                >
                  <ShareIcon size={16} color="#FFFFFF" />
                  <Text style={styles.gradientBtnText}>Share Link</Text>
                </LinearGradient>
              </Pressable>
            </>
          )}
        </View>

        <Pressable
          style={({ pressed }) => [styles.newChargeBtn, pressed && { opacity: 0.7 }]}
          onPress={handleNewCharge}
        >
          <Text style={styles.newChargeText}>New Charge</Text>
        </Pressable>

        <CoinGeckoAttribution sourceStatus={rates.sourceLabel} />
        <View style={{ height: 32 }} />

        <ReceiptModal payment={receiptPayment} onClose={() => setReceiptPayment(null)} />
      </ScrollView>
    );
  }

  return (
    <ScrollView
      style={styles.root}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
    >
      {/* Currency Selector */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.currencyStrip}
      >
        {FIAT_CURRENCIES.map((c) => {
          const selected = c.code === selectedCurrency.code;
          return (
            <Pressable
              key={c.code}
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                setSelectedCurrency(c);
              }}
              style={({ pressed }) => [
                styles.currencyChip,
                selected && styles.currencyChipActive,
                pressed && { opacity: 0.78 },
              ]}
            >
              <Text style={[styles.currencyText, selected && styles.currencyTextActive]}>
                {c.symbol} {c.code}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>

      {/* POS Display Card */}
      <View style={styles.amountCard}>
        <View style={styles.amountHeaderRow}>
          <Text style={styles.toLabel} numberOfLines={1}>
            {settings.merchantName.trim() || 'My Store'}
          </Text>
          {parsedAmount > 0 ? (
            <Pressable
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                onKeypadClear();
              }}
              style={({ pressed }) => [pressed && { opacity: 0.6 }]}
            >
              <Text style={styles.clearLink}>Clear</Text>
            </Pressable>
          ) : null}
        </View>

        <View style={styles.amountRow}>
          <Text style={styles.symbol}>{selectedCurrency.symbol}</Text>
          <Text
            style={[styles.amountDisplay, amountInput === '0' && { color: Colors.textMuted }]}
            numberOfLines={1}
            adjustsFontSizeToFit
          >
            {amountInput}
          </Text>
        </View>

        <View style={styles.usdcSubRow}>
          <Text style={styles.usdcPillText}>
            ≈ {usdcEquivalent.toFixed(2)} USDC
          </Text>
          <Text style={styles.rateInline}>
            1 USDC = {selectedCurrency.symbol}
            {ratePerUsdc.toFixed(2)}
          </Text>
        </View>
      </View>

      {/* Optional Note */}
      <TextInput
        style={styles.noteInput}
        value={chargeNote}
        onChangeText={setChargeNote}
        placeholder="Add item or order note (optional)"
        placeholderTextColor={Colors.textMuted}
        maxLength={64}
        returnKeyType="done"
      />

      {/* One-handed POS Numeric Keypad */}
      <View style={styles.keypad}>
        <View style={styles.keypadRow}>
          <KeypadButton label="1" onPress={() => onKeypadDigit('1')} />
          <KeypadButton label="2" onPress={() => onKeypadDigit('2')} />
          <KeypadButton label="3" onPress={() => onKeypadDigit('3')} />
        </View>
        <View style={styles.keypadRow}>
          <KeypadButton label="4" onPress={() => onKeypadDigit('4')} />
          <KeypadButton label="5" onPress={() => onKeypadDigit('5')} />
          <KeypadButton label="6" onPress={() => onKeypadDigit('6')} />
        </View>
        <View style={styles.keypadRow}>
          <KeypadButton label="7" onPress={() => onKeypadDigit('7')} />
          <KeypadButton label="8" onPress={() => onKeypadDigit('8')} />
          <KeypadButton label="9" onPress={() => onKeypadDigit('9')} />
        </View>
        <View style={styles.keypadRow}>
          <KeypadButton label="." onPress={() => onKeypadDigit('.')} />
          <KeypadButton label="0" onPress={() => onKeypadDigit('0')} />
          <KeypadButton
            label="⌫"
            isBackspace
            onPress={onKeypadBackspace}
            onLongPress={onKeypadClear}
          />
        </View>
      </View>

      {/* Charge CTA */}
      <Pressable
        disabled={parsedAmount <= 0}
        onPress={handleCharge}
        style={({ pressed }) => [pressed && parsedAmount > 0 && { opacity: 0.88 }]}
      >
        <LinearGradient
          colors={parsedAmount > 0 ? [...Gradients.accent] : [Colors.bgCardLight, Colors.bgCardLight]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 0 }}
          style={[styles.chargeBtn, parsedAmount <= 0 && styles.chargeBtnOff]}
        >
          <Text style={[styles.chargeBtnText, parsedAmount <= 0 && { color: Colors.textMuted }]}>
            {parsedAmount > 0
              ? `Charge ${formatFiatAmount(selectedCurrency, parsedAmount)}`
              : 'Enter amount'}
          </Text>
        </LinearGradient>
      </Pressable>

      <View style={styles.footerRow}>
        <CoinGeckoAttribution
          sourceStatus={isRefreshingRates ? 'Updating...' : rates.sourceLabel}
        />
      </View>

      <View style={{ height: 28 }} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: Colors.bg },
  content: { paddingHorizontal: 20, paddingTop: 10, gap: 14 },
  qrContent: { paddingHorizontal: 20, paddingTop: 16, gap: 16, alignItems: 'center' },

  currencyStrip: { gap: 8 },
  currencyChip: {
    paddingHorizontal: 15,
    paddingVertical: 9,
    borderRadius: 20,
    backgroundColor: Colors.bgCard,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  currencyChipActive: { backgroundColor: Colors.accent, borderColor: Colors.accent },
  currencyText: { fontFamily: Fonts.semiBold, fontSize: 13, color: Colors.textSecondary },
  currencyTextActive: { color: '#FFFFFF' },

  amountCard: {
    backgroundColor: Colors.bgCard,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: Colors.border,
    paddingHorizontal: 22,
    paddingVertical: 18,
    gap: 8,
    ...Shadows.soft,
  },
  amountHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  toLabel: { fontFamily: Fonts.medium, fontSize: 13, color: Colors.textMuted, flex: 1 },
  clearLink: { fontFamily: Fonts.semiBold, fontSize: 13, color: Colors.accent },
  amountRow: { flexDirection: 'row', alignItems: 'baseline' },
  symbol: { fontFamily: Fonts.extraBold, fontSize: 34, color: Colors.textPrimary, marginRight: 4 },
  amountDisplay: {
    flex: 1,
    fontFamily: Fonts.extraBold,
    fontSize: 44,
    color: Colors.textPrimary,
    letterSpacing: -1,
  },
  usdcSubRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingTop: 6,
    borderTopWidth: 1,
    borderTopColor: Colors.border,
  },
  usdcPillText: { fontFamily: Fonts.bold, fontSize: 14, color: Colors.green },
  rateInline: { fontFamily: Fonts.regular, fontSize: 12, color: Colors.textMuted },

  noteInput: {
    height: 46,
    borderRadius: 14,
    backgroundColor: Colors.bgCard,
    borderWidth: 1,
    borderColor: Colors.border,
    paddingHorizontal: 16,
    fontFamily: Fonts.regular,
    fontSize: 14,
    color: Colors.textPrimary,
  },

  keypad: { gap: 8 },
  keypadRow: { flexDirection: 'row', gap: 8 },

  chargeBtn: {
    height: 54,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chargeBtnOff: { borderWidth: 1, borderColor: Colors.border },
  chargeBtnText: { fontFamily: Fonts.bold, fontSize: 16, color: '#FFFFFF' },
  footerRow: { paddingHorizontal: 2 },

  qrCard: {
    backgroundColor: Colors.bgCard,
    borderRadius: 28,
    padding: 26,
    alignItems: 'center',
    gap: 10,
    width: '100%',
    borderWidth: 1,
    borderColor: Colors.border,
    ...Shadows.medium,
  },
  qrTitle: { fontFamily: Fonts.bold, fontSize: 22, color: Colors.textPrimary },
  qrSub: { fontFamily: Fonts.medium, fontSize: 14, color: Colors.textSecondary },
  qrFrame: {
    padding: 16,
    borderRadius: 18,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: Colors.border,
    marginVertical: 6,
  },
  confirmedCircle: {
    width: 96,
    height: 96,
    borderRadius: 48,
    backgroundColor: Colors.greenBg,
    alignItems: 'center',
    justifyContent: 'center',
    marginVertical: 20,
  },
  qrAmountRow: { alignItems: 'center', gap: 3 },
  qrFiat: { fontFamily: Fonts.extraBold, fontSize: 30, color: Colors.textPrimary },
  qrUsdc: { fontFamily: Fonts.bold, fontSize: 16, color: Colors.green },
  qrNote: { fontFamily: Fonts.regular, fontSize: 14, color: Colors.textSecondary },
  watcherRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 6,
    backgroundColor: Colors.bgCardLight,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
  },
  watcherText: { fontFamily: Fonts.medium, fontSize: 12, color: Colors.textSecondary },

  qrActions: { flexDirection: 'row', gap: 10, width: '100%' },
  gradientBtn: {
    height: 50,
    borderRadius: 16,
    flexDirection: 'row',
    gap: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  gradientBtnText: { fontFamily: Fonts.bold, fontSize: 15, color: '#FFFFFF' },
  iconActionBtn: {
    width: 112,
    height: 50,
    borderRadius: 16,
    backgroundColor: Colors.bgCard,
    borderWidth: 1,
    borderColor: Colors.borderLight,
    flexDirection: 'row',
    gap: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  outlineBtnText: { fontFamily: Fonts.semiBold, fontSize: 15, color: Colors.textPrimary },
  newChargeBtn: {
    width: '100%',
    height: 46,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: Colors.borderLight,
    backgroundColor: Colors.bgCard,
  },
  newChargeText: { fontFamily: Fonts.semiBold, fontSize: 15, color: Colors.textPrimary },
});
