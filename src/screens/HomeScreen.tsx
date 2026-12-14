import React, { useState, useMemo, useEffect, useCallback, useRef } from 'react';
import {
  View,
  Text,
  ScrollView,
  StyleSheet,
  Pressable,
  ActivityIndicator,
  RefreshControl,
  Alert,
  Modal,
  TextInput,
  Share,
  Linking,
  KeyboardAvoidingView,
  Platform,
  Animated,
  Dimensions,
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
import { TokenBadge } from '../components/TokenBadge';
import { ReceiptModal } from '../components/ReceiptModal';
import { CoinGeckoAttribution } from '../components/CoinGeckoAttribution';
import {
  ActivityIcon,
  ArrowDownLeftIcon,
  ArrowUpRightIcon,
  BellIcon,
  CalculatorIcon,
  ChargeIcon,
  CheckIcon,
  ChevronRightIcon,
  CloseIcon,
  CopyIcon,
  ExternalLinkIcon,
  EyeIcon,
  EyeOffIcon,
  GlobeIcon,
  PieChartIcon,
  ScanIcon,
  SendIcon,
  SettingsIcon,
  ShareIcon,
  ShieldCheckIcon,
  StoreIcon,
  TrashIcon,
  TrendingUpIcon,
  TrendingDownIcon,
} from '../components/Icons';
import {
  useAppStore,
  getActiveRatePerUsdc,
} from '../store/useAppStore';
import {
  isValidSolanaAddress,
  shortenAddress,
  signAndSendTransfer,
} from '../services/wallet';
import { KNOWN_MINTS, NATIVE_SOL_MINT } from '../services/solana';
import {
  FIAT_CURRENCIES,
  Payment,
  PriceAlert,
  USDC_MINT_BY_CLUSTER,
  WalletToken,
  formatFiatAmount,
  formatTokenQty,
  getExplorerAddressUrl,
} from '../types';
import { AlertsScreen } from './AlertsScreen';

export function HomeScreen() {
  const navigation = useNavigation<BottomTabNavigationProp<RootTabParamList>>();
  const walletSession = useAppStore((s) => s.walletSession);
  const tokens = useAppStore((s) => s.customerTokens);
  const payments = useAppStore((s) => s.payments);
  const rates = useAppStore((s) => s.rates);
  const marketPrices = useAppStore((s) => s.marketPrices);
  const networkError = useAppStore((s) => s.networkError);
  const selectedCurrency = useAppStore((s) => s.selectedCurrency);
  const settings = useAppStore((s) => s.settings);
  const hideBalances = useAppStore((s) => s.hideBalances);
  const isConnecting = useAppStore((s) => s.isConnectingWallet);
  const isLoadingTokens = useAppStore((s) => s.isLoadingTokens);
  const walletError = useAppStore((s) => s.walletError);

  const portfolioPnl = useAppStore((s) => s.portfolioPnl);
  const isLoadingPnl = useAppStore((s) => s.isLoadingPnl);
  const alerts = useAppStore((s) => s.alerts);
  const removeAlert = useAppStore((s) => s.removeAlert);
  const dismissTriggeredAlert = useAppStore((s) => s.dismissTriggeredAlert);

  const clearWalletError = useAppStore((s) => s.clearWalletError);
  const connectRealWallet = useAppStore((s) => s.connectRealWallet);
  const toggleHideBalances = useAppStore((s) => s.toggleHideBalances);
  const setSettingsOpen = useAppStore((s) => s.setSettingsOpen);
  const refreshTokens = useAppStore((s) => s.refreshTokens);
  const refreshAll = useAppStore((s) => s.refreshAll);
  const addPayment = useAppStore((s) => s.addPayment);

  const [refreshing, setRefreshing] = useState(false);

  // Send modal state
  const [sendOpen, setSendOpen] = useState(false);
  const [sendTokenMint, setSendTokenMint] = useState('');
  const [recipientInput, setRecipientInput] = useState('');
  const [sendAmountInput, setSendAmountInput] = useState('');
  const [sendMemoInput, setSendMemoInput] = useState('');
  const [sending, setSending] = useState(false);

  // Receive modal state
  const [receiveOpen, setReceiveOpen] = useState(false);
  const [copiedAddr, setCopiedAddr] = useState(false);

  // Receipt modal state
  const [receiptPayment, setReceiptPayment] = useState<Payment | null>(null);

  // Alerts modal state
  const [alertsOpen, setAlertsOpen] = useState(false);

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
    await refreshAll();
    setRefreshing(false);
  }, [refreshAll]);

  const totalUsd = useMemo(() => tokens.reduce((s, t) => s + t.usdBalance, 0), [tokens]);
  const activeFiatRate = getActiveRatePerUsdc(rates, selectedCurrency);
  const totalFiat = activeFiatRate > 0 ? totalUsd * activeFiatRate : 0;

  const sortedTokens = useMemo(
    () => [...tokens].sort((a, b) => b.usdBalance - a.usdBalance || b.balance - a.balance),
    [tokens]
  );

  // Always offer SOL & USDC in Send modal even if RPC hasn't finished yet
  const sendableTokens: WalletToken[] = useMemo(() => {
    if (sortedTokens.length > 0) return sortedTokens;
    const usdcMint = USDC_MINT_BY_CLUSTER[settings.cluster];
    const solKnown = KNOWN_MINTS[NATIVE_SOL_MINT];
    const usdcKnown = KNOWN_MINTS[usdcMint];
    return [
      {
        symbol: 'SOL',
        name: solKnown.name,
        mintAddress: NATIVE_SOL_MINT,
        logoUri: solKnown.logoUri,
        decimals: 9,
        isNative: true,
        balance: 0,
        usdPrice: marketPrices.SOL?.usdPrice ?? 0,
        usdBalance: 0,
        change24hPct: marketPrices.SOL?.change24hPct ?? 0,
        safetyStatus: 'verified_safe',
        safetySummary: 'Native SOL',
        isSeekerGenesisToken: false,
      },
      {
        symbol: 'USDC',
        name: usdcKnown?.name ?? 'USD Coin',
        mintAddress: usdcMint,
        logoUri: usdcKnown?.logoUri ?? '',
        decimals: 6,
        isNative: false,
        balance: 0,
        usdPrice: 1,
        usdBalance: 0,
        change24hPct: 0,
        safetyStatus: 'verified_safe',
        safetySummary: 'USDC',
        isSeekerGenesisToken: false,
      },
    ];
  }, [sortedTokens, settings.cluster, marketPrices]);

  const todaySalesUsd = useMemo(() => {
    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);
    const cutoff = startOfDay.getTime();
    return payments
      .filter(
        (p) => p.direction === 'received' && p.status === 'paid' && p.createdAtMillis >= cutoff
      )
      .reduce((s, p) => s + p.totalUsdcAmount, 0);
  }, [payments]);

  const latestPayment = payments[0] ?? null;

  const selectedSendToken = useMemo(() => {
    return sendableTokens.find((t) => t.mintAddress === sendTokenMint) ?? sendableTokens[0];
  }, [sendableTokens, sendTokenMint]);

  const handleConnect = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    connectRealWallet();
  };

  const openSendModal = (token?: WalletToken) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    if (!walletSession.connected) {
      handleConnect();
      return;
    }
    const chosen = token ?? sendableTokens[0];
    setSendTokenMint(chosen?.mintAddress ?? NATIVE_SOL_MINT);
    setRecipientInput('');
    setSendAmountInput('');
    setSendMemoInput('');
    setSendOpen(true);
  };

  const openReceiveModal = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    if (!walletSession.connected) {
      handleConnect();
      return;
    }
    setReceiveOpen(true);
  };

  const handleCopyAddress = async () => {
    if (!walletSession.publicKeyBase58) return;
    await Clipboard.setStringAsync(walletSession.publicKeyBase58);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setCopiedAddr(true);
    setTimeout(() => setCopiedAddr(false), 1800);
  };

  const handleShareAddress = async () => {
    if (!walletSession.publicKeyBase58) return;
    try {
      await Share.share({ message: walletSession.publicKeyBase58 });
    } catch {
      // Dismissed
    }
  };

  const handlePasteRecipient = async () => {
    const clip = (await Clipboard.getStringAsync()).trim();
    if (!clip) {
      Alert.alert('Clipboard Empty', 'Copy a Solana wallet address first.');
      return;
    }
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
    setSendAmountInput(
      maxVal > 0 ? String(Number(maxVal.toFixed(Math.min(selectedSendToken.decimals, 6)))) : '0'
    );
  };

  const parsedSendAmount = parseFloat(sendAmountInput) || 0;
  const recipientTrimmed = recipientInput.trim();
  const recipientValid = isValidSolanaAddress(recipientTrimmed);
  const insufficientBalance =
    sortedTokens.length > 0 && selectedSendToken
      ? parsedSendAmount > selectedSendToken.balance
      : false;
  const canConfirmSend =
    Boolean(selectedSendToken) &&
    recipientValid &&
    parsedSendAmount > 0 &&
    !insufficientBalance &&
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
        backendBaseUrl: settings.backendBaseUrl,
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
        refreshAll();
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

  const openExplorer = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    if (!walletSession.connected || !walletSession.publicKeyBase58) {
      Alert.alert('Connect Wallet', 'Connect a Solana wallet first to view it on Solana Explorer.');
      return;
    }
    Linking.openURL(getExplorerAddressUrl(walletSession.publicKeyBase58, settings.cluster));
  };

  const [showAllAssets, setShowAllAssets] = useState(false);

  const featuredMarkets = useMemo(() => {
    const LOGO_MAP: Record<string, string> = {
      SOL: 'https://assets.coingecko.com/coins/images/4128/small/solana.png',
      USDC: 'https://assets.coingecko.com/coins/images/6319/small/usdc.png',
      USDT: 'https://assets.coingecko.com/coins/images/325/small/Tether.png',
      JUP: 'https://assets.coingecko.com/coins/images/34188/small/jup.png',
      BONK: 'https://assets.coingecko.com/coins/images/28600/small/bonk.jpg',
      WIF: 'https://assets.coingecko.com/coins/images/33566/small/dogwifhat.jpg',
      RAY: 'https://assets.coingecko.com/coins/images/13928/small/PSigc4ie_400x400.jpg',
      PYTH: 'https://assets.coingecko.com/coins/images/31924/small/pyth.png',
      RNDR: 'https://assets.coingecko.com/coins/images/11636/small/rndr.png',
      HNT: 'https://assets.coingecko.com/coins/images/4284/small/Helium_HNT.png',
      JITO: 'https://assets.coingecko.com/coins/images/33228/small/jto.png',
      W: 'https://assets.coingecko.com/coins/images/35087/small/womrhole_logo_full_color_rgb_2000px_72ppi_fb766ac85a.png',
      ORCA: 'https://assets.coingecko.com/coins/images/17547/small/Orca_Logo.png',
      FIDA: 'https://assets.coingecko.com/coins/images/13395/small/bonfida.png',
      MNDE: 'https://assets.coingecko.com/coins/images/18867/small/MNDE.png',
    };
    const all = Object.entries(marketPrices)
      .filter(([, data]) => data && data.usdPrice > 0)
      .map(([sym, data]) => ({
        symbol: sym,
        usdPrice: data!.usdPrice,
        change24hPct: data!.change24hPct ?? 0,
        logoUri: (data as any)?.logoUri || LOGO_MAP[sym] || '',
      }));
    all.sort((a, b) => Math.abs(b.change24hPct) - Math.abs(a.change24hPct));
    return all;
  }, [marketPrices]);

  const tickerAnim = useRef(new Animated.Value(0)).current;
  const tickerItemWidth = 150;
  const tickerContentWidth = featuredMarkets.length * tickerItemWidth;

  useEffect(() => {
    if (featuredMarkets.length === 0) return;
    const totalWidth = tickerContentWidth;
    tickerAnim.setValue(0);
    const anim = Animated.loop(
      Animated.timing(tickerAnim, {
        toValue: -totalWidth,
        duration: featuredMarkets.length * 3500,
        useNativeDriver: true,
      })
    );
    anim.start();
    return () => anim.stop();
  }, [featuredMarkets.length, tickerContentWidth]);

  return (
    <View style={styles.root}>
      <ScrollView
        style={styles.root}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={Colors.emerald}
            colors={[Colors.emerald]}
          />
        }
      >
        {/* Live Network / Connectivity Warning (only shown when offline or RPC fails) */}
        {networkError ? (
          <View style={styles.offlineBanner}>
            <Text style={styles.offlineText}>{networkError}</Text>
            <Pressable
              onPress={onRefresh}
              style={({ pressed }) => [styles.retryPill, pressed && { opacity: 0.75 }]}
            >
              <Text style={styles.retryPillText}>Retry</Text>
            </Pressable>
          </View>
        ) : null}

        {/* Live Solana Market Ticker — Powered by CoinGecko */}
        {featuredMarkets.length > 0 ? (
          <View style={styles.tickerSection}>
            <View style={styles.tickerLabelRow}>
              <TrendingUpIcon size={14} color={Colors.emeraldDark} />
              <Text style={styles.tickerLabel}>Live Solana Markets</Text>
              <CoinGeckoAttribution variant="badge" />
            </View>
            <View style={styles.tickerContainer}>
              <Animated.View
                style={[
                  styles.tickerTrack,
                  { transform: [{ translateX: tickerAnim }] },
                ]}
              >
                {[...featuredMarkets, ...featuredMarkets].map((m, i) => {
                  const up = m.change24hPct >= 0;
                  return (
                    <Pressable
                      key={`${m.symbol}-${i}`}
                      onPress={() => navigation.navigate('Convert')}
                      style={styles.tickerItem}
                    >
                      <TokenBadge symbol={m.symbol} logoUri={m.logoUri} size={32} />
                      <View style={styles.tickerInfo}>
                        <View style={styles.tickerNameRow}>
                          <Text style={styles.tickerSymbol}>{m.symbol}</Text>
                          <View style={[styles.tickerDeltaPill, { backgroundColor: up ? Colors.emeraldBg : 'rgba(224,62,69,0.10)' }]}>
                            <Text style={[styles.tickerDelta, { color: up ? Colors.green : Colors.red }]}>
                              {up ? '▲' : '▼'}{Math.abs(m.change24hPct).toFixed(1)}%
                            </Text>
                          </View>
                        </View>
                        <Text style={styles.tickerPrice}>
                          ${m.usdPrice < 0.01 ? m.usdPrice.toFixed(6) : m.usdPrice < 1 ? m.usdPrice.toFixed(4) : m.usdPrice.toFixed(2)}
                        </Text>
                      </View>
                    </Pressable>
                  );
                })}
              </Animated.View>
            </View>
          </View>
        ) : null}

        {/* OPay-Style Light Mode Vibrant Emerald Hero Card */}
        <View style={styles.heroWrap}>
          <LinearGradient
            colors={[...Gradients.emeraldCard]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.emeraldCard}
          >
            <View style={styles.emeraldTopRow}>
              <Pressable
                onPress={() => {
                  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                  toggleHideBalances();
                }}
                style={({ pressed }) => [styles.availRow, pressed && { opacity: 0.75 }]}
              >
                <ShieldCheckIcon size={15} color="#FFFFFF" />
                <Text style={styles.availLabel}>Available Balance</Text>
                {hideBalances ? (
                  <EyeOffIcon size={15} color={Colors.onEmeraldSecondary} />
                ) : (
                  <EyeIcon size={15} color={Colors.onEmeraldSecondary} />
                )}
              </Pressable>

              {walletSession.connected ? (
                <Pressable
                  onPress={openReceiveModal}
                  style={({ pressed }) => [styles.addMoneyPill, pressed && { opacity: 0.8 }]}
                >
                  <Text style={styles.addMoneyText}>+ Receive</Text>
                </Pressable>
              ) : (
                <Pressable
                  onPress={handleConnect}
                  disabled={isConnecting}
                  style={({ pressed }) => [styles.addMoneyPill, pressed && { opacity: 0.8 }]}
                >
                  {isConnecting ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : (
                    <Text style={styles.addMoneyText}>+ Connect</Text>
                  )}
                </Pressable>
              )}
            </View>

            <View style={styles.balanceMainRow}>
              <Text style={styles.emeraldBalance}>
                {!walletSession.connected
                  ? 'Connect Wallet'
                  : hideBalances
                    ? '••••••'
                    : `$${totalUsd.toLocaleString('en-US', {
                        minimumFractionDigits: 2,
                        maximumFractionDigits: 2,
                      })}`}
              </Text>
            </View>

            <View style={styles.emeraldSubRow}>
              {walletSession.connected ? (
                <>
                  <Text style={styles.emeraldSubText}>
                    {hideBalances
                      ? '••••'
                      : selectedCurrency.code !== 'USD' && totalFiat > 0
                        ? `≈ ${formatFiatAmount(selectedCurrency, totalFiat)}`
                        : `${sortedTokens.length} asset${sortedTokens.length === 1 ? '' : 's'} · ${settings.cluster === 'devnet' ? 'Devnet' : 'Mainnet'}`}
                  </Text>
                  <Pressable
                    onPress={handleCopyAddress}
                    style={({ pressed }) => [styles.addrChip, pressed && { opacity: 0.75 }]}
                  >
                    <Text style={styles.addrChipText}>
                      {shortenAddress(walletSession.publicKeyBase58, 4)}
                    </Text>
                    {copiedAddr ? (
                      <CheckIcon size={12} color="#FFFFFF" />
                    ) : (
                      <CopyIcon size={12} color="#FFFFFF" />
                    )}
                  </Pressable>
                </>
              ) : (
                <Text style={styles.emeraldSubText}>
                  Tap + Connect to link Seed Vault, Phantom, or Solflare
                </Text>
              )}
            </View>
          </LinearGradient>

          {/* Attached Soft-Mint Transaction Strip */}
          <Pressable
            onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
              if (latestPayment) {
                setReceiptPayment(latestPayment);
              } else {
                navigation.navigate('Activity');
              }
            }}
            style={({ pressed }) => [styles.lastTxStrip, pressed && { opacity: 0.8 }]}
          >
            <View style={styles.lastTxLeft}>
              <View style={styles.lastTxDot} />
              <Text style={styles.lastTxText} numberOfLines={1}>
                {latestPayment
                  ? `${latestPayment.direction === 'sent' ? 'Sent to' : 'Charge'} ${latestPayment.merchantName} · ${formatTokenQty(latestPayment.tokenAmount)} ${latestPayment.tokenSymbol}`
                  : 'No recent transactions yet'}
              </Text>
            </View>
            <Pressable
              onPress={() => navigation.navigate('Activity')}
              style={({ pressed }) => [styles.txLinkRow, pressed && { opacity: 0.7 }]}
              hitSlop={8}
            >
              <Text style={styles.txLinkText}>Transactions</Text>
              <ChevronRightIcon size={14} color={Colors.emeraldDark} />
            </Pressable>
          </Pressable>
        </View>

        {/* Portfolio PnL Card */}
        {walletSession.connected ? (
          <View style={styles.pnlCard}>
            <View style={styles.pnlHeader}>
              <View style={styles.pnlTitleRow}>
                <PieChartIcon size={16} color={Colors.emeraldDark} />
                <Text style={styles.pnlTitle}>24h Portfolio PnL</Text>
              </View>
              {isLoadingPnl ? (
                <ActivityIndicator size="small" color={Colors.emerald} />
              ) : (
                <CoinGeckoAttribution variant="inline" sourceStatus="CoinGecko" />
              )}
            </View>
            <View style={styles.pnlBody}>
              {portfolioPnl ? (
                <>
                  <View style={styles.pnlMainStat}>
                    <Text style={styles.pnlTotal}>
                      {hideBalances
                        ? '••••'
                        : `$${portfolioPnl.totalPortfolioUsd.toLocaleString('en-US', {
                            minimumFractionDigits: 2,
                            maximumFractionDigits: 2,
                          })}`}
                    </Text>
                    <View
                      style={[
                        styles.pnlDeltaPill,
                        {
                          backgroundColor:
                            portfolioPnl.unrealisedPnl24hUsd >= 0
                              ? Colors.emeraldBg
                              : 'rgba(224,62,69,0.10)',
                        },
                      ]}
                    >
                      {portfolioPnl.unrealisedPnl24hUsd >= 0 ? (
                        <TrendingUpIcon size={13} color={Colors.green} />
                      ) : (
                        <TrendingDownIcon size={13} color={Colors.red} />
                      )}
                      <Text
                        style={[
                          styles.pnlDeltaText,
                          {
                            color:
                              portfolioPnl.unrealisedPnl24hUsd >= 0 ? Colors.green : Colors.red,
                          },
                        ]}
                      >
                        {hideBalances
                          ? '••••'
                          : `${portfolioPnl.unrealisedPnl24hUsd >= 0 ? '+' : ''}$${Math.abs(
                              portfolioPnl.unrealisedPnl24hUsd
                            ).toFixed(2)} (${portfolioPnl.unrealisedPnl24hPct >= 0 ? '+' : ''}${portfolioPnl.unrealisedPnl24hPct.toFixed(1)}%)`}
                      </Text>
                    </View>
                  </View>
                  {portfolioPnl.tokens.slice(0, 3).map((t) => {
                    const up = t.pnl24hUsd >= 0;
                    return (
                      <View key={t.mintAddress} style={styles.pnlTokenRow}>
                        <Text style={styles.pnlTokenSymbol}>{t.symbol}</Text>
                        <Text style={styles.pnlTokenBal}>
                          {hideBalances ? '••••' : `$${t.usdBalance.toFixed(2)}`}
                        </Text>
                        <Text
                          style={[styles.pnlTokenDelta, { color: up ? Colors.green : Colors.red }]}
                        >
                          {up ? '+' : ''}
                          {hideBalances ? '••' : `$${t.pnl24hUsd.toFixed(2)}`}
                        </Text>
                      </View>
                    );
                  })}
                </>
              ) : (
                <>
                  <View style={styles.pnlMainStat}>
                    <Text style={styles.pnlTotal}>
                      {hideBalances
                        ? '••••'
                        : `$${totalUsd.toLocaleString('en-US', {
                            minimumFractionDigits: 2,
                            maximumFractionDigits: 2,
                          })}`}
                    </Text>
                  </View>
                  {sortedTokens.slice(0, 3).map((t) => {
                    const up = t.change24hPct >= 0;
                    return (
                      <View key={t.mintAddress} style={styles.pnlTokenRow}>
                        <TokenBadge symbol={t.symbol} logoUri={t.logoUri} size={22} />
                        <Text style={styles.pnlTokenSymbol}>{t.symbol}</Text>
                        <Text style={styles.pnlTokenBal}>
                          {hideBalances ? '••••' : `$${t.usdBalance.toFixed(2)}`}
                        </Text>
                        <Text
                          style={[styles.pnlTokenDelta, { color: up ? Colors.green : Colors.red }]}
                        >
                          {up ? '+' : ''}{t.change24hPct.toFixed(1)}%
                        </Text>
                      </View>
                    );
                  })}
                </>
              )}
            </View>
          </View>
        ) : null}

        {/* Merchant POS Sales Bar */}
        <Pressable
          onPress={() => {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
            navigation.navigate('Charge');
          }}
          style={({ pressed }) => [styles.businessBar, pressed && { opacity: 0.8 }]}
        >
          <View style={styles.businessLeft}>
            <View style={styles.businessIconWrap}>
              <StoreIcon size={16} color={Colors.emeraldDark} />
            </View>
            <Text style={styles.businessLabel}>
              Merchant POS · Today's Sales:{' '}
              <Text style={styles.businessAmount}>
                {hideBalances
                  ? '••••'
                  : activeFiatRate > 0
                    ? formatFiatAmount(selectedCurrency, todaySalesUsd * activeFiatRate)
                    : `$${todaySalesUsd.toFixed(2)}`}
              </Text>
            </Text>
          </View>
          <ChevronRightIcon size={16} color={Colors.textMuted} />
        </Pressable>

        {/* 4 Primary Circular Actions (OPay style) */}
        <View style={styles.primaryActionsCard}>
          <Pressable
            onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
              navigation.navigate('Pay', { autoScan: true, scanNonce: Date.now() });
            }}
            style={({ pressed }) => [styles.primaryActionItem, pressed && { opacity: 0.75 }]}
          >
            <View style={styles.circleIcon}>
              <ScanIcon size={21} color="#FFFFFF" />
            </View>
            <Text style={styles.primaryActionLabel}>Scan & Pay</Text>
          </Pressable>

          <Pressable
            onPress={() => openSendModal()}
            style={({ pressed }) => [styles.primaryActionItem, pressed && { opacity: 0.75 }]}
          >
            <View style={styles.circleIcon}>
              <SendIcon size={19} color="#FFFFFF" />
            </View>
            <Text style={styles.primaryActionLabel}>Send</Text>
          </Pressable>

          <Pressable
            onPress={openReceiveModal}
            style={({ pressed }) => [styles.primaryActionItem, pressed && { opacity: 0.75 }]}
          >
            <View style={styles.circleIcon}>
              <ArrowDownLeftIcon size={21} color="#FFFFFF" />
            </View>
            <Text style={styles.primaryActionLabel}>Receive</Text>
          </Pressable>

          <Pressable
            onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
              navigation.navigate('Charge');
            }}
            style={({ pressed }) => [styles.primaryActionItem, pressed && { opacity: 0.75 }]}
          >
            <View style={styles.circleIcon}>
              <ChargeIcon size={20} color="#FFFFFF" />
            </View>
            <Text style={styles.primaryActionLabel}>Charge</Text>
          </Pressable>
        </View>

        {/* 2x4 Quick Services Grid (Light mode cards — all wired!) */}
        <View style={styles.servicesCard}>
          <View style={styles.servicesRow}>
            <Pressable
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                navigation.navigate('Convert');
              }}
              style={({ pressed }) => [styles.serviceItem, pressed && { opacity: 0.7 }]}
            >
              <View style={[styles.serviceIconBox, { backgroundColor: Colors.emeraldBg }]}>
                <CalculatorIcon size={20} color={Colors.emeraldDark} />
              </View>
              <Text style={styles.serviceLabel}>Converter</Text>
            </Pressable>

            <Pressable
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                navigation.navigate('Pay');
              }}
              style={({ pressed }) => [styles.serviceItem, pressed && { opacity: 0.7 }]}
            >
              <View style={[styles.serviceIconBox, { backgroundColor: Colors.violetBg }]}>
                <ArrowUpRightIcon size={20} color={Colors.violet} />
              </View>
              <Text style={styles.serviceLabel}>Swap & Pay</Text>
            </Pressable>

            <Pressable
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                navigation.navigate('Activity');
              }}
              style={({ pressed }) => [styles.serviceItem, pressed && { opacity: 0.7 }]}
            >
              <View style={styles.serviceIconBox}>
                <ActivityIcon size={20} color={Colors.textPrimary} />
              </View>
              <Text style={styles.serviceLabel}>Receipts</Text>
            </Pressable>

            <Pressable
              onPress={openExplorer}
              style={({ pressed }) => [styles.serviceItem, pressed && { opacity: 0.7 }]}
            >
              <View style={[styles.serviceIconBox, { backgroundColor: Colors.emeraldBg }]}>
                <ExternalLinkIcon size={19} color={Colors.emeraldDark} />
              </View>
              <Text style={styles.serviceLabel}>Explorer</Text>
            </Pressable>
          </View>

          <View style={styles.servicesRow}>
            <Pressable
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                navigation.navigate('Charge');
              }}
              style={({ pressed }) => [styles.serviceItem, pressed && { opacity: 0.7 }]}
            >
              <View style={[styles.serviceIconBox, { backgroundColor: Colors.emeraldBg }]}>
                <StoreIcon size={19} color={Colors.emeraldDark} />
              </View>
              <Text style={styles.serviceLabel}>POS Mode</Text>
            </Pressable>

            <Pressable
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                setSettingsOpen(true);
              }}
              style={({ pressed }) => [styles.serviceItem, pressed && { opacity: 0.7 }]}
            >
              <View
                style={[
                  styles.serviceIconBox,
                  {
                    backgroundColor:
                      settings.cluster === 'devnet' ? Colors.amberBg : Colors.emeraldBg,
                  },
                ]}
              >
                <GlobeIcon
                  size={19}
                  color={settings.cluster === 'devnet' ? Colors.amber : Colors.emeraldDark}
                />
              </View>
              <Text style={styles.serviceLabel}>
                {settings.cluster === 'devnet' ? 'Devnet' : 'Mainnet'}
              </Text>
            </Pressable>

            <Pressable
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                handleConnect();
              }}
              style={({ pressed }) => [styles.serviceItem, pressed && { opacity: 0.7 }]}
            >
              <View style={[styles.serviceIconBox, { backgroundColor: Colors.violetBg }]}>
                <ShieldCheckIcon size={19} color={Colors.violet} />
              </View>
              <Text style={styles.serviceLabel}>
                {walletSession.connected ? 'Wallet' : 'Connect'}
              </Text>
            </Pressable>

            <Pressable
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                setSettingsOpen(true);
              }}
              style={({ pressed }) => [styles.serviceItem, pressed && { opacity: 0.7 }]}
            >
              <View style={styles.serviceIconBox}>
                <SettingsIcon size={19} color={Colors.textSecondary} />
              </View>
              <Text style={styles.serviceLabel}>Settings</Text>
            </Pressable>
          </View>
        </View>

        {/* Crypto ↔ Fiat Calculator Banner Card (Light Mode) */}
        <Pressable
          onPress={() => {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
            navigation.navigate('Convert');
          }}
          style={({ pressed }) => [pressed && { opacity: 0.88 }]}
        >
          <LinearGradient
            colors={['#E6FAF1', '#ECFDF5', '#EFF2FF']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.calcBanner}
          >
            <View style={styles.calcBannerLeft}>
              <Text style={styles.calcBannerEyebrow}>LIVE COINGECKO PRO & JUPITER</Text>
              <Text style={styles.calcBannerTitle}>Crypto ↔ Fiat Calculator</Text>
              <Text style={styles.calcBannerSub}>
                {marketPrices.SOL && activeFiatRate > 0
                  ? `1 SOL ≈ $${marketPrices.SOL.usdPrice.toFixed(2)} · 1 USDC ≈ ${selectedCurrency.symbol}${activeFiatRate.toFixed(2)}`
                  : 'Convert SOL, USDC, BONK, JUP & WIF live'}
              </Text>
            </View>
            <View style={styles.calcBannerBtn}>
              <Text style={styles.calcBannerBtnText}>Convert</Text>
            </View>
          </LinearGradient>
        </Pressable>

        {/* CoinGecko Attribution Banner */}
        <CoinGeckoAttribution variant="banner" />

        {/* Wallet Assets List */}
        {walletSession.connected ? (
          <View style={styles.section}>
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>Your Assets</Text>
              {isLoadingTokens ? (
                <ActivityIndicator size="small" color={Colors.emerald} />
              ) : (
                <Text style={styles.sectionMeta}>Tap any asset to send</Text>
              )}
            </View>

            {sortedTokens.length > 0 ? (
              <>
                <View style={styles.listCard}>
                  {(showAllAssets ? sortedTokens : sortedTokens.slice(0, 3)).map((t, idx) => {
                    const up = t.change24hPct >= 0;
                    return (
                      <Pressable
                        key={t.mintAddress}
                        onPress={() => openSendModal(t)}
                        style={({ pressed }) => [
                          styles.assetRow,
                          idx > 0 && styles.rowBorder,
                          pressed && { opacity: 0.78 },
                        ]}
                      >
                        <TokenBadge symbol={t.symbol} logoUri={t.logoUri} size={40} />
                        <View style={styles.assetInfo}>
                          <Text style={styles.assetSymbol}>{t.symbol}</Text>
                          <Text style={styles.assetBalance}>
                            {hideBalances ? '••••' : `${formatTokenQty(t.balance)} ${t.symbol}`}
                          </Text>
                        </View>
                        <View style={styles.assetRight}>
                          <Text style={styles.assetUsd}>
                            {hideBalances
                              ? '••••'
                              : `$${t.usdBalance > 0 && t.usdBalance < 0.01 ? t.usdBalance.toFixed(4) : t.usdBalance.toFixed(2)}`}
                          </Text>
                          {t.usdPrice > 0 ? (
                            <Text style={[styles.assetDelta, { color: up ? Colors.green : Colors.red }]}>
                              {up ? '+' : ''}
                              {t.change24hPct.toFixed(1)}%
                            </Text>
                          ) : (
                            <Text style={styles.assetBalance}>{t.name}</Text>
                          )}
                        </View>
                      </Pressable>
                    );
                  })}
                </View>
                {sortedTokens.length > 3 ? (
                  <Pressable
                    onPress={() => {
                      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                      setShowAllAssets(!showAllAssets);
                    }}
                    style={({ pressed }) => [styles.seeAllBtn, pressed && { opacity: 0.7 }]}
                  >
                    <Text style={styles.seeAllText}>
                      {showAllAssets ? 'Show Less' : `See All ${sortedTokens.length} Assets`}
                    </Text>
                    <ChevronRightIcon size={14} color={Colors.emeraldDark} />
                  </Pressable>
                ) : null}
              </>
            ) : (
              <View style={styles.emptyBox}>
                <Text style={styles.emptyBoxText}>
                  {networkError
                    ? 'Reconnect internet and pull down to load live Solana balances.'
                    : `No token balances found on ${settings.cluster}.`}
                </Text>
              </View>
            )}
          </View>
        ) : null}


        {/* Price Alerts Section */}
        {walletSession.connected ? (
          <View style={styles.section}>
            <View style={styles.sectionHeader}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <BellIcon size={16} color={Colors.textPrimary} />
                <Text style={styles.sectionTitle}>Price Alerts</Text>
                {alerts.filter((a) => a.status === 'triggered').length > 0 ? (
                  <View style={styles.alertBadge}>
                    <Text style={styles.alertBadgeText}>
                      {alerts.filter((a) => a.status === 'triggered').length}
                    </Text>
                  </View>
                ) : null}
              </View>
              <Pressable
                onPress={() => {
                  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                  setAlertsOpen(true);
                }}
                style={({ pressed }) => [pressed && { opacity: 0.6 }]}
              >
                <Text style={styles.inlineLink}>Manage</Text>
              </Pressable>
            </View>

            {alerts.length > 0 ? (
              <View style={styles.listCard}>
                {alerts.slice(0, 5).map((a, idx) => {
                  const isTriggered = a.status === 'triggered';
                  const direction = a.alertType.includes('above') ? 'above' : 'below';
                  return (
                    <View
                      key={a.id}
                      style={[
                        styles.alertRow,
                        idx > 0 && styles.rowBorder,
                        isTriggered && { backgroundColor: 'rgba(224,62,69,0.05)' },
                      ]}
                    >
                      <View style={styles.alertInfo}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                          <Text style={styles.assetSymbol}>{a.tokenSymbol}</Text>
                          {isTriggered ? (
                            <View style={styles.triggeredPill}>
                              <Text style={styles.triggeredPillText}>Triggered</Text>
                            </View>
                          ) : (
                            <View style={styles.activePill}>
                              <Text style={styles.activePillText}>Active</Text>
                            </View>
                          )}
                        </View>
                        <Text style={styles.assetBalance}>
                          Price {direction} ${a.threshold.toLocaleString()}
                          {a.currentValue !== null
                            ? ` · Now $${a.currentValue.toLocaleString()}`
                            : ''}
                        </Text>
                      </View>
                      <Pressable
                        onPress={() => {
                          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                          if (isTriggered) {
                            dismissTriggeredAlert(a.id);
                          } else {
                            Alert.alert('Delete Alert', `Remove ${a.tokenSymbol} price alert?`, [
                              { text: 'Cancel', style: 'cancel' },
                              {
                                text: 'Delete',
                                style: 'destructive',
                                onPress: () => removeAlert(a.id),
                              },
                            ]);
                          }
                        }}
                        style={({ pressed }) => [pressed && { opacity: 0.6 }]}
                        hitSlop={8}
                      >
                        {isTriggered ? (
                          <CheckIcon size={18} color={Colors.emerald} />
                        ) : (
                          <TrashIcon size={16} color={Colors.red} />
                        )}
                      </Pressable>
                    </View>
                  );
                })}
              </View>
            ) : (
              <View style={styles.emptyBox}>
                <Text style={styles.emptyBoxText}>
                  No alerts set. Tap Manage to create price alerts for any token.
                </Text>
              </View>
            )}
          </View>
        ) : null}

        <View style={{ height: 28 }} />
      </ScrollView>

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
              <View style={styles.fieldGroup}>
                <Text style={styles.fieldLabel}>Asset</Text>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.assetStrip}
                >
                  {sendableTokens.map((t) => {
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
                        <Text
                          style={[
                            styles.assetChipSymbol,
                            active && { color: '#FFFFFF' },
                          ]}
                        >
                          {t.symbol}
                        </Text>
                        <Text
                          style={[
                            styles.assetChipBal,
                            active && { color: 'rgba(255,255,255,0.86)' },
                          ]}
                        >
                          {formatTokenQty(t.balance)}
                        </Text>
                      </Pressable>
                    );
                  })}
                </ScrollView>
              </View>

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
                    insufficientBalance && styles.inputError,
                  ]}
                  value={sendAmountInput}
                  onChangeText={(t) => setSendAmountInput(t.replace(/[^0-9.]/g, ''))}
                  placeholder="0.00"
                  placeholderTextColor={Colors.textMuted}
                  keyboardType="decimal-pad"
                />
                {insufficientBalance ? (
                  <Text style={styles.errorHint}>Insufficient balance</Text>
                ) : selectedSendToken && selectedSendToken.usdPrice > 0 && parsedSendAmount > 0 ? (
                  <Text style={styles.usdHint}>
                    ≈ ${(parsedSendAmount * selectedSendToken.usdPrice).toFixed(2)} USD
                  </Text>
                ) : null}
              </View>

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

              <View style={styles.summaryBox}>
                <View style={styles.summaryRow}>
                  <Text style={styles.summaryLabel}>Network</Text>
                  <Text
                    style={[
                      styles.summaryVal,
                      { color: settings.cluster === 'devnet' ? Colors.amber : Colors.emeraldDark },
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
                  color="#111827"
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
                    settings.cluster === 'devnet' ? Colors.amberBg : Colors.emeraldBg,
                },
              ]}
            >
              <Text
                style={[
                  styles.networkNoticeText,
                  { color: settings.cluster === 'devnet' ? Colors.amber : Colors.emeraldDark },
                ]}
              >
                Send only Solana {settings.cluster === 'devnet' ? 'Devnet' : 'Mainnet'} SOL or SPL tokens to this address.
              </Text>
            </View>

            <View style={styles.receiveActions}>
              <Pressable
                onPress={handleCopyAddress}
                style={({ pressed }) => [{ flex: 1 }, pressed && { opacity: 0.85 }]}
              >
                <LinearGradient
                  colors={[...Gradients.accent]}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 0 }}
                  style={styles.receivePrimaryBtn}
                >
                  {copiedAddr ? (
                    <CheckIcon size={16} color="#FFFFFF" />
                  ) : (
                    <CopyIcon size={16} color="#FFFFFF" />
                  )}
                  <Text style={styles.receivePrimaryText}>
                    {copiedAddr ? 'Copied' : 'Copy Address'}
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

            <Pressable
              onPress={() => {
                setReceiveOpen(false);
                navigation.navigate('Charge');
              }}
              style={({ pressed }) => [styles.reqAmtLink, pressed && { opacity: 0.6 }]}
            >
              <Text style={styles.reqAmtText}>Need a specific fiat amount QR? Open Charge POS</Text>
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>

      {/* ALERTS MODAL */}
      <Modal
        visible={alertsOpen}
        animationType="slide"
        onRequestClose={() => setAlertsOpen(false)}
      >
        <AlertsScreen />
      </Modal>

      <ReceiptModal payment={receiptPayment} onClose={() => setReceiptPayment(null)} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: Colors.bg },
  content: { paddingHorizontal: 16, paddingTop: 8, gap: 14 },

  offlineBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    backgroundColor: Colors.amberBg,
    borderWidth: 1,
    borderColor: 'rgba(217,119,6,0.28)',
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  offlineText: { fontFamily: Fonts.medium, fontSize: 12, color: '#92400E', flex: 1 },
  retryPill: {
    backgroundColor: Colors.amber,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 5,
  },
  retryPillText: { fontFamily: Fonts.bold, fontSize: 11, color: '#FFFFFF' },

  heroWrap: {
    borderRadius: 22,
    overflow: 'hidden',
    backgroundColor: '#E9FAF2',
    ...Shadows.medium,
  },
  emeraldCard: {
    paddingHorizontal: 18,
    paddingTop: 18,
    paddingBottom: 16,
    gap: 10,
  },
  emeraldTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  availRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  availLabel: { fontFamily: Fonts.semiBold, fontSize: 13, color: '#FFFFFF' },
  addMoneyPill: {
    backgroundColor: Colors.onEmeraldPillBg,
    borderWidth: 1,
    borderColor: Colors.onEmeraldBorder,
    borderRadius: 999,
    paddingHorizontal: 13,
    paddingVertical: 6,
    minWidth: 88,
    alignItems: 'center',
  },
  addMoneyText: { fontFamily: Fonts.bold, fontSize: 12, color: '#FFFFFF' },
  balanceMainRow: { marginTop: 2 },
  emeraldBalance: {
    fontFamily: Fonts.extraBold,
    fontSize: 32,
    color: '#FFFFFF',
    letterSpacing: -0.8,
  },
  emeraldSubRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  emeraldSubText: {
    fontFamily: Fonts.medium,
    fontSize: 12,
    color: Colors.onEmeraldSecondary,
  },
  addrChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: Colors.onEmeraldPillBg,
    borderRadius: 999,
    paddingHorizontal: 9,
    paddingVertical: 4,
  },
  addrChipText: { fontFamily: Fonts.mono, fontSize: 11, color: '#FFFFFF' },

  lastTxStrip: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 11,
    backgroundColor: '#E9FAF2',
    gap: 10,
  },
  lastTxLeft: { flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 },
  lastTxDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: Colors.emeraldDark },
  lastTxText: { fontFamily: Fonts.medium, fontSize: 12, color: '#1F4B38', flex: 1 },
  txLinkRow: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  txLinkText: { fontFamily: Fonts.bold, fontSize: 12, color: Colors.emeraldDark },

  businessBar: {
    backgroundColor: Colors.bgCard,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: Colors.border,
    paddingHorizontal: 14,
    paddingVertical: 13,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    ...Shadows.soft,
  },
  businessLeft: { flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 },
  businessIconWrap: {
    width: 30,
    height: 30,
    borderRadius: 10,
    backgroundColor: Colors.emeraldBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  businessLabel: { fontFamily: Fonts.medium, fontSize: 13, color: Colors.textSecondary },
  businessAmount: { fontFamily: Fonts.bold, color: Colors.emeraldDark },

  primaryActionsCard: {
    backgroundColor: Colors.bgCard,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: Colors.border,
    paddingVertical: 18,
    paddingHorizontal: 10,
    flexDirection: 'row',
    justifyContent: 'space-around',
    ...Shadows.soft,
  },
  primaryActionItem: { alignItems: 'center', gap: 8, width: 72 },
  circleIcon: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: Colors.emerald,
    alignItems: 'center',
    justifyContent: 'center',
    ...Shadows.glow,
  },
  primaryActionLabel: { fontFamily: Fonts.semiBold, fontSize: 12, color: Colors.textPrimary },

  servicesCard: {
    backgroundColor: Colors.bgCard,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: Colors.border,
    paddingVertical: 16,
    paddingHorizontal: 10,
    gap: 16,
    ...Shadows.soft,
  },
  servicesRow: { flexDirection: 'row', justifyContent: 'space-around' },
  serviceItem: { alignItems: 'center', gap: 7, width: 74 },
  serviceIconBox: {
    width: 40,
    height: 40,
    borderRadius: 14,
    backgroundColor: Colors.bgCardLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  serviceLabel: { fontFamily: Fonts.medium, fontSize: 11, color: Colors.textSecondary },

  calcBanner: {
    borderRadius: 20,
    padding: 18,
    borderWidth: 1,
    borderColor: 'rgba(9,190,116,0.22)',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  calcBannerLeft: { flex: 1, gap: 3 },
  calcBannerEyebrow: {
    fontFamily: Fonts.bold,
    fontSize: 10,
    color: Colors.emeraldDark,
    letterSpacing: 0.8,
  },
  calcBannerTitle: { fontFamily: Fonts.bold, fontSize: 16, color: Colors.textPrimary },
  calcBannerSub: { fontFamily: Fonts.regular, fontSize: 12, color: Colors.textSecondary },
  calcBannerBtn: {
    backgroundColor: Colors.emerald,
    borderRadius: 999,
    paddingHorizontal: 16,
    paddingVertical: 9,
  },
  calcBannerBtnText: { fontFamily: Fonts.bold, fontSize: 13, color: '#FFFFFF' },

  section: { gap: 10 },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 2,
  },
  sectionTitle: { fontFamily: Fonts.bold, fontSize: 16, color: Colors.textPrimary },
  sectionMeta: { fontFamily: Fonts.regular, fontSize: 12, color: Colors.textMuted },

  listCard: {
    backgroundColor: Colors.bgCard,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: Colors.border,
    overflow: 'hidden',
    ...Shadows.soft,
  },
  assetRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 13,
  },
  rowBorder: { borderTopWidth: 1, borderTopColor: Colors.border },
  assetInfo: { flex: 1, gap: 2 },
  assetSymbol: { fontFamily: Fonts.bold, fontSize: 15, color: Colors.textPrimary },
  assetBalance: { fontFamily: Fonts.regular, fontSize: 12, color: Colors.textMuted },
  assetRight: { alignItems: 'flex-end', gap: 2 },
  assetUsd: { fontFamily: Fonts.bold, fontSize: 15, color: Colors.textPrimary },
  assetDelta: { fontFamily: Fonts.semiBold, fontSize: 12 },

  emptyBox: {
    backgroundColor: Colors.bgCard,
    borderRadius: 16,
    padding: 20,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: Colors.border,
  },
  emptyBoxText: { fontFamily: Fonts.regular, fontSize: 13, color: Colors.textSecondary, textAlign: 'center' },

  tickerSection: { gap: 6 },
  tickerLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 2,
  },
  tickerLabel: { fontFamily: Fonts.bold, fontSize: 13, color: Colors.emeraldDark, flex: 1 },
  tickerContainer: {
    overflow: 'hidden',
    borderRadius: 18,
    backgroundColor: Colors.bgCard,
    borderWidth: 1,
    borderColor: Colors.border,
    height: 64,
    justifyContent: 'center',
    ...Shadows.medium,
  },
  tickerTrack: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  tickerItem: {
    flexDirection: 'row',
    alignItems: 'center',
    width: 150,
    paddingHorizontal: 10,
    gap: 10,
  },
  tickerInfo: { flex: 1, gap: 2 },
  tickerNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  tickerSymbol: { fontFamily: Fonts.bold, fontSize: 14, color: Colors.textPrimary },
  tickerPrice: { fontFamily: Fonts.monoBold, fontSize: 13, color: Colors.textSecondary },
  tickerDeltaPill: {
    borderRadius: 999,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  tickerDelta: { fontFamily: Fonts.bold, fontSize: 10 },

  seeAllBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingVertical: 10,
    backgroundColor: Colors.emeraldBg,
    borderRadius: 14,
  },
  seeAllText: { fontFamily: Fonts.semiBold, fontSize: 13, color: Colors.emeraldDark },

  // Modals (Light Mode)
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(17,24,39,0.50)',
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
  modalTitle: { fontFamily: Fonts.bold, fontSize: 19, color: Colors.textPrimary },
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
  inlineLink: { fontFamily: Fonts.semiBold, fontSize: 13, color: Colors.emeraldDark },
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

  receiveBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(17,24,39,0.52)',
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
  reqAmtLink: { alignItems: 'center', paddingVertical: 4 },
  reqAmtText: { fontFamily: Fonts.semiBold, fontSize: 12, color: Colors.emeraldDark },

  // PnL Card
  pnlCard: {
    backgroundColor: Colors.bgCard,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: 16,
    gap: 12,
    ...Shadows.soft,
  },
  pnlHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  pnlTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  pnlTitle: { fontFamily: Fonts.bold, fontSize: 14, color: Colors.textPrimary },
  pnlBody: { gap: 8 },
  pnlMainStat: { flexDirection: 'row', alignItems: 'center', gap: 10, flexWrap: 'wrap' },
  pnlTotal: { fontFamily: Fonts.extraBold, fontSize: 22, color: Colors.textPrimary },
  pnlDeltaPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
  },
  pnlDeltaText: { fontFamily: Fonts.semiBold, fontSize: 12 },
  pnlTokenRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 4,
  },
  pnlTokenSymbol: {
    fontFamily: Fonts.semiBold,
    fontSize: 13,
    color: Colors.textPrimary,
    width: 56,
  },
  pnlTokenBal: {
    fontFamily: Fonts.regular,
    fontSize: 13,
    color: Colors.textSecondary,
    flex: 1,
    textAlign: 'right',
  },
  pnlTokenDelta: { fontFamily: Fonts.semiBold, fontSize: 13, width: 80, textAlign: 'right' },

  // Alert styles
  alertRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 13,
  },
  alertInfo: { flex: 1, gap: 2 },
  alertBadge: {
    backgroundColor: Colors.red,
    borderRadius: 999,
    minWidth: 18,
    height: 18,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 5,
  },
  alertBadgeText: { fontFamily: Fonts.bold, fontSize: 10, color: '#FFFFFF' },
  triggeredPill: {
    backgroundColor: 'rgba(224,62,69,0.14)',
    borderRadius: 999,
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  triggeredPillText: { fontFamily: Fonts.semiBold, fontSize: 10, color: Colors.red },
  activePill: {
    backgroundColor: Colors.emeraldBg,
    borderRadius: 999,
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  activePillText: { fontFamily: Fonts.semiBold, fontSize: 10, color: Colors.emeraldDark },
});
