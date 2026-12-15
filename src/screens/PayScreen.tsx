import React, { useState, useCallback, useMemo, useEffect } from 'react';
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
import { useRoute, RouteProp } from '@react-navigation/native';
import type { RootTabParamList } from '../../App';
import { Colors, Gradients, Shadows } from '../theme/colors';
import { Fonts } from '../theme/typography';
import { ReceiptModal } from '../components/ReceiptModal';
import { TokenInspectorModal } from '../components/TokenInspectorModal';
import { CoinGeckoAttribution } from '../components/CoinGeckoAttribution';
import { CloseIcon, CopyIcon, ScanIcon, SendIcon } from '../components/Icons';
import {
  useAppStore,
  getActiveRatePerUsdc,
} from '../store/useAppStore';
import {
  FIAT_CURRENCIES,
  Payment,
  USDC_MINT_BY_CLUSTER,
  WalletToken,
  formatFiatAmount,
  formatTokenQty,
} from '../types';
import {
  isValidSolanaAddress,
  shortenAddress,
  signAndSendTransfer,
  signAndSendSwapPayment,
  signAndSendSplitPayment,
} from '../services/wallet';
import { KNOWN_MINTS, NATIVE_SOL_MINT } from '../services/solana';
import {
  confirmPaymentOnBackend,
  fetchSwapQuote,
  getPaymentStatus,
  JupiterQuoteResponse,
} from '../services/api';
import { planSplitPayment, type SplitPaymentPlan } from '../services/splitPay';
import {
  startNfcReader,
  stopNfcReader,
  subscribeNfcRead,
} from '../services/nfc';

interface ParsedSolanaPay {
  recipient: string;
  amount?: string;
  splToken?: string;
  label?: string;
  message?: string;
  memo?: string;
  reference?: string;
  txRequestPaymentId?: string;
}

