import React from 'react';
import Svg, { Defs, LinearGradient, Stop, Path, Circle } from 'react-native-svg';

interface Props {
  size?: number;
}

/**
 * AnyPay brand emblem: transparent circle with subtle emerald ring and
 * emerald-to-teal intersecting payment flow bars.
 */
export function AnyPayLogo({ size = 36 }: Props) {
  return (
    <Svg width={size} height={size} viewBox="0 0 64 64" fill="none">
      <Defs>
        <LinearGradient id="apRing" x1="6" y1="6" x2="58" y2="58" gradientUnits="userSpaceOnUse">
          <Stop offset="0" stopColor="#00C48C" />
          <Stop offset="1" stopColor="#009E6D" />
        </LinearGradient>
        <LinearGradient id="apEmerald" x1="16" y1="22" x2="46" y2="22" gradientUnits="userSpaceOnUse">
          <Stop offset="0" stopColor="#00C48C" />
          <Stop offset="1" stopColor="#009E6D" />
        </LinearGradient>
        <LinearGradient id="apTeal" x1="18" y1="42" x2="48" y2="42" gradientUnits="userSpaceOnUse">
          <Stop offset="0" stopColor="#009E6D" />
          <Stop offset="1" stopColor="#14B8A6" />
        </LinearGradient>
      </Defs>

      {/* Transparent circle with crisp emerald ring */}
      <Circle cx="32" cy="32" r="29.5" fill="none" stroke="url(#apRing)" strokeWidth="2.4" />

      {/* Upper emerald flow bar */}
      <Path d="M25.5 19H46L39 29H18.5L25.5 19Z" fill="url(#apEmerald)" />

      {/* Lower counter-flow bar */}
      <Path d="M25 35.5H45.5L38.5 45.5H18L25 35.5Z" fill="url(#apTeal)" />

      {/* Accent pulse dot */}
      <Circle cx="45.8" cy="31" r="2.6" fill="#00C48C" />
    </Svg>
  );
}
