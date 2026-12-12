export const Colors = {
  // Obsidian dark surfaces (OPay-inspired)
  bg: '#0B0D12',
  bgCard: '#151821',
  bgCardLight: '#1E2230',
  bgInput: '#1C202D',
  bgElevated: '#1A1E2B',

  // Borders
  border: 'rgba(255,255,255,0.07)',
  borderLight: 'rgba(255,255,255,0.14)',

  // Text on dark surfaces
  white: '#FFFFFF',
  textPrimary: '#F7F8FC',
  textSecondary: '#A4AAC0',
  textMuted: '#6E758E',
  textOnAccent: '#061510',

  // Text & chrome on vibrant emerald / hero cards
  onEmeraldPrimary: '#062016',
  onEmeraldSecondary: 'rgba(6,32,22,0.78)',
  onEmeraldPillBg: 'rgba(6,32,22,0.12)',
  onEmeraldBorder: 'rgba(6,32,22,0.20)',

  // Text on dark hero cards
  onDarkPrimary: '#FFFFFF',
  onDarkSecondary: 'rgba(255,255,255,0.82)',
  onDarkMuted: 'rgba(255,255,255,0.65)',
  onDarkPillBg: 'rgba(255,255,255,0.12)',
  onDarkBorder: 'rgba(255,255,255,0.20)',

  // Primary Brand Emerald (OPay + Solana Emerald)
  emerald: '#16E08D',
  emeraldDark: '#00B871',
  emeraldBg: 'rgba(22,224,141,0.14)',

  // Secondary Brand Accent (Solana Violet/Indigo)
  accentStart: '#16E08D',
  accentEnd: '#00C48C',
  accent: '#16E08D',
  accentBg: 'rgba(22,224,141,0.14)',
  violet: '#8B5CF6',
  violetBg: 'rgba(139,92,246,0.15)',

  // Green / positive
  green: '#16E08D',
  greenBright: '#16E08D',
  greenBg: 'rgba(22,224,141,0.14)',
  greenDark: '#00B871',

  // Red / negative
  red: '#FF5C6C',
  redBg: 'rgba(255,92,108,0.14)',

  // Amber / warning / devnet
  amber: '#F59E0B',
  amberBg: 'rgba(245,158,11,0.15)',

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
  emeraldCard: ['#22E89B', '#12CE82', '#09B370'] as const,
  // Primary CTA button gradient (bright emerald)
  accent: ['#1CE694', '#00C27A'] as const,
  // Secondary violet/indigo gradient
  violet: ['#7C5CFF', '#9945FF'] as const,
  // Subtle dark card elevation
  card: ['#191D29', '#131620'] as const,
  balanceCard: ['#1A2836', '#141B29', '#101420'] as const,
  greenAccent: ['#1CE694', '#00B894'] as const,
} as const;

export const Shadows = {
  soft: {
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.22,
    shadowRadius: 10,
    elevation: 3,
  },
  medium: {
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.32,
    shadowRadius: 16,
    elevation: 6,
  },
  glow: {
    shadowColor: '#16E08D',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.22,
    shadowRadius: 16,
    elevation: 6,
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
