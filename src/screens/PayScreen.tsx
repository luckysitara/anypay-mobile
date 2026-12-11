import React, { useState, useCallback } from 'react';
import {
  View,
  Text,
  ScrollView,
  StyleSheet,
  Pressable,
  Alert,
  RefreshControl,
  Modal,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { CameraView, useCameraPermissions } from 'expo-camera';
import * as Haptics from 'expo-haptics';
import { Colors, Gradients, Shadows } from '../theme/colors';
import { Fonts } from '../theme/typography';
import { CoinGeckoAttribution } from '../components/CoinGeckoAttribution';
import { TokenBadge } from '../components/TokenBadge';
import { SafetyPill } from '../components/SafetyPill';
import { useAppStore } from '../store/useAppStore';
import { formatCompactUsd, formatTokenQty } from '../types';
import { shortenAddress, signAndSendTransaction } from '../services/wallet';

interface ParsedSolanaPay {
  recipient: string;
  amount?: string;
  splToken?: string;
  label?: string;
  message?: string;
  memo?: string;
  reference?: string;
}

function parseSolanaPayUrl(data: string): ParsedSolanaPay | null {
  if (!data.startsWith('solana:')) return null;
  try {
    const withoutScheme = data.slice(7);
    const [recipientPart, queryString] = withoutScheme.split('?');
    const params: Record<string, string> = {};
    if (queryString) {
      queryString.split('&').forEach((pair) => {
        const [key, value] = pair.split('=');
        if (key && value) params[decodeURIComponent(key)] = decodeURIComponent(value);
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

export function PayScreen() {
  const tokens = useAppStore((s) => s.customerTokens);
  const walletSession = useAppStore((s) => s.walletSession);
  const refreshTokens = useAppStore((s) => s.refreshTokens);
  const readyCount = tokens.filter((t) => t.safetyStatus !== 'blocked').length;

  const [permission, requestPermission] = useCameraPermissions();
  const [scannerOpen, setScannerOpen] = useState(false);
  const [scannedPayment, setScannedPayment] = useState<ParsedSolanaPay | null>(null);
  const settings = useAppStore((s) => s.settings);
  const [refreshing, setRefreshing] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [paying, setPaying] = useState(false);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    try { await refreshTokens(); } catch {}
    setRefreshing(false);
  }, [refreshTokens]);

  const openScanner = async () => {
    if (!permission?.granted) {
      const result = await requestPermission();
      if (!result.granted) {
        Alert.alert('Camera Permission', 'Camera access is needed to scan QR codes.');
        return;
      }
    }
    setScannedPayment(null);
    setScanning(false);
    setScannerOpen(true);
  };

  const handleBarcodeScan = ({ data }: { data: string }) => {
    if (scanning) return;
    setScanning(true);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    const parsed = parseSolanaPayUrl(data);
    if (parsed) {
      setScannedPayment(parsed);
      setScannerOpen(false);
    } else {
      Alert.alert('Invalid QR', 'Not a valid Solana Pay QR code.');
      setTimeout(() => setScanning(false), 2000);
    }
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
            <Text style={styles.resultTitle}>Payment Request</Text>
            <View style={styles.resultBadge}>
              <Text style={styles.resultBadgeText}>Solana Pay</Text>
            </View>
          </View>

          <View style={styles.resultDivider} />

          <View style={styles.resultRow}>
            <Text style={styles.resultLabel}>Recipient</Text>
            <Text style={styles.resultValue}>{shortenAddress(scannedPayment.recipient)}</Text>
          </View>
          {scannedPayment.amount && (
            <View style={styles.resultRow}>
              <Text style={styles.resultLabel}>Amount</Text>
              <Text style={styles.resultValueAccent}>
                {scannedPayment.amount} {scannedPayment.splToken ? 'SPL' : 'SOL'}
              </Text>
            </View>
          )}
          {scannedPayment.label && (
            <View style={styles.resultRow}>
              <Text style={styles.resultLabel}>Merchant</Text>
              <Text style={styles.resultValue}>{scannedPayment.label}</Text>
            </View>
          )}

          <Pressable
            disabled={paying}
            onPress={async () => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
              if (!walletSession.connected) {
                Alert.alert('Wallet', 'Connect your wallet first in the Wallet tab.');
                return;
              }
              if (!scannedPayment) return;

              setPaying(true);
              try {
                const amountSol = parseFloat(scannedPayment.amount || '0');
                const lamports = Math.round(amountSol * 1e9);
                const splMint = scannedPayment.splToken || undefined;

                const result = await signAndSendTransaction(
                  settings.cluster,
                  scannedPayment.recipient,
                  splMint ? Math.round(amountSol * 1e6) : lamports,
                  splMint,
                  walletSession.authToken || undefined,
                );

                if (result.success) {
                  Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
                  Alert.alert('Payment Sent', `Transaction confirmed.\n\nSignature: ${result.signature.slice(0, 20)}...`, [
                    { text: 'OK', onPress: () => setScannedPayment(null) },
                  ]);
                } else {
                  Alert.alert('Payment Failed', result.error || 'Transaction was not completed.');
                }
              } catch (err: any) {
                Alert.alert('Error', err?.message || 'Something went wrong.');
              } finally {
                setPaying(false);
              }
            }}
          >
            <LinearGradient
              colors={[...Gradients.accent]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 0 }}
              style={styles.payBtn}
            >
              <Text style={styles.payBtnText}>{paying ? 'Signing...' : 'Pay Now'}</Text>
            </LinearGradient>
          </Pressable>

          <Pressable style={styles.scanAgainBtn} onPress={() => setScannedPayment(null)}>
            <Text style={styles.scanAgainText}>Scan Another</Text>
          </Pressable>
        </View>
      ) : (
        <Pressable onPress={openScanner}>
          <View style={styles.scanCard}>
            <LinearGradient
              colors={[Colors.bgCardLight, Colors.bgCard]}
              style={styles.scanVisual}
            >
              <View style={styles.scanFrame}>
                <View style={[styles.corner, styles.cTL]} />
                <View style={[styles.corner, styles.cTR]} />
                <View style={[styles.corner, styles.cBL]} />
                <View style={[styles.corner, styles.cBR]} />
              </View>
              <Text style={styles.scanLabel}>Tap to scan</Text>
            </LinearGradient>
            <View style={styles.scanFooter}>
              <Text style={styles.scanTitle}>Scan & Pay</Text>
              <Text style={styles.scanSub}>Point your camera at a Solana Pay QR code</Text>
            </View>
          </View>
        </Pressable>
      )}

      {/* Status */}
      <View style={styles.statusRow}>
        <View style={[styles.statusDot, { backgroundColor: walletSession.connected ? Colors.green : Colors.textMuted }]} />
        <Text style={styles.statusText}>
          {walletSession.connected ? `Connected · ${readyCount} tokens ready` : 'Connect wallet to pay'}
        </Text>
      </View>

      {/* Token List */}
      {tokens.length > 0 ? (
        <View style={styles.tokenSection}>
          <View style={styles.tokenHeader}>
            <Text style={styles.tokenTitle}>Pay With</Text>
            <CoinGeckoAttribution isOnChainData />
          </View>
          {tokens.map((token, idx) => (
            <View key={token.mintAddress} style={styles.tokenRow}>
              <TokenBadge symbol={token.symbol} logoUri={token.logoUri} size={40} />
              <View style={styles.tokenInfo}>
                <View style={styles.nameRow}>
                  <Text style={styles.tokenName}>{token.symbol}</Text>
                  <SafetyPill status={token.safetyStatus} />
                </View>
                <Text style={styles.tokenSub}>
                  {token.poolLiquidityUsd > 0 ? `${formatCompactUsd(token.poolLiquidityUsd)} liq` : `$${token.usdPrice < 0.01 ? token.usdPrice.toFixed(6) : token.usdPrice.toFixed(2)}`}
                </Text>
              </View>
              <View style={styles.tokenVal}>
                <Text style={styles.tokenUsd}>${token.usdBalance.toFixed(2)}</Text>
                <Text style={styles.tokenQty}>{formatTokenQty(token.balance)}</Text>
              </View>
            </View>
          ))}
        </View>
      ) : (
        <View style={styles.emptyCard}>
          <Text style={styles.emptyTitle}>No tokens</Text>
          <Text style={styles.emptySub}>Connect your wallet to see tokens you can pay with.</Text>
        </View>
      )}

      <View style={{ height: 40 }} />

      {/* Camera Modal */}
      <Modal visible={scannerOpen} animationType="slide" onRequestClose={() => setScannerOpen(false)}>
        <View style={styles.cameraContainer}>
          <CameraView
            style={styles.camera}
            facing="back"
            barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
            onBarcodeScanned={handleBarcodeScan}
          />
          <View style={styles.cameraOverlay}>
            <View style={styles.cameraFrame}>
              <View style={[styles.camCorner, styles.camTL]} />
              <View style={[styles.camCorner, styles.camTR]} />
              <View style={[styles.camCorner, styles.camBL]} />
              <View style={[styles.camCorner, styles.camBR]} />
            </View>
            <Text style={styles.cameraHint}>Align QR code within frame</Text>
          </View>
          <Pressable style={styles.closeBtn} onPress={() => setScannerOpen(false)}>
            <Text style={styles.closeBtnText}>Close</Text>
          </Pressable>
        </View>
      </Modal>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: Colors.bg },
  content: { paddingHorizontal: 20, paddingTop: 12, gap: 20 },

  scanCard: {
    backgroundColor: Colors.bgCard, borderRadius: 24, overflow: 'hidden',
    borderWidth: 1, borderColor: Colors.border, ...Shadows.soft,
  },
  scanVisual: { height: 200, alignItems: 'center', justifyContent: 'center', borderRadius: 24 },
  scanFrame: { width: 100, height: 100, position: 'relative' },
  corner: { position: 'absolute', width: 22, height: 22, borderColor: Colors.accent },
  cTL: { top: 0, left: 0, borderTopWidth: 2.5, borderLeftWidth: 2.5, borderTopLeftRadius: 6 },
  cTR: { top: 0, right: 0, borderTopWidth: 2.5, borderRightWidth: 2.5, borderTopRightRadius: 6 },
  cBL: { bottom: 0, left: 0, borderBottomWidth: 2.5, borderLeftWidth: 2.5, borderBottomLeftRadius: 6 },
  cBR: { bottom: 0, right: 0, borderBottomWidth: 2.5, borderRightWidth: 2.5, borderBottomRightRadius: 6 },
  scanLabel: { fontFamily: Fonts.medium, fontSize: 13, color: Colors.textMuted, marginTop: 16 },
  scanFooter: { padding: 18, gap: 4 },
  scanTitle: { fontFamily: Fonts.bold, fontSize: 18, color: Colors.textPrimary },
  scanSub: { fontFamily: Fonts.regular, fontSize: 13, color: Colors.textSecondary },

  resultCard: {
    backgroundColor: Colors.bgCard, borderRadius: 24, padding: 24, gap: 14,
    borderWidth: 1, borderColor: Colors.border, ...Shadows.medium,
  },
  resultHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  resultTitle: { fontFamily: Fonts.bold, fontSize: 20, color: Colors.textPrimary },
  resultBadge: { backgroundColor: Colors.greenBg, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 4 },
  resultBadgeText: { fontFamily: Fonts.semiBold, fontSize: 11, color: Colors.green },
  resultDivider: { height: 1, backgroundColor: Colors.border },
  resultRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 4 },
  resultLabel: { fontFamily: Fonts.regular, fontSize: 14, color: Colors.textMuted },
  resultValue: { fontFamily: Fonts.semiBold, fontSize: 15, color: Colors.textPrimary },
  resultValueAccent: { fontFamily: Fonts.bold, fontSize: 15, color: Colors.accent },
  payBtn: { height: 52, borderRadius: 16, alignItems: 'center', justifyContent: 'center', marginTop: 4 },
  payBtnText: { fontFamily: Fonts.bold, fontSize: 16, color: '#FFFFFF' },
  scanAgainBtn: { alignItems: 'center', paddingVertical: 4 },
  scanAgainText: { fontFamily: Fonts.medium, fontSize: 14, color: Colors.textMuted },

  statusRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 4 },
  statusDot: { width: 6, height: 6, borderRadius: 3 },
  statusText: { fontFamily: Fonts.medium, fontSize: 13, color: Colors.textMuted },

  tokenSection: { gap: 8 },
  tokenHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 },
  tokenTitle: { fontFamily: Fonts.bold, fontSize: 18, color: Colors.textPrimary },
  tokenRow: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    paddingVertical: 12, paddingHorizontal: 14,
    backgroundColor: Colors.bgCard, borderRadius: 16,
    borderWidth: 1, borderColor: Colors.border,
  },
  tokenInfo: { flex: 1, gap: 2 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  tokenName: { fontFamily: Fonts.bold, fontSize: 15, color: Colors.textPrimary },
  tokenSub: { fontFamily: Fonts.regular, fontSize: 12, color: Colors.textMuted },
  tokenVal: { alignItems: 'flex-end' },
  tokenUsd: { fontFamily: Fonts.bold, fontSize: 15, color: Colors.textPrimary },
  tokenQty: { fontFamily: Fonts.regular, fontSize: 12, color: Colors.textMuted },

  emptyCard: {
    backgroundColor: Colors.bgCard, borderRadius: 20, padding: 32,
    alignItems: 'center', gap: 8, borderWidth: 1, borderColor: Colors.border,
  },
  emptyTitle: { fontFamily: Fonts.semiBold, fontSize: 17, color: Colors.textPrimary },
  emptySub: { fontFamily: Fonts.regular, fontSize: 14, color: Colors.textSecondary, textAlign: 'center' },

  cameraContainer: { flex: 1, backgroundColor: '#000' },
  camera: { flex: 1 },
  cameraOverlay: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center' },
  cameraFrame: { width: 240, height: 240, position: 'relative' },
  camCorner: { position: 'absolute', width: 40, height: 40, borderColor: '#FFFFFF' },
  camTL: { top: 0, left: 0, borderTopWidth: 3, borderLeftWidth: 3, borderTopLeftRadius: 8 },
  camTR: { top: 0, right: 0, borderTopWidth: 3, borderRightWidth: 3, borderTopRightRadius: 8 },
  camBL: { bottom: 0, left: 0, borderBottomWidth: 3, borderLeftWidth: 3, borderBottomLeftRadius: 8 },
  camBR: { bottom: 0, right: 0, borderBottomWidth: 3, borderRightWidth: 3, borderBottomRightRadius: 8 },
  cameraHint: { fontFamily: Fonts.medium, fontSize: 16, color: 'rgba(255,255,255,0.6)', marginTop: 24 },
  closeBtn: {
    position: 'absolute', bottom: 50, alignSelf: 'center',
    backgroundColor: 'rgba(255,255,255,0.15)', borderRadius: 24,
    paddingHorizontal: 32, paddingVertical: 14,
  },
  closeBtnText: { fontFamily: Fonts.bold, fontSize: 16, color: '#FFFFFF' },
});
