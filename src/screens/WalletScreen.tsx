import React, { useState, useMemo, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  FlatList,
  StyleSheet,
  Pressable,
  ActivityIndicator,
  RefreshControl,
  Alert,
  Modal,
  TextInput,
  ScrollView,
  Share,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import QRCode from 'react-native-qrcode-svg';
import { Colors, Gradients, Shadows } from '../theme/colors';
import { Fonts } from '../theme/typography';
import { CoinGeckoAttribution } from '../components/CoinGeckoAttribution';
import { TokenBadge } from '../components/TokenBadge';
import { ReceiptModal } from '../components/ReceiptModal';
import {
  ArrowDownLeftIcon,
  ArrowUpRightIcon,
  CheckIcon,
  CloseIcon,
  CopyIcon,
  ShareIcon,
} from '../components/Icons';
import { useAppStore } from '../store/useAppStore';
import {
  isValidSolanaAddress,
  shortenAddress,
  signAndSendTransfer,
} from '../services/wallet';
import {
  FIAT_CURRENCIES,
  Payment,
  WalletToken,
  formatTokenQty,
} from '../types';

export function WalletScreen() {
  const walletSession = useAppStore((s) => s.walletSession);
  const tokens = useAppStore((s) => s.customerTokens);
  const rates = useAppStore((s) => s.rates);
  const settings = useAppStore((s) => s.settings);
  const isConnecting = useAppStore((s) => s.isConnectingWallet);
  const isLoadingTokens = useAppStore((s) => s.isLoadingTokens);
  const walletError = useAppStore((s) => s.walletError);
  const clearWalletError = useAppStore((s) => s.clearWalletError);
  const connectRealWallet = useAppStore((s) => s.connectRealWallet);
  const refreshTokens = useAppStore((s) => s.refreshTokens);
  const refreshRates = useAppStore((s) => s.refreshRates);
  const refreshOnChainActivity = useAppStore((s) => s.refreshOnChainActivity);
  const addPayment = useAppStore((s) => s.addPayment);

  const [refreshing, setRefreshing] = useState(false);
  const [copiedAddr, setCopiedAddr] = useState(false);

  // Send modal state
  const [sendOpen, setSendOpen] = useState(false);
  const [sendTokenMint, setSendTokenMint] = useState<string>('');
  const [recipientInput, setRecipientInput] = useState('');
  const [sendAmountInput, setSendAmountInput] = useState('');
  const [sendMemoInput, setSendMemoInput] = useState('');
  const [sending, setSending] = useState(false);

  // Receive modal state
  const [receiveOpen, setReceiveOpen] = useState(false);
  const [copiedReceive, setCopiedReceive] = useState(false);

  // Receipt modal state
  const [receiptPayment, setReceiptPayment] = useState<Payment | null>(null);

  useEffect(() => {
    if (walletSession.connected) {
      refreshTokens();
    }
  }, [walletSession.connected, refreshTokens]);

  useEffect(() => {
    if (walletError) {
      Alert.alert('Wallet Connection', walletError, [
        { text: 'OK', onPress: clearWalletError },
      ]);
    }
  }, [walletError, clearWalletError]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await Promise.all([refreshTokens(), refreshRates(), refreshOnChainActivity()]);
    setRefreshing(false);
  }, [refreshTokens, refreshRates, refreshOnChainActivity]);

  const totalUsd = useMemo(() => tokens.reduce((s, t) => s + t.usdBalance, 0), [tokens]);
  const weightedDelta = useMemo(
    () => tokens.reduce((s, t) => s + t.usdBalance * (t.change24hPct / 100), 0),
    [tokens]
  );
  const deltaPct = totalUsd > 0 ? (weightedDelta / totalUsd) * 100 : 0;
  const isUp = weightedDelta >= 0;

  const sortedTokens = useMemo(
    () => [...tokens].sort((a, b) => b.usdBalance - a.usdBalance || b.balance - a.balance),
    [tokens]
  );

  const selectedSendToken = useMemo(() => {
    if (sortedTokens.length === 0) return null;
    return sortedTokens.find((t) => t.mintAddress === sendTokenMint) ?? sortedTokens[0];
  }, [sortedTokens, sendTokenMint]);

  const handleConnect = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    connectRealWallet();
  };

  const handleCopyWalletAddress = async (forReceiveModal = false) => {
    if (!walletSession.publicKeyBase58) return;
    await Clipboard.setStringAsync(walletSession.publicKeyBase58);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    if (forReceiveModal) {
      setCopiedReceive(true);
      setTimeout(() => setCopiedReceive(false), 1800);
    } else {
      setCopiedAddr(true);
      setTimeout(() => setCopiedAddr(false), 1800);
    }
  };

  const openSendModal = (token?: WalletToken) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    const chosen = token ?? sortedTokens[0];
    setSendTokenMint(chosen?.mintAddress ?? '');
    setRecipientInput('');
    setSendAmountInput('');
    setSendMemoInput('');
    setSendOpen(true);
  };

  const openReceiveModal = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setReceiveOpen(true);
  };

  const handlePasteRecipient = async () => {
    const clip = (await Clipboard.getStringAsync()).trim();
    if (!clip) return;
    // Strip solana: prefix if someone copied a Solana Pay URI
    const cleaned = clip.toLowerCase().startsWith('solana:')
      ? clip.slice(7).split('?')[0]
      : clip;
    setRecipientInput(cleaned);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
  };

  const handleSetMax = () => {
    if (!selectedSendToken) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    const maxVal = selectedSendToken.isNative
      ? Math.max(selectedSendToken.balance - 0.001, 0)
      : selectedSendToken.balance;
    setSendAmountInput(maxVal > 0 ? String(Number(maxVal.toFixed(Math.min(selectedSendToken.decimals, 6)))) : '0');
  };

  const parsedSendAmount = parseFloat(sendAmountInput) || 0;
  const recipientTrimmed = recipientInput.trim();
  const recipientValid = isValidSolanaAddress(recipientTrimmed);
  const hasSufficientBalance = selectedSendToken
    ? parsedSendAmount <= selectedSendToken.balance
    : false;
  const canConfirmSend =
    Boolean(selectedSendToken) &&
    recipientValid &&
    parsedSendAmount > 0 &&
    hasSufficientBalance &&
    !sending;

  const handleConfirmSend = async () => {
    if (!selectedSendToken || !canConfirmSend) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
    setSending(true);
    try {
      const splMint = selectedSendToken.isNative ? undefined : selectedSendToken.mintAddress;
      const result = await signAndSendTransfer({
        cluster: settings.cluster,
        recipientBase58: recipientTrimmed,
        uiAmount: parsedSendAmount,
        splMint,
        decimals: selectedSendToken.decimals,
        memo: sendMemoInput.trim() || undefined,
        authToken: walletSession.authToken || undefined,
        customRpcUrl: settings.customRpcUrl,
      });

      if (result.success) {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        const usdEstimate =
          selectedSendToken.symbol === 'USDC' || selectedSendToken.symbol === 'USDT'
            ? parsedSendAmount
            : parsedSendAmount * selectedSendToken.usdPrice;

        const record: Payment = {
          id: `send_${Date.now()}`,
          referenceKey: result.signature,
          direction: 'sent',
          merchantName: shortenAddress(recipientTrimmed, 6),
          merchantAddress: recipientTrimmed,
          fiatAmount: usdEstimate,
          fiatCurrency: FIAT_CURRENCIES[0],
          exchangeRatePerUsdc: 1,
          tokenSymbol: selectedSendToken.symbol,
          mintAddress: splMint,
          tokenAmount: parsedSendAmount,
          totalUsdcAmount: usdEstimate,
          note: sendMemoInput.trim(),
          status: 'paid',
          txSignature: result.signature,
          cluster: settings.cluster,
          createdAtMillis: Date.now(),
        };

        addPayment(record);
        setSendOpen(false);
        setReceiptPayment(record);
        refreshTokens();
        refreshOnChainActivity();
      } else {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
        Alert.alert('Transfer Failed', result.error || 'Transaction was not completed.');
      }
    } catch (err: any) {
      Alert.alert('Transfer Error', err?.message || 'Unexpected error.');
    } finally {
      setSending(false);
    }
  };

  const handleShareAddress = async () => {
    if (!walletSession.publicKeyBase58) return;
    try {
      await Share.share({
        message: walletSession.publicKeyBase58,
      });
    } catch {
      // Dismissed
    }
  };

  const renderHeader = () => (
    <View style={styles.headerWrap}>
      {!walletSession.connected ? (
        <View style={styles.connectCard}>
          <LinearGradient
            colors={[...Gradients.balanceCard]}
            style={styles.connectGradient}
          >
            <Text style={styles.connectTitle}>Connect Solana Wallet</Text>
            <Text style={styles.connectSub}>
              Authorize Phantom, Solflare, or another Mobile Wallet Adapter app to check live balances, send transfers, and pay QR codes.
            </Text>
            <Pressable
              style={({ pressed }) => [styles.connectBtn, pressed && !isConnecting && { opacity: 0.88 }]}
              onPress={handleConnect}
              disabled={isConnecting}
            >
              <LinearGradient
                colors={[...Gradients.accent]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
                style={styles.gradientBtn}
              >
                {isConnecting ? (
                  <ActivityIndicator color="#FFFFFF" />
                ) : (
                  <Text style={styles.btnText}>Connect Wallet</Text>
                )}
              </LinearGradient>
            </Pressable>
          </LinearGradient>
        </View>
      ) : (
        <View style={styles.balanceOuter}>
          <LinearGradient
            colors={[...Gradients.balanceCard]}
            style={styles.balanceCard}
          >
            <View style={styles.walletIdRow}>
              <View style={styles.walletPill}>
                <View style={styles.walletDot} />
                <Text style={styles.walletLabel}>{walletSession.walletLabel || 'Solana Wallet'}</Text>
              </View>
              <Pressable
                onPress={() => handleCopyWalletAddress(false)}
                style={({ pressed }) => [styles.addrCopyPill, pressed && { opacity: 0.7 }]}
              >
                <Text style={styles.walletAddr}>
                  {shortenAddress(walletSession.publicKeyBase58, 5)}
                </Text>
                {copiedAddr ? (
                  <CheckIcon size={13} color={Colors.greenBright} />
                ) : (
                  <CopyIcon size={13} color={Colors.onDarkSecondary} />
                )}
              </Pressable>
            </View>

            <Text style={styles.balance}>
              ${totalUsd.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </Text>

            <View style={styles.deltaRow}>
              <View
                style={[
                  styles.deltaPill,
                  { backgroundColor: isUp ? 'rgba(20,241,149,0.16)' : 'rgba(255,133,137,0.18)' },
                ]}
              >
                <Text
                  style={[
                    styles.deltaText,
                    { color: isUp ? Colors.greenBright : '#FF9498' },
                  ]}
                >
                  {isUp ? '+' : ''}
                  {deltaPct.toFixed(1)}%
                </Text>
              </View>
              <Text style={styles.deltaLabel}>24h portfolio change</Text>
            </View>

            <View style={styles.actions}>
              <Pressable
                onPress={() => openSendModal()}
                style={({ pressed }) => [styles.actionBtn, pressed && { opacity: 0.85 }]}
              >
                <LinearGradient
                  colors={[...Gradients.accent]}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 0 }}
                  style={styles.actionGradient}
                >
                  <ArrowUpRightIcon size={17} color="#FFFFFF" />
                  <Text style={styles.actionText}>Send</Text>
                </LinearGradient>
              </Pressable>
              <Pressable
                onPress={openReceiveModal}
                style={({ pressed }) => [styles.actionBtnOutline, pressed && { opacity: 0.75 }]}
              >
                <ArrowDownLeftIcon size={17} color="#FFFFFF" />
                <Text style={styles.actionTextOutline}>Receive</Text>
              </Pressable>
            </View>
          </LinearGradient>
        </View>
      )}

      {walletSession.connected ? (
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>Assets</Text>
          {isLoadingTokens ? (
            <ActivityIndicator size="small" color={Colors.accent} />
          ) : (
            <CoinGeckoAttribution sourceStatus={rates.sourceLabel} />
          )}
        </View>
      ) : null}
    </View>
  );

  const renderToken = ({ item: t }: { item: WalletToken }) => {
    const up = t.change24hPct >= 0;
    return (
      <Pressable
        onPress={() => openSendModal(t)}
        style={({ pressed }) => [styles.tokenRow, pressed && { opacity: 0.8 }]}
      >
        <TokenBadge symbol={t.symbol} logoUri={t.logoUri} size={44} />
        <View style={styles.tokenInfo}>
          <Text style={styles.tokenName}>{t.symbol}</Text>
          <Text style={styles.tokenSub}>
            {formatTokenQty(t.balance)} {t.symbol}
          </Text>
        </View>
        <View style={styles.tokenVal}>
          <Text style={styles.tokenUsd}>
            ${t.usdBalance > 0 && t.usdBalance < 0.01 ? t.usdBalance.toFixed(4) : t.usdBalance.toFixed(2)}
          </Text>
          {t.usdPrice > 0 ? (
            <Text style={[styles.tokenChange, { color: up ? Colors.green : Colors.red }]}>
              {up ? '+' : ''}
              {t.change24hPct.toFixed(1)}%
            </Text>
          ) : (
            <Text style={styles.tokenSub}>{t.name}</Text>
          )}
        </View>
      </Pressable>
    );
  };

  return (
    <View style={styles.root}>
      <FlatList
        style={styles.root}
        contentContainerStyle={styles.content}
        data={sortedTokens}
        keyExtractor={(t) => t.mintAddress}
        renderItem={renderToken}
        ListHeaderComponent={renderHeader}
        ListFooterComponent={() => <View style={{ height: 36 }} />}
        showsVerticalScrollIndicator={false}
        ItemSeparatorComponent={() => <View style={styles.sep} />}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={Colors.accent}
            colors={[Colors.accent]}
          />
        }
      />

      {/* SEND MODAL */}
      <Modal
        visible={sendOpen}
        animationType="slide"
        transparent
        onRequestClose={() => !sending && setSendOpen(false)}
      >
        <KeyboardAvoidingView
          style={styles.modalBackdrop}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <View style={styles.modalSheet}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Send Assets</Text>
              <Pressable
                onPress={() => !sending && setSendOpen(false)}
                style={({ pressed }) => [styles.modalClose, pressed && { opacity: 0.6 }]}
              >
                <CloseIcon size={18} color={Colors.textSecondary} />
              </Pressable>
            </View>

            <ScrollView
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={styles.modalBody}
            >
              {/* Token Selector */}
              <View style={styles.fieldGroup}>
                <Text style={styles.fieldLabel}>Asset</Text>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.assetStrip}
                >
                  {sortedTokens.map((t) => {
                    const active = selectedSendToken?.mintAddress === t.mintAddress;
                    return (
                      <Pressable
                        key={t.mintAddress}
                        onPress={() => setSendTokenMint(t.mintAddress)}
                        style={({ pressed }) => [
                          styles.assetChip,
                          active && styles.assetChipActive,
                          pressed && { opacity: 0.78 },
                        ]}
                      >
                        <Text style={[styles.assetChipSymbol, active && { color: '#FFFFFF' }]}>
                          {t.symbol}
                        </Text>
                        <Text
                          style={[
                            styles.assetChipBal,
                            active && { color: 'rgba(255,255,255,0.82)' },
                          ]}
                        >
                          {formatTokenQty(t.balance)}
                        </Text>
                      </Pressable>
                    );
                  })}
                </ScrollView>
              </View>

              {/* Recipient Address */}
              <View style={styles.fieldGroup}>
                <View style={styles.labelRow}>
                  <Text style={styles.fieldLabel}>Recipient Address</Text>
                  <Pressable
                    onPress={handlePasteRecipient}
                    style={({ pressed }) => [pressed && { opacity: 0.6 }]}
                  >
                    <Text style={styles.inlineLink}>Paste</Text>
                  </Pressable>
                </View>
                <TextInput
                  style={[
                    styles.textInput,
                    styles.monoInput,
                    recipientTrimmed.length > 0 && !recipientValid && styles.inputError,
                  ]}
                  value={recipientInput}
                  onChangeText={setRecipientInput}
                  placeholder="Enter Solana wallet address"
                  placeholderTextColor={Colors.textMuted}
                  autoCapitalize="none"
                  autoCorrect={false}
                />
                {recipientTrimmed.length > 0 && !recipientValid ? (
                  <Text style={styles.errorHint}>Invalid Solana base58 address</Text>
                ) : null}
              </View>

              {/* Amount */}
              <View style={styles.fieldGroup}>
                <View style={styles.labelRow}>
                  <Text style={styles.fieldLabel}>
                    Amount ({selectedSendToken?.symbol ?? 'SOL'})
                  </Text>
                  <Pressable
                    onPress={handleSetMax}
                    style={({ pressed }) => [pressed && { opacity: 0.6 }]}
                  >
                    <Text style={styles.inlineLink}>
                      Max: {selectedSendToken ? formatTokenQty(selectedSendToken.balance) : '0'}
                    </Text>
                  </Pressable>
                </View>
                <TextInput
                  style={[
                    styles.textInput,
                    styles.amountField,
                    parsedSendAmount > 0 && !hasSufficientBalance && styles.inputError,
                  ]}
                  value={sendAmountInput}
                  onChangeText={(t) => setSendAmountInput(t.replace(/[^0-9.]/g, ''))}
                  placeholder="0.00"
                  placeholderTextColor={Colors.textMuted}
                  keyboardType="decimal-pad"
                />
                {parsedSendAmount > 0 && !hasSufficientBalance ? (
                  <Text style={styles.errorHint}>Insufficient balance</Text>
                ) : selectedSendToken && selectedSendToken.usdPrice > 0 && parsedSendAmount > 0 ? (
                  <Text style={styles.usdHint}>
                    ≈ ${(parsedSendAmount * selectedSendToken.usdPrice).toFixed(2)} USD
                  </Text>
                ) : null}
              </View>

              {/* Memo */}
              <View style={styles.fieldGroup}>
                <Text style={styles.fieldLabel}>Memo (optional)</Text>
                <TextInput
                  style={styles.textInput}
                  value={sendMemoInput}
                  onChangeText={setSendMemoInput}
                  placeholder="Add an on-chain memo"
                  placeholderTextColor={Colors.textMuted}
                  maxLength={100}
                />
              </View>

              {/* Summary */}
              <View style={styles.summaryBox}>
                <View style={styles.summaryRow}>
                  <Text style={styles.summaryLabel}>Network</Text>
                  <Text
                    style={[
                      styles.summaryVal,
                      { color: settings.cluster === 'devnet' ? Colors.amber : Colors.green },
                    ]}
                  >
                    Solana {settings.cluster === 'devnet' ? 'Devnet' : 'Mainnet'}
                  </Text>
                </View>
                <View style={styles.summaryRow}>
                  <Text style={styles.summaryLabel}>Est. Network Fee</Text>
                  <Text style={styles.summaryVal}>~0.000005 SOL</Text>
                </View>
              </View>

              <Pressable
                disabled={!canConfirmSend}
                onPress={handleConfirmSend}
                style={({ pressed }) => [pressed && canConfirmSend && { opacity: 0.88 }]}
              >
                <LinearGradient
                  colors={
                    canConfirmSend
                      ? [...Gradients.accent]
                      : [Colors.bgCardLight, Colors.bgCardLight]
                  }
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 0 }}
                  style={styles.submitBtn}
                >
                  {sending ? (
                    <View style={styles.sendingRow}>
                      <ActivityIndicator color="#FFFFFF" size="small" />
                      <Text style={styles.submitText}>Signing & Sending...</Text>
                    </View>
                  ) : (
                    <Text
                      style={[
                        styles.submitText,
                        !canConfirmSend && { color: Colors.textMuted },
                      ]}
                    >
                      Send{' '}
                      {parsedSendAmount > 0 && selectedSendToken
                        ? `${formatTokenQty(parsedSendAmount)} ${selectedSendToken.symbol}`
                        : ''}
                    </Text>
                  )}
                </LinearGradient>
              </Pressable>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* RECEIVE MODAL */}
      <Modal
        visible={receiveOpen}
        animationType="fade"
        transparent
        onRequestClose={() => setReceiveOpen(false)}
      >
        <Pressable style={styles.receiveBackdrop} onPress={() => setReceiveOpen(false)}>
          <Pressable style={styles.receiveSheet} onPress={() => {}}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Receive Solana Assets</Text>
              <Pressable
                onPress={() => setReceiveOpen(false)}
                style={({ pressed }) => [styles.modalClose, pressed && { opacity: 0.6 }]}
              >
                <CloseIcon size={18} color={Colors.textSecondary} />
              </Pressable>
            </View>

            <View style={styles.receiveQrWrap}>
              {walletSession.publicKeyBase58 ? (
                <QRCode
                  value={`solana:${walletSession.publicKeyBase58}`}
                  size={196}
                  backgroundColor="#FFFFFF"
                  color="#1A1A2E"
                />
              ) : null}
            </View>

            <View style={styles.receiveAddrBox}>
              <Text style={styles.receiveAddrLabel}>Your Wallet Address</Text>
              <Text style={styles.receiveAddrFull} selectable>
                {walletSession.publicKeyBase58}
              </Text>
            </View>

            <View
              style={[
                styles.networkNotice,
                {
                  backgroundColor:
                    settings.cluster === 'devnet' ? Colors.amberBg : Colors.greenBg,
                },
              ]}
            >
              <Text
                style={[
                  styles.networkNoticeText,
                  { color: settings.cluster === 'devnet' ? Colors.amber : Colors.greenDark },
                ]}
              >
                Send only Solana {settings.cluster === 'devnet' ? 'Devnet' : 'Mainnet'} SOL or SPL tokens to this address.
              </Text>
            </View>

            <View style={styles.receiveActions}>
              <Pressable
                onPress={() => handleCopyWalletAddress(true)}
                style={({ pressed }) => [{ flex: 1 }, pressed && { opacity: 0.85 }]}
              >
                <LinearGradient
                  colors={[...Gradients.accent]}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 0 }}
                  style={styles.receivePrimaryBtn}
                >
                  {copiedReceive ? (
                    <CheckIcon size={16} color="#FFFFFF" />
                  ) : (
                    <CopyIcon size={16} color="#FFFFFF" />
                  )}
                  <Text style={styles.receivePrimaryText}>
                    {copiedReceive ? 'Copied' : 'Copy Address'}
                  </Text>
                </LinearGradient>
              </Pressable>

              <Pressable
                onPress={handleShareAddress}
                style={({ pressed }) => [styles.receiveOutlineBtn, pressed && { opacity: 0.7 }]}
              >
                <ShareIcon size={16} color={Colors.textPrimary} />
                <Text style={styles.receiveOutlineText}>Share</Text>
              </Pressable>
            </View>
          </Pressable>
        </Pressable>
      </Modal>

      <ReceiptModal payment={receiptPayment} onClose={() => setReceiptPayment(null)} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: Colors.bg },
  content: { paddingHorizontal: 20, paddingTop: 12 },
  headerWrap: { gap: 18, marginBottom: 10 },

  connectCard: { borderRadius: 24, overflow: 'hidden', ...Shadows.medium },
  connectGradient: { padding: 26, alignItems: 'center', gap: 14, borderRadius: 24 },
  connectTitle: { fontFamily: Fonts.bold, fontSize: 23, color: Colors.onDarkPrimary },
  connectSub: {
    fontFamily: Fonts.regular,
    fontSize: 14,
    color: Colors.onDarkSecondary,
    textAlign: 'center',
    lineHeight: 21,
  },
  connectBtn: { width: '100%', marginTop: 4 },
  gradientBtn: { height: 52, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  btnText: { fontFamily: Fonts.bold, fontSize: 16, color: '#FFFFFF' },

  balanceOuter: { borderRadius: 24, overflow: 'hidden', ...Shadows.medium },
  balanceCard: { padding: 24, borderRadius: 24, gap: 4 },
  walletIdRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  walletPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: Colors.onDarkPillBg,
    borderRadius: 20,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  walletDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: Colors.greenBright },
  walletLabel: { fontFamily: Fonts.semiBold, fontSize: 12, color: Colors.onDarkPrimary },
  addrCopyPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: Colors.onDarkPillBg,
    borderRadius: 16,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  walletAddr: { fontFamily: Fonts.mono, fontSize: 12, color: Colors.onDarkSecondary },

  balance: {
    fontFamily: Fonts.extraBold,
    fontSize: 40,
    color: Colors.onDarkPrimary,
    letterSpacing: -1,
  },

  deltaRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 2 },
  deltaPill: { borderRadius: 8, paddingHorizontal: 8, paddingVertical: 3 },
  deltaText: { fontFamily: Fonts.bold, fontSize: 12 },
  deltaLabel: { fontFamily: Fonts.regular, fontSize: 12, color: Colors.onDarkMuted },

  actions: { flexDirection: 'row', gap: 10, marginTop: 18 },
  actionBtn: { flex: 1, borderRadius: 14, overflow: 'hidden' },
  actionGradient: {
    height: 46,
    flexDirection: 'row',
    gap: 6,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 14,
  },
  actionText: { fontFamily: Fonts.bold, fontSize: 15, color: '#FFFFFF' },
  actionBtnOutline: {
    flex: 1,
    height: 46,
    borderRadius: 14,
    flexDirection: 'row',
    gap: 6,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.onDarkPillBg,
    borderWidth: 1,
    borderColor: Colors.onDarkBorder,
  },
  actionTextOutline: { fontFamily: Fonts.semiBold, fontSize: 15, color: Colors.onDarkPrimary },

  sectionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  sectionTitle: { fontFamily: Fonts.bold, fontSize: 18, color: Colors.textPrimary },

  tokenRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingVertical: 14,
    paddingHorizontal: 16,
    backgroundColor: Colors.bgCard,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  sep: { height: 8 },
  tokenInfo: { flex: 1, gap: 2 },
  tokenName: { fontFamily: Fonts.bold, fontSize: 16, color: Colors.textPrimary },
  tokenSub: { fontFamily: Fonts.regular, fontSize: 12, color: Colors.textMuted },
  tokenVal: { alignItems: 'flex-end', gap: 2 },
  tokenUsd: { fontFamily: Fonts.bold, fontSize: 16, color: Colors.textPrimary },
  tokenChange: { fontFamily: Fonts.semiBold, fontSize: 12 },

  // Send modal
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15,15,35,0.52)',
    justifyContent: 'flex-end',
  },
  modalSheet: {
    backgroundColor: Colors.bgCard,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: 22,
    paddingTop: 20,
    paddingBottom: 28,
    maxHeight: '90%',
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  modalTitle: { fontFamily: Fonts.bold, fontSize: 20, color: Colors.textPrimary },
  modalClose: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: Colors.bgCardLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalBody: { gap: 14, paddingBottom: 12 },
  fieldGroup: { gap: 6 },
  labelRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  fieldLabel: { fontFamily: Fonts.semiBold, fontSize: 13, color: Colors.textSecondary },
  inlineLink: { fontFamily: Fonts.semiBold, fontSize: 13, color: Colors.accent },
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
  assetChipActive: { backgroundColor: Colors.accent, borderColor: Colors.accent },
  assetChipSymbol: { fontFamily: Fonts.bold, fontSize: 14, color: Colors.textPrimary },
  assetChipBal: { fontFamily: Fonts.regular, fontSize: 11, color: Colors.textMuted },
  textInput: {
    height: 48,
    borderRadius: 14,
    backgroundColor: Colors.bgInput,
    borderWidth: 1,
    borderColor: Colors.border,
    paddingHorizontal: 14,
    fontFamily: Fonts.regular,
    fontSize: 14,
    color: Colors.textPrimary,
  },
  monoInput: { fontFamily: Fonts.mono, fontSize: 12 },
  amountField: { fontFamily: Fonts.bold, fontSize: 20 },
  inputError: { borderColor: Colors.red },
  errorHint: { fontFamily: Fonts.medium, fontSize: 12, color: Colors.red },
  usdHint: { fontFamily: Fonts.medium, fontSize: 12, color: Colors.textMuted },
  summaryBox: {
    backgroundColor: Colors.bgCardLight,
    borderRadius: 14,
    padding: 14,
    gap: 8,
  },
  summaryRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  summaryLabel: { fontFamily: Fonts.regular, fontSize: 13, color: Colors.textSecondary },
  summaryVal: { fontFamily: Fonts.semiBold, fontSize: 13, color: Colors.textPrimary },
  submitBtn: {
    height: 52,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  sendingRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  submitText: { fontFamily: Fonts.bold, fontSize: 16, color: '#FFFFFF' },

  // Receive modal
  receiveBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15,15,35,0.52)',
    justifyContent: 'center',
    paddingHorizontal: 20,
  },
  receiveSheet: {
    backgroundColor: Colors.bgCard,
    borderRadius: 26,
    padding: 22,
    gap: 14,
    ...Shadows.medium,
  },
  receiveQrWrap: {
    alignSelf: 'center',
    padding: 16,
    borderRadius: 18,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: Colors.border,
  },
  receiveAddrBox: {
    backgroundColor: Colors.bgCardLight,
    borderRadius: 14,
    padding: 14,
    gap: 4,
  },
  receiveAddrLabel: { fontFamily: Fonts.medium, fontSize: 11, color: Colors.textMuted },
  receiveAddrFull: { fontFamily: Fonts.mono, fontSize: 12, color: Colors.textPrimary, lineHeight: 18 },
  networkNotice: { borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10 },
  networkNoticeText: { fontFamily: Fonts.medium, fontSize: 12, textAlign: 'center', lineHeight: 17 },
  receiveActions: { flexDirection: 'row', gap: 10 },
  receivePrimaryBtn: {
    height: 48,
    borderRadius: 14,
    flexDirection: 'row',
    gap: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  receivePrimaryText: { fontFamily: Fonts.bold, fontSize: 15, color: '#FFFFFF' },
  receiveOutlineBtn: {
    width: 104,
    height: 48,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: Colors.borderLight,
    flexDirection: 'row',
    gap: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  receiveOutlineText: { fontFamily: Fonts.semiBold, fontSize: 14, color: Colors.textPrimary },
});
