import React, { useState } from 'react';
import { View, Image, Text, StyleSheet } from 'react-native';
import { tokenColor } from '../theme/colors';
import { Fonts } from '../theme/typography';

interface Props {
  symbol: string;
  logoUri?: string;
  size?: number;
}

export function TokenBadge({ symbol, logoUri, size = 40 }: Props) {
  const [imgFailed, setImgFailed] = useState(false);
  const color = tokenColor(symbol);
  const showImage = !!logoUri && !imgFailed;
  return (
    <View
      style={[
        styles.badge,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: color + '18',
        },
      ]}
    >
      {showImage ? (
        <Image
          source={{ uri: logoUri }}
          style={{ width: size * 0.7, height: size * 0.7, borderRadius: size * 0.35 }}
          onError={() => setImgFailed(true)}
        />
      ) : (
        <Text style={[styles.fallback, { color, fontSize: size * 0.32 }]}>
          {symbol.slice(0, 2)}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  fallback: {
    fontFamily: Fonts.bold,
  },
});
