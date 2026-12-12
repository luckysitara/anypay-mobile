import React from 'react';
import Svg, { Defs, LinearGradient, Stop, Rect, Path, Circle } from 'react-native-svg';

interface Props {
  size?: number;
}

/**
 * AnyPay brand emblem: obsidian dark-slate squircle with Solana emerald-to-violet
 * intersecting payment flow bars.
 */
export function AnyPayLogo({ size = 36 }: Props) {
  return (
    <Svg width={size} height={size} viewBox="0 0 64 64" fill="none">
      <Defs>
        <LinearGradient id="apBg" x1="6" y1="4" x2="58" y2="60" gradientUnits="userSpaceOnUse">
          <Stop offset="0" stopColor="#1E1D36" />
          <Stop offset="0.55" stopColor="#121222" />
          <Stop offset="1" stopColor="#090912" />
        </LinearGradient>
        <LinearGradient id="apEmerald" x1="16" y1="22" x2="46" y2="22" gradientUnits="userSpaceOnUse">
          <Stop offset="0" stopColor="#14F195" />
          <Stop offset="1" stopColor="#00C4CC" />
        </LinearGradient>
        <LinearGradient id="apViolet" x1="18" y1="42" x2="48" y2="42" gradientUnits="userSpaceOnUse">
          <Stop offset="0" stopColor="#6C63FF" />
          <Stop offset="1" stopColor="#9945FF" />
        </LinearGradient>
        <LinearGradient id="apRim" x1="0" y1="0" x2="64" y2="64" gradientUnits="userSpaceOnUse">
          <Stop offset="0" stopColor="#FFFFFF" stopOpacity="0.22" />
          <Stop offset="0.5" stopColor="#FFFFFF" stopOpacity="0.04" />
          <Stop offset="1" stopColor="#14F195" stopOpacity="0.20" />
        </LinearGradient>
      </Defs>

      {/* Obsidian squircle */}
      <Rect x="1" y="1" width="62" height="62" rx="17" fill="url(#apBg)" stroke="url(#apRim)" strokeWidth="1.5" />

      {/* Upper emerald speed bar */}
      <Path d="M25.5 18H46.5L39 28.5H18L25.5 18Z" fill="url(#apEmerald)" />

      {/* Lower violet counter-flow bar */}
      <Path d="M25 35.5H46L38.5 46H17.5L25 35.5Z" fill="url(#apViolet)" />

      {/* Center emerald pulse dot */}
      <Circle cx="46.2" cy="30.8" r="2.7" fill="#14F195" />
    </Svg>
  );
}
