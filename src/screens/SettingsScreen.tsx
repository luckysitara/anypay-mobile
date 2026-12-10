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
import * as Haptics from 'expo-haptics';
import { Colors } from '../theme/colors';
import { Fonts } from '../theme/typography';
import { Spacing, Radii } from '../theme/spacing';
import { ChalkCard } from '../components/ChalkCard';
import { CoinGeckoAttribution } from '../components/CoinGeckoAttribution';
import { useAppStore } from '../store/useAppStore';
import { shortenAddress, demoConnectResult } from '../services/wallet';
import * as api from '../services/api';

export function SettingsScreen() {
  const walletSession = useAppStore((s) => s.walletSession);
  const settings = useAppStore((s) => s.settings);
  const updateSettings = useAppStore((s) => s.updateSettings);
  const setWalletSession = useAppStore((s) => s.setWalletSession);
  const disconnectWallet = useAppStore((s) => s.disconnectWallet);
  const backendTestResult = useAppStore((s) => s.backendTestResult);
  const setBackendTestResult = useAppStore((s) => s.setBackendTestResult);

  const [merchantNameDraft, setMerchantNameDraft] = useState(settings.merchantName);
  const [backendUrlDraft, setBackendUrlDraft] = useState(settings.backendBaseUrl);
  const [webhookDraft, setWebhookDraft] = useState(settings.defaultWebhookUrl);

  const merchantPct = settings.splits[0]?.percent ?? 80;
  const platformPct = settings.splits[1]?.percent ?? 10;
  const partnerPct = Math.max(0, 100 - merchantPct - platformPct);

  const handleConnectDemo = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    const result = demoConnectResult();
    setWalletSession({
      connected: true,
      publicKeyBase58: result.publicKeyBase58,
      walletLabel: result.walletLabel,
      authToken: result.authToken,
      isNonceAuthenticated: true,
      sessionExpiresAtMillis: Date.now() + 86_400_000,
      hasSeekerGenesisToken: true,
    });
  };

  const handleTestBackend = async () => {
    if (!backendUrlDraft) {
      setBackendTestResult('Enter a backend URL first');
      return;
    }
    setBackendTestResult('Checking backend health…');
    try {
      const result = await api.fetchHealth(backendUrlDraft);
      setBackendTestResult(result);
    } catch (err: any) {
      setBackendTestResult(err?.message ?? 'Could not reach backend');
    }
  };

  const feeProgress = Math.min(settings.dailyFeeUsedSol / settings.dailyFeeCapSol, 1);

  return (
    <ScrollView
      style={styles.root}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
    >
      <Text style={styles.pageTitle}>Merchant & Wallet Setup</Text>

      {/* 1. Wallet Auth */}
      <ChalkCard>
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionIcon}>{'💳'}</Text>
          <Text style={styles.sectionTitle}>Wallet-Based Authentication</Text>
        </View>
        <Text style={styles.sectionDesc}>
          No passwords {'—'} your Solana wallet is your merchant identity. Sign a nonce to open a 24-hour session.
        </Text>

        {walletSession.connected ? (
          <>
            <View style={styles.connectedBox}>
              <View style={styles.connectedRow}>
                <Text style={styles.connectedLabel}>
                  {walletSession.walletLabel || 'Solana Wallet'}
                </Text>
                {walletSession.hasSeekerGenesisToken && (
                  <Text style={styles.verifiedIcon}>{'✅'}</Text>
                )}
              </View>
              <Text style={styles.connectedAddress}>
                {walletSession.publicKeyBase58}
              </Text>
              <Text style={styles.connectedSession}>
                {walletSession.isNonceAuthenticated
                  ? 'Nonce Session: Verified (24-hour session active)'
                  : 'Nonce Session: Tap Sign In to verify ownership'}
              </Text>
            </View>

            <View style={styles.buttonRow}>
              <Pressable style={styles.primaryButtonSmall} onPress={handleConnectDemo}>
                <Text style={styles.primaryButtonSmallIcon}>{'🔑'}</Text>
                <Text style={styles.primaryButtonSmallText}>Sign Nonce</Text>
              </Pressable>
              <Pressable
                style={styles.outlinedButtonSmall}
                onPress={() => {
                  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                  disconnectWallet();
                }}
              >
                <Text style={styles.outlinedButtonSmallText}>Disconnect</Text>
              </Pressable>
            </View>
          </>
        ) : (
          <Pressable style={styles.connectButton} onPress={handleConnectDemo}>
            <Text style={styles.connectButtonIcon}>{'💳'}</Text>
            <Text style={styles.connectButtonText}>Connect Solana Wallet (MWA)</Text>
          </Pressable>
        )}
      </ChalkCard>

      {/* 2. Backend & Network */}
      <ChalkCard>
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionIcon}>{'☁️'}</Text>
          <Text style={styles.sectionTitle}>AnyPay Backend & Network</Text>
        </View>
        <Text style={styles.sectionDesc}>
          Point to your deployed AnyPay Next.js backend so your CoinGecko API key never ships in the APK.
        </Text>

        <View style={styles.inputGroup}>
          <Text style={styles.inputLabel}>Merchant Display Name</Text>
          <TextInput
            style={styles.textInput}
            value={merchantNameDraft}
            onChangeText={(v) => {
              setMerchantNameDraft(v);
              updateSettings((s) => ({ ...s, merchantName: v }));
            }}
            placeholder="Your Business Name"
            placeholderTextColor={Colors.mutedStone}
          />
        </View>

        <View style={styles.inputGroup}>
          <Text style={styles.inputLabel}>AnyPay Backend URL (Optional)</Text>
          <TextInput
            style={styles.textInput}
            value={backendUrlDraft}
            onChangeText={(v) => {
              setBackendUrlDraft(v);
              updateSettings((s) => ({ ...s, backendBaseUrl: v }));
            }}
            placeholder="https://anypay.yourdomain.com"
            placeholderTextColor={Colors.mutedStone}
            autoCapitalize="none"
            keyboardType="url"
          />
        </View>

        <View style={styles.testRow}>
          <Pressable style={styles.outlinedButtonSmall} onPress={handleTestBackend}>
            <Text style={styles.outlinedButtonSmallText}>Test Health</Text>
          </Pressable>
          {backendTestResult && (
            <Text style={styles.testResult}>{backendTestResult}</Text>
          )}
        </View>

        <View style={styles.switchRow}>
          <View style={styles.switchInfo}>
            <Text style={styles.switchTitle}>Built-in Demo Mode Fallback</Text>
            <Text style={styles.switchDesc}>
              Allows full checkout testing with public CoinGecko rates even without a live backend.
            </Text>
          </View>
          <Switch
            value={settings.demoModeEnabled}
            onValueChange={(v) => updateSettings((s) => ({ ...s, demoModeEnabled: v }))}
            trackColor={{ true: Colors.botanicalEmerald, false: Colors.hairlineBorder }}
            thumbColor={Colors.chalkSurface}
          />
        </View>

        <View style={styles.clusterRow}>
          {(['devnet', 'mainnet-beta'] as const).map((cluster) => {
            const selected = settings.cluster === cluster;
            return (
              <Pressable
                key={cluster}
                onPress={() => updateSettings((s) => ({ ...s, cluster }))}
                style={[styles.clusterChip, selected && styles.clusterChipSelected]}
              >
                <Text style={[styles.clusterLabel, selected && styles.clusterLabelSelected]}>
                  Solana {cluster === 'devnet' ? 'Devnet' : 'Mainnet'}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </ChalkCard>

      {/* 3. Gasless Fee Budget */}
      <ChalkCard>
        <View style={styles.feeHeader}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionIcon}>{'⚡'}</Text>
            <Text style={styles.sectionTitle}>Gasless Fee Payer Budget</Text>
          </View>
          <Text style={styles.feeAmount}>
            {settings.dailyFeeUsedSol.toFixed(3)} / {settings.dailyFeeCapSol.toFixed(1)} SOL
          </Text>
        </View>

        <View style={styles.progressTrack}>
          <View style={[styles.progressFill, { width: `${feeProgress * 100}%` }]} />
        </View>

        <Text style={styles.feeDesc}>
          Server fee payer signs first so customers pay 0 SOL gas. Resets automatically every 24 hours.
        </Text>
      </ChalkCard>

      {/* 4. Atomic Split */}
      <ChalkCard>
        <View style={styles.switchRow}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionIcon}>{'🌳'}</Text>
            <Text style={styles.sectionTitle}>Atomic Split Settlement</Text>
          </View>
          <Switch
            value={settings.splitEnabled}
            onValueChange={(v) => updateSettings((s) => ({ ...s, splitEnabled: v }))}
            trackColor={{ true: Colors.botanicalEmerald, false: Colors.hairlineBorder }}
            thumbColor={Colors.chalkSurface}
          />
        </View>
        {settings.splitEnabled && (
          <>
            <Text style={styles.splitDesc}>
              Distribute settled USDC atomically across Merchant ({merchantPct}%), Platform ({platformPct}%), and Partner ({partnerPct}%).
            </Text>
            <Text style={styles.splitLabel}>Merchant Share: {merchantPct}%</Text>
            <View style={styles.sliderTrack}>
              <View style={[styles.sliderFill, { width: `${merchantPct}%` }]} />
            </View>
          </>
        )}
      </ChalkCard>

      {/* 5. Webhook */}
      <ChalkCard>
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionIcon}>{'🔗'}</Text>
          <Text style={styles.sectionTitle}>Webhook Notifications</Text>
        </View>
        <Text style={styles.sectionDesc}>
          POST fires automatically on on-chain USDC confirmation with 3 retries (1s, 2s, 4s exponential backoff).
        </Text>
        <View style={styles.inputGroup}>
          <Text style={styles.inputLabel}>Merchant Webhook URL</Text>
          <TextInput
            style={styles.textInput}
            value={webhookDraft}
            onChangeText={(v) => {
              setWebhookDraft(v);
              updateSettings((s) => ({ ...s, defaultWebhookUrl: v }));
            }}
            placeholder="https://your-server.com/webhook"
            placeholderTextColor={Colors.mutedStone}
            autoCapitalize="none"
            keyboardType="url"
          />
        </View>
      </ChalkCard>

      {/* 6. CoinGecko Attribution */}
      <ChalkCard>
        <Text style={styles.attrTitle}>Market Data Attribution</Text>
        <Text style={styles.attrDesc}>
          Real-time fiat exchange rates and Solana token prices are powered by CoinGecko API. On-chain pool liquidity and safety metrics are attributed to GeckoTerminal.
        </Text>
        <View style={styles.attrPills}>
          <CoinGeckoAttribution />
          <CoinGeckoAttribution isOnChainData />
        </View>
      </ChalkCard>

      <View style={styles.spacer} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: Colors.paperCanvas,
  },
  content: {
    padding: Spacing.xl,
    gap: 14,
  },
  pageTitle: {
    fontFamily: Fonts.bold,
    fontSize: 26,
    color: Colors.espressoInk,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  sectionIcon: {
    fontSize: 18,
  },
  sectionTitle: {
    fontFamily: Fonts.semiBold,
    fontSize: 16,
    color: Colors.espressoInk,
  },
  sectionDesc: {
    fontFamily: Fonts.regular,
    fontSize: 12,
    color: Colors.graphiteSecondary,
    marginTop: 6,
    marginBottom: 12,
  },
  connectedBox: {
    backgroundColor: Colors.sageWash,
    borderRadius: Radii.md,
    borderWidth: 1,
    borderColor: Colors.sageBorder,
    padding: 12,
    gap: 4,
    marginBottom: 10,
  },
  connectedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  connectedLabel: {
    fontFamily: Fonts.bold,
    fontSize: 14,
    color: Colors.emeraldOnWash,
  },
  verifiedIcon: {
    fontSize: 14,
  },
  connectedAddress: {
    fontFamily: Fonts.mono,
    fontSize: 10,
    color: Colors.emeraldOnWash,
  },
  connectedSession: {
    fontFamily: Fonts.regular,
    fontSize: 12,
    color: Colors.graphiteSecondary,
    marginTop: 4,
  },
  buttonRow: {
    flexDirection: 'row',
    gap: 10,
  },
  primaryButtonSmall: {
    flex: 1,
    height: 48,
    backgroundColor: Colors.botanicalEmerald,
    borderRadius: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  primaryButtonSmallIcon: {
    fontSize: 14,
  },
  primaryButtonSmallText: {
    fontFamily: Fonts.bold,
    fontSize: 13,
    color: '#FFFFFF',
  },
  outlinedButtonSmall: {
    flex: 1,
    height: 48,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Colors.hairlineBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  outlinedButtonSmallText: {
    fontFamily: Fonts.semiBold,
    fontSize: 13,
    color: Colors.espressoInk,
  },
  connectButton: {
    backgroundColor: Colors.botanicalEmerald,
    borderRadius: Radii.md,
    height: 50,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  connectButtonIcon: {
    fontSize: 16,
  },
  connectButtonText: {
    fontFamily: Fonts.bold,
    fontSize: 14,
    color: '#FFFFFF',
  },
  inputGroup: {
    gap: 6,
    marginBottom: 10,
  },
  inputLabel: {
    fontFamily: Fonts.medium,
    fontSize: 12,
    color: Colors.graphiteSecondary,
  },
  textInput: {
    height: 48,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Colors.hairlineBorder,
    backgroundColor: Colors.chalkSurface,
    paddingHorizontal: 14,
    fontFamily: Fonts.regular,
    fontSize: 14,
    color: Colors.espressoInk,
  },
  testRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 12,
  },
  testResult: {
    fontFamily: Fonts.regular,
    fontSize: 12,
    color: Colors.botanicalEmerald,
    flex: 1,
  },
  switchRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  switchInfo: {
    flex: 1,
    marginRight: 12,
  },
  switchTitle: {
    fontFamily: Fonts.semiBold,
    fontSize: 14,
    color: Colors.espressoInk,
  },
  switchDesc: {
    fontFamily: Fonts.regular,
    fontSize: 12,
    color: Colors.graphiteSecondary,
    marginTop: 2,
  },
  clusterRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 12,
  },
  clusterChip: {
    flex: 1,
    height: 44,
    borderRadius: 12,
    backgroundColor: Colors.alabasterWell,
    alignItems: 'center',
    justifyContent: 'center',
  },
  clusterChipSelected: {
    backgroundColor: Colors.botanicalEmerald,
  },
  clusterLabel: {
    fontFamily: Fonts.semiBold,
    fontSize: 13,
    color: Colors.espressoInk,
  },
  clusterLabelSelected: {
    color: '#FFFFFF',
  },
  feeHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  feeAmount: {
    fontFamily: Fonts.monoBold,
    fontSize: 11,
    color: Colors.botanicalEmerald,
  },
  progressTrack: {
    height: 10,
    borderRadius: 5,
    backgroundColor: Colors.alabasterWell,
    marginTop: 10,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 5,
    backgroundColor: Colors.botanicalEmerald,
  },
  feeDesc: {
    fontFamily: Fonts.regular,
    fontSize: 12,
    color: Colors.graphiteSecondary,
    marginTop: 6,
  },
  splitDesc: {
    fontFamily: Fonts.regular,
    fontSize: 12,
    color: Colors.graphiteSecondary,
    marginTop: 8,
  },
  splitLabel: {
    fontFamily: Fonts.medium,
    fontSize: 12,
    color: Colors.espressoInk,
    marginTop: 8,
  },
  sliderTrack: {
    height: 8,
    borderRadius: 4,
    backgroundColor: Colors.alabasterWell,
    marginTop: 8,
    overflow: 'hidden',
  },
  sliderFill: {
    height: '100%',
    borderRadius: 4,
    backgroundColor: Colors.botanicalEmerald,
  },
  attrTitle: {
    fontFamily: Fonts.semiBold,
    fontSize: 14,
    color: Colors.espressoInk,
  },
  attrDesc: {
    fontFamily: Fonts.regular,
    fontSize: 12,
    color: Colors.graphiteSecondary,
    marginTop: 6,
    marginBottom: 10,
  },
  attrPills: {
    gap: 6,
  },
  spacer: {
    height: 24,
  },
});
