import React from 'react';
import { View, StyleSheet } from 'react-native';
import Svg, { Circle, Line } from 'react-native-svg';
import { Colors } from '../theme/colors';

export function ReceiptDivider() {
  return (
    <View style={styles.container}>
      <Svg width="100%" height={16} viewBox="0 0 320 16">
        <Circle cx={0} cy={8} r={8} fill={Colors.paperCanvas} />
        <Circle cx={320} cy={8} r={8} fill={Colors.paperCanvas} />
        <Line
          x1={12}
          y1={8}
          x2={308}
          y2={8}
          stroke={Colors.hairlineBorder}
          strokeWidth={1.5}
          strokeDasharray="6,4"
        />
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: '100%',
    height: 16,
    overflow: 'hidden',
  },
});
