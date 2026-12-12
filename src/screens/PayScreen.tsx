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
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { CameraView, useCameraPermissions } from 'expo-camera';
import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import { useNavigation } from '@react-navigation/native';
import type { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import type { RootTabParamList } from '../../App';
import { Colors, Gradients, Shadows } from '../theme/colors';
import { Fonts } from '../theme/typography';
import { CoinGeckoAttribution } from '../components/CoinGeckoAttribution';
import { TokenBadge } from '../components/TokenBadge';
import { SafetyPill } from '../components/SafetyPill';
import { ReceiptModal } from '../components/ReceiptModal';
import { CheckIcon, CopyIcon, ScanIcon } from '../components/Icons';
import { useAppStore } from '../store/useAppStore';
import {
  FIAT_CURRENCIES,
  Payment,
  WalletToken,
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

  // Also accept raw valid Solana addresses
  if (isValidSolanaAddress(data)) {
    return { recipient: data };
  }

  return null;
}

export function PayScreen() {
  const navigation = useNavigation<BottomTabNavigationProp<RootTabParamList>>();
  const tokens = useAppStore((s) => s.customerTokens);
  const walletSession = useAppStore((s) => s.walletSession);
  const settings = useAppStore((s) => s.settings);
  const refreshTokens = useAppStore((s) => s.refreshTokens);
  const refreshOnChainActivity = useAppStore((s) => s.refreshOnChainActivity);
  const addPayment = useAppStore((s) => s.addPayment);

  const [permission, requestPermission] = useCameraPermissions();
  const [scannerOpen, setScannerOpen] = useState(false);
  const [scannedPayment, setScannedPayment] = useState<ParsedSolanaPay | null>(null);
  const [customAmount, setCustomAmount] = useState('');
  const [selectedMintOverride, setSelectedMintOverride] = useState<string>(NATIVE_SOL_MINT);
  const [refreshing, setRefreshing] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [paying, setPaying] = useState(false);
  const [copiedMint, setCopiedMint] = useState<string | null>(null);
  const [receiptPayment, setReceiptPayment] = useState<Payment | null>(null);

  const readyCount = tokens.filter((t) => t.balance > 0 && t.safetyStatus !== 'blocked').length;

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await refreshTokens();
    } finally {
      setRefreshing(false);
    }
  }, [refreshTokens]);

  const applyParsedPayment = (parsed: ParsedSolanaPay) => {
    setScannedPayment(parsed);
    setCustomAmount(parsed.amount ?? '');
    setSelectedMintOverride(parsed.splToken ?? NATIVE_SOL_MINT);
  };

  const openScanner = async () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    if (!permission?.granted) {
      const result = await requestPermission();
      if (!result.granted) {
        Alert.alert(
          'Camera Permission Needed',
          'Enable camera access in system settings to scan Solana Pay QR codes, or paste a payment link below.'
        );
        return;
      }
    }
    setScanning(false);
    setScannerOpen(true);
  };

  const handlePasteLink = async () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    const text = await Clipboard.getStringAsync();
    const parsed = parsePaymentInput(text);
    if (parsed) {
      applyParsedPayment(parsed);
    } else {
      Alert.alert(
        'Nothing to Pay',
        'Copy a Solana Pay link (solana:...) or a valid Solana wallet address to your clipboard first.'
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
      Alert.alert('Invalid QR Code', 'Expected a Solana Pay QR code or valid Solana wallet address.');
      setTimeout(() => setScanning(false), 1800);
    }
  };

  const activeTokenInfo = useMemo(() => {
    const mint = scannedPayment?.splToken ?? selectedMintOverride;
    const owned = tokens.find((t) => t.mintAddress === mint);
    if (owned) {
      return {
        symbol: owned.symbol,
        decimals: owned.decimals,
        isNative: owned.isNative,
        mintAddress: owned.mintAddress,
        balance: owned.balance,
        usdPrice: owned.usdPrice,
      };
    }
    const known = KNOWN_MINTS[mint];
    const isNative = !mint || mint === NATIVE_SOL_MINT;
    return {
      symbol: isNative ? 'SOL' : (known?.symbol ?? `${mint.slice(0, 4).toUpperCase()}`),
      decimals: isNative ? 9 : known?.decimals,
      isNative,
      mintAddress: isNative ? NATIVE_SOL_MINT : mint,
      balance: 0,
      usdPrice: 0,
    };
  }, [scannedPayment, selectedMintOverride, tokens]);

  const effectiveAmount = parseFloat(scannedPayment?.amount ?? customAmount) || 0;
  const canSubmit =
    Boolean(scannedPayment) && effectiveAmount > 0 && !paying && walletSession.connected;

  const handlePayNow = async () => {
    if (!scannedPayment) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);

    if (!walletSession.connected) {
      navigation.navigate('Wallet');
      return;
    }

    if (effectiveAmount <= 0) {
      Alert.alert('Invalid Amount', 'Enter a valid payment amount greater than zero.');
      return;
    }

    const ownedToken = tokens.find((t) => t.mintAddress === activeTokenInfo.mintAddress);
    if (ownedToken && effectiveAmount > ownedToken.balance) {
      Alert.alert(
        'Insufficient Balance',
        `You have ${formatTokenQty(ownedToken.balance)} ${ownedToken.symbol} available, but this payment requires ${formatTokenQty(effectiveAmount)} ${ownedToken.symbol}.`
      );
      return;
    }

    setPaying(true);
    try {
      const splMint = activeTokenInfo.isNative ? undefined : activeTokenInfo.mintAddress;
      const result = await signAndSendTransfer({
        cluster: settings.cluster,
        recipientBase58: scannedPayment.recipient,
        uiAmount: effectiveAmount,
        splMint,
        decimals: activeTokenInfo.decimals,
        referenceBase58: scannedPayment.reference,
        memo: scannedPayment.memo || scannedPayment.message,
        authToken: walletSession.authToken || undefined,
        customRpcUrl: settings.customRpcUrl,
      });

      if (result.success) {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        const usdEstimate =
          activeTokenInfo.symbol === 'USDC' || activeTokenInfo.symbol === 'USDT'
            ? effectiveAmount
            : effectiveAmount * activeTokenInfo.usdPrice;

        const paymentRecord: Payment = {
          id: `tx_${Date.now()}`,
          referenceKey: scannedPayment.reference || result.signature,
          direction: 'sent',
          merchantName: scannedPayment.label || shortenAddress(scannedPayment.recipient, 6),
          merchantAddress: scannedPayment.recipient,
          fiatAmount: usdEstimate,
          fiatCurrency: FIAT_CURRENCIES[0],
          exchangeRatePerUsdc: 1,
          tokenSymbol: activeTokenInfo.symbol,
          mintAddress: splMint,
          tokenAmount: effectiveAmount,
          totalUsdcAmount: usdEstimate,
          note: scannedPayment.message || scannedPayment.memo || '',
          status: 'paid',
          txSignature: result.signature,
          cluster: settings.cluster,
          createdAtMillis: Date.now(),
        };

        addPayment(paymentRecord);
        setScannedPayment(null);
        setCustomAmount('');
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

  const handleCopyMint = async (token: WalletToken) => {
    await Clipboard.setStringAsync(token.mintAddress);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setCopiedMint(token.mintAddress);
    setTimeout(() => setCopiedMint(null), 1600);
  };

  return (
    <ScrollView
      style={styles.root}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
      refreshControl={
        <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={Colors.accent} />
      }
    >
      {scannedPayment ? (
        <View style={styles.resultCard}>
          <View style={styles.resultHeader}>
            <Text style={styles.resultTitle}>Review Payment</Text>
            <View
              style={[
                styles.resultBadge,
                {
                  backgroundColor:
                    settings.cluster === 'devnet' ? Colors.amberBg : Colors.greenBg,
                },
              ]}
            >
              <Text
                style={[
                  styles.resultBadgeText,
                  { color: settings.cluster === 'devnet' ? Colors.amber : Colors.green },
                ]}
              >
                {settings.cluster === 'devnet' ? 'Devnet' : 'Solana Pay'}
              </Text>
            </View>
          </View>

          <View style={styles.resultDivider} />

          {scannedPayment.label ? (
            <View style={styles.resultRow}>
              <Text style={styles.resultLabel}>Merchant</Text>
              <Text style={styles.resultValue}>{scannedPayment.label}</Text>
            </View>
          ) : null}

          <View style={styles.resultRow}>
            <Text style={styles.resultLabel}>Recipient</Text>
            <Text style={styles.resultMono}>{shortenAddress(scannedPayment.recipient, 6)}</Text>
          </View>

          {scannedPayment.amount ? (
            <View style={styles.resultRow}>
              <Text style={styles.resultLabel}>Amount</Text>
              <Text style={styles.resultValueAccent}>
                {scannedPayment.amount} {activeTokenInfo.symbol}
              </Text>
            </View>
          ) : (
            <View style={styles.editableGroup}>
              <Text style={styles.resultLabel}>Amount ({activeTokenInfo.symbol})</Text>
              <TextInput
                style={styles.amountInput}
                value={customAmount}
                onChangeText={(t) => setCustomAmount(t.replace(/[^0-9.]/g, ''))}
                placeholder="0.00"
                placeholderTextColor={Colors.textMuted}
                keyboardType="decimal-pad"
              />
              {!scannedPayment.splToken && tokens.length > 0 ? (
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.tokenPickerRow}
                >
                  {tokens.map((t) => {
                    const active = selectedMintOverride === t.mintAddress;
                    return (
                      <Pressable
                        key={t.mintAddress}
                        onPress={() => setSelectedMintOverride(t.mintAddress)}
                        style={({ pressed }) => [
                          styles.tokenChip,
                          active && styles.tokenChipActive,
                          pressed && { opacity: 0.75 },
                        ]}
                      >
                        <Text style={[styles.tokenChipText, active && styles.tokenChipTextActive]}>
                          {t.symbol} ({formatTokenQty(t.balance)})
                        </Text>
                      </Pressable>
                    );
                  })}
                </ScrollView>
              ) : null}
            </View>
          )}

          {scannedPayment.message ? (
            <View style={styles.resultRow}>
              <Text style={styles.resultLabel}>Note</Text>
              <Text style={styles.resultValue} numberOfLines={2}>
                {scannedPayment.message}
              </Text>
            </View>
          ) : null}

          <View style={styles.resultRow}>
            <Text style={styles.resultLabel}>Est. Network Fee</Text>
            <Text style={styles.resultMuted}>~0.000005 SOL</Text>
          </View>

          {!walletSession.connected ? (
            <Pressable
              onPress={() => navigation.navigate('Wallet')}
              style={({ pressed }) => [pressed && { opacity: 0.85 }]}
            >
              <LinearGradient
                colors={[...Gradients.accent]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
                style={styles.payBtn}
              >
                <Text style={styles.payBtnText}>Connect Wallet to Pay</Text>
              </LinearGradient>
            </Pressable>
          ) : (
            <Pressable
              disabled={!canSubmit}
              onPress={handlePayNow}
              style={({ pressed }) => [pressed && canSubmit && { opacity: 0.85 }]}
            >
              <LinearGradient
                colors={canSubmit ? [...Gradients.accent] : [Colors.bgCardLight, Colors.bgCardLight]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
                style={styles.payBtn}
              >
                {paying ? (
                  <View style={styles.payingRow}>
                    <ActivityIndicator color="#FFFFFF" size="small" />
                    <Text style={styles.payBtnText}>Confirming...</Text>
                  </View>
                ) : (
                  <Text style={[styles.payBtnText, !canSubmit && { color: Colors.textMuted }]}>
                    Pay {effectiveAmount > 0 ? `${formatTokenQty(effectiveAmount)} ${activeTokenInfo.symbol}` : 'Now'}
                  </Text>
                )}
              </LinearGradient>
            </Pressable>
          )}

          <Pressable
            style={({ pressed }) => [styles.scanAgainBtn, pressed && { opacity: 0.6 }]}
            onPress={() => {
              setScannedPayment(null);
              setCustomAmount('');
            }}
          >
            <Text style={styles.scanAgainText}>Cancel</Text>
          </Pressable>
        </View>
      ) : (
        <View style={styles.scanCard}>
          <Pressable
            onPress={openScanner}
            style={({ pressed }) => [pressed && { opacity: 0.9 }]}
          >
            <LinearGradient
              colors={[Colors.bgCardLight, Colors.bgCard]}
              style={styles.scanVisual}
            >
              <View style={styles.scanFrame}>
                <View style={[styles.corner, styles.cTL]} />
                <View style={[styles.corner, styles.cTR]} />
                <View style={[styles.corner, styles.cBL]} />
                <View style={[styles.corner, styles.cBR]} />
                <View style={styles.scanIconCenter}>
                  <ScanIcon size={32} color={Colors.accent} strokeWidth={1.8} />
                </View>
              </View>
              <Text style={styles.scanLabel}>Tap to open camera</Text>
            </LinearGradient>
          </Pressable>

          <View style={styles.scanFooter}>
            <View style={styles.scanFooterText}>
              <Text style={styles.scanTitle}>Scan & Pay</Text>
              <Text style={styles.scanSub}>
                Scan any Solana Pay QR code or recipient wallet address
              </Text>
            </View>
            <Pressable
              onPress={handlePasteLink}
              style={({ pressed }) => [styles.pasteBtn, pressed && { opacity: 0.7 }]}
            >
              <CopyIcon size={14} color={Colors.accent} />
              <Text style={styles.pasteBtnText}>Paste Link or Address</Text>
            </Pressable>
          </View>
        </View>
      )}

      {/* Wallet Status */}
      <View style={styles.statusRow}>
        <View
          style={[
            styles.statusDot,
            { backgroundColor: walletSession.connected ? Colors.green : Colors.textMuted },
          ]}
        />
        <Text style={styles.statusText}>
          {walletSession.connected
            ? `${walletSession.walletLabel || 'Wallet'} · ${readyCount} funded asset${readyCount === 1 ? '' : 's'}`
            : 'No wallet connected'}
        </Text>
      </View>

      {/* Token Balances */}
      {tokens.length > 0 ? (
        <View style={styles.tokenSection}>
          <View style={styles.tokenHeader}>
            <Text style={styles.tokenTitle}>Available Balances</Text>
            <CoinGeckoAttribution isOnChainData />
          </View>
          {tokens.map((token) => {
            const isCopied = copiedMint === token.mintAddress;
            return (
              <Pressable
                key={token.mintAddress}
                onPress={() => handleCopyMint(token)}
                style={({ pressed }) => [styles.tokenRow, pressed && { opacity: 0.8 }]}
              >
                <TokenBadge symbol={token.symbol} logoUri={token.logoUri} size={40} />
                <View style={styles.tokenInfo}>
                  <View style={styles.nameRow}>
                    <Text style={styles.tokenName}>{token.symbol}</Text>
                    <SafetyPill status={token.safetyStatus} />
                  </View>
                  <Text style={styles.tokenSub}>
                    {isCopied
                      ? 'Mint address copied'
                      : token.usdPrice > 0
                        ? `$${token.usdPrice < 0.01 ? token.usdPrice.toFixed(6) : token.usdPrice.toFixed(2)}`
                        : token.name}
                  </Text>
                </View>
                <View style={styles.tokenVal}>
                  <Text style={styles.tokenUsd}>${token.usdBalance.toFixed(2)}</Text>
                  <View style={styles.qtyRow}>
                    <Text style={styles.tokenQty}>{formatTokenQty(token.balance)}</Text>
                    {isCopied ? <CheckIcon size={12} color={Colors.green} /> : null}
                  </View>
                </View>
              </Pressable>
            );
          })}
        </View>
      ) : (
        <View style={styles.emptyCard}>
          <Text style={styles.emptyTitle}>Connect a Solana Wallet</Text>
          <Text style={styles.emptySub}>
            Link Phantom, Solflare, or another Mobile Wallet Adapter app to see live balances and pay QR requests.
          </Text>
          <Pressable
            onPress={() => navigation.navigate('Wallet')}
            style={({ pressed }) => [styles.emptyCta, pressed && { opacity: 0.85 }]}
          >
            <Text style={styles.emptyCtaText}>Go to Wallet</Text>
          </Pressable>
        </View>
      )}

      <View style={{ height: 32 }} />

      {/* Camera Modal */}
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
            <Text style={styles.cameraHint}>Align Solana Pay QR code within frame</Text>
          </View>
          <Pressable
            style={({ pressed }) => [styles.closeBtn, pressed && { opacity: 0.75 }]}
            onPress={() => setScannerOpen(false)}
          >
            <Text style={styles.closeBtnText}>Close</Text>
          </Pressable>
        </View>
      </Modal>

      <ReceiptModal payment={receiptPayment} onClose={() => setReceiptPayment(null)} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: Colors.bg },
  content: { paddingHorizontal: 20, paddingTop: 12, gap: 18 },

  scanCard: {
    backgroundColor: Colors.bgCard,
    borderRadius: 24,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: Colors.border,
    ...Shadows.soft,
  },
  scanVisual: { height: 184, alignItems: 'center', justifyContent: 'center' },
  scanFrame: {
    width: 96,
    height: 96,
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
  },
  scanIconCenter: { opacity: 0.85 },
  corner: { position: 'absolute', width: 22, height: 22, borderColor: Colors.accent },
  cTL: { top: 0, left: 0, borderTopWidth: 2.5, borderLeftWidth: 2.5, borderTopLeftRadius: 6 },
  cTR: { top: 0, right: 0, borderTopWidth: 2.5, borderRightWidth: 2.5, borderTopRightRadius: 6 },
  cBL: { bottom: 0, left: 0, borderBottomWidth: 2.5, borderLeftWidth: 2.5, borderBottomLeftRadius: 6 },
  cBR: { bottom: 0, right: 0, borderBottomWidth: 2.5, borderRightWidth: 2.5, borderBottomRightRadius: 6 },
  scanLabel: { fontFamily: Fonts.medium, fontSize: 13, color: Colors.textSecondary, marginTop: 14 },
  scanFooter: { padding: 18, gap: 12 },
  scanFooterText: { gap: 3 },
  scanTitle: { fontFamily: Fonts.bold, fontSize: 18, color: Colors.textPrimary },
  scanSub: { fontFamily: Fonts.regular, fontSize: 13, color: Colors.textSecondary },
  pasteBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    height: 42,
    borderRadius: 12,
    backgroundColor: Colors.accentBg,
  },
  pasteBtnText: { fontFamily: Fonts.semiBold, fontSize: 13, color: Colors.accent },

  resultCard: {
    backgroundColor: Colors.bgCard,
    borderRadius: 24,
    padding: 22,
    gap: 12,
    borderWidth: 1,
    borderColor: Colors.border,
    ...Shadows.medium,
  },
  resultHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  resultTitle: { fontFamily: Fonts.bold, fontSize: 19, color: Colors.textPrimary },
  resultBadge: { borderRadius: 8, paddingHorizontal: 10, paddingVertical: 4 },
  resultBadgeText: { fontFamily: Fonts.semiBold, fontSize: 11 },
  resultDivider: { height: 1, backgroundColor: Colors.border },
  resultRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 3, gap: 12 },
  resultLabel: { fontFamily: Fonts.regular, fontSize: 13, color: Colors.textMuted },
  resultValue: { fontFamily: Fonts.semiBold, fontSize: 14, color: Colors.textPrimary, flexShrink: 1, textAlign: 'right' },
  resultMono: { fontFamily: Fonts.mono, fontSize: 13, color: Colors.textPrimary },
  resultMuted: { fontFamily: Fonts.medium, fontSize: 13, color: Colors.textSecondary },
  resultValueAccent: { fontFamily: Fonts.bold, fontSize: 16, color: Colors.accent },
  editableGroup: { gap: 8, paddingVertical: 4 },
  amountInput: {
    height: 48,
    borderRadius: 12,
    backgroundColor: Colors.bgInput,
    borderWidth: 1,
    borderColor: Colors.border,
    paddingHorizontal: 14,
    fontFamily: Fonts.bold,
    fontSize: 18,
    color: Colors.textPrimary,
  },
  tokenPickerRow: { gap: 8 },
  tokenChip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: Colors.bgCardLight,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  tokenChipActive: { backgroundColor: Colors.accent, borderColor: Colors.accent },
  tokenChipText: { fontFamily: Fonts.semiBold, fontSize: 12, color: Colors.textSecondary },
  tokenChipTextActive: { color: '#FFFFFF' },
  payBtn: { height: 52, borderRadius: 16, alignItems: 'center', justifyContent: 'center', marginTop: 6 },
  payingRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  payBtnText: { fontFamily: Fonts.bold, fontSize: 16, color: '#FFFFFF' },
  scanAgainBtn: { alignItems: 'center', paddingVertical: 6 },
  scanAgainText: { fontFamily: Fonts.medium, fontSize: 14, color: Colors.textSecondary },

  statusRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 4 },
  statusDot: { width: 7, height: 7, borderRadius: 4 },
  statusText: { fontFamily: Fonts.medium, fontSize: 13, color: Colors.textSecondary },

  tokenSection: { gap: 8 },
  tokenHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 },
  tokenTitle: { fontFamily: Fonts.bold, fontSize: 17, color: Colors.textPrimary },
  tokenRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
    paddingHorizontal: 14,
    backgroundColor: Colors.bgCard,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  tokenInfo: { flex: 1, gap: 2 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  tokenName: { fontFamily: Fonts.bold, fontSize: 15, color: Colors.textPrimary },
  tokenSub: { fontFamily: Fonts.regular, fontSize: 12, color: Colors.textMuted },
  tokenVal: { alignItems: 'flex-end', gap: 2 },
  tokenUsd: { fontFamily: Fonts.bold, fontSize: 15, color: Colors.textPrimary },
  qtyRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  tokenQty: { fontFamily: Fonts.regular, fontSize: 12, color: Colors.textMuted },

  emptyCard: {
    backgroundColor: Colors.bgCard,
    borderRadius: 20,
    padding: 26,
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  emptyTitle: { fontFamily: Fonts.bold, fontSize: 17, color: Colors.textPrimary },
  emptySub: { fontFamily: Fonts.regular, fontSize: 13, color: Colors.textSecondary, textAlign: 'center', lineHeight: 20 },
  emptyCta: {
    marginTop: 6,
    backgroundColor: Colors.accent,
    paddingHorizontal: 20,
    paddingVertical: 11,
    borderRadius: 12,
  },
  emptyCtaText: { fontFamily: Fonts.bold, fontSize: 14, color: '#FFFFFF' },

  cameraContainer: { flex: 1, backgroundColor: '#000' },
  camera: { flex: 1 },
  cameraOverlay: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center' },
  cameraFrame: { width: 240, height: 240, position: 'relative' },
  camCorner: { position: 'absolute', width: 40, height: 40, borderColor: '#FFFFFF' },
  camTL: { top: 0, left: 0, borderTopWidth: 3, borderLeftWidth: 3, borderTopLeftRadius: 8 },
  camTR: { top: 0, right: 0, borderTopWidth: 3, borderRightWidth: 3, borderTopRightRadius: 8 },
  camBL: { bottom: 0, left: 0, borderBottomWidth: 3, borderLeftWidth: 3, borderBottomLeftRadius: 8 },
  camBR: { bottom: 0, right: 0, borderBottomWidth: 3, borderRightWidth: 3, borderBottomRightRadius: 8 },
  cameraHint: { fontFamily: Fonts.medium, fontSize: 15, color: 'rgba(255,255,255,0.8)', marginTop: 24 },
  closeBtn: {
    position: 'absolute',
    bottom: 50,
    alignSelf: 'center',
    backgroundColor: 'rgba(20,20,35,0.75)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.25)',
    borderRadius: 24,
    paddingHorizontal: 32,
    paddingVertical: 14,
  },
  closeBtnText: { fontFamily: Fonts.bold, fontSize: 16, color: '#FFFFFF' },
});
