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
  fetchFiatRates,
  fetchTokenPrices,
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
  refreshMarketPrices: () => Promise<void>;
  refreshTokens: () => Promise<void>;
  refreshOnChainActivity: () => Promise<void>;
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
  ratesPerUsdc: Object.fromEntries(FIAT_CURRENCIES.map((c) => [c.code, c.fallbackRatePerUsdc])),
  sourceLabel: 'Loading...',
  isLiveFromCoinGecko: false,
  updatedAtMillis: Date.now(),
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
          const [rates] = await Promise.all([
            fetchFiatRates(),
            get().refreshMarketPrices(),
          ]);
          set({ rates, isRefreshingRates: false });
        } catch {
          set({ isRefreshingRates: false });
        }
      },

      refreshMarketPrices: async () => {
        try {
          const prices = await fetchTokenPrices([...CALCULATOR_SYMBOLS]);
          if (prices.length === 0) return;
          const map: Record<string, TokenPriceData> = {};
          for (const p of prices) {
            map[p.symbol] = p;
          }
          set({ marketPrices: map });
        } catch {
          // Keep existing cached prices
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
          const symbols = Array.from(
            new Set([...rawTokens.map((t) => t.symbol), ...CALCULATOR_SYMBOLS])
          );
          const prices = await fetchTokenPrices(symbols);
          const priceMap = new Map(prices.map((p) => [p.symbol, p]));

          const marketObj: Record<string, TokenPriceData> = { ...get().marketPrices };
          for (const p of prices) {
            marketObj[p.symbol] = p;
          }

          const enriched = rawTokens.map((token) => {
            const price = priceMap.get(token.symbol);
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
            walletSession: {
              ...state.walletSession,
              hasSeekerGenesisToken: hasSeeker,
            },
          }));
        } catch {
          set({ isLoadingTokens: false });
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

            await Promise.all([get().refreshTokens(), get().refreshOnChainActivity()]);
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
      name: 'anypay-mobile-storage-v1',
      storage: createJSONStorage(() => AsyncStorage),
      partialize: (state) => ({
        settings: state.settings,
        payments: state.payments,
        selectedCurrency: state.selectedCurrency,
        walletSession: state.walletSession,
        hideBalances: state.hideBalances,
      }),
    }
  )
);

// Auto-fetch live CoinGecko rates & token prices on startup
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
  return rates.ratesPerUsdc[selectedCurrency.code] ?? selectedCurrency.fallbackRatePerUsdc;
}
