import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { Colors } from '../theme/colors';
import { Fonts } from '../theme/typography';

export function GaslessBadge() {
  return (
    <View style={styles.container}>
      <Text style={styles.bolt}>{'⚡'}</Text>
      <Text style={styles.text}>Gasless {'·'} 0 SOL needed for fees</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.sageWash,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: Colors.sageBorder,
    paddingHorizontal: 12,
    paddingVertical: 6,
    alignSelf: 'flex-start',
    gap: 5,
  },
  bolt: {
    fontSize: 12,
  },
  text: {
    fontFamily: Fonts.semiBold,
    fontSize: 11,
    color: Colors.emeraldOnWash,
  },
});
