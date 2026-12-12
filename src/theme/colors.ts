export const Colors = {
  // Crisp Light Mode surfaces (OPay light-mode inspired)
  bg: '#F4F6F9',
  bgCard: '#FFFFFF',
  bgCardLight: '#EEF1F6',
  bgInput: '#F2F4F8',
  bgElevated: '#FFFFFF',

  // Borders
  border: 'rgba(17,24,39,0.07)',
  borderLight: 'rgba(17,24,39,0.13)',

  // Text on light surfaces
  white: '#FFFFFF',
  textPrimary: '#111827',
  textSecondary: '#4B5568',
  textMuted: '#7C869B',
  textOnAccent: '#FFFFFF',

  // Text & chrome on vibrant emerald hero cards (crisp white on emerald)
  onEmeraldPrimary: '#FFFFFF',
  onEmeraldSecondary: 'rgba(255,255,255,0.88)',
  onEmeraldPillBg: 'rgba(255,255,255,0.20)',
  onEmeraldBorder: 'rgba(255,255,255,0.34)',

  // Text on dark-accent summary cards
  onDarkPrimary: '#FFFFFF',
  onDarkSecondary: 'rgba(255,255,255,0.86)',
  onDarkMuted: 'rgba(255,255,255,0.72)',
  onDarkPillBg: 'rgba(255,255,255,0.16)',
  onDarkBorder: 'rgba(255,255,255,0.26)',

  // Primary Brand Emerald (OPay + Solana Emerald)
  emerald: '#09BE74',
  emeraldDark: '#059B5E',
  emeraldBg: 'rgba(9,190,116,0.11)',

  // Primary & Secondary Accents
  accentStart: '#0FD182',
  accentEnd: '#05AC69',
  accent: '#09BE74',
  accentBg: 'rgba(9,190,116,0.11)',
  violet: '#7C5CFF',
  violetBg: 'rgba(124,92,255,0.11)',

  // Green / positive
  green: '#09BE74',
  greenBright: '#14F195',
  greenBg: 'rgba(9,190,116,0.11)',
  greenDark: '#048A54',

  // Red / negative
  red: '#E03E45',
  redBg: 'rgba(224,62,69,0.10)',

  // Amber / warning / devnet
  amber: '#D97706',
  amberBg: 'rgba(217,119,6,0.12)',

  // Solana brand
  solanaGreen: '#14F195',
  solanaPurple: '#9945FF',

  // Token brand colors
  tokenSol: '#14F195',
  tokenUsdc: '#2775CA',
  tokenUsdt: '#26A17B',
  tokenBonk: '#F59E0B',
  tokenJup: '#9945FF',
  tokenWif: '#E04EC4',
  tokenSkr: '#14F195',
} as const;

export type ColorKey = keyof typeof Colors;

export const Gradients = {
  // Vibrant OPay-style emerald balance card
  emeraldCard: ['#12D686', '#09BE74', '#05A362'] as const,
  // Primary CTA button gradient (bright emerald)
  accent: ['#10CF80', '#06B16C'] as const,
  // Secondary violet/indigo gradient
  violet: ['#6D5BFF', '#8B5CF6'] as const,
  // Clean light card gradient
  card: ['#FFFFFF', '#F9FAFC'] as const,
  // Deep teal-emerald merchant volume card
  balanceCard: ['#0D9B64', '#087F52', '#066642'] as const,
  greenAccent: ['#10CF80', '#06B16C'] as const,
} as const;

export const Shadows = {
  soft: {
    shadowColor: '#111827',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 10,
    elevation: 2,
  },
  medium: {
    shadowColor: '#05A362',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.14,
    shadowRadius: 16,
    elevation: 5,
  },
  glow: {
    shadowColor: '#09BE74',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.20,
    shadowRadius: 10,
    elevation: 4,
  },
} as const;

export function tokenColor(symbol: string): string {
  const map: Record<string, string> = {
    SOL: Colors.tokenSol,
    USDC: Colors.tokenUsdc,
    USDT: Colors.tokenUsdt,
    BONK: Colors.tokenBonk,
    JUP: Colors.tokenJup,
    WIF: Colors.tokenWif,
    SKR: Colors.tokenSkr,
  };
  return map[symbol] ?? Colors.accent;
}
