import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  FiatCurrency,
  FIAT_CURRENCIES,
  MerchantSettings,
  WalletSession,
  WalletToken,
  Payment,
  RateSnapshot,
} from '../types';
import { connectWallet, deauthorizeWallet } from '../services/wallet';
import {
  fetchTokenBalances,
  fetchWalletSignatures,
  OnChainSignatureSummary,
} from '../services/solana';
import {
  fetchLiveMarketSnapshot,
  TokenPriceData,
} from '../services/coingecko';

export const CALCULATOR_SYMBOLS = ['SOL', 'USDC', 'USDT', 'BONK', 'JUP', 'WIF'] as const;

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

  selectedCurrency: FiatCurrency;
  amountInput: string;
  chargeNote: string;
  hideBalances: boolean;
  settingsOpen: boolean;

  isConnectingWallet: boolean;
  walletError: string | null;
  backendTestResult: string | null;

  updateSettings: (fn: (s: MerchantSettings) => MerchantSettings) => void;
  setSelectedCurrency: (c: FiatCurrency) => void;
  setAmountInput: (v: string) => void;
  setChargeNote: (v: string) => void;
  toggleHideBalances: () => void;
  setSettingsOpen: (open: boolean) => void;
  setBackendTestResult: (r: string | null) => void;
  clearWalletError: () => void;
  disconnectWallet: () => Promise<void>;

  refreshRates: () => Promise<void>;
  refreshTokens: () => Promise<void>;
  refreshOnChainActivity: () => Promise<void>;
  refreshAll: () => Promise<void>;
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
};

const defaultSettings: MerchantSettings = {
  merchantName: 'My Store',
  merchantWalletAddress: '',
  backendBaseUrl: '',
  customRpcUrl: '',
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

      selectedCurrency: FIAT_CURRENCIES[0],
      amountInput: '0',
      chargeNote: '',
      hideBalances: false,
      settingsOpen: false,

      isConnectingWallet: false,
      walletError: null,
      backendTestResult: null,

      updateSettings: (fn) => {
        const prevCluster = get().settings.cluster;
        const prevRpc = get().settings.customRpcUrl;
        set((state) => ({ settings: fn(state.settings) }));
        const next = get().settings;
        if (
          get().walletSession.connected &&
          (next.cluster !== prevCluster || next.customRpcUrl !== prevRpc)
        ) {
          get().refreshTokens();
          get().refreshOnChainActivity();
        }
      },

      setSelectedCurrency: (c) => set({ selectedCurrency: c }),
      setAmountInput: (v) => set({ amountInput: v }),
      setChargeNote: (v) => set({ chargeNote: v.slice(0, 64) }),
      toggleHideBalances: () => set((s) => ({ hideBalances: !s.hideBalances })),
      setSettingsOpen: (open) => set({ settingsOpen: open }),
      setBackendTestResult: (r) => set({ backendTestResult: r }),
      clearWalletError: () => set({ walletError: null }),

      disconnectWallet: async () => {
        const token = get().walletSession.authToken;
        set({ walletSession: defaultWallet, customerTokens: [], onChainSignatures: [] });
        await deauthorizeWallet(token);
      },

      refreshRates: async () => {
        set({ isRefreshingRates: true });
        try {
          const symbols = Array.from(
            new Set([
              ...CALCULATOR_SYMBOLS,
              ...get().customerTokens.map((t) => t.symbol),
            ])
          );
          const snapshot = await fetchLiveMarketSnapshot(symbols);
          const marketObj: Record<string, TokenPriceData> = { ...get().marketPrices };
          for (const p of snapshot.prices) {
            marketObj[p.symbol] = p;
          }

          // Re-enrich existing wallet tokens with fresh USD prices
          const updatedTokens = get().customerTokens.map((t) => {
            const p = marketObj[t.symbol];
            if (!p) return t;
            return {
              ...t,
              usdPrice: p.usdPrice,
              usdBalance: t.balance * p.usdPrice,
              change24hPct: p.change24hPct,
            };
          });

          set({
            rates: snapshot.rates,
            marketPrices: marketObj,
            customerTokens: updatedTokens,
            isRefreshingRates: false,
            networkError: null,
          });
        } catch (err: any) {
          const msg = String(err?.message ?? '');
          const friendly =
            msg.includes('Network request failed') || msg.includes('Failed to fetch')
              ? 'No internet connection. Turn off Airplane Mode or connect Wi-Fi.'
              : `Live rates unavailable (${msg || 'network error'})`;
          set({
            isRefreshingRates: false,
            networkError: friendly,
          });
        }
      },

      refreshTokens: async () => {
        const { walletSession, settings } = get();
        if (!walletSession.connected || !walletSession.publicKeyBase58) return;

        set({ isLoadingTokens: true });
        try {
          const rawTokens = await fetchTokenBalances(
            walletSession.publicKeyBase58,
            settings.cluster,
            settings.customRpcUrl
          );

          const hasSeeker = rawTokens.some((t) => t.isSeekerGenesisToken);
          let marketObj = { ...get().marketPrices };

          try {
            const symbols = Array.from(
              new Set([...rawTokens.map((t) => t.symbol), ...CALCULATOR_SYMBOLS])
            );
            const snap = await fetchLiveMarketSnapshot(symbols);
            for (const p of snap.prices) {
              marketObj[p.symbol] = p;
            }
            set({ rates: snap.rates });
          } catch {
            // Keep existing cached live prices if CoinGecko hiccups
          }

          const enriched = rawTokens.map((token) => {
            const price = marketObj[token.symbol];
            if (price) {
              return {
                ...token,
                usdPrice: price.usdPrice,
                usdBalance: token.balance * price.usdPrice,
                change24hPct: price.change24hPct,
              };
            }
            return token;
          });

          set((state) => ({
            customerTokens: enriched,
            marketPrices: marketObj,
            isLoadingTokens: false,
            networkError: null,
            walletSession: {
              ...state.walletSession,
              hasSeekerGenesisToken: hasSeeker,
            },
          }));
        } catch (err: any) {
          const msg = String(err?.message ?? '');
          const friendly =
            msg.includes('Network request failed') || msg.includes('Failed to fetch')
              ? 'No internet connection. Turn off Airplane Mode or connect Wi-Fi.'
              : `Solana RPC error: ${msg || 'unable to load balances'}`;
          set({
            isLoadingTokens: false,
            networkError: friendly,
          });
        }
      },

      refreshOnChainActivity: async () => {
        const { walletSession, settings } = get();
        if (!walletSession.connected || !walletSession.publicKeyBase58) return;
        const sigs = await fetchWalletSignatures(
          walletSession.publicKeyBase58,
          settings.cluster,
          settings.customRpcUrl,
          15
        );
        set({ onChainSignatures: sigs });
      },

      refreshAll: async () => {
        await Promise.all([
          get().refreshRates(),
          get().refreshTokens(),
          get().refreshOnChainActivity(),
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
            set({
              walletSession: {
                connected: true,
                publicKeyBase58: result.publicKeyBase58,
                walletLabel: result.walletLabel,
                authToken: result.authToken,
                sessionExpiresAtMillis: Date.now() + 86_400_000,
                hasSeekerGenesisToken: false,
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
      name: 'anypay-mobile-storage-v2',
      storage: createJSONStorage(() => AsyncStorage),
      partialize: (state) => ({
        settings: state.settings,
        payments: state.payments,
        selectedCurrency: state.selectedCurrency,
        walletSession: state.walletSession,
        hideBalances: state.hideBalances,
        rates: state.rates,
        marketPrices: state.marketPrices,
      }),
    }
  )
);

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