function parsePaymentInput(rawData: string): ParsedSolanaPay | null {
  const data = rawData.trim();
  if (!data) return null;

  if (data.toLowerCase().startsWith('solana:')) {
    const withoutScheme = data.slice(7);

    // Support Solana Pay Transaction Request URLs: solana:https://.../api/solana-pay/<id>
    if (/^https?:\/\//i.test(withoutScheme)) {
      const m = withoutScheme.match(/\/api\/solana-pay\/([A-Za-z0-9_-]+)/);
      if (m && m[1]) {
        return { recipient: '', txRequestPaymentId: m[1] };
      }
      return null;
    }

    try {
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

      const parsedAmountNum = params.amount ? Number(params.amount) : NaN;
      const safeAmount =
        Number.isFinite(parsedAmountNum) && parsedAmountNum > 0 && parsedAmountNum <= 1e9
          ? String(parsedAmountNum)
          : undefined;
      const safeSplToken =
        params['spl-token'] && isValidSolanaAddress(params['spl-token'])
          ? params['spl-token']
          : undefined;
      const safeReference =
        params.reference && isValidSolanaAddress(params.reference)
          ? params.reference
          : undefined;

      return {
        recipient: recipientPart,
        amount: safeAmount,
        splToken: safeSplToken,
        label: params.label?.slice(0, 80),
        message: params.message?.slice(0, 200),
        memo: params.memo?.slice(0, 128),
        reference: safeReference,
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
  const route = useRoute<RouteProp<RootTabParamList, 'Pay'>>();
  const tokens = useAppStore((s) => s.customerTokens);
  const payments = useAppStore((s) => s.payments);
  const walletSession = useAppStore((s) => s.walletSession);
  const settings = useAppStore((s) => s.settings);
  const rates = useAppStore((s) => s.rates);
  const marketPrices = useAppStore((s) => s.marketPrices);
  const selectedCurrency = useAppStore((s) => s.selectedCurrency);
  const isConnecting = useAppStore((s) => s.isConnectingWallet);

  const connectRealWallet = useAppStore((s) => s.connectRealWallet);
  const refreshAll = useAppStore((s) => s.refreshAll);
  const addPayment = useAppStore((s) => s.addPayment);

  const [permission, requestPermission] = useCameraPermissions();
  const [scannerOpen, setScannerOpen] = useState(false);
  const [scanTarget, setScanTarget] = useState<'pay' | 'inspect'>('pay');
  const [inspectorOpen, setInspectorOpen] = useState(false);
  const [inspectorMint, setInspectorMint] = useState<string | undefined>(undefined);
  const [nfcOpen, setNfcOpen] = useState(false);
  const [nfcError, setNfcError] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [paying, setPaying] = useState(false);
  const [payStatusText, setPayStatusText] = useState('Confirming on Solana...');

  // Unified Pay form state
  const [recipient, setRecipient] = useState('');
  const [merchantLabel, setMerchantLabel] = useState('');
  const [amountInput, setAmountInput] = useState('');
  const [memoInput, setMemoInput] = useState('');
  const [anypayMemo, setAnypayMemo] = useState('');
  const [referenceKey, setReferenceKey] = useState('');
  /** Requested output token mint (set when scanning a Solana Pay spl-token QR) */
  const [requestedMint, setRequestedMint] = useState<string | null>(null);
  /** Optional manual override so even plain wallet addresses can settle in USDC */
  const [settleInUsdc, setSettleInUsdc] = useState(false);
  /** Token the user chooses to pay FROM (enables Jupiter Swap-to-Pay when different from requestedMint!) */
  const [payWithMint, setPayWithMint] = useState<string>(NATIVE_SOL_MINT);

  // Live Jupiter Quote state (for single-token Swap-to-Pay on Mainnet)
  const [jupQuote, setJupQuote] = useState<JupiterQuoteResponse | null>(null);
  const [loadingQuote, setLoadingQuote] = useState(false);
  const [quoteError, setQuoteError] = useState<string | null>(null);

  // Multi-Asset Split-Pay state (e.g. $12 SKR + $8 SOL -> $20 USDC)
  const [splitPlan, setSplitPlan] = useState<SplitPaymentPlan | null>(null);
  const [loadingSplit, setLoadingSplit] = useState(false);

  const [receiptPayment, setReceiptPayment] = useState<Payment | null>(null);

  const sortedTokens = useMemo(
    () => [...tokens].sort((a, b) => b.usdBalance - a.usdBalance || b.balance - a.balance),
    [tokens]
  );

  // Always offer SOL & USDC options even if wallet balances haven't loaded yet
  const selectableTokens: WalletToken[] = useMemo(() => {
    if (sortedTokens.length > 0) return sortedTokens;
    const usdcMint = USDC_MINT_BY_CLUSTER[settings.cluster];
    return [
      {
        symbol: 'SOL',
        name: 'Solana',
        mintAddress: NATIVE_SOL_MINT,
        logoUri: KNOWN_MINTS[NATIVE_SOL_MINT].logoUri,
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
        name: KNOWN_MINTS[usdcMint]?.name ?? 'USD Coin',
        mintAddress: usdcMint,
        logoUri: KNOWN_MINTS[usdcMint]?.logoUri ?? '',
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

  const openScanner = useCallback(async () => {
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
  }, [permission?.granted, requestPermission]);

  // Auto-open camera when navigated from Home "Scan & Pay" or TopBar QR icon,
  // or pre-fill Pay form when opened via NFC Tap-to-Pay / solana: deep link
  useEffect(() => {
    if (route.params?.nfcUri) {
      const parsed = parsePaymentInput(route.params.nfcUri);
      if (parsed) {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        applyParsedPayment(parsed);
      }
      return;
    }
    if (route.params?.autoScan && route.params?.scanNonce) {
      openScanner();
    }
  }, [route.params?.scanNonce, route.params?.nfcUri]);

  const openNfcTap = useCallback(async () => {
    Keyboard.dismiss();
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setNfcError(null);
    setNfcOpen(true);
    const res = await startNfcReader();
    if (!res.ok) {
      setNfcError(res.error || 'Enable NFC in Android Settings to use Tap-to-Pay.');
    }
  }, []);

  const closeNfcTap = useCallback(() => {
    stopNfcReader();
    setNfcOpen(false);
    setNfcError(null);
  }, []);

  useEffect(() => {
    if (!nfcOpen) return;
    const unsub = subscribeNfcRead((uri) => {
      const parsed = parsePaymentInput(uri);
      if (parsed) {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        applyParsedPayment(parsed);
        closeNfcTap();
      } else {
        setNfcError('Read NFC tag, but it is not a Solana Pay invoice.');
      }
    });
    return () => {
      unsub();
      stopNfcReader();
    };
  }, [nfcOpen, closeNfcTap]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await refreshAll();
    } finally {
      setRefreshing(false);
    }
  }, [refreshAll]);

  const applyParsedPayment = (parsed: ParsedSolanaPay) => {
    if (parsed.txRequestPaymentId) {
      getPaymentStatus(parsed.txRequestPaymentId, settings.backendBaseUrl)
        .then(({ payment }) => {
          applyParsedPayment({
            recipient: payment.merchantAddress,
            amount: payment.tokenAmount.toFixed(6),
            splToken: payment.mintAddress || USDC_MINT_BY_CLUSTER[payment.cluster],
            label: payment.merchantName,
            message: payment.note || undefined,
            memo: `anypay:${payment.id}`,
            reference: payment.referenceKey,
          });
        })
        .catch(() => {
          Alert.alert('Invoice Not Found', 'Could not load this Solana Pay Transaction Request.');
        });
      return;
    }

    setRecipient(parsed.recipient);
    setMerchantLabel(parsed.label ?? '');
    if (parsed.amount) setAmountInput(parsed.amount);
    if (parsed.message || parsed.memo) setMemoInput(parsed.message || parsed.memo || '');
    if (parsed.memo && parsed.memo.startsWith('anypay:')) setAnypayMemo(parsed.memo);
    setReferenceKey(parsed.reference ?? '');
    setSettleInUsdc(false);
    if (parsed.splToken) {
      setRequestedMint(parsed.splToken);
      // Default to paying with the same token if owned, otherwise first funded token (e.g. SOL -> USDC via Jupiter!)
      const hasSame = sortedTokens.some(
        (t) => t.mintAddress === parsed.splToken && t.balance > 0
      );
      if (hasSame) {
        setPayWithMint(parsed.splToken);
      } else {
        const funded = sortedTokens.find((t) => t.balance > 0);
        setPayWithMint(funded ? funded.mintAddress : parsed.splToken);
      }
    } else {
      setRequestedMint(null);
      setPayWithMint(NATIVE_SOL_MINT);
    }
  };

  const clearForm = () => {
    setRecipient('');
    setMerchantLabel('');
    setAmountInput('');
    setMemoInput('');
    setAnypayMemo('');
    setReferenceKey('');
    setRequestedMint(null);
    setSettleInUsdc(false);
    setJupQuote(null);
    setQuoteError(null);
    setSplitPlan(null);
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
    const trimmed = data.trim();

    if (scanTarget === 'inspect') {
      const parsed = parsePaymentInput(trimmed);
      const mintCandidate = parsed?.splToken || parsed?.recipient || trimmed;
      if (isValidSolanaAddress(mintCandidate)) {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        setScannerOpen(false);
        setInspectorMint(mintCandidate);
        setInspectorOpen(true);
        setScanTarget('pay');
        return;
      }
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      Alert.alert('Unrecognized Token QR', 'Please scan a Solana token mint address QR code.');
      setTimeout(() => setScanning(false), 1800);
      return;
    }

    const parsed = parsePaymentInput(trimmed);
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

  const usdcMint = USDC_MINT_BY_CLUSTER[settings.cluster];
  const effectiveRequestedMint =
    requestedMint ?? (settleInUsdc && settings.cluster === 'mainnet-beta' ? usdcMint : null);
  const outputMint = effectiveRequestedMint ?? payWithMint;
  const isCrossTokenSwap =
    Boolean(effectiveRequestedMint) &&
    payWithMint !== effectiveRequestedMint &&
    settings.cluster === 'mainnet-beta';

  const payTokenInfo = useMemo(() => {
    const found = selectableTokens.find((t) => t.mintAddress === payWithMint);
    if (found) return found;
    const known = KNOWN_MINTS[payWithMint];
    return {
      symbol: known?.symbol ?? payWithMint.slice(0, 4).toUpperCase(),
      name: known?.name ?? 'SPL Token',
      mintAddress: payWithMint,
      logoUri: known?.logoUri ?? '',
      decimals: known?.decimals ?? 6,
      isNative: payWithMint === NATIVE_SOL_MINT,
      balance: 0,
      usdPrice: 0,
      usdBalance: 0,
      change24hPct: 0,
      safetyStatus: 'caution' as const,
      safetySummary: '',
      isSeekerGenesisToken: false,
    };
  }, [payWithMint, selectableTokens]);

  const outputTokenSymbol = useMemo(() => {
    if (outputMint === NATIVE_SOL_MINT) return 'SOL';
    return KNOWN_MINTS[outputMint]?.symbol ?? outputMint.slice(0, 4).toUpperCase();
  }, [outputMint]);

  const outputDecimals = useMemo(() => {
    if (outputMint === NATIVE_SOL_MINT) return 9;
    return KNOWN_MINTS[outputMint]?.decimals ?? 6;
  }, [outputMint]);

  const numericAmount = parseFloat(amountInput) || 0;

  // Fetch live Jupiter ExactOut quote when paying a merchant's requested token with a different asset!
  useEffect(() => {
    if (!isCrossTokenSwap || numericAmount <= 0) {
      setJupQuote(null);
      setQuoteError(null);
      setLoadingQuote(false);
      return;
    }

    let cancelled = false;
    setLoadingQuote(true);
    setQuoteError(null);

    const timer = setTimeout(async () => {
      try {
        const outBaseUnits = String(
          Math.round(numericAmount * Math.pow(10, outputDecimals))
        );
        const quote = await fetchSwapQuote(
          {
            inputMint: payWithMint,
            outputMint: outputMint,
            amountBaseUnits: outBaseUnits,
            swapMode: 'ExactOut',
            slippageBps: 75,
          },
          settings.backendBaseUrl
        );
        if (!cancelled) {
          setJupQuote(quote);
          setLoadingQuote(false);
        }
      } catch (err: any) {
        if (!cancelled) {
          setJupQuote(null);
          setQuoteError(err?.message || 'Unable to fetch live Jupiter quote');
          setLoadingQuote(false);
        }
      }
    }, 350);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [isCrossTokenSwap, numericAmount, payWithMint, outputMint, outputDecimals, settings.backendBaseUrl]);

  const estimatedInputFromQuote = useMemo(() => {
    if (!jupQuote) return 0;
    return Number(jupQuote.inAmount) / Math.pow(10, payTokenInfo.decimals);
  }, [jupQuote, payTokenInfo.decimals]);

  const recipientTrimmed = recipient.trim();
  const recipientValid = isValidSolanaAddress(recipientTrimmed);
  const usdValue =
    outputTokenSymbol === 'USDC' || outputTokenSymbol === 'USDT'
      ? numericAmount
      : numericAmount * (payTokenInfo.usdPrice || marketPrices[outputTokenSymbol]?.usdPrice || 0);
  const activeFiatRate = getActiveRatePerUsdc(rates, selectedCurrency);
  const fiatValue = activeFiatRate > 0 ? usdValue * activeFiatRate : 0;

  const requiredInputAmount = isCrossTokenSwap ? estimatedInputFromQuote : numericAmount;
  const insufficientBalance =
    walletSession.connected &&
    sortedTokens.length > 0 &&
    numericAmount > 0 &&
    ((requiredInputAmount > 0 && requiredInputAmount > payTokenInfo.balance) ||
      (isCrossTokenSwap && outputMint === usdcMint && payTokenInfo.usdBalance < numericAmount * 0.99));

  const totalCombinedUsd = useMemo(
    () => sortedTokens.reduce((sum, t) => sum + (t.usdBalance || 0), 0),
    [sortedTokens]
  );

  // Trigger Multi-Asset Split-Pay automatically when settling in USDC on Mainnet,
  // single selected token cannot cover the amount, but combined portfolio can!
  const shouldAttemptSplit =
    walletSession.connected &&
    settings.cluster === 'mainnet-beta' &&
    outputMint === usdcMint &&
    numericAmount > 0 &&
    insufficientBalance &&
    totalCombinedUsd >= numericAmount;

  useEffect(() => {
    if (!shouldAttemptSplit) {
      setSplitPlan(null);
      setLoadingSplit(false);
      return;
    }

    let cancelled = false;
    setLoadingSplit(true);
    const timer = setTimeout(async () => {
      try {
        const plan = await planSplitPayment({
          tokens: sortedTokens,
          targetUsdcAmount: numericAmount,
          usdcMint,
          backendBaseUrl: settings.backendBaseUrl,
        });
        if (!cancelled) {
          setSplitPlan(plan);
          setLoadingSplit(false);
        }
      } catch {
        if (!cancelled) {
          setSplitPlan(null);
          setLoadingSplit(false);
        }
      }
    }, 450);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [shouldAttemptSplit, sortedTokens, numericAmount, usdcMint, settings.backendBaseUrl]);

  const useSplitPay = Boolean(shouldAttemptSplit && splitPlan?.canSplit && !loadingSplit);

  const canPay =
    walletSession.connected &&
    recipientValid &&
    numericAmount > 0 &&
    !paying &&
    (useSplitPay ||
      (!insufficientBalance && (!isCrossTokenSwap || (Boolean(jupQuote) && !loadingQuote))));

  const handleSetMax = () => {
    if (isCrossTokenSwap) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    const maxVal = payTokenInfo.isNative
      ? Math.max(payTokenInfo.balance - 0.001, 0)
      : payTokenInfo.balance;
    setAmountInput(
      maxVal > 0 ? String(Number(maxVal.toFixed(Math.min(payTokenInfo.decimals, 6)))) : '0'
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
    setPayStatusText('Confirming on Solana...');
    try {
      let result;
      if (useSplitPay && splitPlan?.canSplit) {
        result = await signAndSendSplitPayment({
          cluster: settings.cluster,
          senderBase58: walletSession.publicKeyBase58,
          recipientBase58: recipientTrimmed,
          usdcMint,
          totalUsdcAmount: numericAmount,
          existingUsdcUsed: splitPlan.existingUsdcUsed,
          swapLegs: splitPlan.swapLegs.map((l) => ({
            symbol: l.token.symbol,
            quoteResponse: l.quote,
          })),
          reference: referenceKey || undefined,
          memo: anypayMemo || memoInput.trim() || undefined,
          authToken: walletSession.authToken || undefined,
          backendBaseUrl: settings.backendBaseUrl,
          onProgress: (msg) => setPayStatusText(msg),
        });
      } else if (isCrossTokenSwap && jupQuote) {
        result = await signAndSendSwapPayment({
          cluster: settings.cluster,
          recipientBase58: recipientTrimmed,
          outputMint,
          quoteResponse: jupQuote,
          reference: referenceKey || undefined,
          memo: anypayMemo || memoInput.trim() || undefined,
          authToken: walletSession.authToken || undefined,
          backendBaseUrl: settings.backendBaseUrl,
        });
      } else {
        const splMint = payTokenInfo.isNative ? undefined : payTokenInfo.mintAddress;
        result = await signAndSendTransfer({
          cluster: settings.cluster,
          recipientBase58: recipientTrimmed,
          uiAmount: numericAmount,
          splMint,
          decimals: payTokenInfo.decimals,
          referenceBase58: referenceKey || undefined,
          memo: anypayMemo || memoInput.trim() || undefined,
          authToken: walletSession.authToken || undefined,
          backendBaseUrl: settings.backendBaseUrl,
        });
      }

      if (result.success) {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        // Notify backend if this was an AnyPay charge (anypay:<id> memo from QR)
        if (anypayMemo.startsWith('anypay:')) {
          const payId = anypayMemo.slice(7).trim();
          if (payId) {
            confirmPaymentOnBackend(
              payId,
              result.signature,
              settings.backendBaseUrl,
              result.signatures
            ).catch(() => {});
          }
        }
        const splitSymbols =
          useSplitPay && splitPlan?.canSplit
            ? [
                ...(splitPlan.existingUsdcUsed > 0 ? ['USDC'] : []),
                ...splitPlan.swapLegs.map((l) => l.token.symbol),
              ].join('+') + '→USDC'
            : null;
        const paymentRecord: Payment = {
          id: `pay_${Date.now()}`,
          referenceKey: referenceKey || result.signature,
          direction: 'sent',
          merchantName: merchantLabel || shortenAddress(recipientTrimmed, 6),
          merchantAddress: recipientTrimmed,
          fiatAmount: fiatValue > 0 ? Number(fiatValue.toFixed(2)) : usdValue,
          fiatCurrency: fiatValue > 0 ? selectedCurrency : FIAT_CURRENCIES[0],
          exchangeRatePerUsdc: activeFiatRate || 1,
          tokenSymbol: splitSymbols
            ? splitSymbols
            : isCrossTokenSwap
              ? `${payTokenInfo.symbol}→${outputTokenSymbol}`
              : payTokenInfo.symbol,
          mintAddress: outputMint === NATIVE_SOL_MINT ? undefined : outputMint,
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
        refreshAll();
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
        {/* Compact Action Row */}
        <View style={styles.quickActionRow}>
          <Pressable
            onPress={() => {
              setScanTarget('pay');
              openScanner();
            }}
            style={({ pressed }) => [{ flex: 1 }, pressed && { opacity: 0.85 }]}
          >
            <LinearGradient
              colors={[...Gradients.accent]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 0 }}
              style={styles.scanPillBtn}
            >
              <ScanIcon size={18} color="#FFFFFF" />
              <Text style={styles.scanPillText}>Scan QR</Text>
            </LinearGradient>
          </Pressable>

          <Pressable
            onPress={openNfcTap}
            style={({ pressed }) => [styles.nfcPillBtn, pressed && { opacity: 0.78 }]}
          >
            <Text style={styles.nfcPillText}>Tap NFC</Text>
          </Pressable>

          <Pressable
            onPress={handlePaste}
            style={({ pressed }) => [styles.pastePillBtn, pressed && { opacity: 0.78 }]}
          >
            <CopyIcon size={16} color={Colors.emeraldDark} />
            <Text style={styles.pastePillText}>Paste</Text>
          </Pressable>
        </View>

        {/* Scan Before You Buy — CoinGecko Onchain Token Inspector */}
        <Pressable
          onPress={() => {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
            setInspectorOpen(true);
          }}
          style={({ pressed }) => [styles.inspectorBanner, pressed && { opacity: 0.82 }]}
        >
          <View style={styles.inspectorIcon}>
            <ScanIcon size={16} color={Colors.emeraldDark} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.inspectorTitle}>Scan Before You Buy</Text>
            <Text style={styles.inspectorSub}>
              Check DEX liquidity, GT security score & top holders via CoinGecko Onchain
            </Text>
          </View>
          <Text style={styles.inspectorAction}>Inspect ›</Text>
        </Pressable>

        {/* Recent Sent Recipients */}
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
                    setRequestedMint(null);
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

            {/* Optional Recipient Settlement Toggle on Mainnet when paying a plain wallet address */}
            {!requestedMint && settings.cluster === 'mainnet-beta' ? (
              <View style={styles.settleRow}>
                <Text style={styles.settleLabel}>Recipient receives</Text>
                <View style={styles.settlePills}>
                  <Pressable
                    onPress={() => {
                      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                      setSettleInUsdc(false);
                    }}
                    style={[styles.settlePill, !settleInUsdc && styles.settlePillActive]}
                  >
                    <Text style={[styles.settlePillText, !settleInUsdc && styles.settlePillTextActive]}>
                      Same ({payTokenInfo.symbol})
                    </Text>
                  </Pressable>
                  <Pressable
                    onPress={() => {
                      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                      setSettleInUsdc(true);
                    }}
                    style={[styles.settlePill, settleInUsdc && styles.settlePillActive]}
                  >
                    <Text style={[styles.settlePillText, settleInUsdc && styles.settlePillTextActive]}>
                      USDC (Any Token)
                    </Text>
                  </Pressable>
                </View>
              </View>
            ) : null}
          </View>
        ) : null}

        {/* Unified Pay Card */}
        <View style={styles.payCard}>
          <View style={styles.cardHeader}>
            <Text style={styles.cardTitle}>
              {merchantLabel ? `Pay ${merchantLabel}` : 'Send & Pay'}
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
                    setRequestedMint(null);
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
                <ScanIcon size={17} color={Colors.emeraldDark} />
              </Pressable>
            </View>
            {recipientTrimmed.length > 0 && !recipientValid ? (
              <Text style={styles.errorText}>Enter a valid Solana base58 address</Text>
            ) : null}
          </View>

          {/* Pay With Selector (Supports Direct Transfer, Jupiter Swap-to-Pay & Multi-Asset Split-Pay!) */}
          <View style={styles.fieldGroup}>
            <View style={styles.labelRow}>
              <Text style={styles.fieldLabel}>
                {effectiveRequestedMint ? `Pay With (Settles in ${outputTokenSymbol})` : 'Pay With'}
              </Text>
              <Text style={styles.balHint}>
                Bal: {formatTokenQty(payTokenInfo.balance)} {payTokenInfo.symbol}
              </Text>
            </View>

            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.assetStrip}
            >
              {selectableTokens.map((t) => {
                const active = payWithMint === t.mintAddress;
                return (
                  <Pressable
                    key={t.mintAddress}
                    onPress={() => {
                      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                      setPayWithMint(t.mintAddress);
                    }}
                    style={({ pressed }) => [
                      styles.assetChip,
                      active && styles.assetChipActive,
                      pressed && { opacity: 0.78 },
                    ]}
                  >
                    <Text style={[styles.assetSymbol, active && { color: '#FFFFFF' }]}>
                      {t.symbol}
                    </Text>
                    <Text
                      style={[
                        styles.assetBal,
                        active && { color: 'rgba(255,255,255,0.86)' },
                      ]}
                    >
                      {formatTokenQty(t.balance)}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>

            {/* Optional Recipient Settlement Toggle on Mainnet when paying a plain wallet address */}
            {!requestedMint && settings.cluster === 'mainnet-beta' ? (
              <View style={styles.settleRow}>
                <Text style={styles.settleLabel}>Recipient receives</Text>
                <View style={styles.settlePills}>
                  <Pressable
                    onPress={() => {
                      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                      setSettleInUsdc(false);
                    }}
                    style={[styles.settlePill, !settleInUsdc && styles.settlePillActive]}
                  >
                    <Text style={[styles.settlePillText, !settleInUsdc && styles.settlePillTextActive]}>
                      Same ({payTokenInfo.symbol})
                    </Text>
                  </Pressable>
                  <Pressable
                    onPress={() => {
                      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                      setSettleInUsdc(true);
                    }}
                    style={[styles.settlePill, settleInUsdc && styles.settlePillActive]}
                  >
                    <Text style={[styles.settlePillText, settleInUsdc && styles.settlePillTextActive]}>
                      USDC (Any Token)
                    </Text>
                  </Pressable>
                </View>
              </View>
            ) : null}
          </View>

          {/* Amount Input */}
          <View style={styles.fieldGroup}>
            <View style={styles.labelRow}>
              <Text style={styles.fieldLabel}>
                {isCrossTokenSwap
                  ? `Merchant Receives (${outputTokenSymbol})`
                  : `Amount (${outputTokenSymbol})`}
              </Text>
              {!isCrossTokenSwap && payTokenInfo.balance > 0 ? (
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
              <Text style={styles.amountTokenTag}>{outputTokenSymbol}</Text>
            </View>

            {/* Live Jupiter Quote Preview */}
            {isCrossTokenSwap && !shouldAttemptSplit && numericAmount > 0 ? (
              <View style={styles.jupiterBox}>
                {loadingQuote ? (
                  <View style={styles.jupRow}>
                    <ActivityIndicator size="small" color={Colors.violet} />
                    <Text style={styles.jupText}>Fetching live Jupiter route...</Text>
                  </View>
                ) : quoteError ? (
                  <Text style={styles.errorText}>{quoteError}</Text>
                ) : jupQuote ? (
                  <Text style={styles.jupText}>
                    Jupiter Swap: ~{formatTokenQty(estimatedInputFromQuote)} {payTokenInfo.symbol} →{' '}
                    {formatTokenQty(numericAmount)} {outputTokenSymbol}
                  </Text>
                ) : null}
              </View>
            ) : null}

            {/* Multi-Asset Split-Pay Card (when no single token covers amount, but combined portfolio does!) */}
            {shouldAttemptSplit ? (
              <View style={styles.splitBox}>
                {loadingSplit ? (
                  <View style={styles.jupRow}>
                    <ActivityIndicator size="small" color={Colors.emerald} />
                    <Text style={styles.splitTitle}>Planning Multi-Asset Split-Pay...</Text>
                  </View>
                ) : splitPlan?.canSplit ? (
                  <View style={{ gap: 5 }}>
                    <Text style={styles.splitTitle}>
                      {splitPlan.isAtomicBundle
                        ? 'Atomic Jito Bundle · 1 Wallet Approval'
                        : 'Auto Swap-to-Pay Ready · 1 Wallet Approval'}
                    </Text>
                    {splitPlan.existingUsdcUsed > 0 ? (
                      <Text style={styles.splitLegText}>
                        • {splitPlan.existingUsdcUsed.toFixed(2)} USDC → Seller (direct)
                      </Text>
                    ) : null}
                    {splitPlan.swapLegs.map((leg) => (
                      <Text key={leg.token.mintAddress} style={styles.splitLegText}>
                        • ~{formatTokenQty(leg.estimatedInputUi)} {leg.token.symbol} →{' '}
                        {leg.usdcOutAmount.toFixed(2)} USDC to Seller
                      </Text>
                    ))}
                    <Text style={styles.splitMetaText}>
                      {splitPlan.isAtomicBundle
                        ? `All-or-nothing in 1 block (${splitPlan.totalTxCount} txs · ~${splitPlan.estimatedGasSol} SOL incl. Jito tip)`
                        : `1 atomic tx (~${splitPlan.estimatedGasSol} SOL gas)`}
                    </Text>
                  </View>
                ) : (
                  <Text style={styles.errorText}>
                    {splitPlan?.reason || `Insufficient ${payTokenInfo.symbol} balance`}
                  </Text>
                )}
              </View>
            ) : insufficientBalance ? (
              <Text style={styles.errorText}>
                Insufficient {payTokenInfo.symbol} balance
              </Text>
            ) : usdValue > 0 ? (
              <Text style={styles.fiatPreview}>
                ≈ ${usdValue.toFixed(2)} USD
                {selectedCurrency.code !== 'USD' && fiatValue > 0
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
              <Text style={styles.summaryLabel}>Execution</Text>
              <Text style={styles.summaryVal}>
                {useSplitPay && splitPlan?.canSplit
                  ? splitPlan.isAtomicBundle
                    ? `Atomic Jito Bundle (${splitPlan.totalTxCount} txs · 1 sign)`
                    : 'Jupiter Swap v1 (Atomic)'
                  : isCrossTokenSwap
                    ? 'Jupiter Swap v1 (Atomic)'
                    : 'Direct Solana Transfer'}
              </Text>
            </View>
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
              <Text style={styles.summaryLabel}>Estimated Network Fee</Text>
              <Text style={styles.summaryVal}>
                {useSplitPay && splitPlan?.canSplit
                  ? `~${splitPlan.estimatedGasSol} SOL`
                  : '~0.000005 SOL'}
              </Text>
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
                  <ActivityIndicator color="#FFFFFF" />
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
                    <ActivityIndicator color="#FFFFFF" size="small" />
                    <Text style={styles.payCtaText}>{payStatusText}</Text>
                  </View>
                ) : (
                  <View style={styles.ctaInner}>
                    <SendIcon size={17} color={canPay ? '#FFFFFF' : Colors.textMuted} />
                    <Text style={[styles.payCtaText, !canPay && { color: Colors.textMuted }]}>
                      {numericAmount > 0
                        ? useSplitPay
                          ? `Split & Pay ${formatTokenQty(numericAmount)} USDC`
                          : isCrossTokenSwap
                            ? `Swap & Pay ${formatTokenQty(numericAmount)} ${outputTokenSymbol}`
                            : `Pay ${formatTokenQty(numericAmount)} ${outputTokenSymbol}`
                        : 'Enter Recipient & Amount'}
                    </Text>
                  </View>
                )}
              </LinearGradient>
            </Pressable>
          )}
        </View>

        <CoinGeckoAttribution variant="banner" isOnChainData />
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
            <Text style={styles.cameraHint}>
              {scanTarget === 'inspect'
                ? 'Point at any Solana token mint QR code'
                : 'Point at any Solana Pay QR code'}
            </Text>
          </View>
          <Pressable
            style={({ pressed }) => [styles.closeCamBtn, pressed && { opacity: 0.75 }]}
            onPress={() => {
              setScannerOpen(false);
              setScanTarget('pay');
            }}
          >
            <CloseIcon size={18} color="#FFFFFF" />
            <Text style={styles.closeCamText}>Close</Text>
          </Pressable>
        </View>
      </Modal>

      <TokenInspectorModal
        visible={inspectorOpen}
        initialMint={inspectorMint}
        overrideUrl={settings.backendBaseUrl}
        onClose={() => setInspectorOpen(false)}
        onRequestScan={() => {
          setInspectorOpen(false);
          setScanTarget('inspect');
          setTimeout(() => openScanner(), 250);
        }}
      />

      {/* NFC Tap-to-Pay Modal */}
      <Modal
        visible={nfcOpen}
        transparent
        animationType="fade"
        onRequestClose={closeNfcTap}
      >
        <View style={styles.nfcOverlay}>
          <View style={styles.nfcSheet}>
            <View style={styles.nfcPulseOuter}>
              <View style={styles.nfcPulseInner}>
                <ActivityIndicator size="large" color={Colors.emerald} />
              </View>
            </View>
            <Text style={styles.nfcTitle}>Ready to Tap-to-Pay</Text>
            <Text style={styles.nfcSubtitle}>
              Hold the back of your phone against the seller's phone (with AnyPay Charge open) or any Solana Pay NFC tag.
            </Text>
            {nfcError ? <Text style={styles.nfcErrorText}>{nfcError}</Text> : null}
            <Pressable
              onPress={closeNfcTap}
              style={({ pressed }) => [styles.nfcCancelBtn, pressed && { opacity: 0.75 }]}
            >
              <Text style={styles.nfcCancelText}>Cancel</Text>
            </Pressable>
          </View>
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
  scanPillText: { fontFamily: Fonts.bold, fontSize: 15, color: '#FFFFFF' },
  pastePillBtn: {
    width: 86,
    height: 50,
    borderRadius: 16,
    backgroundColor: Colors.bgCard,
    borderWidth: 1,
    borderColor: Colors.borderLight,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    ...Shadows.soft,
  },
  pastePillText: { fontFamily: Fonts.semiBold, fontSize: 13, color: Colors.textPrimary },
  nfcPillBtn: {
    width: 92,
    height: 50,
    borderRadius: 16,
    backgroundColor: Colors.emeraldBg,
    borderWidth: 1,
    borderColor: 'rgba(0, 184, 118, 0.35)',
    alignItems: 'center',
    justifyContent: 'center',
    ...Shadows.soft,
  },
  nfcPillText: { fontFamily: Fonts.bold, fontSize: 13, color: Colors.emeraldDark },
  nfcOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.55)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  nfcSheet: {
    width: '100%',
    backgroundColor: Colors.bgCard,
    borderRadius: 24,
    padding: 24,
    alignItems: 'center',
    gap: 12,
  },
  nfcPulseOuter: {
    width: 88,
    height: 88,
    borderRadius: 44,
    backgroundColor: Colors.emeraldBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  nfcPulseInner: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  nfcTitle: { fontFamily: Fonts.bold, fontSize: 18, color: Colors.textPrimary },
  nfcSubtitle: {
    fontFamily: Fonts.regular,
    fontSize: 13,
    color: Colors.textSecondary,
    textAlign: 'center',
    lineHeight: 19,
  },
  nfcErrorText: {
    fontFamily: Fonts.semiBold,
    fontSize: 12,
    color: Colors.red,
    textAlign: 'center',
  },
  nfcCancelBtn: {
    marginTop: 4,
    width: '100%',
    backgroundColor: Colors.bgCardLight,
    borderRadius: 14,
    paddingVertical: 13,
    alignItems: 'center',
  },
  nfcCancelText: { fontFamily: Fonts.bold, fontSize: 14, color: Colors.textPrimary },

  inspectorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: Colors.bgCard,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(0, 184, 118, 0.25)',
    paddingHorizontal: 14,
    paddingVertical: 12,
    ...Shadows.soft,
  },
  inspectorIcon: {
    width: 36,
    height: 36,
    borderRadius: 12,
    backgroundColor: Colors.emeraldBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  inspectorTitle: { fontFamily: Fonts.bold, fontSize: 13, color: Colors.textPrimary },
  inspectorSub: { fontFamily: Fonts.regular, fontSize: 11, color: Colors.textMuted, marginTop: 1 },
  inspectorAction: { fontFamily: Fonts.bold, fontSize: 13, color: Colors.emeraldDark },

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
  recentAvatarText: { fontFamily: Fonts.bold, fontSize: 11, color: Colors.emeraldDark },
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
  clearText: { fontFamily: Fonts.semiBold, fontSize: 13, color: Colors.emeraldDark },

  fieldGroup: { gap: 7 },
  labelRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  fieldLabel: { fontFamily: Fonts.semiBold, fontSize: 12, color: Colors.textSecondary },
  balHint: { fontFamily: Fonts.medium, fontSize: 12, color: Colors.textMuted },
  maxLink: {
    fontFamily: Fonts.bold,
    fontSize: 11,
    color: Colors.emeraldDark,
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
    color: Colors.emeraldDark,
    backgroundColor: Colors.emeraldBg,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 10,
  },
  jupiterBox: {
    backgroundColor: Colors.violetBg,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  jupRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  jupText: { fontFamily: Fonts.semiBold, fontSize: 12, color: Colors.violet },
  settleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 6,
  },
  settleLabel: { fontFamily: Fonts.medium, fontSize: 12, color: Colors.textSecondary },
  settlePills: { flexDirection: 'row', gap: 6 },
  settlePill: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 10,
    backgroundColor: Colors.bgCardLight,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  settlePillActive: {
    backgroundColor: Colors.emeraldBg,
    borderColor: Colors.emerald,
  },
  settlePillText: { fontFamily: Fonts.semiBold, fontSize: 11, color: Colors.textSecondary },
  settlePillTextActive: { color: Colors.emeraldDark },
  splitBox: {
    backgroundColor: Colors.emeraldBg,
    borderWidth: 1,
    borderColor: Colors.emerald,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  splitTitle: { fontFamily: Fonts.bold, fontSize: 12, color: Colors.emeraldDark },
  splitLegText: { fontFamily: Fonts.semiBold, fontSize: 12, color: Colors.textPrimary },
  splitMetaText: { fontFamily: Fonts.regular, fontSize: 11, color: Colors.textSecondary, marginTop: 2 },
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
  payCtaText: { fontFamily: Fonts.bold, fontSize: 16, color: '#FFFFFF' },

  cameraContainer: { flex: 1, backgroundColor: '#000' },
  camera: { flex: 1 },
  cameraOverlay: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center' },
  cameraFrame: { width: 240, height: 240, position: 'relative' },
  camCorner: { position: 'absolute', width: 40, height: 40, borderColor: Colors.solanaGreen },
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
    backgroundColor: 'rgba(17,24,39,0.82)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.25)',
    borderRadius: 24,
    paddingHorizontal: 26,
    paddingVertical: 13,
  },
  closeCamText: { fontFamily: Fonts.bold, fontSize: 15, color: '#FFFFFF' },
});
