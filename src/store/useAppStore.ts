import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import {
  FiatCurrency,
  FIAT_CURRENCIES,
  MerchantSettings,
  WalletSession,
  WalletToken,
  Payment,
  RateSnapshot,
  PriceAlert,
  PortfolioPnl,
} from '../types';
import { connectWallet, deauthorizeWallet, signAlertAction } from '../services/wallet';
import {
  fetchLiveRates,
  fetchWalletActivity,
  fetchWalletBalances,
  fetchPortfolioPnl,
  fetchAlerts,
  createAlertOnBackend,
  deleteAlertOnBackend,
  dismissAlertOnBackend,
  OnChainSignatureSummary,
  TokenPriceData,
} from '../services/api';
import type { AlertType } from '../types';
import { syncPortfolioWidget, syncWatchlistWidget } from '../widgets/syncWidgets';

export const CALCULATOR_SYMBOLS = ['SOL', 'USDC', 'USDT', 'SKR', 'BONK', 'WIF'] as const;

interface AppState {
  walletSession: WalletSession;
  settings: MerchantSettings;
  rates: RateSnapshot;
  marketPrices: Record<string, TokenPriceData>;
  isRefreshingRates: boolean;
  isLoadingTokens: boolean;
  networkError: string | null;
  customerTokens: WalletToken[];
  payments: Payment[];
  onChainSignatures: OnChainSignatureSummary[];

  portfolioPnl: PortfolioPnl | null;
  isLoadingPnl: boolean;
  alerts: PriceAlert[];
  isLoadingAlerts: boolean;
  expoPushToken: string;

  selectedCurrency: FiatCurrency;
  amountInput: string;
  chargeNote: string;
  hideBalances: boolean;
  settingsOpen: boolean;
  hasOnboarded: boolean;

  isConnectingWallet: boolean;
  walletError: string | null;
  backendTestResult: string | null;

  updateSettings: (fn: (s: MerchantSettings) => MerchantSettings) => void;
  setSelectedCurrency: (c: FiatCurrency) => void;
  setAmountInput: (v: string) => void;
  setChargeNote: (v: string) => void;
  toggleHideBalances: () => void;
  setSettingsOpen: (open: boolean) => void;
  completeOnboarding: () => void;
  resetOnboarding: () => void;
  setBackendTestResult: (r: string | null) => void;
  clearWalletError: () => void;
  disconnectWallet: () => Promise<void>;

  refreshRates: () => Promise<void>;
  refreshTokens: () => Promise<void>;
  refreshOnChainActivity: () => Promise<void>;
  refreshAll: () => Promise<void>;
  refreshPnl: () => Promise<void>;
  refreshAlerts: () => Promise<void>;
  createAlert: (params: {
    tokenCoinGeckoId: string;
    tokenSymbol: string;
    alertType: AlertType;
    threshold: number;
  }) => Promise<PriceAlert>;
  removeAlert: (alertId: string) => Promise<void>;
  dismissTriggeredAlert: (alertId: string) => Promise<void>;
  setExpoPushToken: (token: string) => void;
  connectRealWallet: () => Promise<void>;
  addPayment: (payment: Payment) => void;
  updatePayment: (id: string, patch: Partial<Payment>) => void;
}

const defaultWallet: WalletSession = {
  connected: false,
  publicKeyBase58: '',
  walletLabel: '',
  authToken: '',
  sessionExpiresAtMillis: 0,
  hasSeekerGenesisToken: false,
  skrDomain: null,
};

const MWA_AUTH_TOKEN_KEY = 'anypay.mwaAuthToken';

const defaultSettings: MerchantSettings = {
  merchantName: '',
  merchantWalletAddress: '',
  backendBaseUrl: '',
  cluster: 'mainnet-beta',
  defaultWebhookUrl: '',
};

const defaultRates: RateSnapshot = {
  ratesPerUsdc: {},
  sourceLabel: 'Connecting...',
  isLiveFromCoinGecko: false,
  updatedAtMillis: 0,
};

