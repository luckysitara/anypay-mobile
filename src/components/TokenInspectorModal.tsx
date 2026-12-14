import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  Modal,
  StyleSheet,
  Pressable,
  TextInput,
  ScrollView,
  ActivityIndicator,
  Dimensions,
  Alert,
  Linking,
} from 'react-native';
import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import { Colors, Shadows } from '../theme/colors';
import { Fonts } from '../theme/typography';
import { TokenBadge } from './TokenBadge';
import { CoinGeckoAttribution } from './CoinGeckoAttribution';
import { CloseIcon, CopyIcon, ScanIcon } from './Icons';
import {
  fetchTokenAnalytics,
  fetchOhlcv,
  fetchTrendingSolanaPools,
  fetchSwapQuote,
  type TokenAnalytics,
  type TrendingSolanaPool,
  type JupiterQuoteResponse,
} from '../services/api';
import {
  isValidSolanaAddress,
  shortenAddress,
  signAndSendSwapPayment,
} from '../services/wallet';
import { NATIVE_SOL_MINT } from '../services/solana';
import { USDC_MINT_BY_CLUSTER, formatTokenQty, getExplorerTxUrl } from '../types';
import { useAppStore } from '../store/useAppStore';

const SCREEN_WIDTH = Dimensions.get('window').width;
const CHART_WIDTH = SCREEN_WIDTH - 64;
const CHART_HEIGHT = 86;

