import React, { useState } from 'react';
import {
  View,
  Text,
  Modal,
  StyleSheet,
  Pressable,
  Linking,
  Share,
} from 'react-native';
import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import { Colors, Shadows } from '../theme/colors';
import { Fonts } from '../theme/typography';
import { StatusChip } from './StatusChip';
import { ReceiptDivider } from './ReceiptDivider';
import { CheckIcon, CloseIcon, CopyIcon, ExternalLinkIcon, ShareIcon } from './Icons';
import {
  Payment,
  formatFiatAmount,
  formatTokenQty,
  getExplorerTxUrl,
} from '../types';
import { shortenAddress } from '../services/wallet';

interface Props {
  payment: Payment | null;
  onClose: () => void;
}

export function ReceiptModal({ payment, onClose }: Props) {
  const [copiedField, setCopiedField] = useState<'sig' | 'addr' | null>(null);

  if (!payment) return null;

  const copyValue = async (text: string, field: 'sig' | 'addr') => {
    await Clipboard.setStringAsync(text);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setCopiedField(field);
    setTimeout(() => setCopiedField(null), 1800);
  };

  const openExplorer = () => {
    if (!payment.txSignature) return;
    Linking.openURL(getExplorerTxUrl(payment.txSignature, payment.cluster));
  };

  const shareReceipt = async () => {
    const lines = [
      `AnyPay Receipt (${payment.direction === 'sent' ? 'Sent' : 'Received'})`,
      `Amount: ${formatTokenQty(payment.tokenAmount)} ${payment.tokenSymbol}`,
      payment.fiatAmount > 0
        ? `Fiat: ${formatFiatAmount(payment.fiatCurrency, payment.fiatAmount)}`
        : null,
      `Address: ${payment.merchantAddress}`,
      payment.note ? `Note: ${payment.note}` : null,
      `Network: ${payment.cluster === 'devnet' ? 'Solana Devnet' : 'Solana Mainnet'}`,
      payment.txSignature
        ? `Explorer: ${getExplorerTxUrl(payment.txSignature, payment.cluster)}`
        : null,
    ].filter(Boolean);
    try {
      await Share.share({ message: lines.join('\n') });
    } catch {
      // User dismissed share sheet
    }
  };

  const timestamp = new Date(payment.createdAtMillis).toLocaleString();

  return (
    <Modal visible={Boolean(payment)} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable style={styles.sheet} onPress={() => {}}>
          <View style={styles.header}>
            <View>
              <Text style={styles.title}>
                {payment.direction === 'sent' ? 'Transfer Receipt' : 'Payment Receipt'}
              </Text>
              <Text style={styles.subtitle}>{timestamp}</Text>
            </View>
            <Pressable
              onPress={onClose}
              style={({ pressed }) => [styles.closeBtn, pressed && { opacity: 0.6 }]}
              hitSlop={10}
            >
              <CloseIcon size={18} color={Colors.textSecondary} />
            </Pressable>
          </View>

          <View style={styles.amountBox}>
            <Text
              style={[
                styles.amountMain,
                payment.direction === 'received' && payment.status === 'paid' && { color: Colors.green },
              ]}
            >
              {payment.direction === 'sent' ? '-' : '+'}
              {formatTokenQty(payment.tokenAmount)} {payment.tokenSymbol}
            </Text>
            {payment.fiatAmount > 0 && (
              <Text style={styles.amountSub}>
                {formatFiatAmount(payment.fiatCurrency, payment.fiatAmount)}
              </Text>
            )}
            <View style={styles.badgeRow}>
              <StatusChip status={payment.status} />
              <View
                style={[
                  styles.clusterPill,
                  {
                    backgroundColor:
                      payment.cluster === 'devnet' ? Colors.amberBg : Colors.greenBg,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.clusterText,
                    { color: payment.cluster === 'devnet' ? Colors.amber : Colors.green },
                  ]}
                >
                  {payment.cluster === 'devnet' ? 'Devnet' : 'Mainnet'}
                </Text>
              </View>
            </View>
          </View>

          <ReceiptDivider />

          <View style={styles.details}>
            <View style={styles.row}>
              <Text style={styles.label}>
                {payment.direction === 'sent' ? 'Recipient' : 'Merchant'}
              </Text>
              <Text style={styles.value} numberOfLines={1}>
                {payment.merchantName || shortenAddress(payment.merchantAddress, 6)}
              </Text>
            </View>

            <View style={styles.row}>
              <Text style={styles.label}>Address</Text>
              <Pressable
                onPress={() => copyValue(payment.merchantAddress, 'addr')}
                style={({ pressed }) => [styles.copyRow, pressed && { opacity: 0.6 }]}
              >
                <Text style={styles.monoValue}>{shortenAddress(payment.merchantAddress, 6)}</Text>
                {copiedField === 'addr' ? (
                  <CheckIcon size={14} color={Colors.green} />
                ) : (
                  <CopyIcon size={14} color={Colors.textMuted} />
                )}
              </Pressable>
            </View>

            {payment.note ? (
              <View style={styles.row}>
                <Text style={styles.label}>Note</Text>
                <Text style={styles.value} numberOfLines={2}>
                  {payment.note}
                </Text>
              </View>
            ) : null}

            {payment.txSignature ? (
              <View style={styles.row}>
                <Text style={styles.label}>Signature</Text>
                <Pressable
                  onPress={() => copyValue(payment.txSignature!, 'sig')}
                  style={({ pressed }) => [styles.copyRow, pressed && { opacity: 0.6 }]}
                >
                  <Text style={styles.monoValue}>{shortenAddress(payment.txSignature, 6)}</Text>
                  {copiedField === 'sig' ? (
                    <CheckIcon size={14} color={Colors.green} />
                  ) : (
                    <CopyIcon size={14} color={Colors.textMuted} />
                  )}
                </Pressable>
              </View>
            ) : null}
          </View>

          <View style={styles.actions}>
            {payment.txSignature ? (
              <Pressable
                onPress={openExplorer}
                style={({ pressed }) => [styles.primaryBtn, pressed && { opacity: 0.85 }]}
              >
                <ExternalLinkIcon size={16} color={Colors.textOnAccent} />
                <Text style={styles.primaryBtnText}>View on Explorer</Text>
              </Pressable>
            ) : null}
            <Pressable
              onPress={shareReceipt}
              style={({ pressed }) => [styles.secondaryBtn, pressed && { opacity: 0.7 }]}
            >
              <ShareIcon size={16} color={Colors.textPrimary} />
              <Text style={styles.secondaryBtnText}>Share Receipt</Text>
            </Pressable>
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.72)',
    justifyContent: 'center',
    paddingHorizontal: 20,
  },
  sheet: {
    backgroundColor: Colors.bgCard,
    borderRadius: 24,
    padding: 22,
    gap: 14,
    borderWidth: 1,
    borderColor: Colors.borderLight,
    ...Shadows.medium,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  title: {
    fontFamily: Fonts.bold,
    fontSize: 19,
    color: Colors.textPrimary,
  },
  subtitle: {
    fontFamily: Fonts.regular,
    fontSize: 12,
    color: Colors.textMuted,
    marginTop: 2,
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: Colors.bgCardLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  amountBox: {
    alignItems: 'center',
    paddingVertical: 8,
    gap: 6,
  },
  amountMain: {
    fontFamily: Fonts.extraBold,
    fontSize: 28,
    color: Colors.textPrimary,
  },
  amountSub: {
    fontFamily: Fonts.medium,
    fontSize: 14,
    color: Colors.textSecondary,
  },
  badgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 4,
  },
  clusterPill: {
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 3,
  },
  clusterText: {
    fontFamily: Fonts.semiBold,
    fontSize: 11,
  },
  details: {
    gap: 10,
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 12,
  },
  label: {
    fontFamily: Fonts.regular,
    fontSize: 13,
    color: Colors.textMuted,
  },
  value: {
    fontFamily: Fonts.semiBold,
    fontSize: 13,
    color: Colors.textPrimary,
    flexShrink: 1,
    textAlign: 'right',
  },
  copyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  monoValue: {
    fontFamily: Fonts.mono,
    fontSize: 12,
    color: Colors.textPrimary,
  },
  actions: {
    gap: 10,
    marginTop: 4,
  },
  primaryBtn: {
    height: 48,
    borderRadius: 14,
    backgroundColor: Colors.accent,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  primaryBtnText: {
    fontFamily: Fonts.bold,
    fontSize: 15,
    color: Colors.textOnAccent,
  },
  secondaryBtn: {
    height: 46,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: Colors.borderLight,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  secondaryBtnText: {
    fontFamily: Fonts.semiBold,
    fontSize: 14,
    color: Colors.textPrimary,
  },
});
