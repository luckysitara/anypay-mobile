import React from 'react';
import {
  View,
  Pressable,
  StyleSheet,
  ViewStyle,
  Animated,
} from 'react-native';
import { Colors } from '../theme/colors';
import { Radii, Spacing } from '../theme/spacing';

interface ChalkCardProps {
  children: React.ReactNode;
  style?: ViewStyle;
  onPress?: () => void;
}

export function ChalkCard({ children, style, onPress }: ChalkCardProps) {
  if (onPress) {
    const scaleAnim = React.useRef(new Animated.Value(1)).current;

    const onPressIn = () => {
      Animated.spring(scaleAnim, {
        toValue: 0.98,
        useNativeDriver: true,
        speed: 50,
        bounciness: 4,
      }).start();
    };

    const onPressOut = () => {
      Animated.spring(scaleAnim, {
        toValue: 1,
        useNativeDriver: true,
        speed: 50,
        bounciness: 4,
      }).start();
    };

    return (
      <Pressable onPress={onPress} onPressIn={onPressIn} onPressOut={onPressOut}>
        <Animated.View
          style={[styles.card, style, { transform: [{ scale: scaleAnim }] }]}
        >
          {children}
        </Animated.View>
      </Pressable>
    );
  }

  return <View style={[styles.card, style]}>{children}</View>;
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: Colors.chalkSurface,
    borderRadius: Radii.lg,
    borderWidth: 1,
    borderColor: Colors.hairlineBorder,
    padding: Spacing.xl,
  },
});