const QUICK_TOKENS = [
  { symbol: 'SKR', label: 'Seeker (SKR)', mint: 'SKRbvo6Gf7GondiT3BbTfuRDPqLWei4j2Qy2NPGZhW3' },
  { symbol: 'BP', label: 'Backpack (BP)', mint: 'BPxxfRCXkUVhig4HS1Lh7kZqV6SPJhzfEk4x6fVBjPCy' },
  { symbol: 'BONK', label: 'BONK', mint: 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263' },
  { symbol: 'JUP', label: 'JUP', mint: 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN' },
];

function fmtCompact(n: number): string {
  if (n >= 1e9) return `$${(n / 1e9).toFixed(2)}B`;
  if (n >= 1e6) return `$${(n / 1e6).toFixed(2)}M`;
  if (n >= 1e3) return `$${(n / 1e3).toFixed(1)}K`;
  if (n > 0) return `$${n.toFixed(0)}`;
  return '—';
}

function fmtPrice(p: number): string {
  if (!p || p <= 0) return '$0.00';
  if (p < 0.0001) return `$${p.toFixed(8)}`;
  if (p < 0.01) return `$${p.toFixed(6)}`;
  if (p < 1) return `$${p.toFixed(4)}`;
  return `$${p.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function computeVerdict(analytics: TokenAnalytics): {
  level: 'safe' | 'caution' | 'risk';
  title: string;
  summary: string;
} {
  const oc = analytics.onchain;
  const jup = analytics.jupiter;
  const risks: string[] = [];

  if (oc?.isHoneypot === 'yes') risks.push('Flagged as potential honeypot');
  const freezeActive =
    oc && oc.freezeAuthority !== 'unknown'
      ? oc.freezeAuthority === 'yes'
      : Boolean(jup?.freezeAuthority);
  if (freezeActive) risks.push('Freeze authority is still active');

  const liq = oc?.totalReserveUsd || jup?.liquidity || 0;
  if (liq > 0 && liq < 25_000) risks.push(`Thin DEX liquidity (${fmtCompact(liq)})`);

  const top10 = oc?.top10HoldersPct ?? jup?.audit?.topHoldersPercentage ?? null;
  if (top10 != null && top10 > 65) risks.push(`Top 10 holders control ${top10.toFixed(0)}%`);

  const mintActive =
    oc && oc.mintAuthority !== 'unknown'
      ? oc.mintAuthority === 'yes'
      : Boolean(jup?.mintAuthority);
  if (mintActive) risks.push('Mint authority is active');

  const gtScore = oc?.gtScore;

  if (oc?.isHoneypot === 'yes' || (liq > 0 && liq < 10_000) || (gtScore != null && gtScore < 35)) {
    return {
      level: 'risk',
      title: 'High Risk Token',
      summary: risks.join(' · ') || 'Low CoinGecko Onchain security score or minimal DEX liquidity.',
    };
  }

  if (risks.length > 0 || (gtScore != null && gtScore < 60)) {
    return {
      level: 'caution',
      title: 'Review Before Buying',
      summary: risks.join(' · ') || 'Moderate CoinGecko Onchain trust score. Double-check pool depth.',
    };
  }

  return {
    level: 'safe',
    title: 'Healthy Onchain Profile',
    summary: `Deep DEX liquidity (${fmtCompact(liq)}), revoked freeze/mint risks, and active organic trading.`,
  };
}

interface Props {
  visible: boolean;
  initialMint?: string;
  overrideUrl?: string;
  onClose: () => void;
  onRequestScan: () => void;
}

export function TokenInspectorModal({
  visible,
  initialMint,
  overrideUrl,
  onClose,
  onRequestScan,
}: Props) {
  const walletSession = useAppStore((st) => st.walletSession);
  const settings = useAppStore((st) => st.settings);
  const isConnecting = useAppStore((st) => st.isConnectingWallet);
  const connectRealWallet = useAppStore((st) => st.connectRealWallet);
  const refreshAll = useAppStore((st) => st.refreshAll);

  const [mintInput, setMintInput] = useState(initialMint || '');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [analytics, setAnalytics] = useState<TokenAnalytics | null>(null);
  const [candles, setCandles] = useState<number[][]>([]);
  const [trendingPools, setTrendingPools] = useState<TrendingSolanaPool[]>([]);

  // 1-Tap Buy via Wallet state
  const [buyPayAsset, setBuyPayAsset] = useState<'SOL' | 'USDC'>('USDC');
  const [buyAmountInput, setBuyAmountInput] = useState('5');
  const [buyQuote, setBuyQuote] = useState<JupiterQuoteResponse | null>(null);
  const [quotingBuy, setQuotingBuy] = useState(false);
  const [buyQuoteErr, setBuyQuoteErr] = useState<string | null>(null);
  const [buying, setBuying] = useState(false);
  const [buyTxSig, setBuyTxSig] = useState<string | null>(null);

  useEffect(() => {
    if (!visible) return;
    let active = true;
    fetchTrendingSolanaPools(overrideUrl).then((pools) => {
      if (active) setTrendingPools(pools);
    });
    return () => { active = false; };
  }, [visible, overrideUrl]);

  const runInspect = useCallback(
    async (mintRaw: string) => {
      const mint = mintRaw.trim();
      if (!isValidSolanaAddress(mint)) {
        setError('Enter or scan a valid Solana token mint address.');
        return;
      }
      setMintInput(mint);
      setLoading(true);
      setError(null);
      setCandles([]);

      try {
        const res = await fetchTokenAnalytics(mint, overrideUrl);
        if (!res || (!res.onchain && !res.coingecko && !res.jupiter)) {
          setAnalytics(null);
          setError('Token not found on CoinGecko Onchain Solana pools yet.');
        } else {
          setAnalytics(res);
          const poolAddr = res.onchain?.topPool?.address;
          const cgId = res.coingecko?.id || res.onchain?.coingeckoCoinId || '';
          if (poolAddr || cgId) {
            fetchOhlcv(cgId, 7, overrideUrl, poolAddr)
              .then((c) => setCandles(c))
              .catch(() => {});
          }
        }
      } catch (e: any) {
        setError(e?.message || 'Failed to inspect token.');
      } finally {
        setLoading(false);
      }
    },
    [overrideUrl]
  );

  useEffect(() => {
    if (visible && initialMint && isValidSolanaAddress(initialMint)) {
      runInspect(initialMint);
    }
  }, [visible, initialMint, runInspect]);

  // Live Jupiter ExactIn quote whenever inspected token or buy amount changes
  useEffect(() => {
    const targetMint = analytics?.mint;
    const amt = parseFloat(buyAmountInput);
    const inputMint =
      buyPayAsset === 'SOL' ? NATIVE_SOL_MINT : USDC_MINT_BY_CLUSTER['mainnet-beta'];
    const inputDecimals = buyPayAsset === 'SOL' ? 9 : 6;

    setBuyTxSig(null);
    if (!targetMint || !Number.isFinite(amt) || amt <= 0 || targetMint === inputMint) {
      setBuyQuote(null);
      setBuyQuoteErr(null);
      return;
    }

    let cancelled = false;
    setQuotingBuy(true);
    setBuyQuoteErr(null);
    const baseUnits = Math.floor(amt * 10 ** inputDecimals).toString();
    const timer = setTimeout(() => {
      fetchSwapQuote(
        {
          inputMint,
          outputMint: targetMint,
          amountBaseUnits: baseUnits,
          swapMode: 'ExactIn',
          slippageBps: 100,
        },
        overrideUrl
      )
        .then((q) => {
          if (!cancelled) setBuyQuote(q);
        })
        .catch((e: any) => {
          if (!cancelled) {
            setBuyQuote(null);
            setBuyQuoteErr(e?.message || 'No swap route available');
          }
        })
        .finally(() => {
          if (!cancelled) setQuotingBuy(false);
        });
    }, 350);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [analytics?.mint, buyPayAsset, buyAmountInput, overrideUrl]);

  const handleBuyToken = async () => {
    if (!analytics?.mint || !buyQuote || !walletSession.publicKeyBase58) return;
    if (settings.cluster !== 'mainnet-beta') {
      Alert.alert('Mainnet Required', 'Switch cluster to Mainnet in Settings to execute Jupiter swaps.');
      return;
    }

    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    setBuying(true);
    try {
      const res = await signAndSendSwapPayment({
        cluster: settings.cluster,
        recipientBase58: walletSession.publicKeyBase58,
        outputMint: analytics.mint,
        quoteResponse: buyQuote,
        authToken: walletSession.authToken,
        backendBaseUrl: overrideUrl,
      });

      if (res.success && res.signature) {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        setBuyTxSig(res.signature);
        refreshAll();
      } else {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
        Alert.alert('Swap Failed', res.error || 'Transaction was not completed.');
      }
    } catch (e: any) {
      Alert.alert('Swap Error', e?.message || 'Unexpected error executing swap.');
    } finally {
      setBuying(false);
    }
  };

  const handlePaste = async () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    const clip = (await Clipboard.getStringAsync()).trim();
    if (clip) {
      setMintInput(clip);
      if (isValidSolanaAddress(clip)) {
        runInspect(clip);
      }
    }
  };

  const oc = analytics?.onchain;
  const cg = analytics?.coingecko;
  const jup = analytics?.jupiter;

  const symbol = oc?.symbol || cg?.symbol?.toUpperCase() || 'TOKEN';
  const name = oc?.name || cg?.name || shortenAddress(analytics?.mint || '');
  const logo = oc?.imageUrl || cg?.image || '';
  const priceUsd = oc?.priceUsd || cg?.currentPrice || 0;
  const change24h = oc?.topPool?.priceChange24h ?? cg?.priceChange24h ?? 0;
  const liquidity = oc?.totalReserveUsd || jup?.liquidity || 0;
  const mcap = oc?.marketCapUsd || cg?.marketCap || 0;
  const vol24h = oc?.volume24hUsd || cg?.totalVolume || 0;
  const holders = oc?.holdersCount ?? jup?.holderCount ?? null;
  const top10 = oc?.top10HoldersPct ?? jup?.audit?.topHoldersPercentage ?? null;
  const buys24h = oc?.topPool?.buys24h ?? jup?.stats24h?.buys ?? 0;
  const sells24h = oc?.topPool?.sells24h ?? jup?.stats24h?.sells ?? 0;
  const totalTx = buys24h + sells24h;
  const buyPct = totalTx > 0 ? Math.round((buys24h / totalTx) * 100) : 50;

  const verdict = analytics ? computeVerdict(analytics) : null;

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <View style={s.root}>
        {/* Header */}
        <View style={s.header}>
          <View>
            <Text style={s.title}>Scan Before You Buy</Text>
            <Text style={s.subtitle}>CoinGecko Onchain Security & DEX Check</Text>
          </View>
          <Pressable onPress={onClose} style={s.closeBtn}>
            <CloseIcon size={18} color={Colors.textPrimary} />
          </Pressable>
        </View>

        <ScrollView
          style={s.scroll}
          contentContainerStyle={s.scrollContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {/* Mint Input Bar */}
          <View style={s.searchBox}>
            <TextInput
              style={s.input}
              value={mintInput}
              onChangeText={setMintInput}
              placeholder="Paste any Solana token mint..."
              placeholderTextColor={Colors.textMuted}
              autoCapitalize="none"
              autoCorrect={false}
              returnKeyType="search"
              onSubmitEditing={() => runInspect(mintInput)}
            />
            <Pressable onPress={handlePaste} style={s.iconBtn}>
              <CopyIcon size={16} color={Colors.emeraldDark} />
            </Pressable>
            <Pressable
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                onRequestScan();
              }}
              style={s.iconBtn}
            >
              <ScanIcon size={16} color={Colors.emeraldDark} />
            </Pressable>
          </View>

          <Pressable
            onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
              runInspect(mintInput);
            }}
            style={({ pressed }) => [s.inspectBtn, pressed && { opacity: 0.85 }]}
          >
            <Text style={s.inspectBtnText}>Check Token Safety & Liquidity</Text>
          </Pressable>

          {/* Quick-try chips */}
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.chipsRow}>
            {QUICK_TOKENS.map((qt) => (
              <Pressable
                key={qt.mint}
                onPress={() => {
                  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                  runInspect(qt.mint);
                }}
                style={({ pressed }) => [
                  s.chip,
                  mintInput === qt.mint && s.chipActive,
                  pressed && { opacity: 0.75 },
                ]}
              >
                <Text style={[s.chipText, mintInput === qt.mint && s.chipTextActive]}>
                  {qt.label}
                </Text>
              </Pressable>
            ))}
          </ScrollView>

          {loading ? (
            <View style={s.centerCard}>
              <ActivityIndicator size="large" color={Colors.emerald} />
              <Text style={s.loadingText}>Querying CoinGecko Onchain Solana pools...</Text>
            </View>
          ) : error ? (
            <View style={s.errorCard}>
              <Text style={s.errorText}>{error}</Text>
            </View>
          ) : analytics && verdict ? (
            <View style={s.resultWrap}>
              {/* Token Identity + Live Price */}
              <View style={s.tokenHeaderCard}>
                <TokenBadge symbol={symbol} logoUri={logo} size={46} />
                <View style={{ flex: 1 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <Text style={s.tokenName} numberOfLines={1}>{name}</Text>
                    {oc?.gtVerified ? (
                      <View style={s.verifiedBadge}>
                        <Text style={s.verifiedBadgeText}>GT Verified</Text>
                      </View>
                    ) : null}
                  </View>
                  <Text style={s.tokenSub}>
                    {symbol} · {shortenAddress(analytics.mint)}
                  </Text>
                </View>
                <View style={{ alignItems: 'flex-end' }}>
                  <Text style={s.priceText}>{fmtPrice(priceUsd)}</Text>
                  <Text style={[s.changeText, { color: change24h >= 0 ? Colors.green : Colors.red }]}>
                    {change24h >= 0 ? '▲' : '▼'} {Math.abs(change24h).toFixed(2)}%
                  </Text>
                </View>
              </View>

              {/* Plain-Language Safety Verdict */}
              <View
                style={[
                  s.verdictCard,
                  verdict.level === 'safe'
                    ? s.verdictSafe
                    : verdict.level === 'caution'
                    ? s.verdictCaution
                    : s.verdictRisk,
                ]}
              >
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <Text
                    style={[
                      s.verdictTitle,
                      {
                        color:
                          verdict.level === 'safe'
                            ? Colors.emeraldDark
                            : verdict.level === 'caution'
                            ? '#B45309'
                            : Colors.red,
                      },
                    ]}
                  >
                    {verdict.title}
                  </Text>
                  {oc?.gtScore != null ? (
                    <Text style={s.gtScorePill}>GT Score {Math.round(oc.gtScore)}/100</Text>
                  ) : null}
                </View>
                <Text style={s.verdictBody}>{verdict.summary}</Text>
              </View>

              {/* 1-Tap Buy via Wallet (Jupiter Swap v1 + MWA) */}
              <View style={s.buyCard}>
                <View style={s.cardRowHead}>
                  <Text style={s.cardHead}>Buy {symbol} via Wallet</Text>
                  <View style={s.assetToggle}>
                    {(['USDC', 'SOL'] as const).map((asset) => (
                      <Pressable
                        key={asset}
                        onPress={() => {
                          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                          setBuyPayAsset(asset);
                          setBuyAmountInput(asset === 'SOL' ? '0.05' : '5');
                        }}
                        style={[
                          s.assetToggleBtn,
                          buyPayAsset === asset && s.assetToggleBtnActive,
                        ]}
                      >
                        <Text
                          style={[
                            s.assetToggleText,
                            buyPayAsset === asset && s.assetToggleTextActive,
                          ]}
                        >
                          {asset}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                </View>

                <View style={s.buyAmountRow}>
                  <TextInput
                    style={s.buyInput}
                    value={buyAmountInput}
                    onChangeText={setBuyAmountInput}
                    keyboardType="decimal-pad"
                    placeholder="0.00"
                    placeholderTextColor={Colors.textMuted}
                  />
                  <Text style={s.buyUnit}>{buyPayAsset}</Text>
                </View>

                <View style={s.buyQuickRow}>
                  {(buyPayAsset === 'SOL' ? ['0.05', '0.1', '0.25'] : ['5', '10', '25']).map(
                    (preset) => (
                      <Pressable
                        key={preset}
                        onPress={() => {
                          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                          setBuyAmountInput(preset);
                        }}
                        style={[
                          s.buyPresetChip,
                          buyAmountInput === preset && s.buyPresetChipActive,
                        ]}
                      >
                        <Text
                          style={[
                            s.buyPresetText,
                            buyAmountInput === preset && s.buyPresetTextActive,
                          ]}
                        >
                          {buyPayAsset === 'USDC' ? `$${preset}` : `${preset} SOL`}
                        </Text>
                      </Pressable>
                    )
                  )}
                </View>

                {quotingBuy ? (
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <ActivityIndicator size="small" color={Colors.emerald} />
                    <Text style={s.buyQuoteText}>Fetching live Jupiter route...</Text>
                  </View>
                ) : buyQuote ? (
                  <Text style={s.buyQuoteText}>
                    Est. receive:{' '}
                    <Text style={{ fontFamily: Fonts.bold, color: Colors.emeraldDark }}>
                      {formatTokenQty(
                        Number(buyQuote.outAmount) / 10 ** (oc?.decimals || 6)
                      )}{' '}
                      {symbol}
                    </Text>
                    {buyQuote.priceImpactPct
                      ? ` · Impact ${(parseFloat(buyQuote.priceImpactPct) * 100).toFixed(2)}%`
                      : ''}
                  </Text>
                ) : buyQuoteErr ? (
                  <Text style={[s.buyQuoteText, { color: Colors.red }]}>{buyQuoteErr}</Text>
                ) : null}

                {buyTxSig ? (
                  <Pressable
                    onPress={() =>
                      Linking.openURL(getExplorerTxUrl(buyTxSig, settings.cluster)).catch(() => {})
                    }
                    style={s.buySuccessBox}
                  >
                    <Text style={s.buySuccessText}>
                      Swap confirmed! Tap to view on Solana Explorer ›
                    </Text>
                  </Pressable>
                ) : null}

                {!walletSession.connected ? (
                  <Pressable
                    onPress={() => {
                      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
                      connectRealWallet();
                    }}
                    disabled={isConnecting}
                    style={({ pressed }) => [s.inspectBtn, pressed && { opacity: 0.85 }]}
                  >
                    {isConnecting ? (
                      <ActivityIndicator size="small" color="#FFFFFF" />
                    ) : (
                      <Text style={s.inspectBtnText}>Connect Wallet to Buy {symbol}</Text>
                    )}
                  </Pressable>
                ) : (
                  <Pressable
                    onPress={handleBuyToken}
                    disabled={!buyQuote || buying || quotingBuy}
                    style={({ pressed }) => [
                      s.inspectBtn,
                      (!buyQuote || buying) && { opacity: 0.5 },
                      pressed && buyQuote && { opacity: 0.85 },
                    ]}
                  >
                    {buying ? (
                      <ActivityIndicator size="small" color="#FFFFFF" />
                    ) : (
                      <Text style={s.inspectBtnText}>
                        Buy {symbol} with {buyAmountInput || '0'} {buyPayAsset} (MWA)
                      </Text>
                    )}
                  </Pressable>
                )}
              </View>

              {/* 7d Onchain OHLCV Chart */}
              {candles.length >= 2 ? (
                <View style={s.card}>
                  <View style={s.cardRowHead}>
                    <Text style={s.cardHead}>7-Day DEX Price Action</Text>
                    <CoinGeckoAttribution variant="badge" isOnChainData />
                  </View>
                  {(() => {
                    const closes = candles.map((c) => c[4]);
                    const min = Math.min(...closes);
                    const max = Math.max(...closes);
                    const range = max - min || 1;
                    const up = closes[closes.length - 1] >= closes[0];
                    const bw = Math.max(1, (CHART_WIDTH - 4) / closes.length - 1);
                    return (
                      <View>
                        <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 1, height: CHART_HEIGHT }}>
                          {closes.map((v, i) => (
                            <View
                              key={i}
                              style={{
                                width: bw,
                                height: ((v - min) / range) * (CHART_HEIGHT - 8) + 4,
                                backgroundColor: up ? Colors.emerald : Colors.red,
                                borderRadius: 1,
                                opacity: 0.65 + (i / closes.length) * 0.35,
                              }}
                            />
                          ))}
                        </View>
                        <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 4 }}>
                          <Text style={s.chartLabel}>{fmtPrice(min)}</Text>
                          <Text style={s.chartLabel}>{oc?.topPool?.name || '7d'}</Text>
                          <Text style={s.chartLabel}>{fmtPrice(max)}</Text>
                        </View>
                      </View>
                    );
                  })()}
                </View>
              ) : null}

              {/* Key Onchain Metrics */}
              <View style={s.metricsGrid}>
                <View style={s.metricBox}>
                  <Text style={s.mLabel}>DEX Liquidity</Text>
                  <Text style={s.mVal}>{fmtCompact(liquidity)}</Text>
                </View>
                <View style={s.metricBox}>
                  <Text style={s.mLabel}>Market Cap</Text>
                  <Text style={s.mVal}>{fmtCompact(mcap)}</Text>
                </View>
                <View style={s.metricBox}>
                  <Text style={s.mLabel}>24h DEX Volume</Text>
                  <Text style={s.mVal}>{fmtCompact(vol24h)}</Text>
                </View>
                <View style={s.metricBox}>
                  <Text style={s.mLabel}>Holders</Text>
                  <Text style={s.mVal}>{holders != null ? holders.toLocaleString() : '—'}</Text>
                </View>
                <View style={s.metricBox}>
                  <Text style={s.mLabel}>Top 10 Holders</Text>
                  <Text style={[s.mVal, top10 != null && top10 > 60 ? { color: Colors.red } : undefined]}>
                    {top10 != null ? `${top10.toFixed(1)}%` : '—'}
                  </Text>
                </View>
                <View style={s.metricBox}>
                  <Text style={s.mLabel}>Pool Created</Text>
                  <Text style={s.mVal}>
                    {oc?.topPool?.poolCreatedAt
                      ? new Date(oc.topPool.poolCreatedAt).toLocaleDateString('en-US', {
                          month: 'short',
                          day: 'numeric',
                          year: '2-digit',
                        })
                      : '—'}
                  </Text>
                </View>
                <View style={s.metricBox}>
                  <Text style={s.mLabel}>Mint Authority</Text>
                  <Text
                    style={[
                      s.mVal,
                      {
                        color:
                          oc?.mintAuthority === 'yes'
                            ? '#D97706'
                            : oc?.mintAuthority === 'no'
                            ? Colors.green
                            : Colors.textMuted,
                      },
                    ]}
                  >
                    {oc?.mintAuthority === 'yes'
                      ? 'Active'
                      : oc?.mintAuthority === 'no'
                      ? 'Revoked'
                      : 'Unknown'}
                  </Text>
                </View>
                <View style={s.metricBox}>
                  <Text style={s.mLabel}>Freeze Authority</Text>
                  <Text
                    style={[
                      s.mVal,
                      {
                        color:
                          oc?.freezeAuthority === 'yes'
                            ? Colors.red
                            : oc?.freezeAuthority === 'no'
                            ? Colors.green
                            : Colors.textMuted,
                      },
                    ]}
                  >
                    {oc?.freezeAuthority === 'yes'
                      ? 'Active'
                      : oc?.freezeAuthority === 'no'
                      ? 'Revoked'
                      : 'Unknown'}
                  </Text>
                </View>
              </View>

              {/* 24h Buy vs Sell Pressure Bar */}
              {totalTx > 0 ? (
                <View style={s.card}>
                  <Text style={s.cardHead}>24h DEX Buy vs Sell Pressure</Text>
                  <View style={s.pressureBar}>
                    <View style={[s.pressureBuy, { width: `${buyPct}%` }]} />
                    <View style={[s.pressureSell, { width: `${100 - buyPct}%` }]} />
                  </View>
                  <View style={s.pressureLabels}>
                    <Text style={[s.pressureText, { color: Colors.green }]}>
                      {buys24h.toLocaleString()} Buys ({buyPct}%)
                    </Text>
                    <Text style={[s.pressureText, { color: Colors.red }]}>
                      {sells24h.toLocaleString()} Sells ({100 - buyPct}%)
                    </Text>
                  </View>
                </View>
              ) : null}

              {/* Top Holders Preview */}
              {oc?.topHolders && oc.topHolders.length > 0 ? (
                <View style={s.card}>
                  <Text style={s.cardHead}>Top Onchain Holders</Text>
                  {oc.topHolders.map((h) => (
                    <View key={h.address} style={s.holderRow}>
                      <Text style={s.holderRank}>#{h.rank}</Text>
                      <Text style={s.holderAddr} numberOfLines={1}>
                        {h.label || shortenAddress(h.address)}
                      </Text>
                      <Text style={s.holderPct}>{h.percentage.toFixed(2)}%</Text>
                    </View>
                  ))}
                </View>
              ) : null}

              {/* Recent Live DEX Trades */}
              {oc?.recentTrades && oc.recentTrades.length > 0 ? (
                <View style={s.card}>
                  <View style={s.cardRowHead}>
                    <Text style={s.cardHead}>Recent Live DEX Trades</Text>
                    <CoinGeckoAttribution variant="badge" isOnChainData />
                  </View>
                  {oc.recentTrades.map((tr, idx) => {
                    const isBuy = tr.kind === 'buy';
                    return (
                      <View key={`${tr.txHash}-${idx}`} style={s.holderRow}>
                        <View
                          style={[
                            s.tradePill,
                            { backgroundColor: isBuy ? Colors.emeraldBg : '#FEF2F2' },
                          ]}
                        >
                          <Text
                            style={[
                              s.tradePillText,
                              { color: isBuy ? Colors.emeraldDark : Colors.red },
                            ]}
                          >
                            {isBuy ? 'BUY' : 'SELL'}
                          </Text>
                        </View>
                        <Text style={s.holderAddr} numberOfLines={1}>
                          {shortenAddress(tr.trader)}
                        </Text>
                        <Text style={s.holderPct}>
                          {tr.volumeUsd >= 1
                            ? `$${tr.volumeUsd.toLocaleString('en-US', { maximumFractionDigits: 2 })}`
                            : `$${tr.volumeUsd.toFixed(3)}`}
                        </Text>
                      </View>
                    );
                  })}
                </View>
              ) : null}
            </View>
          ) : (
            <View style={{ gap: 12 }}>
              <View style={s.centerCard}>
                <Text style={s.emptyTitle}>Inspect Any of 51M+ Onchain Tokens</Text>
                <Text style={s.emptySub}>
                  Scan a token QR code, paste a Solana mint address, or pick a live trending pool
                  below to check DEX liquidity, pool age, GT security score, mint/freeze authority,
                  live trades, and top holders.
                </Text>
              </View>

              {trendingPools.length > 0 ? (
                <View style={s.card}>
                  <View style={s.cardRowHead}>
                    <Text style={s.cardHead}>Trending Long-Tail Solana Pools</Text>
                    <CoinGeckoAttribution variant="badge" isOnChainData />
                  </View>
                  {trendingPools.slice(0, 6).map((pool) => {
                    const up = pool.change24hPct >= 0;
                    return (
                      <Pressable
                        key={pool.poolAddress || pool.mintAddress}
                        onPress={() => {
                          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                          runInspect(pool.mintAddress);
                        }}
                        style={({ pressed }) => [s.trendingRow, pressed && { opacity: 0.72 }]}
                      >
                        <TokenBadge symbol={pool.symbol} logoUri={pool.imageUrl} size={34} />
                        <View style={{ flex: 1 }}>
                          <Text style={s.trendingSymbol} numberOfLines={1}>
                            {pool.symbol} <Text style={s.trendingPair}>· {pool.pairName}</Text>
                          </Text>
                          <Text style={s.trendingMeta}>
                            Liq {fmtCompact(pool.reserveUsd)} · Vol {fmtCompact(pool.volume24hUsd)}
                          </Text>
                        </View>
                        <View style={{ alignItems: 'flex-end' }}>
                          <Text style={s.trendingPrice}>{fmtPrice(pool.priceUsd)}</Text>
                          <Text style={[s.trendingPct, { color: up ? Colors.green : Colors.red }]}>
                            {up ? '▲' : '▼'} {Math.abs(pool.change24hPct).toFixed(1)}%
                          </Text>
                        </View>
                      </Pressable>
                    );
                  })}
                </View>
              ) : null}
            </View>
          )}

          <CoinGeckoAttribution variant="banner" isOnChainData />
          <View style={{ height: 24 }} />
        </ScrollView>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: Colors.bg },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingTop: 18,
    paddingBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
  },
  title: { fontFamily: Fonts.bold, fontSize: 18, color: Colors.textPrimary },
  subtitle: { fontFamily: Fonts.regular, fontSize: 12, color: Colors.textMuted, marginTop: 2 },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: Colors.bgCardLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scroll: { flex: 1 },
  scrollContent: { padding: 16, gap: 12 },

  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.bgCard,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 14,
    paddingLeft: 14,
    paddingRight: 6,
    height: 48,
    gap: 6,
  },
  input: {
    flex: 1,
    fontFamily: Fonts.mono,
    fontSize: 13,
    color: Colors.textPrimary,
  },
  iconBtn: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: Colors.emeraldBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  inspectBtn: {
    backgroundColor: Colors.emerald,
    borderRadius: 14,
    paddingVertical: 13,
    alignItems: 'center',
  },
  inspectBtnText: { fontFamily: Fonts.bold, fontSize: 14, color: '#FFFFFF' },

  chipsRow: { gap: 8, paddingVertical: 2 },
  chip: {
    backgroundColor: Colors.bgCard,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  chipActive: { backgroundColor: Colors.emeraldBg, borderColor: Colors.emerald },
  chipText: { fontFamily: Fonts.semiBold, fontSize: 12, color: Colors.textSecondary },
  chipTextActive: { color: Colors.emeraldDark },

  centerCard: {
    backgroundColor: Colors.bgCard,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: 24,
    alignItems: 'center',
    gap: 10,
  },
  loadingText: { fontFamily: Fonts.medium, fontSize: 13, color: Colors.textSecondary },
  emptyTitle: { fontFamily: Fonts.bold, fontSize: 15, color: Colors.textPrimary, textAlign: 'center' },
  emptySub: {
    fontFamily: Fonts.regular,
    fontSize: 13,
    color: Colors.textSecondary,
    textAlign: 'center',
    lineHeight: 19,
  },
  errorCard: {
    backgroundColor: '#FEF2F2',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#FECACA',
    padding: 14,
  },
  errorText: { fontFamily: Fonts.medium, fontSize: 13, color: Colors.red },

  resultWrap: { gap: 12 },
  tokenHeaderCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: Colors.bgCard,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: 14,
    ...Shadows.soft,
  },
  tokenName: { fontFamily: Fonts.bold, fontSize: 16, color: Colors.textPrimary, flexShrink: 1 },
  tokenSub: { fontFamily: Fonts.mono, fontSize: 11, color: Colors.textMuted, marginTop: 2 },
  verifiedBadge: {
    backgroundColor: Colors.emeraldBg,
    borderRadius: 999,
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  verifiedBadgeText: { fontFamily: Fonts.bold, fontSize: 10, color: Colors.emeraldDark },
  priceText: { fontFamily: Fonts.bold, fontSize: 16, color: Colors.textPrimary },
  changeText: { fontFamily: Fonts.semiBold, fontSize: 12, marginTop: 2 },

  verdictCard: { borderRadius: 16, padding: 14, gap: 6, borderWidth: 1 },
  verdictSafe: { backgroundColor: '#ECFDF5', borderColor: '#A7F3D0' },
  verdictCaution: { backgroundColor: '#FFFBEB', borderColor: '#FDE68A' },
  verdictRisk: { backgroundColor: '#FEF2F2', borderColor: '#FECACA' },
  verdictTitle: { fontFamily: Fonts.bold, fontSize: 14 },
  verdictBody: { fontFamily: Fonts.regular, fontSize: 13, color: Colors.textSecondary, lineHeight: 18 },
  gtScorePill: {
    fontFamily: Fonts.bold,
    fontSize: 11,
    color: Colors.textPrimary,
    backgroundColor: 'rgba(255,255,255,0.8)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },

  card: {
    backgroundColor: Colors.bgCard,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: 14,
    gap: 10,
  },
  cardRowHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  cardHead: { fontFamily: Fonts.bold, fontSize: 13, color: Colors.textPrimary },
  chartLabel: { fontFamily: Fonts.mono, fontSize: 10, color: Colors.textMuted },

  metricsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  metricBox: {
    backgroundColor: Colors.bgCard,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: Colors.border,
    paddingHorizontal: 12,
    paddingVertical: 10,
    width: (SCREEN_WIDTH - 40) / 2,
    gap: 2,
  },
  mLabel: { fontFamily: Fonts.medium, fontSize: 11, color: Colors.textMuted },
  mVal: { fontFamily: Fonts.bold, fontSize: 14, color: Colors.textPrimary },

  pressureBar: {
    flexDirection: 'row',
    height: 10,
    borderRadius: 999,
    overflow: 'hidden',
    backgroundColor: Colors.bgCardLight,
  },
  pressureBuy: { backgroundColor: Colors.emerald, height: '100%' },
  pressureSell: { backgroundColor: Colors.red, height: '100%' },
  pressureLabels: { flexDirection: 'row', justifyContent: 'space-between' },
  pressureText: { fontFamily: Fonts.semiBold, fontSize: 12 },

  holderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 4,
    borderTopWidth: 1,
    borderTopColor: Colors.border,
  },
  holderRank: { fontFamily: Fonts.mono, fontSize: 12, color: Colors.textMuted, width: 24 },
  holderAddr: { flex: 1, fontFamily: Fonts.mono, fontSize: 12, color: Colors.textPrimary },
  holderPct: { fontFamily: Fonts.bold, fontSize: 12, color: Colors.textPrimary },
  tradePill: { borderRadius: 6, paddingHorizontal: 7, paddingVertical: 2 },
  tradePillText: { fontFamily: Fonts.bold, fontSize: 10 },
  trendingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 8,
    borderTopWidth: 1,
    borderTopColor: Colors.border,
  },
  trendingSymbol: { fontFamily: Fonts.bold, fontSize: 13, color: Colors.textPrimary },
  trendingPair: { fontFamily: Fonts.regular, fontSize: 11, color: Colors.textMuted },
  trendingMeta: { fontFamily: Fonts.regular, fontSize: 11, color: Colors.textMuted, marginTop: 1 },
  trendingPrice: { fontFamily: Fonts.bold, fontSize: 13, color: Colors.textPrimary },
  trendingPct: { fontFamily: Fonts.semiBold, fontSize: 11, marginTop: 1 },

  buyCard: {
    backgroundColor: Colors.bgCard,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(0, 184, 118, 0.28)',
    padding: 14,
    gap: 10,
    ...Shadows.soft,
  },
  assetToggle: {
    flexDirection: 'row',
    backgroundColor: Colors.bgCardLight,
    borderRadius: 10,
    padding: 2,
  },
  assetToggleBtn: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 8 },
  assetToggleBtnActive: { backgroundColor: Colors.emerald },
  assetToggleText: { fontFamily: Fonts.bold, fontSize: 11, color: Colors.textSecondary },
  assetToggleTextActive: { color: '#FFFFFF' },
  buyAmountRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.bgCardLight,
    borderRadius: 12,
    paddingHorizontal: 12,
    height: 44,
  },
  buyInput: {
    flex: 1,
    fontFamily: Fonts.mono,
    fontSize: 16,
    color: Colors.textPrimary,
  },
  buyUnit: { fontFamily: Fonts.bold, fontSize: 13, color: Colors.textMuted },
  buyQuickRow: { flexDirection: 'row', gap: 8 },
  buyPresetChip: {
    flex: 1,
    backgroundColor: Colors.bgCardLight,
    borderRadius: 10,
    paddingVertical: 7,
    alignItems: 'center',
  },
  buyPresetChipActive: { backgroundColor: Colors.emeraldBg },
  buyPresetText: { fontFamily: Fonts.semiBold, fontSize: 12, color: Colors.textSecondary },
  buyPresetTextActive: { color: Colors.emeraldDark },
  buyQuoteText: { fontFamily: Fonts.regular, fontSize: 12, color: Colors.textSecondary },
  buySuccessBox: {
    backgroundColor: '#ECFDF5',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#A7F3D0',
    padding: 10,
  },
  buySuccessText: { fontFamily: Fonts.semiBold, fontSize: 12, color: Colors.emeraldDark },
});
