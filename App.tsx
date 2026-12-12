import 'react-native-get-random-values';
import 'react-native-url-polyfill/auto';
import { Buffer } from 'buffer';
if (typeof global.Buffer === 'undefined') {
  (global as any).Buffer = Buffer;
}

import React, { useCallback } from 'react';
import { View, Text, StyleSheet, StatusBar } from 'react-native';
import { NavigationContainer, DefaultTheme } from '@react-navigation/native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { useFonts } from 'expo-font';
import {
  PlusJakartaSans_400Regular,
  PlusJakartaSans_500Medium,
  PlusJakartaSans_600SemiBold,
  PlusJakartaSans_700Bold,
  PlusJakartaSans_800ExtraBold,
} from '@expo-google-fonts/plus-jakarta-sans';
import {
  JetBrainsMono_400Regular,
  JetBrainsMono_700Bold,
} from '@expo-google-fonts/jetbrains-mono';
import * as SplashScreen from 'expo-splash-screen';

import { Colors, Gradients } from './src/theme/colors';
import { Fonts } from './src/theme/typography';
import { useAppStore } from './src/store/useAppStore';
import {
  ScanIcon,
  ChargeIcon,
  WalletIcon,
  ActivityIcon,
  SettingsIcon,
} from './src/components/Icons';
import { PayScreen } from './src/screens/PayScreen';
import { ChargeScreen } from './src/screens/ChargeScreen';
import { WalletScreen } from './src/screens/WalletScreen';
import { ActivityScreen } from './src/screens/ActivityScreen';
import { SettingsScreen } from './src/screens/SettingsScreen';

SplashScreen.preventAutoHideAsync();

export type RootTabParamList = {
  Pay: undefined;
  Charge: undefined;
  Wallet: undefined;
  Activity: undefined;
  Settings: undefined;
};

const Tab = createBottomTabNavigator<RootTabParamList>();

const AppTheme = {
  ...DefaultTheme,
  colors: {
    ...DefaultTheme.colors,
    background: Colors.bg,
    card: Colors.bg,
    border: Colors.border,
    text: Colors.textPrimary,
  },
};

function TopBar() {
  const insets = useSafeAreaInsets();
  const cluster = useAppStore((s) => s.settings.cluster);
  const isDevnet = cluster === 'devnet';

  return (
    <View style={[styles.topBar, { paddingTop: insets.top + 8 }]}>
      <View style={styles.brandRow}>
        <LinearGradient
          colors={[...Gradients.accent]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.brandMark}
        >
          <Text style={styles.brandLetter}>A</Text>
        </LinearGradient>
        <Text style={styles.brandName}>AnyPay</Text>
      </View>

      <View
        style={[
          styles.networkPill,
          isDevnet ? styles.networkPillDevnet : styles.networkPillMainnet,
        ]}
      >
        <View
          style={[
            styles.liveDot,
            { backgroundColor: isDevnet ? Colors.amber : Colors.green },
          ]}
        />
        <Text
          style={[
            styles.networkLabel,
            { color: isDevnet ? Colors.amber : Colors.greenDark },
          ]}
        >
          {isDevnet ? 'Solana Devnet' : 'Solana Mainnet'}
        </Text>
      </View>
    </View>
  );
}

function renderTabIcon(routeName: keyof RootTabParamList, color: string) {
  switch (routeName) {
    case 'Pay':
      return <ScanIcon size={21} color={color} />;
    case 'Charge':
      return <ChargeIcon size={21} color={color} />;
    case 'Wallet':
      return <WalletIcon size={21} color={color} />;
    case 'Activity':
      return <ActivityIcon size={21} color={color} />;
    case 'Settings':
      return <SettingsIcon size={21} color={color} />;
  }
}

function AppContent() {
  const insets = useSafeAreaInsets();
  const bottomPadding = Math.max(insets.bottom, 10);

  return (
    <View style={styles.root}>
      <StatusBar barStyle="dark-content" backgroundColor={Colors.bg} />
      <TopBar />
      <NavigationContainer theme={AppTheme}>
        <Tab.Navigator
          screenOptions={({ route }) => ({
            headerShown: false,
            tabBarStyle: [
              styles.tabBar,
              {
                height: 58 + bottomPadding,
                paddingBottom: bottomPadding,
              },
            ],
            tabBarActiveTintColor: Colors.accent,
            tabBarInactiveTintColor: Colors.textMuted,
            tabBarLabelStyle: styles.tabLabel,
            tabBarIcon: ({ color }) => renderTabIcon(route.name, color),
          })}
        >
          <Tab.Screen name="Pay" component={PayScreen} />
          <Tab.Screen name="Charge" component={ChargeScreen} />
          <Tab.Screen name="Wallet" component={WalletScreen} />
          <Tab.Screen name="Activity" component={ActivityScreen} />
          <Tab.Screen name="Settings" component={SettingsScreen} />
        </Tab.Navigator>
      </NavigationContainer>
    </View>
  );
}

export default function App() {
  const [fontsLoaded] = useFonts({
    PlusJakartaSans_400Regular,
    PlusJakartaSans_500Medium,
    PlusJakartaSans_600SemiBold,
    PlusJakartaSans_700Bold,
    PlusJakartaSans_800ExtraBold,
    JetBrainsMono_400Regular,
    JetBrainsMono_700Bold,
  });

  const onLayoutRootView = useCallback(async () => {
    if (fontsLoaded) {
      await SplashScreen.hideAsync();
    }
  }, [fontsLoaded]);

  if (!fontsLoaded) return null;

  return (
    <SafeAreaProvider onLayout={onLayoutRootView}>
      <AppContent />
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: Colors.bg,
  },
  topBar: {
    backgroundColor: Colors.bg,
    paddingHorizontal: 20,
    paddingBottom: 10,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  brandMark: {
    width: 36,
    height: 36,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandLetter: {
    fontFamily: Fonts.extraBold,
    fontSize: 18,
    color: '#FFFFFF',
  },
  brandName: {
    fontFamily: Fonts.bold,
    fontSize: 21,
    color: Colors.textPrimary,
    letterSpacing: -0.3,
  },
  networkPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 20,
    borderWidth: 1,
  },
  networkPillMainnet: {
    backgroundColor: Colors.greenBg,
    borderColor: 'rgba(0,168,119,0.22)',
  },
  networkPillDevnet: {
    backgroundColor: Colors.amberBg,
    borderColor: 'rgba(217,119,6,0.25)',
  },
  liveDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  networkLabel: {
    fontFamily: Fonts.semiBold,
    fontSize: 12,
  },
  tabBar: {
    backgroundColor: Colors.bgCard,
    borderTopWidth: 1,
    borderTopColor: Colors.border,
    paddingTop: 8,
  },
  tabLabel: {
    fontFamily: Fonts.semiBold,
    fontSize: 10,
    marginTop: 2,
  },
});
