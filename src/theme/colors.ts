export const Colors = {
  // Light backgrounds
  bg: '#F5F5FA',
  bgCard: '#FFFFFF',
  bgCardLight: '#EFEFF7',
  bgInput: '#F0F0F8',
  bgElevated: '#FFFFFF',

  // Borders
  border: 'rgba(26,26,46,0.08)',
  borderLight: 'rgba(26,26,46,0.14)',

  // Text on light surfaces
  white: '#FFFFFF',
  textPrimary: '#1A1A2E',
  textSecondary: '#5A5A72',
  textMuted: '#7E7E96',
  textOnAccent: '#FFFFFF',

  // Text & chrome on dark gradient cards (high contrast)
  onDarkPrimary: '#FFFFFF',
  onDarkSecondary: 'rgba(255,255,255,0.82)',
  onDarkMuted: 'rgba(255,255,255,0.68)',
  onDarkPillBg: 'rgba(255,255,255,0.14)',
  onDarkBorder: 'rgba(255,255,255,0.22)',

  // Gradient accent (indigo-violet)
  accentStart: '#5B6CFF',
  accentEnd: '#7C5CFF',
  accent: '#5B6CFF',
  accentBg: 'rgba(91,108,255,0.10)',

  // Green / positive (WCAG AA on light & dark)
  green: '#00A877',
  greenBright: '#14F195',
  greenBg: 'rgba(0,168,119,0.12)',
  greenDark: '#008A62',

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
  accent: ['#5B6CFF', '#7C5CFF'] as const,
  card: ['#FFFFFF', '#F8F8FF'] as const,
  balanceCard: ['#4338CA', '#2E2578', '#1A1648'] as const,
  greenAccent: ['#00A877', '#00B4D8'] as const,
} as const;

export const Shadows = {
  soft: {
    shadowColor: '#1A1A2E',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 10,
    elevation: 2,
  },
  medium: {
    shadowColor: '#4338CA',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.12,
    shadowRadius: 18,
    elevation: 5,
  },
  glow: {
    shadowColor: '#5B6CFF',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.18,
    shadowRadius: 20,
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
