import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { tokenColor } from '../theme/colors';
import { Fonts } from '../theme/typography';

interface Props {
  symbol: string;
  size?: number;
}

export function TokenBadge({ symbol, size = 38 }: Props) {
  const color = tokenColor(symbol);
  return (
    <View
      style={[
        styles.badge,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: color + '24',
          borderColor: color + '59',
        },
      ]}
    >
      <Text
        style={[
          styles.label,
          { color, fontSize: size * 0.28 },
        ]}
      >
        {symbol.slice(0, 3)}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
  },
  label: {
    fontFamily: Fonts.bold,
  },
});
