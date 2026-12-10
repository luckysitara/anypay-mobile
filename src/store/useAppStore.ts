import { create } from 'zustand';
import {
  FiatCurrency,
  FIAT_CURRENCIES,
  MerchantSettings,
  WalletSession,
  WalletToken,
  Payment,
  RateSnapshot,
  MOCK_TOKENS,
  MOCK_PAYMENTS,
} from '../types';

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
  merchantName: 'Lagos Coffee Co.',
  merchantWalletAddress: 'Merch7x9K2mR4vQ8nL5tW3pC6jD1fH9sB2uE4gK8v',
  backendBaseUrl: '',
  demoModeEnabled: true,
  cluster: 'devnet',
  splitEnabled: false,
  splits: [
    { label: 'Merchant', walletAddress: 'Merch7x9K2mR4vQ8nL5tW3pC6jD1fH9sB2uE4gK8v', percent: 80 },
    { label: 'Platform', walletAddress: '', percent: 10 },
    { label: 'Partner', walletAddress: '', percent: 10 },
  ],
  defaultWebhookUrl: '',
  dailyFeeCapSol: 1.0,
  dailyFeeUsedSol: 0.023,
};

const defaultRates: RateSnapshot = {
  ratesPerUsdc: Object.fromEntries(FIAT_CURRENCIES.map((c) => [c.code, c.fallbackRatePerUsdc])),
  sourceLabel: 'CoinGecko',
  isLiveFromCoinGecko: false,
  updatedAtMillis: Date.now(),
};

export const useAppStore = create<AppState>((set) => ({
  walletSession: defaultWallet,
  settings: defaultSettings,
  rates: defaultRates,
  isRefreshingRates: false,
  customerTokens: MOCK_TOKENS,
  payments: MOCK_PAYMENTS,

  selectedCurrency: FIAT_CURRENCIES[0],
  amountInput: '5000',
  chargeNote: '',

  isConnectingWallet: false,
  backendTestResult: null,

  setWalletSession: (session) => set({ walletSession: session }),

  updateSettings: (fn) =>
    set((state) => ({ settings: fn(state.settings) })),

  setSelectedCurrency: (c) =>
    set((state) => {
      const suggestedDefault = c.code === 'NGN' ? '5000' : c.code === 'PHP' ? '250' : '5.00';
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
    set({
      walletSession: defaultWallet,
    }),
}));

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
