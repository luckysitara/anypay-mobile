export const Colors = {
  paperCanvas: '#FAF8F4',
  chalkSurface: '#FFFFFF',
  alabasterWell: '#F2EFE8',
  hairlineBorder: '#E3DDD2',

  espressoInk: '#171614',
  graphiteSecondary: '#625E57',
  mutedStone: '#8C867D',

  botanicalEmerald: '#4F5BF5',
  deepForestPressed: '#3D47D6',

  sageWash: '#EEF1FF',
  sageBorder: '#C7D1FE',
  emeraldOnWash: '#3B49CC',

  amberWash: '#FFF8ED',
  amberAccent: '#C46D1B',
  amberOnWash: '#8B4F13',

  crimsonWash: '#FFF1F0',
  crimsonAccent: '#BA3227',
  crimsonOnWash: '#8A241C',

  tokenSol: '#1C7C6B',
  tokenUsdc: '#2775CA',
  tokenBonk: '#D97724',
  tokenJup: '#7B61FF',
  tokenWif: '#E04EC4',
  tokenSkr: '#4F5BF5',
} as const;

export type ColorKey = keyof typeof Colors;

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
  return map[symbol] ?? Colors.crimsonAccent;
}
