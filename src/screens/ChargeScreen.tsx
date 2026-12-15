import React, { useRef, useState, useEffect, useMemo } from 'react';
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
  KeyboardAvoidingView,
  Platform,
  Keyboard,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import QRCode from 'react-native-qrcode-svg';
import { Colors, Gradients, Shadows } from '../theme/colors';
import { Fonts } from '../theme/typography';
import { CoinGeckoAttribution } from '../components/CoinGeckoAttribution';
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
import { isValidSolanaAddress } from '../services/wallet';
import * as api from '../services/api';
import {
  getNfcStatus,
  startNfcBroadcast,
  stopNfcBroadcast,
} from '../services/nfc';

const PRESETS_BY_CURRENCY: Record<string, number[]> = {
  USD: [5, 10, 25, 50, 100],
  NGN: [1000, 2500, 5000, 10000, 25000],
  GBP: [5, 10, 20, 50, 100],
  EUR: [5, 10, 25, 50, 100],
  PHP: [100, 250, 500, 1000, 2500],
};

const TIP_OPTIONS = [0, 10, 15, 20] as const;

function sanitizeDecimalInput(raw: string): string {
  const cleaned = raw.replace(/[^0-9.]/g, '');
  if (!cleaned) return '';
  const firstDot = cleaned.indexOf('.');
  if (firstDot === -1) {
    return cleaned.slice(0, 8);
  }
  const intPart = cleaned.slice(0, firstDot).slice(0, 8) || '0';
  const decPart = cleaned.slice(firstDot + 1).replace(/\./g, '').slice(0, 2);
  return `${intPart}.${decPart}`;
}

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
  const selectedCurrency = useAppStore((s) => s.selectedCurrency);
  const amountInput = useAppStore((s) => s.amountInput);
  const settings = useAppStore((s) => s.settings);
  const rates = useAppStore((s) => s.rates);
  const isRefreshingRates = useAppStore((s) => s.isRefreshingRates);
  const walletSession = useAppStore((s) => s.walletSession);
  const chargeNote = useAppStore((s) => s.chargeNote);
  const payments = useAppStore((s) => s.payments);

  const setSelectedCurrency = useAppStore((s) => s.setSelectedCurrency);
  const setAmountInput = useAppStore((s) => s.setAmountInput);
  const setChargeNote = useAppStore((s) => s.setChargeNote);
  const setSettingsOpen = useAppStore((s) => s.setSettingsOpen);
  const addPayment = useAppStore((s) => s.addPayment);
  const updatePayment = useAppStore((s) => s.updatePayment);
  const refreshTokens = useAppStore((s) => s.refreshTokens);

  const inputRef = useRef<TextInput>(null);
  const [tipPercent, setTipPercent] = useState<number>(0);
  const [creatingCharge, setCreatingCharge] = useState(false);
  const [activeChargeId, setActiveChargeId] = useState<string | null>(null);
  const [activeQrUrl, setActiveQrUrl] = useState<string>('');
  const [activeTxRequestUrl, setActiveTxRequestUrl] = useState<string>('');
  const [qrMode, setQrMode] = useState<'smart' | 'standard'>('smart');
  const [copiedLink, setCopiedLink] = useState(false);
  const [nfcBroadcasting, setNfcBroadcasting] = useState(false);
  const [receiptPayment, setReceiptPayment] = useState<Payment | null>(null);

  const activeCharge = useMemo(
    () => (activeChargeId ? payments.find((p) => p.id === activeChargeId) ?? null : null),
    [activeChargeId, payments]
  );

  const subtotalFiat = getParsedFiatAmount(amountInput);
  const tipFiat = subtotalFiat * (tipPercent / 100);
  const totalFiat = subtotalFiat + tipFiat;
  const ratePerUsdc = getActiveRatePerUsdc(rates, selectedCurrency);
  const totalUsdc = ratePerUsdc > 0 ? totalFiat / ratePerUsdc : 0;
  const hasLiveRate = ratePerUsdc > 0;

  const presets = PRESETS_BY_CURRENCY[selectedCurrency.code] ?? PRESETS_BY_CURRENCY.USD;
  const recipientAddress = settings.merchantWalletAddress.trim() || walletSession.publicKeyBase58;
  const usdcMint = USDC_MINT_BY_CLUSTER[settings.cluster];

  const activeSolanaPayUrl = useMemo(() => {
    if (activeQrUrl) return activeQrUrl;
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
  }, [activeCharge, activeQrUrl]);

  // Poll backend GET /api/payments/:id (server checks Helius RPC & fires webhooks)
  useEffect(() => {
    if (!activeCharge || activeCharge.status === 'paid' || activeCharge.status === 'expired') {
      return;
    }

    let cancelled = false;
    const poll = async () => {
      if (cancelled) return;
      try {
        const res = await api.getPaymentStatus(activeCharge.id, settings.backendBaseUrl);
        if (cancelled || !res.payment) return;
        if (res.payment.status === 'paid' && res.payment.txSignature) {
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
          updatePayment(activeCharge.id, {
            status: 'paid',
            txSignature: res.payment.txSignature,
          });
          refreshTokens();
        } else if (res.payment.status !== activeCharge.status) {
          updatePayment(activeCharge.id, { status: res.payment.status });
        }
      } catch {
        // Keep polling on transient error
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
    settings.backendBaseUrl,
    updatePayment,
    refreshTokens,
  ]);

  const handleAmountTextChange = (text: string) => {
    const sanitized = sanitizeDecimalInput(text);
    setAmountInput(sanitized === '' ? '0' : sanitized);
  };

  const handleSelectPreset = (val: number) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    Keyboard.dismiss();
    setAmountInput(String(val));
  };

  const handleCharge = async () => {
    Keyboard.dismiss();
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);

    if (!recipientAddress || !isValidSolanaAddress(recipientAddress)) {
      Alert.alert(
        'Merchant Wallet Required',
        'Connect your wallet on Home or enter a Settlement Wallet Address in Settings before creating a charge.',
        [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Open Settings', onPress: () => setSettingsOpen(true) },
        ]
      );
      return;
    }
    if (totalFiat <= 0 || totalUsdc <= 0 || creatingCharge) return;

    setCreatingCharge(true);
    try {
      const created = await api.createPaymentOnBackend(
        {
          merchantAddress: recipientAddress,
          merchantName: settings.merchantName.trim() || 'Merchant',
          fiatAmount: subtotalFiat,
          fiatCurrencyCode: selectedCurrency.code,
          tipPercent,
          note: chargeNote.trim(),
          webhookUrl: settings.defaultWebhookUrl.trim() || undefined,
          cluster: settings.cluster,
        },
        settings.backendBaseUrl
      );

      const bp = created.payment;
      const newPayment: Payment = {
        id: bp.id,
        referenceKey: bp.referenceKey,
        direction: 'received',
        merchantName: bp.merchantName,
        merchantAddress: bp.merchantAddress,
        fiatAmount: bp.fiatAmount,
        fiatCurrency: selectedCurrency,
        exchangeRatePerUsdc: bp.exchangeRatePerUsdc,
        tokenSymbol: bp.tokenSymbol,
        mintAddress: bp.mintAddress || usdcMint,
        tokenAmount: bp.tokenAmount,
        totalUsdcAmount: bp.totalUsdcAmount,
        note: bp.note,
        status: bp.status,
        txSignature: bp.txSignature,
        cluster: bp.cluster,
        createdAtMillis: bp.createdAtMillis,
        expiresAtMillis: bp.expiresAtMillis,
      };

      addPayment(newPayment);
      setActiveQrUrl(created.solanaPayUrl);
      setActiveTxRequestUrl(
        created.solanaPayTxRequestUrl ||
          `solana:${api.resolveApiBaseUrl(settings.backendBaseUrl)}/api/solana-pay/${newPayment.id}`
      );
      setQrMode(settings.cluster === 'mainnet-beta' ? 'smart' : 'standard');
      setActiveChargeId(newPayment.id);
    } catch (err: any) {
      Alert.alert('Unable to Create Charge', err?.message || 'Could not reach AnyPay backend.');
    } finally {
      setCreatingCharge(false);
    }
  };

  const webCheckoutUrl = activeCharge
    ? `${api.resolveApiBaseUrl(settings.backendBaseUrl)}/pay/${activeCharge.id}`
    : '';

  const handleCopyLink = async () => {
    if (!webCheckoutUrl) return;
    await Clipboard.setStringAsync(webCheckoutUrl);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 1800);
  };

  const handleShare = async () => {
    if (!activeCharge) return;
    try {
      await Share.share({
        message: `Pay ${formatFiatAmount(activeCharge.fiatCurrency, activeCharge.fiatAmount)} (${activeCharge.tokenAmount.toFixed(2)} USDC) to ${activeCharge.merchantName}:\n${webCheckoutUrl}`,
      });
    } catch {
      // Dismissed
    }
  };

  const handleNewCharge = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    stopNfcBroadcast();
    setNfcBroadcasting(false);
    setActiveChargeId(null);
    setActiveQrUrl('');
    setActiveTxRequestUrl('');
    setAmountInput('0');
    setChargeNote('');
    setTipPercent(0);
  };

  // Broadcast active Solana Pay invoice over Android NFC HCE (Tap-to-Pay!)
  useEffect(() => {
    let active = true;
    const shouldBroadcast =
      Boolean(activeCharge && activeSolanaPayUrl) &&
      activeCharge?.status !== 'paid' &&
      activeCharge?.status !== 'expired';

    if (shouldBroadcast && activeSolanaPayUrl) {
      getNfcStatus().then(async (st) => {
        if (!active) return;
        if (st.supported && st.enabled) {
          const ok = await startNfcBroadcast(activeSolanaPayUrl);
          if (active) setNfcBroadcasting(ok);
        } else {
          setNfcBroadcasting(false);
        }
      });
    } else {
      stopNfcBroadcast();
      setNfcBroadcasting(false);
    }

    return () => {
      active = false;
      stopNfcBroadcast();
    };
  }, [activeCharge?.id, activeCharge?.status, activeSolanaPayUrl]);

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
            {isPaid ? 'Payment Confirmed' : isExpired ? 'Request Expired' : 'Tap Phone or Scan QR'}
          </Text>
          <Text style={styles.qrSub}>{activeCharge.merchantName}</Text>

          {!isPaid && !isExpired && nfcBroadcasting ? (
            <View style={styles.nfcBadge}>
              <View style={styles.nfcDot} />
              <Text style={styles.nfcBadgeText}>
                NFC Tap-to-Pay Ready · Touch buyer's phone here
              </Text>
            </View>
          ) : null}

          {isPaid ? (
            <View style={styles.confirmedCircle}>
              <CheckIcon size={44} color={Colors.emerald} strokeWidth={3} />
            </View>
          ) : (
            <>
              {activeTxRequestUrl ? (
                <View style={styles.qrModeRow}>
                  <Pressable
                    onPress={() => {
                      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                      setQrMode('smart');
                    }}
                    style={[styles.qrModePill, qrMode === 'smart' && styles.qrModePillActive]}
                  >
                    <Text style={[styles.qrModeText, qrMode === 'smart' && styles.qrModeTextActive]}>
                      Smart QR (Any Token)
                    </Text>
                  </Pressable>
                  <Pressable
                    onPress={() => {
                      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                      setQrMode('standard');
                    }}
                    style={[styles.qrModePill, qrMode === 'standard' && styles.qrModePillActive]}
                  >
                    <Text style={[styles.qrModeText, qrMode === 'standard' && styles.qrModeTextActive]}>
                      Standard QR (USDC)
                    </Text>
                  </Pressable>
                </View>
              ) : null}
              <View style={styles.qrFrame}>
                <QRCode
                  value={qrMode === 'smart' && activeTxRequestUrl ? activeTxRequestUrl : activeSolanaPayUrl}
                  size={204}
                  backgroundColor="#FFFFFF"
                  color="#0B0D12"
                />
              </View>
              <Text style={styles.qrModeHint}>
                {qrMode === 'smart' && activeTxRequestUrl
                  ? 'Solana Pay Transaction Request · External wallets auto-swap SOL/any token → USDC'
                  : 'Standard Solana Pay Transfer · Direct USDC transfer or AnyPay Swap/Split-Pay'}
              </Text>
            </>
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
                <ActivityIndicator size="small" color={Colors.emerald} />
                <Text style={styles.watcherText}>
                  {activeCharge.status === 'confirming'
                    ? 'Confirming transaction on Solana...'
                    : `Listening on Solana ${activeCharge.cluster === 'devnet' ? 'Devnet' : 'Mainnet'}...`}
                </Text>
              </>
            ) : isPaid ? (
              <Text style={[styles.watcherText, { color: Colors.emerald }]}>
                Settled on-chain · Verified via Solana Pay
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
                colors={[...Gradients.accent]}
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
                  <CheckIcon size={17} color={Colors.emerald} />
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
                  <ShareIcon size={16} color={Colors.textOnAccent} />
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

        <CoinGeckoAttribution variant="banner" />
        <View style={{ height: 32 }} />

        <ReceiptModal payment={receiptPayment} onClose={() => setReceiptPayment(null)} />
      </ScrollView>
    );
  }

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

        {/* Native Decimal Amount Card */}
        <Pressable style={styles.amountCard} onPress={() => inputRef.current?.focus()}>
          <View style={styles.amountHeaderRow}>
            <Text style={styles.toLabel} numberOfLines={1}>
              {settings.merchantName.trim() && settings.merchantName.trim() !== 'My Store'
                ? settings.merchantName.trim()
                : 'AnyPay Merchant'}
            </Text>
            {subtotalFiat > 0 ? (
              <Pressable
                onPress={() => {
                  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                  setAmountInput('0');
                  setTipPercent(0);
                }}
                style={({ pressed }) => [pressed && { opacity: 0.6 }]}
                hitSlop={8}
              >
                <Text style={styles.clearLink}>Clear</Text>
              </Pressable>
            ) : null}
          </View>

          <View style={styles.amountRow}>
            <Text style={styles.symbol}>{selectedCurrency.symbol}</Text>
            <TextInput
              ref={inputRef}
              style={styles.amountInput}
              value={amountInput === '0' ? '' : amountInput}
              onChangeText={handleAmountTextChange}
              placeholder="0.00"
              placeholderTextColor={Colors.textMuted}
              keyboardType="decimal-pad"
              returnKeyType="done"
              maxLength={11}
              selectionColor={Colors.emerald}
            />
          </View>

          <View style={styles.usdcSubRow}>
            <Text style={styles.usdcPillText}>
              {hasLiveRate ? `≈ ${totalUsdc.toFixed(2)} USDC` : 'Waiting for live rate...'}
            </Text>
            <Text style={styles.rateInline}>
              {hasLiveRate
                ? `1 USDC = ${selectedCurrency.symbol}${ratePerUsdc.toFixed(2)}`
                : 'Offline'}
            </Text>
          </View>
        </Pressable>

        {/* Quick-Amount Presets */}
        <View style={styles.sectionBlock}>
          <Text style={styles.blockLabel}>Quick Amount</Text>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.chipRow}
          >
            {presets.map((preset) => {
              const active = subtotalFiat === preset;
              return (
                <Pressable
                  key={preset}
                  onPress={() => handleSelectPreset(preset)}
                  style={({ pressed }) => [
                    styles.presetChip,
                    active && styles.presetChipActive,
                    pressed && { opacity: 0.78 },
                  ]}
                >
                  <Text style={[styles.presetText, active && styles.presetTextActive]}>
                    {selectedCurrency.symbol}
                    {preset.toLocaleString()}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        </View>

        {/* Optional Tip Selector (Emerald active state — NO black buttons!) */}
        <View style={styles.sectionBlock}>
          <View style={styles.blockHeader}>
            <Text style={styles.blockLabel}>Add Tip</Text>
            {tipPercent > 0 && subtotalFiat > 0 ? (
              <Text style={styles.tipPreview}>
                +{formatFiatAmount(selectedCurrency, tipFiat)}
              </Text>
            ) : null}
          </View>
          <View style={styles.tipRow}>
            {TIP_OPTIONS.map((pct) => {
              const active = tipPercent === pct;
              return (
                <Pressable
                  key={pct}
                  onPress={() => {
                    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                    setTipPercent(pct);
                  }}
                  style={({ pressed }) => [
                    styles.tipChip,
                    active && styles.tipChipActive,
                    pressed && { opacity: 0.78 },
                  ]}
                >
                  <Text style={[styles.tipText, active && styles.tipTextActive]}>
                    {pct === 0 ? 'No Tip' : `${pct}%`}
                  </Text>
                </Pressable>
              );
            })}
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

        {/* Breakdown when tip is added */}
        {tipPercent > 0 && subtotalFiat > 0 ? (
          <View style={styles.breakdownCard}>
            <View style={styles.breakdownRow}>
              <Text style={styles.breakdownLabel}>Subtotal</Text>
              <Text style={styles.breakdownVal}>
                {formatFiatAmount(selectedCurrency, subtotalFiat)}
              </Text>
            </View>
            <View style={styles.breakdownRow}>
              <Text style={styles.breakdownLabel}>Tip ({tipPercent}%)</Text>
              <Text style={styles.breakdownVal}>
                {formatFiatAmount(selectedCurrency, tipFiat)}
              </Text>
            </View>
            <View style={styles.breakdownDivider} />
            <View style={styles.breakdownRow}>
              <Text style={styles.breakdownTotalLabel}>Total Charge</Text>
              <Text style={styles.breakdownTotalVal}>
                {formatFiatAmount(selectedCurrency, totalFiat)} · {totalUsdc.toFixed(2)} USDC
              </Text>
            </View>
          </View>
        ) : null}

        {/* Charge CTA */}
        <Pressable
          disabled={totalFiat <= 0 || !hasLiveRate}
          onPress={handleCharge}
          style={({ pressed }) => [pressed && totalFiat > 0 && hasLiveRate && { opacity: 0.88 }]}
        >
          <LinearGradient
            colors={
              totalFiat > 0 && hasLiveRate
                ? [...Gradients.accent]
                : [Colors.bgCardLight, Colors.bgCardLight]
            }
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 0 }}
            style={[styles.chargeBtn, (totalFiat <= 0 || !hasLiveRate) && styles.chargeBtnOff]}
          >
            <Text
              style={[
                styles.chargeBtnText,
                (totalFiat <= 0 || !hasLiveRate) && { color: Colors.textMuted },
              ]}
            >
              {!hasLiveRate
                ? 'Connect internet for live rates'
                : totalFiat > 0
                  ? `Charge ${formatFiatAmount(selectedCurrency, totalFiat)}`
                  : 'Enter amount'}
            </Text>
          </LinearGradient>
        </Pressable>

        <View style={styles.footerRow}>
          <CoinGeckoAttribution variant="badge" />
        </View>

        <View style={{ height: 32 }} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: Colors.bg },
  content: { paddingHorizontal: 16, paddingTop: 10, gap: 16 },
  qrContent: { paddingHorizontal: 16, paddingTop: 14, gap: 16, alignItems: 'center' },

  currencyStrip: { gap: 8 },
  currencyChip: {
    paddingHorizontal: 15,
    paddingVertical: 9,
    borderRadius: 20,
    backgroundColor: Colors.bgCard,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  currencyChipActive: { backgroundColor: Colors.emerald, borderColor: Colors.emerald },
  currencyText: { fontFamily: Fonts.semiBold, fontSize: 13, color: Colors.textSecondary },
  currencyTextActive: { color: Colors.textOnAccent },

  amountCard: {
    backgroundColor: Colors.bgCard,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: Colors.border,
    paddingHorizontal: 22,
    paddingVertical: 22,
    gap: 10,
    ...Shadows.soft,
  },
  amountHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  toLabel: { fontFamily: Fonts.medium, fontSize: 13, color: Colors.textMuted, flex: 1 },
  clearLink: { fontFamily: Fonts.semiBold, fontSize: 13, color: Colors.emerald },
  amountRow: { flexDirection: 'row', alignItems: 'baseline' },
  symbol: { fontFamily: Fonts.extraBold, fontSize: 38, color: Colors.textPrimary, marginRight: 4 },
  amountInput: {
    flex: 1,
    fontFamily: Fonts.extraBold,
    fontSize: 48,
    color: Colors.textPrimary,
    padding: 0,
    includeFontPadding: false,
    letterSpacing: -1,
  },
  usdcSubRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: Colors.border,
  },
  usdcPillText: { fontFamily: Fonts.bold, fontSize: 14, color: Colors.emerald },
  rateInline: { fontFamily: Fonts.regular, fontSize: 12, color: Colors.textMuted },

  sectionBlock: { gap: 8 },
  blockHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  blockLabel: { fontFamily: Fonts.semiBold, fontSize: 13, color: Colors.textSecondary },
  tipPreview: { fontFamily: Fonts.bold, fontSize: 13, color: Colors.emerald },
  chipRow: { gap: 8 },
  presetChip: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 14,
    backgroundColor: Colors.bgCard,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  presetChipActive: { backgroundColor: Colors.emeraldBg, borderColor: Colors.emerald },
  presetText: { fontFamily: Fonts.semiBold, fontSize: 14, color: Colors.textPrimary },
  presetTextActive: { color: Colors.emerald },

  tipRow: { flexDirection: 'row', gap: 8 },
  tipChip: {
    flex: 1,
    height: 42,
    borderRadius: 14,
    backgroundColor: Colors.bgCard,
    borderWidth: 1,
    borderColor: Colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tipChipActive: { backgroundColor: Colors.emerald, borderColor: Colors.emerald },
  tipText: { fontFamily: Fonts.semiBold, fontSize: 13, color: Colors.textSecondary },
  tipTextActive: { color: Colors.textOnAccent, fontFamily: Fonts.bold },

  noteInput: {
    height: 48,
    borderRadius: 14,
    backgroundColor: Colors.bgCard,
    borderWidth: 1,
    borderColor: Colors.border,
    paddingHorizontal: 16,
    fontFamily: Fonts.regular,
    fontSize: 14,
    color: Colors.textPrimary,
  },

  breakdownCard: {
    backgroundColor: Colors.bgCard,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: 14,
    gap: 8,
  },
  breakdownRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  breakdownLabel: { fontFamily: Fonts.regular, fontSize: 13, color: Colors.textMuted },
  breakdownVal: { fontFamily: Fonts.semiBold, fontSize: 13, color: Colors.textPrimary },
  breakdownDivider: { height: 1, backgroundColor: Colors.border },
  breakdownTotalLabel: { fontFamily: Fonts.bold, fontSize: 14, color: Colors.textPrimary },
  breakdownTotalVal: { fontFamily: Fonts.bold, fontSize: 14, color: Colors.emerald },

  chargeBtn: {
    height: 56,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chargeBtnOff: { borderWidth: 1, borderColor: Colors.border },
  chargeBtnText: { fontFamily: Fonts.bold, fontSize: 17, color: Colors.textOnAccent },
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
  nfcBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: Colors.emeraldBg,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 7,
  },
  nfcDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: Colors.emerald,
  },
  nfcBadgeText: {
    fontFamily: Fonts.semiBold,
    fontSize: 12,
    color: Colors.emeraldDark,
  },
  qrModeRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 4,
  },
  qrModePill: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: Colors.bgCardLight,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  qrModePillActive: {
    backgroundColor: Colors.emeraldBg,
    borderColor: Colors.emerald,
  },
  qrModeText: {
    fontFamily: Fonts.semiBold,
    fontSize: 11,
    color: Colors.textSecondary,
  },
  qrModeTextActive: {
    color: Colors.emeraldDark,
  },
  qrModeHint: {
    fontFamily: Fonts.regular,
    fontSize: 11,
    color: Colors.textMuted,
    textAlign: 'center',
    paddingHorizontal: 8,
  },
  qrFrame: {
    padding: 16,
    borderRadius: 18,
    backgroundColor: '#FFFFFF',
    marginVertical: 6,
  },
  confirmedCircle: {
    width: 96,
    height: 96,
    borderRadius: 48,
    backgroundColor: Colors.emeraldBg,
    alignItems: 'center',
    justifyContent: 'center',
    marginVertical: 20,
  },
  qrAmountRow: { alignItems: 'center', gap: 3 },
  qrFiat: { fontFamily: Fonts.extraBold, fontSize: 30, color: Colors.textPrimary },
  qrUsdc: { fontFamily: Fonts.bold, fontSize: 16, color: Colors.emerald },
  qrNote: { fontFamily: Fonts.regular, fontSize: 14, color: Colors.textSecondary, textAlign: 'center' },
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
  gradientBtnText: { fontFamily: Fonts.bold, fontSize: 15, color: Colors.textOnAccent },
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
