import React, { useState } from 'react';
import {
  View,
  Text,
  ScrollView,
  StyleSheet,
  Pressable,
  TextInput,
  Switch,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import * as Haptics from 'expo-haptics';
import { Colors, Gradients, Shadows } from '../theme/colors';
import { Fonts } from '../theme/typography';
import { CoinGeckoAttribution } from '../components/CoinGeckoAttribution';
import { useAppStore } from '../store/useAppStore';
import { shortenAddress } from '../services/wallet';
import * as api from '../services/api';

export function SettingsScreen() {
  const walletSession = useAppStore((s) => s.walletSession);
  const settings = useAppStore((s) => s.settings);
  const updateSettings = useAppStore((s) => s.updateSettings);
  const connectRealWallet = useAppStore((s) => s.connectRealWallet);
  const isConnecting = useAppStore((s) => s.isConnectingWallet);
  const disconnectWallet = useAppStore((s) => s.disconnectWallet);
  const backendTestResult = useAppStore((s) => s.backendTestResult);
  const setBackendTestResult = useAppStore((s) => s.setBackendTestResult);

  const [merchantNameDraft, setMerchantNameDraft] = useState(settings.merchantName);
  const [backendUrlDraft, setBackendUrlDraft] = useState(settings.backendBaseUrl);
  const [webhookDraft, setWebhookDraft] = useState(settings.defaultWebhookUrl);

  const handleConnect = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    connectRealWallet();
  };

  const handleTest = async () => {
    if (!backendUrlDraft) { setBackendTestResult('Enter a URL first'); return; }
    setBackendTestResult('Checking...');
    try {
      setBackendTestResult(await api.fetchHealth(backendUrlDraft));
    } catch (e: any) {
      setBackendTestResult(e?.message ?? 'Unreachable');
    }
  };

  const feeProgress = Math.min(settings.dailyFeeUsedSol / settings.dailyFeeCapSol, 1);

  return (
    <ScrollView style={styles.root} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
      <Text style={styles.title}>Settings</Text>

      {/* Wallet */}
      <View style={styles.card}>
        <Text style={styles.heading}>Wallet</Text>
        {walletSession.connected ? (
          <>
            <View style={styles.walletBox}>
              <View style={styles.walletDotRow}>
                <View style={styles.walletDot} />
                <Text style={styles.walletName}>{walletSession.walletLabel || 'Wallet'}</Text>
              </View>
              <Text style={styles.walletAddr}>{shortenAddress(walletSession.publicKeyBase58)}</Text>
            </View>
            <View style={styles.row}>
              <Pressable style={{ flex: 1 }} onPress={handleConnect}>
                <LinearGradient
                  colors={[...Gradients.accent]}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 0 }}
                  style={styles.gradientBtn}
                >
                  <Text style={styles.gradientBtnText}>Re-sign</Text>
                </LinearGradient>
              </Pressable>
              <Pressable
                style={styles.outlineBtn}
                onPress={() => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); disconnectWallet(); }}
              >
                <Text style={styles.outlineBtnText}>Disconnect</Text>
              </Pressable>
            </View>
          </>
        ) : (
          <Pressable onPress={handleConnect}>
            <LinearGradient
              colors={[...Gradients.accent]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 0 }}
              style={styles.connectBtn}
            >
              <Text style={styles.gradientBtnText}>Connect Wallet</Text>
            </LinearGradient>
          </Pressable>
        )}
      </View>

      {/* Backend */}
      <View style={styles.card}>
        <Text style={styles.heading}>Backend</Text>
        <View style={styles.inputGroup}>
          <Text style={styles.label}>Merchant Name</Text>
          <TextInput
            style={styles.input}
            value={merchantNameDraft}
            onChangeText={(v) => { setMerchantNameDraft(v); updateSettings((s) => ({ ...s, merchantName: v })); }}
            placeholder="Your Business"
            placeholderTextColor={Colors.textMuted}
          />
        </View>
        <View style={styles.inputGroup}>
          <Text style={styles.label}>Backend URL</Text>
          <TextInput
            style={styles.input}
            value={backendUrlDraft}
            onChangeText={(v) => { setBackendUrlDraft(v); updateSettings((s) => ({ ...s, backendBaseUrl: v })); }}
            placeholder="https://anypay.example.com"
            placeholderTextColor={Colors.textMuted}
            autoCapitalize="none"
            keyboardType="url"
          />
        </View>
        <Pressable style={styles.outlineBtn} onPress={handleTest}>
          <Text style={styles.outlineBtnText}>{backendTestResult || 'Test Connection'}</Text>
        </Pressable>

        <View style={styles.switchRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.switchTitle}>Demo Mode</Text>
            <Text style={styles.switchSub}>Works without a live backend</Text>
          </View>
          <Switch
            value={settings.demoModeEnabled}
            onValueChange={(v) => updateSettings((s) => ({ ...s, demoModeEnabled: v }))}
            trackColor={{ true: Colors.accent, false: Colors.bgCardLight }}
            thumbColor="#FFFFFF"
          />
        </View>

        <View style={styles.row}>
          {(['devnet', 'mainnet-beta'] as const).map((c) => {
            const on = settings.cluster === c;
            return (
              <Pressable
                key={c}
                onPress={() => updateSettings((s) => ({ ...s, cluster: c }))}
                style={[styles.clusterChip, on && styles.clusterOn]}
              >
                <Text style={[styles.clusterText, on && styles.clusterTextOn]}>
                  {c === 'devnet' ? 'Devnet' : 'Mainnet'}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      {/* Gas */}
      <View style={styles.card}>
        <View style={styles.feeRow}>
          <Text style={styles.heading}>Gas Budget</Text>
          <Text style={styles.feeStat}>{settings.dailyFeeUsedSol.toFixed(3)} / {settings.dailyFeeCapSol.toFixed(1)} SOL</Text>
        </View>
        <View style={styles.track}>
          <LinearGradient
            colors={[...Gradients.accent]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 0 }}
            style={[styles.fill, { width: `${Math.max(feeProgress * 100, 2)}%` }]}
          />
        </View>
        <Text style={styles.feeSub}>Server pays gas so customers pay zero. Resets daily.</Text>
      </View>

      {/* Webhook */}
      <View style={styles.card}>
        <Text style={styles.heading}>Webhook</Text>
        <TextInput
          style={styles.input}
          value={webhookDraft}
          onChangeText={(v) => { setWebhookDraft(v); updateSettings((s) => ({ ...s, defaultWebhookUrl: v })); }}
          placeholder="https://your-server.com/webhook"
          placeholderTextColor={Colors.textMuted}
          autoCapitalize="none"
          keyboardType="url"
        />
      </View>

      {/* Attribution */}
      <View style={styles.card}>
        <Text style={styles.heading}>Data</Text>
        <View style={{ gap: 6 }}>
          <CoinGeckoAttribution />
          <CoinGeckoAttribution isOnChainData />
        </View>
      </View>

      <View style={{ height: 40 }} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: Colors.bg },
  content: { paddingHorizontal: 20, paddingTop: 12, gap: 16 },
  title: { fontFamily: Fonts.bold, fontSize: 26, color: Colors.textPrimary },

  card: {
    backgroundColor: Colors.bgCard, borderRadius: 22, padding: 20, gap: 14,
    borderWidth: 1, borderColor: Colors.border,
  },
  heading: { fontFamily: Fonts.bold, fontSize: 17, color: Colors.textPrimary },

  walletBox: {
    backgroundColor: Colors.greenBg, borderRadius: 14, padding: 14, gap: 4,
  },
  walletDotRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  walletDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: Colors.green },
  walletName: { fontFamily: Fonts.semiBold, fontSize: 15, color: Colors.green },
  walletAddr: { fontFamily: Fonts.mono, fontSize: 12, color: Colors.green, opacity: 0.7 },

  row: { flexDirection: 'row', gap: 10 },
  gradientBtn: { height: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  gradientBtnText: { fontFamily: Fonts.bold, fontSize: 15, color: '#FFFFFF' },
  outlineBtn: {
    flex: 1, height: 44, borderRadius: 14,
    borderWidth: 1, borderColor: Colors.borderLight,
    alignItems: 'center', justifyContent: 'center',
  },
  outlineBtnText: { fontFamily: Fonts.semiBold, fontSize: 14, color: Colors.textPrimary },
  connectBtn: { height: 50, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },

  inputGroup: { gap: 6 },
  label: { fontFamily: Fonts.medium, fontSize: 13, color: Colors.textMuted },
  input: {
    height: 48, borderRadius: 14, backgroundColor: Colors.bgInput,
    borderWidth: 1, borderColor: Colors.border,
    paddingHorizontal: 14, fontFamily: Fonts.regular, fontSize: 15, color: Colors.textPrimary,
  },
  switchRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  switchTitle: { fontFamily: Fonts.semiBold, fontSize: 15, color: Colors.textPrimary },
  switchSub: { fontFamily: Fonts.regular, fontSize: 12, color: Colors.textMuted, marginTop: 2 },
  clusterChip: {
    flex: 1, height: 42, borderRadius: 14,
    backgroundColor: Colors.bgCardLight, alignItems: 'center', justifyContent: 'center',
    borderWidth: 1, borderColor: Colors.border,
  },
  clusterOn: { backgroundColor: Colors.accent, borderColor: Colors.accent },
  clusterText: { fontFamily: Fonts.semiBold, fontSize: 14, color: Colors.textSecondary },
  clusterTextOn: { color: '#FFFFFF' },
  feeRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  feeStat: { fontFamily: Fonts.mono, fontSize: 13, color: Colors.accent },
  track: { height: 6, borderRadius: 3, backgroundColor: Colors.bgCardLight, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: 3 },
  feeSub: { fontFamily: Fonts.regular, fontSize: 13, color: Colors.textMuted },
});
