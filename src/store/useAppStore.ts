import { create } from 'zustand';
import {
  FiatCurrency,
  FIAT_CURRENCIES,
  MerchantSettings,
  WalletSession,
  WalletToken,
  Payment,
  RateSnapshot,
} from '../types';
import { connectWallet, demoConnectResult } from '../services/wallet';
import { fetchTokenBalances } from '../services/solana';
import { fetchFiatRates, fetchTokenPrices } from '../services/coingecko';

interface AppState {
  walletSession: WalletSession;
  settings: MerchantSettings;
  rates: RateSnapshot;
  isRefreshingRates: boolean;
  customerTokens: WalletToken[];
  payments: Payment[];

  selectedCurrency: FiatCurrency;
  amountInput: string;
  chargeNote: string;

  isConnectingWallet: boolean;
  walletError: string | null;
  backendTestResult: string | null;

  setWalletSession: (session: WalletSession) => void;
  updateSettings: (fn: (s: MerchantSettings) => MerchantSettings) => void;
  setSelectedCurrency: (c: FiatCurrency) => void;
  setAmountInput: (v: string) => void;
  setChargeNote: (v: string) => void;
  onKeypadDigit: (digit: string) => void;
  onKeypadBackspace: () => void;
  onKeypadClear: () => void;
  setBackendTestResult: (r: string | null) => void;
  setIsRefreshingRates: (v: boolean) => void;
  setIsConnectingWallet: (v: boolean) => void;
  disconnectWallet: () => void;

  refreshRates: () => Promise<void>;
  refreshTokens: () => Promise<void>;
  connectRealWallet: () => Promise<void>;
  addPayment: (payment: Payment) => void;
}

const defaultWallet: WalletSession = {
  connected: false,
  publicKeyBase58: '',
  walletLabel: '',
  authToken: '',
  isNonceAuthenticated: false,
  sessionExpiresAtMillis: 0,
  hasSeekerGenesisToken: false,
};

const defaultSettings: MerchantSettings = {
  merchantName: 'My Store',
  merchantWalletAddress: '',
  backendBaseUrl: '',
  demoModeEnabled: false,
  cluster: 'devnet',
  splitEnabled: false,
  splits: [
    { label: 'Merchant', walletAddress: '', percent: 80 },
    { label: 'Platform', walletAddress: '', percent: 10 },
    { label: 'Partner', walletAddress: '', percent: 10 },
  ],
  defaultWebhookUrl: '',
  dailyFeeCapSol: 1.0,
  dailyFeeUsedSol: 0,
};

const defaultRates: RateSnapshot = {
  ratesPerUsdc: Object.fromEntries(FIAT_CURRENCIES.map((c) => [c.code, c.fallbackRatePerUsdc])),
  sourceLabel: 'Loading...',
  isLiveFromCoinGecko: false,
  updatedAtMillis: Date.now(),
};

