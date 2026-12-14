import React, { useEffect, useState } from 'react';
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

  // Reset error state whenever a new logoUri arrives
  useEffect(() => {
    setImgFailed(false);
  }, [logoUri]);

  const color = tokenColor(symbol);
  const showImage = Boolean(logoUri && /^https?:\/\//i.test(logoUri) && !imgFailed);

  return (
    <View
      style={[
        styles.badge,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: showImage ? 'transparent' : color + '18',
        },
      ]}
    >
      {showImage ? (
        <Image
          source={{ uri: logoUri }}
          resizeMode="cover"
          style={{ width: size, height: size, borderRadius: size / 2 }}
          onError={() => setImgFailed(true)}
        />
      ) : (
        <Text style={[styles.fallback, { color, fontSize: size * 0.34 }]}>
          {symbol.slice(0, 2).toUpperCase()}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  fallback: {
    fontFamily: Fonts.bold,
  },
});
