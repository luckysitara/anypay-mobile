export interface KnownToken {
  symbol: string;
  name: string;
  logoUri: string;
  decimals: number;
  isSeekerGenesisToken?: boolean;
}

export const NATIVE_SOL_MINT = 'So11111111111111111111111111111111111111112';

export const KNOWN_MINTS: Record<string, KnownToken> = {
  [NATIVE_SOL_MINT]: {
    symbol: 'SOL',
    name: 'Solana',
    logoUri: 'https://assets.coingecko.com/coins/images/4128/small/solana.png',
    decimals: 9,
  },
  EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v: {
    symbol: 'USDC',
    name: 'USD Coin',
    logoUri: 'https://assets.coingecko.com/coins/images/6319/small/usdc.png',
    decimals: 6,
  },
  '4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU': {
    symbol: 'USDC',
    name: 'USD Coin (Devnet)',
    logoUri: 'https://assets.coingecko.com/coins/images/6319/small/usdc.png',
    decimals: 6,
  },
  Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB: {
    symbol: 'USDT',
    name: 'Tether',
    logoUri: 'https://assets.coingecko.com/coins/images/325/small/Tether.png',
    decimals: 6,
  },
  DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263: {
    symbol: 'BONK',
    name: 'Bonk',
    logoUri: 'https://assets.coingecko.com/coins/images/28600/small/bonk.jpg',
    decimals: 5,
  },
  JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN: {
    symbol: 'JUP',
    name: 'Jupiter',
    logoUri: 'https://assets.coingecko.com/coins/images/34188/small/jup.png',
    decimals: 6,
  },
  EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm: {
    symbol: 'WIF',
    name: 'dogwifhat',
    logoUri: 'https://assets.coingecko.com/coins/images/33566/small/dogwifhat.jpg',
    decimals: 6,
  },
  BPxxfRCXkUVhig4HS1Lh7kZqV6SPJhzfEk4x6fVBjPCy: {
    symbol: 'BP',
    name: 'Backpack',
    logoUri: 'https://static.datapi.jup.ag/token-icons/2336683fadbe8e29c80aa89749602226145d97673ea0f05e5e791313c3409f48.webp',
    decimals: 9,
  },
  BPSoLzmLQn47EP5aa7jmFngRL8KC3TWAeAwXwZD8ip3P: {
    symbol: 'bpSOL',
    name: 'Backpack Staked SOL',
    logoUri: 'https://static.datapi.jup.ag/token-icons/608a23db8160ed1a7cd6efef4b99107be4a44d6dcb51008024a93c2d8bc55237.webp',
    decimals: 9,
  },
  J1toso1uCk3RLmjorhTtrVwY9HJ7X8V9yYac6Y7kGCPn: {
    symbol: 'JitoSOL',
    name: 'Jito Staked SOL',
    logoUri: 'https://static.datapi.jup.ag/token-icons/86932ec91f48cf380c8b694112b68ec9c18528deecfb82b11a88dadd927c2c6e.webp',
    decimals: 9,
  },
  SKRbvo6Gf7GondiT3BbTfuRDPqLWei4j2Qy2NPGZhW3: {
    symbol: 'SKR',
    name: 'Seeker',
    logoUri: 'https://static.datapi.jup.ag/token-icons/d7608795fa6ebae8109b54b8b6b693c7376e6c8b5e17a97334344f0f1363a14d.webp',
    decimals: 6,
  },
  SKRzR7HrgiKwTBQCMXGrPAMzo8H7pMFNhQzAjP6irCo: {
    symbol: 'SKR',
    name: 'Seeker Genesis',
    logoUri: 'https://arweave.net/MJrDkiJTmXMg1V6_YGcaGBit3dEbUfFCJnUbmBaRO64',
    decimals: 0,
    isSeekerGenesisToken: true,
  },
};
