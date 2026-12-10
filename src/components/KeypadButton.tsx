import React from 'react';
import {
  Pressable,
  Text,
  StyleSheet,
  Animated,
  View,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import { Colors } from '../theme/colors';
import { Fonts } from '../theme/typography';
import { Radii } from '../theme/spacing';

interface Props {
  label: string;
  onPress: () => void;
  onLongPress?: () => void;
  isBackspace?: boolean;
}

export function KeypadButton({ label, onPress, onLongPress, isBackspace }: Props) {
  const scaleAnim = React.useRef(new Animated.Value(1)).current;

  const handlePressIn = () => {
    Animated.spring(scaleAnim, {
      toValue: 0.94,
      useNativeDriver: true,
      speed: 50,
      bounciness: 4,
    }).start();
  };

  const handlePressOut = () => {
    Animated.spring(scaleAnim, {
      toValue: 1,
      useNativeDriver: true,
      speed: 50,
      bounciness: 4,
    }).start();
  };

  const handlePress = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    onPress();
  };

  const handleLongPress = () => {
    if (onLongPress) {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      onLongPress();
    }
  };

  return (
    <Pressable
      onPress={handlePress}
      onLongPress={handleLongPress}
      onPressIn={handlePressIn}
      onPressOut={handlePressOut}
      style={styles.pressable}
    >
      <Animated.View
        style={[
          styles.button,
          isBackspace && styles.backspaceButton,
          { transform: [{ scale: scaleAnim }] },
        ]}
      >
        {isBackspace ? (
          <Text style={styles.backspaceIcon}>{'⌫'}</Text>
        ) : (
          <Text style={styles.label}>{label}</Text>
        )}
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pressable: {
    flex: 1,
  },
  button: {
    height: 58,
    borderRadius: Radii.md,
    backgroundColor: Colors.chalkSurface,
    borderWidth: 1,
    borderColor: Colors.hairlineBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  backspaceButton: {
    backgroundColor: Colors.alabasterWell,
  },
  label: {
    fontFamily: Fonts.semiBold,
    fontSize: 24,
    color: Colors.espressoInk,
  },
  backspaceIcon: {
    fontSize: 22,
    color: Colors.espressoInk,
  },
});
