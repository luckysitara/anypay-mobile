import React from 'react';
import Svg, { Defs, LinearGradient, Stop, Path, Circle } from 'react-native-svg';

interface Props {
  size?: number;
}

/**
 * AnyPay brand emblem: transparent circle with Solana emerald-to-violet
 * ring and intersecting payment flow bars.
 */
export function AnyPayLogo({ size = 36 }: Props) {
  return (
    <Svg width={size} height={size} viewBox="0 0 64 64" fill="none">
      <Defs>
        <LinearGradient id="apRing" x1="6" y1="6" x2="58" y2="58" gradientUnits="userSpaceOnUse">
          <Stop offset="0" stopColor="#14F195" />
          <Stop offset="0.55" stopColor="#00C4CC" />
          <Stop offset="1" stopColor="#9945FF" />
        </LinearGradient>
        <LinearGradient id="apEmerald" x1="16" y1="22" x2="46" y2="22" gradientUnits="userSpaceOnUse">
          <Stop offset="0" stopColor="#14F195" />
          <Stop offset="1" stopColor="#00C4CC" />
        </LinearGradient>
        <LinearGradient id="apViolet" x1="18" y1="42" x2="48" y2="42" gradientUnits="userSpaceOnUse">
          <Stop offset="0" stopColor="#6C63FF" />
          <Stop offset="1" stopColor="#9945FF" />
        </LinearGradient>
      </Defs>

      {/* Transparent circle with Solana emerald-to-violet ring */}
      <Circle cx="32" cy="32" r="29.5" fill="none" stroke="url(#apRing)" strokeWidth="2.4" />

      {/* Upper emerald speed bar */}
      <Path d="M25.5 18H46.5L39 28.5H18L25.5 18Z" fill="url(#apEmerald)" />

      {/* Lower violet counter-flow bar */}
      <Path d="M25 35.5H46L38.5 46H17.5L25 35.5Z" fill="url(#apViolet)" />

      {/* Center emerald pulse dot */}
      <Circle cx="46.2" cy="30.8" r="2.7" fill="#14F195" />
    </Svg>
  );
}
