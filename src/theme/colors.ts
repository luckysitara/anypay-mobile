export const Colors = {
  // Light backgrounds
  bg: '#F5F5FA',
  bgCard: '#FFFFFF',
  bgCardLight: '#F0F0F8',
  bgInput: '#F0F0F8',
  bgElevated: '#FFFFFF',

  // Borders
  border: 'rgba(0,0,0,0.06)',
  borderLight: 'rgba(0,0,0,0.1)',

  // Text
  white: '#FFFFFF',
  textPrimary: '#1A1A2E',
  textSecondary: '#6E6E82',
  textMuted: '#9C9CB0',
  textOnAccent: '#FFFFFF',

  // Gradient accent (purple-blue)
  accentStart: '#5B6CFF',
  accentEnd: '#8B5CF6',
  accent: '#6C63FF',

  // Green / positive
  green: '#00C48C',
  greenBg: 'rgba(0,196,140,0.1)',
  greenDark: '#00A877',

  // Red / negative
  red: '#FF5A5F',
  redBg: 'rgba(255,90,95,0.08)',

  // Amber / warning
  amber: '#FF9F43',
  amberBg: 'rgba(255,159,67,0.08)',

  // Solana brand
  solanaGreen: '#14F195',
  solanaPurple: '#9945FF',

  // Legacy aliases
  paperCanvas: '#F5F5FA',
  chalkSurface: '#FFFFFF',
  alabasterWell: '#F0F0F8',
  hairlineBorder: 'rgba(0,0,0,0.06)',
  espressoInk: '#1A1A2E',
  graphiteSecondary: '#6E6E82',
  mutedStone: '#9C9CB0',
  botanicalEmerald: '#00C48C',
  deepForestPressed: '#00A877',
  sageWash: 'rgba(0,196,140,0.1)',
  sageBorder: 'rgba(0,196,140,0.2)',
  emeraldOnWash: '#00C48C',
  amberWash: 'rgba(255,159,67,0.08)',
  amberAccent: '#FF9F43',
  amberOnWash: '#FF9F43',
  crimsonWash: 'rgba(255,90,95,0.08)',
  crimsonAccent: '#FF5A5F',
  crimsonOnWash: '#FF5A5F',
  borderSubtle: 'rgba(0,0,0,0.06)',
  activeBg: '#F0F0F8',
  activeGreenBg: 'rgba(0,196,140,0.1)',

  // Token colors
  tokenSol: '#14F195',
  tokenUsdc: '#2775CA',
  tokenBonk: '#F59E0B',
  tokenJup: '#9945FF',
  tokenWif: '#E04EC4',
  tokenSkr: '#14F195',
} as const;

export type ColorKey = keyof typeof Colors;

export const Gradients = {
  accent: ['#5B6CFF', '#8B5CF6'] as const,
  card: ['#FFFFFF', '#F8F8FF'] as const,
  balanceCard: ['#4B3F9E', '#2D2470', '#1A1650'] as const,
  greenAccent: ['#00C48C', '#00B4D8'] as const,
} as const;

export const Shadows = {
  soft: {
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 2,
  },
  medium: {
    shadowColor: '#5B6CFF',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.08,
    shadowRadius: 16,
    elevation: 4,
  },
  glow: {
    shadowColor: '#6C63FF',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.15,
    shadowRadius: 20,
    elevation: 6,
  },
} as const;

export function tokenColor(symbol: string): string {
  const map: Record<string, string> = {
    SOL: Colors.tokenSol,
    USDC: Colors.tokenUsdc,
    USDT: Colors.tokenUsdc,
    BONK: Colors.tokenBonk,
    JUP: Colors.tokenJup,
    WIF: Colors.tokenWif,
    SKR: Colors.tokenSkr,
  };
  return map[symbol] ?? Colors.accent;
}
