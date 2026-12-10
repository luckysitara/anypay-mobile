import React from 'react';
import {
  View,
  Text,
  ScrollView,
  StyleSheet,
  Pressable,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import { Colors } from '../theme/colors';
import { Fonts } from '../theme/typography';
import { Spacing, Radii } from '../theme/spacing';
import { CoinGeckoAttribution } from '../components/CoinGeckoAttribution';
import { KeypadButton } from '../components/KeypadButton';
import {
  useAppStore,
  getParsedFiatAmount,
  getActiveRatePerUsdc,
  getComputedUsdcEquivalent,
} from '../store/useAppStore';
import { FIAT_CURRENCIES, formatFiatAmount } from '../types';

function formatTypedFiat(symbol: string, raw: string): string {
  if (!raw || raw === '0') return `${symbol}0`;
  const parts = raw.split('.');
  const intVal = parseInt(parts[0], 10) || 0;
  const formattedInt = intVal.toLocaleString('en-US');
  if (parts.length > 1) return `${symbol}${formattedInt}.${parts[1]}`;
  if (raw.endsWith('.')) return `${symbol}${formattedInt}.`;
  return `${symbol}${formattedInt}`;
}

export function ChargeScreen() {
  const selectedCurrency = useAppStore((s) => s.selectedCurrency);
  const amountInput = useAppStore((s) => s.amountInput);
  const chargeNote = useAppStore((s) => s.chargeNote);
  const settings = useAppStore((s) => s.settings);
  const rates = useAppStore((s) => s.rates);
  const isRefreshingRates = useAppStore((s) => s.isRefreshingRates);
  const setSelectedCurrency = useAppStore((s) => s.setSelectedCurrency);
  const onKeypadDigit = useAppStore((s) => s.onKeypadDigit);
  const onKeypadBackspace = useAppStore((s) => s.onKeypadBackspace);
  const onKeypadClear = useAppStore((s) => s.onKeypadClear);

  const state = useAppStore.getState();
  const parsedAmount = getParsedFiatAmount(state);
  const ratePerUsdc = getActiveRatePerUsdc(state);
  const usdcEquivalent = getComputedUsdcEquivalent(state);

  const formattedAmount = formatTypedFiat(selectedCurrency.symbol, amountInput);
  const fontSize = formattedAmount.length >= 11 ? 30 : formattedAmount.length >= 9 ? 38 : 48;

  const keypadRows = [
    ['1', '2', '3'],
    ['4', '5', '6'],
    ['7', '8', '9'],
    ['.', '0', 'BACK'],
  ];

  return (
    <ScrollView
      style={styles.root}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
    >
      {/* Currency Selector */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.currencyStrip}
      >
        {FIAT_CURRENCIES.map((c) => {
          const selected = c.code === selectedCurrency.code;
          return (
            <Pressable
              key={c.code}
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                setSelectedCurrency(c);
              }}
              style={[
                styles.currencyChip,
                selected && styles.currencyChipSelected,
              ]}
            >
              <Text
                style={[
                  styles.currencySymbol,
                  selected && styles.currencySymbolSelected,
                ]}
              >
                {c.symbol}
              </Text>
              <Text
                style={[
                  styles.currencyCode,
                  selected && styles.currencyCodeSelected,
                ]}
              >
                {c.code}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>

      {/* Hero Amount Display */}
      <View style={styles.amountCard}>
        <Text style={styles.merchantLabel}>
          {settings.merchantName.toUpperCase()}
        </Text>

        <Text style={[styles.amountDisplay, { fontSize }]}>
          {formattedAmount}
        </Text>

        {/* USDC Conversion Pill */}
        <View style={styles.usdcPill}>
          <Text style={styles.usdcPillText}>
            Receives exact ${usdcEquivalent.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} USDC
          </Text>
          <Pressable
            onPress={() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)}
            style={styles.refreshButton}
          >
            <Text style={styles.refreshIcon}>{'↻'}</Text>
          </Pressable>
        </View>

        <Text style={styles.rateText}>
          1 USDC = {selectedCurrency.symbol}
          {ratePerUsdc.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
        </Text>

        <CoinGeckoAttribution
          sourceStatus={isRefreshingRates ? 'Updating…' : rates.sourceLabel}
        />
      </View>

      {/* Context Chips */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.chipStrip}
      >
        <Pressable
          style={[
            styles.contextChip,
            chargeNote ? styles.contextChipActive : null,
          ]}
          onPress={() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)}
        >
          <Text style={styles.chipIcon}>{'✏️'}</Text>
          <Text style={styles.chipLabel}>
            {chargeNote || 'Add item note'}
          </Text>
        </Pressable>

        {settings.splitEnabled && (
          <View style={styles.contextChipMuted}>
            <Text style={styles.chipIcon}>{'🌳'}</Text>
            <Text style={styles.chipLabelMuted}>
              Split {settings.splits.map((s) => s.percent).join('/')}
            </Text>
          </View>
        )}

        {settings.defaultWebhookUrl ? (
          <View style={styles.contextChipMuted}>
            <Text style={[styles.chipIcon, { color: Colors.botanicalEmerald }]}>
              {'🔗'}
            </Text>
            <Text style={styles.chipLabelMuted}>Webhook Armed</Text>
          </View>
        ) : null}
      </ScrollView>

      {/* Numeric Keypad */}
      <View style={styles.keypad}>
        {keypadRows.map((row, rowIdx) => (
          <View key={rowIdx} style={styles.keypadRow}>
            {row.map((key) => (
              <KeypadButton
                key={key}
                label={key}
                isBackspace={key === 'BACK'}
                onPress={() => {
                  if (key === 'BACK') onKeypadBackspace();
                  else onKeypadDigit(key);
                }}
                onLongPress={key === 'BACK' ? onKeypadClear : undefined}
              />
            ))}
          </View>
        ))}
      </View>

      {/* Primary CTA */}
      <Pressable
        style={[
          styles.chargeButton,
          parsedAmount <= 0 && styles.chargeButtonDisabled,
        ]}
        disabled={parsedAmount <= 0}
        onPress={() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy)}
      >
        <Text style={styles.chargeIcon}>{'📡'}</Text>
        <Text style={styles.chargeButtonText}>
          {parsedAmount > 0
            ? `Charge ${formatFiatAmount(selectedCurrency, parsedAmount)}`
            : 'Enter Amount to Charge'}
        </Text>
      </Pressable>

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
    gap: Spacing.md,
  },
  currencyStrip: {
    gap: 8,
    paddingVertical: 4,
  },
  currencyChip: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 38,
    paddingHorizontal: 14,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: Colors.hairlineBorder,
    backgroundColor: Colors.chalkSurface,
    gap: 6,
  },
  currencyChipSelected: {
    backgroundColor: Colors.botanicalEmerald,
    borderColor: Colors.botanicalEmerald,
  },
  currencySymbol: {
    fontFamily: Fonts.bold,
    fontSize: 14,
    color: Colors.botanicalEmerald,
  },
  currencySymbolSelected: {
    color: '#FFFFFF',
  },
  currencyCode: {
    fontFamily: Fonts.semiBold,
    fontSize: 12,
    color: Colors.espressoInk,
  },
  currencyCodeSelected: {
    color: '#FFFFFF',
  },
  amountCard: {
    backgroundColor: Colors.chalkSurface,
    borderRadius: Radii.xl,
    borderWidth: 1,
    borderColor: Colors.hairlineBorder,
    paddingHorizontal: Spacing.xl,
    paddingVertical: 22,
    alignItems: 'center',
    gap: 8,
  },
  merchantLabel: {
    fontFamily: Fonts.medium,
    fontSize: 11,
    color: Colors.graphiteSecondary,
    letterSpacing: 1.1,
  },
  amountDisplay: {
    fontFamily: Fonts.extraBold,
    color: Colors.espressoInk,
    textAlign: 'center',
  },
  usdcPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.sageWash,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: Colors.sageBorder,
    paddingLeft: 14,
    paddingRight: 6,
    paddingVertical: 5,
    gap: 8,
  },
  usdcPillText: {
    fontFamily: Fonts.monoBold,
    fontSize: 12,
    color: Colors.emeraldOnWash,
  },
  refreshButton: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  refreshIcon: {
    fontSize: 16,
    color: Colors.emeraldOnWash,
  },
  rateText: {
    fontFamily: Fonts.regular,
    fontSize: 12,
    color: Colors.graphiteSecondary,
  },
  chipStrip: {
    gap: 8,
    paddingVertical: 2,
  },
  contextChip: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 36,
    paddingHorizontal: 12,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: Colors.hairlineBorder,
    backgroundColor: Colors.chalkSurface,
    gap: 6,
  },
  contextChipActive: {
    backgroundColor: Colors.sageWash,
    borderColor: Colors.sageBorder,
  },
  contextChipMuted: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 36,
    paddingHorizontal: 12,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: Colors.hairlineBorder,
    backgroundColor: Colors.alabasterWell,
    gap: 5,
  },
  chipIcon: {
    fontSize: 14,
  },
  chipLabel: {
    fontFamily: Fonts.medium,
    fontSize: 12,
    color: Colors.espressoInk,
  },
  chipLabelMuted: {
    fontFamily: Fonts.medium,
    fontSize: 12,
    color: Colors.graphiteSecondary,
  },
  keypad: {
    gap: 10,
  },
  keypadRow: {
    flexDirection: 'row',
    gap: 10,
  },
  chargeButton: {
    backgroundColor: Colors.botanicalEmerald,
    borderRadius: Radii.md + 2,
    height: 58,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  chargeButtonDisabled: {
    opacity: 0.4,
  },
  chargeIcon: {
    fontSize: 18,
  },
  chargeButtonText: {
    fontFamily: Fonts.bold,
    fontSize: 16,
    color: '#FFFFFF',
  },
  spacer: {
    height: 24,
  },
});