export const useAppStore = create<AppState>()(
  persist(
    (set, get) => ({
      walletSession: defaultWallet,
      settings: defaultSettings,
      rates: defaultRates,
      marketPrices: {},
      isRefreshingRates: false,
      isLoadingTokens: false,
      networkError: null,
      customerTokens: [],
      payments: [],
      onChainSignatures: [],

      portfolioPnl: null,
      isLoadingPnl: false,
      alerts: [],
      isLoadingAlerts: false,
      expoPushToken: '',

      selectedCurrency: FIAT_CURRENCIES[0],
      amountInput: '0',
      chargeNote: '',
      hideBalances: false,
      settingsOpen: false,
      hasOnboarded: false,

      isConnectingWallet: false,
      walletError: null,
      backendTestResult: null,

      updateSettings: (fn) => {
        const prevCluster = get().settings.cluster;
        const prevBackend = get().settings.backendBaseUrl;
        set((state) => ({ settings: fn(state.settings) }));
        const next = get().settings;
        if (next.cluster !== prevCluster || next.backendBaseUrl !== prevBackend) {
          get().refreshAll();
        }
      },

      setSelectedCurrency: (c) => set({ selectedCurrency: c }),
      setAmountInput: (v) => set({ amountInput: v }),
      setChargeNote: (v) => set({ chargeNote: v.slice(0, 64) }),
      toggleHideBalances: () => set((s) => ({ hideBalances: !s.hideBalances })),
      setSettingsOpen: (open) => set({ settingsOpen: open }),
      completeOnboarding: () => set({ hasOnboarded: true }),
      resetOnboarding: () => set({ hasOnboarded: false, settingsOpen: false }),
      setBackendTestResult: (r) => set({ backendTestResult: r }),
      clearWalletError: () => set({ walletError: null }),

      disconnectWallet: async () => {
        const token = get().walletSession.authToken;
        set({ walletSession: defaultWallet, customerTokens: [], onChainSignatures: [], portfolioPnl: null, alerts: [] });
        SecureStore.deleteItemAsync(MWA_AUTH_TOKEN_KEY).catch(() => {});
        syncPortfolioWidget(get());
        syncWatchlistWidget(get());
        await deauthorizeWallet(token);
      },

      refreshRates: async () => {
        set({ isRefreshingRates: true });
        try {
          const { rates, prices } = await fetchLiveRates(get().settings.backendBaseUrl);
          const updatedTokens = get().customerTokens.map((t) => {
            const p = prices[t.symbol];
            if (!p) return t;
            return {
              ...t,
              usdPrice: p.usdPrice,
              usdBalance: t.balance * p.usdPrice,
              change24hPct: p.change24hPct,
            };
          });

          set({
            rates,
            marketPrices: prices,
            customerTokens: updatedTokens,
            isRefreshingRates: false,
            networkError: null,
          });
        } catch (err: any) {
          set({
            isRefreshingRates: false,
            networkError: err?.message || 'Unable to reach AnyPay backend.',
          });
        }
      },

      refreshTokens: async () => {
        const { walletSession, settings } = get();
        if (!walletSession.connected || !walletSession.publicKeyBase58) return;

        set({ isLoadingTokens: true });
        try {
          const res = await fetchWalletBalances(
            walletSession.publicKeyBase58,
            settings.cluster,
            settings.backendBaseUrl
          );

          set((state) => ({
            customerTokens: res.tokens,
            rates: res.rates ?? state.rates,
            marketPrices: res.prices ?? state.marketPrices,
            isLoadingTokens: false,
            networkError: null,
            walletSession: {
              ...state.walletSession,
              hasSeekerGenesisToken: res.hasSeekerGenesisToken,
              skrDomain: res.skrDomain ?? state.walletSession.skrDomain ?? null,
            },
          }));
          syncPortfolioWidget(get());
        } catch (err: any) {
          set({
            isLoadingTokens: false,
            networkError: err?.message || 'Unable to fetch wallet balances.',
          });
        }
      },

      refreshOnChainActivity: async () => {
        const { walletSession, settings } = get();
        if (!walletSession.connected || !walletSession.publicKeyBase58) return;
        const sigs = await fetchWalletActivity(
          walletSession.publicKeyBase58,
          settings.cluster,
          settings.backendBaseUrl,
          15
        );
        set({ onChainSignatures: sigs });
      },

      refreshPnl: async () => {
        const { walletSession, settings } = get();
        if (!walletSession.connected || !walletSession.publicKeyBase58) return;

        set({ isLoadingPnl: true });
        try {
          const pnl = await fetchPortfolioPnl(
            walletSession.publicKeyBase58,
            settings.cluster,
            settings.backendBaseUrl
          );
          set({ portfolioPnl: pnl, isLoadingPnl: false });
          syncPortfolioWidget(get());
        } catch {
          set({ isLoadingPnl: false });
        }
      },

      refreshAlerts: async () => {
        const { walletSession, settings } = get();
        if (!walletSession.connected || !walletSession.publicKeyBase58) return;

        set({ isLoadingAlerts: true });
        try {
          const alerts = await fetchAlerts(
            walletSession.publicKeyBase58,
            settings.backendBaseUrl
          );
          set({ alerts, isLoadingAlerts: false });
          syncWatchlistWidget(get());
        } catch {
          set({ isLoadingAlerts: false });
        }
      },

      createAlert: async (params) => {
        const { walletSession, settings, expoPushToken } = get();
        if (!walletSession.connected || !walletSession.publicKeyBase58) {
          throw new Error('Wallet not connected');
        }

        const { signatureBase64, walletBase58, timestamp } = await signAlertAction(
          'create-alert',
          walletSession.publicKeyBase58
        );

        const alert = await createAlertOnBackend(
          {
            walletAddress: walletBase58,
            tokenCoinGeckoId: params.tokenCoinGeckoId,
            tokenSymbol: params.tokenSymbol,
            alertType: params.alertType,
            threshold: params.threshold,
            expoPushToken,
            signature: signatureBase64,
            timestamp,
          },
          settings.backendBaseUrl
        );

        set((state) => ({ alerts: [alert, ...state.alerts] }));
        syncWatchlistWidget(get());
        return alert;
      },

      removeAlert: async (alertId) => {
        const { settings } = get();
        const { signatureBase64, walletBase58 } = await signAlertAction('delete', alertId);
        await deleteAlertOnBackend(alertId, walletBase58, signatureBase64, settings.backendBaseUrl);
        set((state) => ({ alerts: state.alerts.filter((a) => a.id !== alertId) }));
        syncWatchlistWidget(get());
      },

      dismissTriggeredAlert: async (alertId) => {
        const { settings } = get();
        const { signatureBase64, walletBase58 } = await signAlertAction('dismiss', alertId);
        const updated = await dismissAlertOnBackend(
          alertId,
          walletBase58,
          signatureBase64,
          settings.backendBaseUrl
        );
        set((state) => ({
          alerts: state.alerts.map((a) => (a.id === alertId ? updated : a)),
        }));
        syncWatchlistWidget(get());
      },

      setExpoPushToken: (token) => set({ expoPushToken: token }),

      refreshAll: async () => {
        await Promise.all([
          get().refreshRates(),
          get().refreshTokens(),
          get().refreshOnChainActivity(),
          get().refreshPnl(),
          get().refreshAlerts(),
        ]);
      },

      connectRealWallet: async () => {
        const { settings, walletSession } = get();
        set({ isConnectingWallet: true, walletError: null });

        try {
          const result = await connectWallet(
            settings.cluster,
            walletSession.authToken || undefined
          );

          if (result.success) {
            if (result.authToken) {
              SecureStore.setItemAsync(MWA_AUTH_TOKEN_KEY, result.authToken).catch(() => {});
            } else {
              SecureStore.deleteItemAsync(MWA_AUTH_TOKEN_KEY).catch(() => {});
            }
            set({
              walletSession: {
                connected: true,
                publicKeyBase58: result.publicKeyBase58,
                walletLabel: result.walletLabel,
                authToken: result.authToken,
                sessionExpiresAtMillis: Date.now() + 86_400_000,
                hasSeekerGenesisToken: false,
                skrDomain: null,
              },
              isConnectingWallet: false,
            });

            await get().refreshAll();
          } else {
            set({
              isConnectingWallet: false,
              walletError: result.error ?? 'Failed to connect wallet',
            });
          }
        } catch (err: any) {
          set({
            isConnectingWallet: false,
            walletError: err?.message ?? 'Connection failed',
          });
        }
      },

      addPayment: (payment) =>
        set((state) => ({ payments: [payment, ...state.payments].slice(0, 200) })),

      updatePayment: (id, patch) =>
        set((state) => ({
          payments: state.payments.map((p) => (p.id === id ? { ...p, ...patch } : p)),
        })),
    }),
    {
      name: 'anypay-mobile-storage-v3',
      version: 1,
      storage: createJSONStorage(() => AsyncStorage),
      migrate: (persisted: any, version: number) => {
        if (version < 1 && persisted?.settings?.backendBaseUrl?.includes('138.197.125.251')) {
          persisted.settings.backendBaseUrl = '';
        }
        return persisted;
      },
      partialize: (state) => ({
        settings: state.settings,
        payments: state.payments,
        selectedCurrency: state.selectedCurrency,
        walletSession: { ...state.walletSession, authToken: '' },
        hasOnboarded: state.hasOnboarded,
        hideBalances: state.hideBalances,
        rates: state.rates,
        marketPrices: state.marketPrices,
        alerts: state.alerts,
        expoPushToken: state.expoPushToken,
      }),
      onRehydrateStorage: () => (state) => {
        if (!state) return;
        const legacyToken = state.walletSession?.authToken;
        SecureStore.getItemAsync(MWA_AUTH_TOKEN_KEY)
          .then((stored) => {
            if (stored) {
              useAppStore.setState((s) => ({
                walletSession: { ...s.walletSession, authToken: stored },
              }));
            } else if (legacyToken) {
              SecureStore.setItemAsync(MWA_AUTH_TOKEN_KEY, legacyToken).catch(() => {});
            }
          })
          .catch(() => {});
      },
    }
  )
);

SecureStore.getItemAsync(MWA_AUTH_TOKEN_KEY)
  .then((stored) => {
    if (stored) {
      useAppStore.setState((s) => ({
        walletSession: s.walletSession.authToken
          ? s.walletSession
          : { ...s.walletSession, authToken: stored },
      }));
    }
  })
  .catch(() => {});

setTimeout(() => {
  useAppStore.getState().refreshRates();
}, 300);

export function getParsedFiatAmount(amountInput: string): number {
  return parseFloat(amountInput) || 0;
}

export function getActiveRatePerUsdc(
  rates: RateSnapshot,
  selectedCurrency: FiatCurrency
): number {
  const live = rates.ratesPerUsdc[selectedCurrency.code];
  if (typeof live === 'number' && live > 0) return live;
  if (selectedCurrency.code === 'USD') return 1;
  return 0;
}