export const useAppStore = create<AppState>((set, get) => ({
  walletSession: defaultWallet,
  settings: defaultSettings,
  rates: defaultRates,
  isRefreshingRates: false,
  customerTokens: [],
  payments: [],

  selectedCurrency: FIAT_CURRENCIES[0],
  amountInput: '0',
  chargeNote: '',

  isConnectingWallet: false,
  walletError: null,
  backendTestResult: null,

  setWalletSession: (session) => set({ walletSession: session }),

  updateSettings: (fn) =>
    set((state) => ({ settings: fn(state.settings) })),

  setSelectedCurrency: (c) =>
    set((state) => {
      const suggestedDefault = c.code === 'NGN' ? '5000' : c.code === 'PHP' ? '250' : '5';
      return {
        selectedCurrency: c,
        amountInput: parseFloat(state.amountInput) <= 0 ? suggestedDefault : state.amountInput,
      };
    }),

  setAmountInput: (v) => set({ amountInput: v }),
  setChargeNote: (v) => set({ chargeNote: v.slice(0, 64) }),

  onKeypadDigit: (digit) =>
    set((state) => {
      const current = state.amountInput;
      let next: string;
      if (digit === '.') {
        next = current.includes('.') ? current : current === '' ? '0.' : current + '.';
      } else if (current === '0') {
        next = digit;
      } else if (current.includes('.') && current.split('.')[1].length >= 2) {
        next = current;
      } else if (current.length >= 9) {
        next = current;
      } else {
        next = current + digit;
      }
      return { amountInput: next };
    }),

  onKeypadBackspace: () =>
    set((state) => ({
      amountInput: state.amountInput.length <= 1 ? '0' : state.amountInput.slice(0, -1),
    })),

  onKeypadClear: () => set({ amountInput: '0' }),

  setBackendTestResult: (r) => set({ backendTestResult: r }),
  setIsRefreshingRates: (v) => set({ isRefreshingRates: v }),
  setIsConnectingWallet: (v) => set({ isConnectingWallet: v }),

  disconnectWallet: () =>
    set({ walletSession: defaultWallet, customerTokens: [] }),

  refreshRates: async () => {
    set({ isRefreshingRates: true });
    try {
      const rates = await fetchFiatRates();
      set({ rates, isRefreshingRates: false });
    } catch {
      set({ isRefreshingRates: false });
    }
  },

  refreshTokens: async () => {
    const { walletSession, settings } = get();
    if (!walletSession.connected || !walletSession.publicKeyBase58) return;

    try {
      const rawTokens = await fetchTokenBalances(
        walletSession.publicKeyBase58,
        settings.cluster
      );

      const symbols = rawTokens.map((t) => t.symbol);
      const prices = await fetchTokenPrices(symbols);
      const priceMap = new Map(prices.map((p) => [p.symbol, p]));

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

      set({ customerTokens: enriched });
    } catch (err) {
      console.warn('Failed to fetch token balances:', err);
    }
  },

  connectRealWallet: async () => {
    const { settings } = get();
    set({ isConnectingWallet: true, walletError: null });

    try {
      if (settings.demoModeEnabled) {
        const demo = demoConnectResult();
        set({
          walletSession: {
            connected: true,
            publicKeyBase58: demo.publicKeyBase58,
            walletLabel: demo.walletLabel,
            authToken: demo.authToken,
            isNonceAuthenticated: false,
            sessionExpiresAtMillis: Date.now() + 86_400_000,
            hasSeekerGenesisToken: false,
          },
          isConnectingWallet: false,
        });
        return;
      }

      const result = await connectWallet(settings.cluster);

      if (result.success) {
        set({
          walletSession: {
            connected: true,
            publicKeyBase58: result.publicKeyBase58,
            walletLabel: result.walletLabel,
            authToken: result.authToken,
            isNonceAuthenticated: false,
            sessionExpiresAtMillis: Date.now() + 86_400_000,
            hasSeekerGenesisToken: false,
          },
          isConnectingWallet: false,
        });

        // Fetch balances after connecting
        get().refreshTokens();
      } else {
        set({
          isConnectingWallet: false,
          walletError: result.error ?? 'Failed to connect',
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
    set((state) => ({ payments: [payment, ...state.payments] })),
}));

// Auto-fetch rates on import
setTimeout(() => {
  useAppStore.getState().refreshRates();
}, 500);

export function getParsedFiatAmount(state: AppState): number {
  return parseFloat(state.amountInput) || 0;
}

export function getActiveRatePerUsdc(state: AppState): number {
  return (
    state.rates.ratesPerUsdc[state.selectedCurrency.code] ??
    state.selectedCurrency.fallbackRatePerUsdc
  );
}

export function getComputedUsdcEquivalent(state: AppState): number {
  const rate = getActiveRatePerUsdc(state);
  const amount = getParsedFiatAmount(state);
  return rate > 0 ? amount / rate : 0;
}
