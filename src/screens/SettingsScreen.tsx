import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  ScrollView,
  StyleSheet,
  Pressable,
  TextInput,
  ActivityIndicator,
  Alert,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import { Colors, Gradients } from '../theme/colors';
import { Fonts } from '../theme/typography';
import { CoinGeckoAttribution } from '../components/CoinGeckoAttribution';
import { CheckIcon, CloseIcon, CopyIcon } from '../components/Icons';
import { useAppStore } from '../store/useAppStore';
import { isValidSolanaAddress, shortenAddress } from '../services/wallet';
import { pinPortfolioWidget } from '../services/nfc';

interface Props {
  onClose?: () => void;
}

export function SettingsScreen({ onClose }: Props) {
  const insets = useSafeAreaInsets();
  const walletSession = useAppStore((s) => s.walletSession);
  const settings = useAppStore((s) => s.settings);
  const updateSettings = useAppStore((s) => s.updateSettings);
  const connectRealWallet = useAppStore((s) => s.connectRealWallet);
  const isConnecting = useAppStore((s) => s.isConnectingWallet);
  const disconnectWallet = useAppStore((s) => s.disconnectWallet);
  const resetOnboarding = useAppStore((s) => s.resetOnboarding);
  const [merchantNameDraft, setMerchantNameDraft] = useState(settings.merchantName);
  const [merchantWalletDraft, setMerchantWalletDraft] = useState(settings.merchantWalletAddress);
  const [customRpcDraft, setCustomRpcDraft] = useState(settings.customRpcUrl);
  const [webhookDraft, setWebhookDraft] = useState(settings.defaultWebhookUrl);
  const [copiedAddr, setCopiedAddr] = useState(false);

  useEffect(() => {
    setMerchantNameDraft(settings.merchantName);
    setMerchantWalletDraft(settings.merchantWalletAddress);
    setCustomRpcDraft(settings.customRpcUrl);
    setWebhookDraft(settings.defaultWebhookUrl);
  }, [
    settings.merchantName,
    settings.merchantWalletAddress,
    settings.customRpcUrl,
    settings.defaultWebhookUrl,
  ]);

  const handleConnect = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    connectRealWallet();
  };

  const handleCopyAddress = async () => {
    if (!walletSession.publicKeyBase58) return;
    await Clipboard.setStringAsync(walletSession.publicKeyBase58);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setCopiedAddr(true);
    setTimeout(() => setCopiedAddr(false), 1800);
  };

  const merchantAddrTrimmed = merchantWalletDraft.trim();
  const merchantAddrInvalid =
    merchantAddrTrimmed.length > 0 && !isValidSolanaAddress(merchantAddrTrimmed);

  return (
    <View style={[styles.root, { paddingTop: onClose ? insets.top + 8 : 0 }]}>
      <View style={styles.header}>
        <Text style={styles.title}>Settings</Text>
        {onClose ? (
          <Pressable
            onPress={onClose}
            style={({ pressed }) => [styles.closeBtn, pressed && { opacity: 0.7 }]}
            hitSlop={10}
          >
            <CloseIcon size={18} color={Colors.textPrimary} />
          </Pressable>
        ) : null}
      </View>

      <ScrollView
        style={styles.root}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {/* Wallet Connection */}
        <View style={styles.card}>
          <Text style={styles.heading}>Wallet</Text>
          {walletSession.connected ? (
            <>
              <Pressable
                onPress={handleCopyAddress}
                style={({ pressed }) => [styles.walletBox, pressed && { opacity: 0.8 }]}
              >
                <View style={styles.walletBoxTop}>
                  <View style={styles.walletDotRow}>
                    <View style={styles.walletDot} />
                    <Text style={styles.walletName}>
                      {walletSession.walletLabel || 'Solana Wallet'}
                    </Text>
                    {walletSession.skrDomain ? (
                      <View style={styles.seekerPill}>
                        <Text style={styles.seekerPillText}>{walletSession.skrDomain}</Text>
                      </View>
                    ) : walletSession.hasSeekerGenesisToken ? (
                      <View style={styles.seekerPill}>
                        <Text style={styles.seekerPillText}>Seeker</Text>
                      </View>
                    ) : null}
                  </View>
                  {copiedAddr ? (
                    <CheckIcon size={15} color={Colors.emerald} />
                  ) : (
                    <CopyIcon size={15} color={Colors.emerald} />
                  )}
                </View>
                <Text style={styles.walletAddr}>
                  {shortenAddress(walletSession.publicKeyBase58, 8)}
                </Text>
              </Pressable>

              <View style={styles.row}>
                <Pressable
                  style={({ pressed }) => [{ flex: 1 }, pressed && !isConnecting && { opacity: 0.85 }]}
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
                      <ActivityIndicator color={Colors.textOnAccent} size="small" />
                    ) : (
                      <Text style={styles.gradientBtnText}>Reconnect</Text>
                    )}
                  </LinearGradient>
                </Pressable>
                <Pressable
                  style={({ pressed }) => [styles.outlineBtn, pressed && { opacity: 0.7 }]}
                  onPress={() => {
                    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                    disconnectWallet();
                  }}
                >
                  <Text style={styles.outlineBtnText}>Disconnect</Text>
                </Pressable>
              </View>
            </>
          ) : (
            <Pressable
              onPress={handleConnect}
              disabled={isConnecting}
              style={({ pressed }) => [pressed && !isConnecting && { opacity: 0.88 }]}
            >
              <LinearGradient
                colors={[...Gradients.accent]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
                style={styles.connectBtn}
              >
                {isConnecting ? (
                  <ActivityIndicator color={Colors.textOnAccent} />
                ) : (
                  <Text style={styles.gradientBtnText}>Connect Wallet</Text>
                )}
              </LinearGradient>
            </Pressable>
          )}
        </View>

        {/* Merchant POS Profile */}
        <View style={styles.card}>
          <Text style={styles.heading}>Merchant POS</Text>

          <View style={styles.inputGroup}>
            <Text style={styles.label}>Display / Business Name</Text>
            <TextInput
              style={styles.input}
              value={merchantNameDraft === 'My Store' ? '' : merchantNameDraft}
              onChangeText={(v) => {
                setMerchantNameDraft(v);
                updateSettings((s) => ({ ...s, merchantName: v }));
              }}
              placeholder="Your name or business"
              placeholderTextColor={Colors.textMuted}
            />
          </View>

          <View style={styles.inputGroup}>
            <View style={styles.labelRow}>
              <Text style={styles.label}>Settlement Wallet Address</Text>
              {walletSession.connected ? (
                <Pressable
                  onPress={() => {
                    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                    setMerchantWalletDraft(walletSession.publicKeyBase58);
                    updateSettings((s) => ({
                      ...s,
                      merchantWalletAddress: walletSession.publicKeyBase58,
                    }));
                  }}
                  style={({ pressed }) => [pressed && { opacity: 0.6 }]}
                >
                  <Text style={styles.inlineLink}>Use Connected</Text>
                </Pressable>
              ) : null}
            </View>
            <TextInput
              style={[
                styles.input,
                styles.monoInput,
                merchantAddrInvalid && styles.inputError,
              ]}
              value={merchantWalletDraft}
              onChangeText={(v) => {
                setMerchantWalletDraft(v);
                updateSettings((s) => ({ ...s, merchantWalletAddress: v.trim() }));
              }}
              placeholder="Defaults to connected wallet if empty"
              placeholderTextColor={Colors.textMuted}
              autoCapitalize="none"
              autoCorrect={false}
            />
            {merchantAddrInvalid ? (
              <Text style={styles.errorHint}>Enter a valid Solana base58 wallet address</Text>
            ) : null}
          </View>
        </View>

        {/* Solana Network */}
        <View style={styles.card}>
          <Text style={styles.heading}>Solana Network</Text>
          <View style={styles.row}>
            {(['mainnet-beta', 'devnet'] as const).map((c) => {
              const on = settings.cluster === c;
              return (
                <Pressable
                  key={c}
                  onPress={() => {
                    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                    updateSettings((s) => ({ ...s, cluster: c }));
                  }}
                  style={({ pressed }) => [
                    styles.clusterChip,
                    on && (c === 'devnet' ? styles.clusterDevnetOn : styles.clusterMainnetOn),
                    pressed && { opacity: 0.8 },
                  ]}
                >
                  <Text style={[styles.clusterText, on && styles.clusterTextOn]}>
                    {c === 'devnet' ? 'Devnet' : 'Mainnet'}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <View style={styles.inputGroup}>
            <Text style={styles.label}>Custom RPC URL (optional)</Text>
            <TextInput
              style={[styles.input, styles.monoInput]}
              value={customRpcDraft}
              onChangeText={(v) => {
                setCustomRpcDraft(v);
                updateSettings((s) => ({ ...s, customRpcUrl: v.trim() }));
              }}
              placeholder="https://mainnet.helius-rpc.com/?api-key=..."
              placeholderTextColor={Colors.textMuted}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="url"
            />
            <Text style={styles.helperText}>
              Leave blank to use default public Solana RPC endpoints.
            </Text>
          </View>
        </View>

        {/* Webhook */}
        <View style={styles.card}>
          <Text style={styles.heading}>Integrations</Text>

          <View style={styles.inputGroup}>
            <Text style={styles.label}>Webhook URL (optional)</Text>
            <TextInput
              style={styles.input}
              value={webhookDraft}
              onChangeText={(v) => {
                setWebhookDraft(v);
                updateSettings((s) => ({ ...s, defaultWebhookUrl: v.trim() }));
              }}
              placeholder="https://your-server.com/webhook"
              placeholderTextColor={Colors.textMuted}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="url"
            />
          </View>
        </View>

        {/* Android Home Screen Widget */}
        <View style={styles.card}>
          <Text style={styles.heading}>Android Home Screen Widget</Text>
          <Text style={styles.helperText}>
            Pin your live CoinGecko portfolio value, 24h PnL, and top 3 tokens directly onto your
            phone's home screen.
          </Text>
          <Pressable
            onPress={async () => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
              const ok = await pinPortfolioWidget();
              if (!ok) {
                Alert.alert(
                  'Add Manually',
                  'Long-press your Android home screen → Widgets → AnyPay → drag "AnyPay Portfolio" onto your wallpaper.'
                );
              }
            }}
            style={({ pressed }) => [pressed && { opacity: 0.85 }]}
          >
            <LinearGradient
              colors={[...Gradients.accent]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 0 }}
              style={styles.gradientBtn}
            >
              <Text style={styles.gradientBtnText}>Add Widget to Home Screen</Text>
            </LinearGradient>
          </Pressable>
        </View>

        {/* Data Sources */}
        <View style={styles.card}>
          <Text style={styles.heading}>Data Sources</Text>
          <View style={{ gap: 10 }}>
            <CoinGeckoAttribution variant="banner" />
            <CoinGeckoAttribution variant="badge" isOnChainData />
          </View>
        </View>

        {/* Welcome Tour */}
        <View style={styles.card}>
          <Text style={styles.heading}>Welcome Tour</Text>
          <Pressable
            onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
              onClose?.();
              resetOnboarding();
            }}
            style={({ pressed }) => [styles.outlineBtn, { flex: 0 }, pressed && { opacity: 0.75 }]}
          >
            <Text style={styles.outlineBtnText}>Replay Onboarding</Text>
          </Pressable>
        </View>

        <View style={{ height: 36 }} />
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: Colors.bg },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 18,
    paddingBottom: 12,
  },
  title: { fontFamily: Fonts.bold, fontSize: 24, color: Colors.textPrimary },
  closeBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: Colors.bgCardLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  content: { paddingHorizontal: 16, gap: 14 },

  card: {
    backgroundColor: Colors.bgCard,
    borderRadius: 22,
    padding: 18,
    gap: 14,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  heading: { fontFamily: Fonts.bold, fontSize: 16, color: Colors.textPrimary },

  walletBox: {
    backgroundColor: Colors.emeraldBg,
    borderRadius: 14,
    padding: 14,
    gap: 6,
  },
  walletBoxTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  walletDotRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  walletDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: Colors.emeraldDark },
  walletName: { fontFamily: Fonts.semiBold, fontSize: 15, color: Colors.emeraldDark },
  seekerPill: {
    backgroundColor: Colors.emerald,
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  seekerPillText: { fontFamily: Fonts.bold, fontSize: 10, color: Colors.textOnAccent },
  walletAddr: { fontFamily: Fonts.mono, fontSize: 12, color: Colors.textPrimary },

  row: { flexDirection: 'row', gap: 10 },
  gradientBtn: { height: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  gradientBtnText: { fontFamily: Fonts.bold, fontSize: 15, color: Colors.textOnAccent },
  outlineBtn: {
    flex: 1,
    height: 44,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: Colors.borderLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  outlineBtnText: { fontFamily: Fonts.semiBold, fontSize: 14, color: Colors.textPrimary },
  connectBtn: { height: 50, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },

  inputGroup: { gap: 6 },
  labelRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  label: { fontFamily: Fonts.medium, fontSize: 13, color: Colors.textSecondary },
  inlineLink: { fontFamily: Fonts.semiBold, fontSize: 12, color: Colors.emerald },
  input: {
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
  inputError: { borderColor: Colors.red },
  errorHint: { fontFamily: Fonts.medium, fontSize: 12, color: Colors.red },
  helperText: { fontFamily: Fonts.regular, fontSize: 12, color: Colors.textMuted },

  clusterChip: {
    flex: 1,
    height: 44,
    borderRadius: 14,
    backgroundColor: Colors.bgCardLight,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: Colors.border,
  },
  clusterMainnetOn: { backgroundColor: Colors.emerald, borderColor: Colors.emerald },
  clusterDevnetOn: { backgroundColor: Colors.amber, borderColor: Colors.amber },
  clusterText: { fontFamily: Fonts.semiBold, fontSize: 14, color: Colors.textSecondary },
  clusterTextOn: { color: Colors.textOnAccent, fontFamily: Fonts.bold },
});
