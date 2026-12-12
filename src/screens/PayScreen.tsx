import React, { useState, useCallback, useMemo } from 'react';
import {
  View,
  Text,
  ScrollView,
  StyleSheet,
  Pressable,
  Alert,
  RefreshControl,
  Modal,
  TextInput,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Keyboard,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { CameraView, useCameraPermissions } from 'expo-camera';
import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import { Colors, Gradients, Shadows } from '../theme/colors';
import { Fonts } from '../theme/typography';
import { ReceiptModal } from '../components/ReceiptModal';
import { CloseIcon, CopyIcon, ScanIcon, SendIcon } from '../components/Icons';
import {
  useAppStore,
  getActiveRatePerUsdc,
} from '../store/useAppStore';
import {
  FIAT_CURRENCIES,
  Payment,
  formatFiatAmount,
  formatTokenQty,
} from '../types';
import {
  isValidSolanaAddress,
  shortenAddress,
  signAndSendTransfer,
} from '../services/wallet';
import { KNOWN_MINTS, NATIVE_SOL_MINT } from '../services/solana';

interface ParsedSolanaPay {
  recipient: string;
  amount?: string;
  splToken?: string;
  label?: string;
  message?: string;
  memo?: string;
  reference?: string;
}

function parsePaymentInput(rawData: string): ParsedSolanaPay | null {
  const data = rawData.trim();
  if (!data) return null;

  if (data.toLowerCase().startsWith('solana:')) {
    try {
      const withoutScheme = data.slice(7);
      const [recipientPart, queryString] = withoutScheme.split('?');
      if (!isValidSolanaAddress(recipientPart)) return null;

      const params: Record<string, string> = {};
      if (queryString) {
        queryString.split('&').forEach((pair) => {
          const eqIdx = pair.indexOf('=');
          if (eqIdx === -1) return;
          const key = decodeURIComponent(pair.slice(0, eqIdx));
          const value = decodeURIComponent(pair.slice(eqIdx + 1).replace(/\+/g, ' '));
          if (key && value) params[key] = value;
        });
      }

      return {
        recipient: recipientPart,
        amount: params.amount,
        splToken: params['spl-token'],
        label: params.label,
        message: params.message,
        memo: params.memo,
        reference: params.reference,
      };
    } catch {
      return null;
    }
  }

  if (isValidSolanaAddress(data)) {
    return { recipient: data };
  }

  return null;
}

export function PayScreen() {
  const tokens = useAppStore((s) => s.customerTokens);
  const payments = useAppStore((s) => s.payments);
  const walletSession = useAppStore((s) => s.walletSession);
  const settings = useAppStore((s) => s.settings);
  const rates = useAppStore((s) => s.rates);
  const selectedCurrency = useAppStore((s) => s.selectedCurrency);
  const isConnecting = useAppStore((s) => s.isConnectingWallet);

  const connectRealWallet = useAppStore((s) => s.connectRealWallet);
  const refreshTokens = useAppStore((s) => s.refreshTokens);
  const refreshOnChainActivity = useAppStore((s) => s.refreshOnChainActivity);
  const addPayment = useAppStore((s) => s.addPayment);

  const [permission, requestPermission] = useCameraPermissions();
  const [scannerOpen, setScannerOpen] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [paying, setPaying] = useState(false);

  // Unified Pay form state (works for both QR scan & direct send)
  const [recipient, setRecipient] = useState('');
  const [merchantLabel, setMerchantLabel] = useState('');
  const [amountInput, setAmountInput] = useState('');
  const [memoInput, setMemoInput] = useState('');
  const [referenceKey, setReferenceKey] = useState('');
  const [lockedSplMint, setLockedSplMint] = useState<string | null>(null);
  const [selectedMint, setSelectedMint] = useState<string>(NATIVE_SOL_MINT);

  const [receiptPayment, setReceiptPayment] = useState<Payment | null>(null);

  const sortedTokens = useMemo(
    () => [...tokens].sort((a, b) => b.usdBalance - a.usdBalance || b.balance - a.balance),
    [tokens]
  );

  // Real recent sent recipients (deduplicated)
  const recentRecipients = useMemo(() => {
    const seen = new Set<string>();
    const list: Array<{ address: string; label: string }> = [];
    for (const p of payments) {
      if (p.direction === 'sent' && !seen.has(p.merchantAddress)) {
        seen.add(p.merchantAddress);
        list.push({
          address: p.merchantAddress,
          label: p.merchantName || shortenAddress(p.merchantAddress, 4),
        });
      }
      if (list.length >= 6) break;
    }
    return list;
  }, [payments]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await refreshTokens();
    } finally {
      setRefreshing(false);
    }
  }, [refreshTokens]);

  const applyParsedPayment = (parsed: ParsedSolanaPay) => {
    setRecipient(parsed.recipient);
    setMerchantLabel(parsed.label ?? '');
    if (parsed.amount) setAmountInput(parsed.amount);
    if (parsed.message || parsed.memo) setMemoInput(parsed.message || parsed.memo || '');
    setReferenceKey(parsed.reference ?? '');
    if (parsed.splToken) {
      setLockedSplMint(parsed.splToken);
      setSelectedMint(parsed.splToken);
    } else {
      setLockedSplMint(null);
      setSelectedMint(NATIVE_SOL_MINT);
    }
  };

  const clearForm = () => {
    setRecipient('');
    setMerchantLabel('');
    setAmountInput('');
    setMemoInput('');
    setReferenceKey('');
    setLockedSplMint(null);
  };

  const openScanner = async () => {
    Keyboard.dismiss();
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    if (!permission?.granted) {
      const result = await requestPermission();
      if (!result.granted) {
        Alert.alert(
          'Camera Permission Needed',
          'Allow camera access in Android Settings to scan QR codes, or paste a Solana Pay link / address directly.'
        );
        return;
      }
    }
    setScanning(false);
    setScannerOpen(true);
  };

  const handlePaste = async () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    const clip = (await Clipboard.getStringAsync()).trim();
    const parsed = parsePaymentInput(clip);
    if (parsed) {
      applyParsedPayment(parsed);
    } else {
      Alert.alert(
        'Nothing Valid on Clipboard',
        'Copy a Solana Pay link (solana:...) or a valid Solana wallet address first.'
      );
    }
  };

  const handleBarcodeScan = ({ data }: { data: string }) => {
    if (scanning) return;
    setScanning(true);
    const parsed = parsePaymentInput(data);
    if (parsed) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      applyParsedPayment(parsed);
      setScannerOpen(false);
    } else {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      Alert.alert('Unrecognized QR', 'Please scan a Solana Pay QR code or Solana wallet address.');
      setTimeout(() => setScanning(false), 1800);
    }
  };

  const activeMint = lockedSplMint ?? selectedMint;
  const activeTokenInfo = useMemo(() => {
    const owned = sortedTokens.find((t) => t.mintAddress === activeMint);
    if (owned) {
      return {
        symbol: owned.symbol,
        decimals: owned.decimals,
        isNative: owned.isNative,
        mintAddress: owned.mintAddress,
        balance: owned.balance,
        usdPrice: owned.usdPrice,
        isOwned: true,
      };
    }
    const known = KNOWN_MINTS[activeMint];
    const isNative = !activeMint || activeMint === NATIVE_SOL_MINT;
    return {
      symbol: isNative ? 'SOL' : (known?.symbol ?? activeMint.slice(0, 4).toUpperCase()),
      decimals: isNative ? 9 : known?.decimals,
      isNative,
      mintAddress: isNative ? NATIVE_SOL_MINT : activeMint,
      balance: 0,
      usdPrice: isNative ? 0 : known?.symbol === 'USDC' || known?.symbol === 'USDT' ? 1 : 0,
      isOwned: false,
    };
  }, [activeMint, sortedTokens]);

  const recipientTrimmed = recipient.trim();
  const recipientValid = isValidSolanaAddress(recipientTrimmed);
  const numericAmount = parseFloat(amountInput) || 0;
  const usdValue =
    activeTokenInfo.symbol === 'USDC' || activeTokenInfo.symbol === 'USDT'
      ? numericAmount
      : numericAmount * activeTokenInfo.usdPrice;
  const activeFiatRate = getActiveRatePerUsdc(rates, selectedCurrency);
  const fiatValue = usdValue * activeFiatRate;
  const insufficientBalance =
    walletSession.connected && activeTokenInfo.isOwned && numericAmount > activeTokenInfo.balance;

  const canPay =
    walletSession.connected &&
    recipientValid &&
    numericAmount > 0 &&
    !insufficientBalance &&
    !paying;

  const handleSetMax = () => {
    if (!activeTokenInfo.isOwned) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    const maxVal = activeTokenInfo.isNative
      ? Math.max(activeTokenInfo.balance - 0.001, 0)
      : activeTokenInfo.balance;
    setAmountInput(
      maxVal > 0 ? String(Number(maxVal.toFixed(Math.min(activeTokenInfo.decimals ?? 6, 6)))) : '0'
    );
  };

  const handlePayNow = async () => {
    Keyboard.dismiss();
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);

    if (!walletSession.connected) {
      connectRealWallet();
      return;
    }
    if (!canPay) return;

    setPaying(true);
    try {
      const splMint = activeTokenInfo.isNative ? undefined : activeTokenInfo.mintAddress;
      const result = await signAndSendTransfer({
        cluster: settings.cluster,
        recipientBase58: recipientTrimmed,
        uiAmount: numericAmount,
        splMint,
        decimals: activeTokenInfo.decimals,
        referenceBase58: referenceKey || undefined,
        memo: memoInput.trim() || undefined,
        authToken: walletSession.authToken || undefined,
        customRpcUrl: settings.customRpcUrl,
      });

      if (result.success) {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        const paymentRecord: Payment = {
          id: `pay_${Date.now()}`,
          referenceKey: referenceKey || result.signature,
          direction: 'sent',
          merchantName: merchantLabel || shortenAddress(recipientTrimmed, 6),
          merchantAddress: recipientTrimmed,
          fiatAmount: fiatValue > 0 ? Number(fiatValue.toFixed(2)) : usdValue,
          fiatCurrency: fiatValue > 0 ? selectedCurrency : FIAT_CURRENCIES[0],
          exchangeRatePerUsdc: activeFiatRate,
          tokenSymbol: activeTokenInfo.symbol,
          mintAddress: splMint,
          tokenAmount: numericAmount,
          totalUsdcAmount: usdValue,
          note: memoInput.trim(),
          status: 'paid',
          txSignature: result.signature,
          cluster: settings.cluster,
          createdAtMillis: Date.now(),
        };

        addPayment(paymentRecord);
        clearForm();
        setReceiptPayment(paymentRecord);
        refreshTokens();
        refreshOnChainActivity();
      } else {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
        Alert.alert('Payment Failed', result.error || 'Transaction was not completed.');
      }
    } catch (err: any) {
      Alert.alert('Payment Error', err?.message || 'Unexpected error sending transaction.');
    } finally {
      setPaying(false);
    }
  };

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
        {/* Top Instant Actions Bar (Clean, compact — NO giant wireframe scan box!) */}
        <View style={styles.quickActionRow}>
          <Pressable
            onPress={openScanner}
            style={({ pressed }) => [{ flex: 1 }, pressed && { opacity: 0.85 }]}
          >
            <LinearGradient
              colors={[...Gradients.accent]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 0 }}
              style={styles.scanPillBtn}
            >
              <ScanIcon size={19} color={Colors.textOnAccent} />
              <Text style={styles.scanPillText}>Scan QR Code</Text>
            </LinearGradient>
          </Pressable>

          <Pressable
            onPress={handlePaste}
            style={({ pressed }) => [styles.pastePillBtn, pressed && { opacity: 0.78 }]}
          >
            <CopyIcon size={17} color={Colors.emerald} />
            <Text style={styles.pastePillText}>Paste</Text>
          </Pressable>
        </View>

        {/* Recent Sent Recipients (only shown when real history exists) */}
        {recentRecipients.length > 0 ? (
          <View style={styles.recentBlock}>
            <Text style={styles.blockLabel}>Recent Recipients</Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.recentStrip}
            >
              {recentRecipients.map((r) => (
                <Pressable
                  key={r.address}
                  onPress={() => {
                    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                    setRecipient(r.address);
                    setMerchantLabel(r.label);
                    setLockedSplMint(null);
                    setReferenceKey('');
                  }}
                  style={({ pressed }) => [styles.recentChip, pressed && { opacity: 0.75 }]}
                >
                  <View style={styles.recentAvatar}>
                    <Text style={styles.recentAvatarText}>
                      {r.label.slice(0, 2).toUpperCase()}
                    </Text>
                  </View>
                  <Text style={styles.recentName} numberOfLines={1}>
                    {r.label}
                  </Text>
                </Pressable>
              ))}
            </ScrollView>
          </View>
        ) : null}

        {/* Unified Pay Card */}
        <View style={styles.payCard}>
          <View style={styles.cardHeader}>
            <Text style={styles.cardTitle}>
              {merchantLabel ? `Pay ${merchantLabel}` : 'Send Payment'}
            </Text>
            {recipient || amountInput ? (
              <Pressable
                onPress={() => {
                  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                  clearForm();
                }}
                style={({ pressed }) => [pressed && { opacity: 0.6 }]}
              >
                <Text style={styles.clearText}>Reset</Text>
              </Pressable>
            ) : null}
          </View>

          {/* Recipient Input */}
          <View style={styles.fieldGroup}>
            <Text style={styles.fieldLabel}>Recipient Wallet</Text>
            <View
              style={[
                styles.inputWrap,
                recipientTrimmed.length > 0 && !recipientValid && styles.inputWrapError,
              ]}
            >
              <TextInput
                style={styles.recipientInput}
                value={recipient}
                onChangeText={(t) => {
                  const parsed = parsePaymentInput(t);
                  if (parsed && t.toLowerCase().startsWith('solana:')) {
                    applyParsedPayment(parsed);
                  } else {
                    setRecipient(t);
                    setReferenceKey('');
                    setLockedSplMint(null);
                  }
                }}
                placeholder="Solana address or solana:... link"
                placeholderTextColor={Colors.textMuted}
                autoCapitalize="none"
                autoCorrect={false}
              />
              <Pressable
                onPress={openScanner}
                style={({ pressed }) => [styles.inlineIconBtn, pressed && { opacity: 0.65 }]}
                hitSlop={6}
              >
                <ScanIcon size={17} color={Colors.emerald} />
              </Pressable>
            </View>
            {recipientTrimmed.length > 0 && !recipientValid ? (
              <Text style={styles.errorText}>Enter a valid Solana base58 address</Text>
            ) : null}
          </View>

          {/* Asset Picker */}
          <View style={styles.fieldGroup}>
            <View style={styles.labelRow}>
              <Text style={styles.fieldLabel}>
                {lockedSplMint ? 'Requested Asset (Solana Pay)' : 'Pay With'}
              </Text>
              {activeTokenInfo.isOwned ? (
                <Text style={styles.balHint}>
                  Balance: {formatTokenQty(activeTokenInfo.balance)} {activeTokenInfo.symbol}
                </Text>
              ) : null}
            </View>

            {lockedSplMint ? (
              <View style={styles.lockedAssetPill}>
                <Text style={styles.lockedAssetText}>{activeTokenInfo.symbol}</Text>
                <Text style={styles.lockedAssetMint}>
                  {shortenAddress(lockedSplMint, 6)}
                </Text>
              </View>
            ) : sortedTokens.length > 0 ? (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.assetStrip}
              >
                {sortedTokens.map((t) => {
                  const active = selectedMint === t.mintAddress;
                  return (
                    <Pressable
                      key={t.mintAddress}
                      onPress={() => {
                        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                        setSelectedMint(t.mintAddress);
                      }}
                      style={({ pressed }) => [
                        styles.assetChip,
                        active && styles.assetChipActive,
                        pressed && { opacity: 0.78 },
                      ]}
                    >
                      <Text
                        style={[
                          styles.assetSymbol,
                          active && { color: Colors.textOnAccent },
                        ]}
                      >
                        {t.symbol}
                      </Text>
                      <Text
                        style={[
                          styles.assetBal,
                          active && { color: Colors.onEmeraldSecondary },
                        ]}
                      >
                        {formatTokenQty(t.balance)}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
            ) : (
              <Text style={styles.connectHint}>
                Connect your wallet below to select from your SOL & SPL balances.
              </Text>
            )}
          </View>

          {/* Amount Input */}
          <View style={styles.fieldGroup}>
            <View style={styles.labelRow}>
              <Text style={styles.fieldLabel}>Amount ({activeTokenInfo.symbol})</Text>
              {activeTokenInfo.isOwned && activeTokenInfo.balance > 0 ? (
                <Pressable
                  onPress={handleSetMax}
                  style={({ pressed }) => [pressed && { opacity: 0.6 }]}
                >
                  <Text style={styles.maxLink}>MAX</Text>
                </Pressable>
              ) : null}
            </View>

            <View
              style={[
                styles.amountBox,
                insufficientBalance && styles.inputWrapError,
              ]}
            >
              <TextInput
                style={styles.amountField}
                value={amountInput}
                onChangeText={(t) => setAmountInput(t.replace(/[^0-9.]/g, ''))}
                placeholder="0.00"
                placeholderTextColor={Colors.textMuted}
                keyboardType="decimal-pad"
                returnKeyType="done"
                selectionColor={Colors.emerald}
              />
              <Text style={styles.amountTokenTag}>{activeTokenInfo.symbol}</Text>
            </View>

            {insufficientBalance ? (
              <Text style={styles.errorText}>
                Insufficient {activeTokenInfo.symbol} balance
              </Text>
            ) : usdValue > 0 ? (
              <Text style={styles.fiatPreview}>
                ≈ ${usdValue.toFixed(2)} USD
                {selectedCurrency.code !== 'USD'
                  ? ` · ${formatFiatAmount(selectedCurrency, fiatValue)}`
                  : ''}
              </Text>
            ) : null}
          </View>

          {/* Optional Note */}
          <View style={styles.fieldGroup}>
            <Text style={styles.fieldLabel}>Note / Memo (optional)</Text>
            <TextInput
              style={styles.noteInput}
              value={memoInput}
              onChangeText={setMemoInput}
              placeholder="What is this payment for?"
              placeholderTextColor={Colors.textMuted}
              maxLength={100}
              returnKeyType="done"
            />
          </View>

          {/* Summary */}
          <View style={styles.summaryRowBox}>
            <View style={styles.summaryRow}>
              <Text style={styles.summaryLabel}>Network</Text>
              <Text
                style={[
                  styles.summaryVal,
                  { color: settings.cluster === 'devnet' ? Colors.amber : Colors.emerald },
                ]}
              >
                Solana {settings.cluster === 'devnet' ? 'Devnet' : 'Mainnet'}
              </Text>
            </View>
            <View style={styles.summaryRow}>
              <Text style={styles.summaryLabel}>Estimated Network Fee</Text>
              <Text style={styles.summaryVal}>~0.000005 SOL</Text>
            </View>
          </View>

          {/* Action CTA */}
          {!walletSession.connected ? (
            <Pressable
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
                connectRealWallet();
              }}
              disabled={isConnecting}
              style={({ pressed }) => [pressed && !isConnecting && { opacity: 0.88 }]}
            >
              <LinearGradient
                colors={[...Gradients.accent]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
                style={styles.payCta}
              >
                {isConnecting ? (
                  <ActivityIndicator color={Colors.textOnAccent} />
                ) : (
                  <Text style={styles.payCtaText}>Connect Wallet to Pay</Text>
                )}
              </LinearGradient>
            </Pressable>
          ) : (
            <Pressable
              disabled={!canPay}
              onPress={handlePayNow}
              style={({ pressed }) => [pressed && canPay && { opacity: 0.88 }]}
            >
              <LinearGradient
                colors={canPay ? [...Gradients.accent] : [Colors.bgCardLight, Colors.bgCardLight]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
                style={styles.payCta}
              >
                {paying ? (
                  <View style={styles.ctaInner}>
                    <ActivityIndicator color={Colors.textOnAccent} size="small" />
                    <Text style={styles.payCtaText}>Confirming on Solana...</Text>
                  </View>
                ) : (
                  <View style={styles.ctaInner}>
                    <SendIcon
                      size={17}
                      color={canPay ? Colors.textOnAccent : Colors.textMuted}
                    />
                    <Text style={[styles.payCtaText, !canPay && { color: Colors.textMuted }]}>
                      {numericAmount > 0
                        ? `Pay ${formatTokenQty(numericAmount)} ${activeTokenInfo.symbol}`
                        : 'Enter Recipient & Amount'}
                    </Text>
                  </View>
                )}
              </LinearGradient>
            </Pressable>
          )}
        </View>

        <View style={{ height: 30 }} />
      </ScrollView>

      {/* Fullscreen Camera Scanner Modal */}
      <Modal
        visible={scannerOpen}
        animationType="slide"
        onRequestClose={() => setScannerOpen(false)}
      >
        <View style={styles.cameraContainer}>
          <CameraView
            style={styles.camera}
            facing="back"
            barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
            onBarcodeScanned={handleBarcodeScan}
          />
          <View style={styles.cameraOverlay} pointerEvents="none">
            <View style={styles.cameraFrame}>
              <View style={[styles.camCorner, styles.camTL]} />
              <View style={[styles.camCorner, styles.camTR]} />
              <View style={[styles.camCorner, styles.camBL]} />
              <View style={[styles.camCorner, styles.camBR]} />
            </View>
            <Text style={styles.cameraHint}>Point at any Solana Pay QR code</Text>
          </View>
          <Pressable
            style={({ pressed }) => [styles.closeCamBtn, pressed && { opacity: 0.75 }]}
            onPress={() => setScannerOpen(false)}
          >
            <CloseIcon size={18} color="#FFFFFF" />
            <Text style={styles.closeCamText}>Close</Text>
          </Pressable>
        </View>
      </Modal>

      <ReceiptModal payment={receiptPayment} onClose={() => setReceiptPayment(null)} />
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: Colors.bg },
  content: { paddingHorizontal: 16, paddingTop: 10, gap: 16 },

  quickActionRow: { flexDirection: 'row', gap: 10 },
  scanPillBtn: {
    height: 50,
    borderRadius: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    ...Shadows.glow,
  },
  scanPillText: { fontFamily: Fonts.bold, fontSize: 15, color: Colors.textOnAccent },
  pastePillBtn: {
    width: 106,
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
  pastePillText: { fontFamily: Fonts.semiBold, fontSize: 14, color: Colors.textPrimary },

  recentBlock: { gap: 8 },
  blockLabel: { fontFamily: Fonts.semiBold, fontSize: 12, color: Colors.textMuted, paddingHorizontal: 2 },
  recentStrip: { gap: 10 },
  recentChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: Colors.bgCard,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: Colors.border,
    paddingLeft: 6,
    paddingRight: 14,
    paddingVertical: 6,
    maxWidth: 160,
  },
  recentAvatar: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: Colors.emeraldBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  recentAvatarText: { fontFamily: Fonts.bold, fontSize: 11, color: Colors.emerald },
  recentName: { fontFamily: Fonts.semiBold, fontSize: 12, color: Colors.textPrimary, flexShrink: 1 },

  payCard: {
    backgroundColor: Colors.bgCard,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: 20,
    gap: 16,
    ...Shadows.soft,
  },
  cardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  cardTitle: { fontFamily: Fonts.bold, fontSize: 18, color: Colors.textPrimary },
  clearText: { fontFamily: Fonts.semiBold, fontSize: 13, color: Colors.emerald },

  fieldGroup: { gap: 7 },
  labelRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  fieldLabel: { fontFamily: Fonts.semiBold, fontSize: 12, color: Colors.textSecondary },
  balHint: { fontFamily: Fonts.medium, fontSize: 12, color: Colors.textMuted },
  maxLink: {
    fontFamily: Fonts.bold,
    fontSize: 11,
    color: Colors.emerald,
    backgroundColor: Colors.emeraldBg,
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 8,
  },

  inputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 50,
    borderRadius: 14,
    backgroundColor: Colors.bgInput,
    borderWidth: 1,
    borderColor: Colors.border,
    paddingLeft: 14,
    paddingRight: 8,
    gap: 8,
  },
  inputWrapError: { borderColor: Colors.red },
  recipientInput: {
    flex: 1,
    fontFamily: Fonts.mono,
    fontSize: 12,
    color: Colors.textPrimary,
  },
  inlineIconBtn: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: Colors.emeraldBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  errorText: { fontFamily: Fonts.medium, fontSize: 12, color: Colors.red },

  assetStrip: { gap: 8 },
  assetChip: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 14,
    backgroundColor: Colors.bgCardLight,
    borderWidth: 1,
    borderColor: Colors.border,
    gap: 2,
  },
  assetChipActive: { backgroundColor: Colors.emerald, borderColor: Colors.emerald },
  assetSymbol: { fontFamily: Fonts.bold, fontSize: 13, color: Colors.textPrimary },
  assetBal: { fontFamily: Fonts.regular, fontSize: 11, color: Colors.textMuted },
  connectHint: { fontFamily: Fonts.regular, fontSize: 12, color: Colors.textMuted },

  lockedAssetPill: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: Colors.emeraldBg,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  lockedAssetText: { fontFamily: Fonts.bold, fontSize: 14, color: Colors.emerald },
  lockedAssetMint: { fontFamily: Fonts.mono, fontSize: 11, color: Colors.textSecondary },

  amountBox: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 60,
    borderRadius: 16,
    backgroundColor: Colors.bgInput,
    borderWidth: 1,
    borderColor: Colors.border,
    paddingHorizontal: 16,
    gap: 10,
  },
  amountField: {
    flex: 1,
    fontFamily: Fonts.extraBold,
    fontSize: 28,
    color: Colors.textPrimary,
    padding: 0,
  },
  amountTokenTag: {
    fontFamily: Fonts.bold,
    fontSize: 14,
    color: Colors.emerald,
    backgroundColor: Colors.emeraldBg,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 10,
  },
  fiatPreview: { fontFamily: Fonts.medium, fontSize: 12, color: Colors.textSecondary },

  noteInput: {
    height: 46,
    borderRadius: 14,
    backgroundColor: Colors.bgInput,
    borderWidth: 1,
    borderColor: Colors.border,
    paddingHorizontal: 14,
    fontFamily: Fonts.regular,
    fontSize: 14,
    color: Colors.textPrimary,
  },

  summaryRowBox: {
    backgroundColor: Colors.bgCardLight,
    borderRadius: 14,
    padding: 13,
    gap: 7,
  },
  summaryRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  summaryLabel: { fontFamily: Fonts.regular, fontSize: 12, color: Colors.textSecondary },
  summaryVal: { fontFamily: Fonts.semiBold, fontSize: 12, color: Colors.textPrimary },

  payCta: {
    height: 54,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ctaInner: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  payCtaText: { fontFamily: Fonts.bold, fontSize: 16, color: Colors.textOnAccent },

  cameraContainer: { flex: 1, backgroundColor: '#000' },
  camera: { flex: 1 },
  cameraOverlay: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center' },
  cameraFrame: { width: 240, height: 240, position: 'relative' },
  camCorner: { position: 'absolute', width: 40, height: 40, borderColor: Colors.emerald },
  camTL: { top: 0, left: 0, borderTopWidth: 3.5, borderLeftWidth: 3.5, borderTopLeftRadius: 10 },
  camTR: { top: 0, right: 0, borderTopWidth: 3.5, borderRightWidth: 3.5, borderTopRightRadius: 10 },
  camBL: { bottom: 0, left: 0, borderBottomWidth: 3.5, borderLeftWidth: 3.5, borderBottomLeftRadius: 10 },
  camBR: { bottom: 0, right: 0, borderBottomWidth: 3.5, borderRightWidth: 3.5, borderBottomRightRadius: 10 },
  cameraHint: { fontFamily: Fonts.medium, fontSize: 15, color: '#FFFFFF', marginTop: 24 },
  closeCamBtn: {
    position: 'absolute',
    bottom: 50,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(11,13,18,0.82)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.22)',
    borderRadius: 24,
    paddingHorizontal: 26,
    paddingVertical: 13,
  },
  closeCamText: { fontFamily: Fonts.bold, fontSize: 15, color: '#FFFFFF' },
});
