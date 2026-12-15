import './src/polyfills';

import React, { useEffect } from 'react';
import { View, Text, StyleSheet, StatusBar, Pressable, Modal, Linking } from 'react-native';
import {
  NavigationContainer,
  DefaultTheme,
  createNavigationContainerRef,
} from '@react-navigation/native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFonts } from 'expo-font';
import * as Haptics from 'expo-haptics';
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

import { Colors } from './src/theme/colors';
import { Fonts } from './src/theme/typography';
import { useAppStore } from './src/store/useAppStore';
import { AnyPayLogo } from './src/components/AnyPayLogo';
import { shortenAddress } from './src/services/wallet';
import {
  HomeIcon,
  ScanIcon,
  ChargeIcon,
  CalculatorIcon,
  ActivityIcon,
  SettingsIcon,
  BellIcon,
} from './src/components/Icons';
import { HomeScreen } from './src/screens/HomeScreen';
import { PayScreen } from './src/screens/PayScreen';
import { ChargeScreen } from './src/screens/ChargeScreen';
import { ConvertScreen } from './src/screens/ConvertScreen';
import { ActivityScreen } from './src/screens/ActivityScreen';
import { AlertsScreen } from './src/screens/AlertsScreen';
import { SettingsScreen } from './src/screens/SettingsScreen';
import { OnboardingScreen } from './src/screens/OnboardingScreen';
import { registerForPushNotifications } from './src/services/notifications';

SplashScreen.preventAutoHideAsync();

export type RootTabParamList = {
  Home: undefined;
  Pay: { autoScan?: boolean; scanNonce?: number; nfcUri?: string } | undefined;
  Charge: undefined;
  Alerts: undefined;
  Convert: undefined;
  Activity: undefined;
};

const Tab = createBottomTabNavigator<RootTabParamList>();
const navigationRef = createNavigationContainerRef<RootTabParamList>();

const AppTheme = {
  ...DefaultTheme,
  colors: {
    ...DefaultTheme.colors,
    background: Colors.bg,
    card: Colors.bgCard,
    border: Colors.border,
    text: Colors.textPrimary,
    primary: Colors.emerald,
  },
};

function TopBar() {
  const insets = useSafeAreaInsets();
  const cluster = useAppStore((s) => s.settings.cluster);
  const merchantName = useAppStore((s) => s.settings.merchantName);
  const walletSession = useAppStore((s) => s.walletSession);
  const setSettingsOpen = useAppStore((s) => s.setSettingsOpen);
  const isDevnet = cluster === 'devnet';

  const trimmedName = merchantName.trim();
  const DEFAULT_NAMES = new Set(['my store', 'store', 'anypay', 'anypay store', 'merchant']);
  const hasCustomName =
    trimmedName.length > 0 && !DEFAULT_NAMES.has(trimmedName.toLowerCase());

  const greetingText =
    walletSession.connected && walletSession.skrDomain
      ? `Hi, ${walletSession.skrDomain}`
      : hasCustomName
        ? `Hi, ${trimmedName}`
        : walletSession.connected
          ? walletSession.hasSeekerGenesisToken
            ? 'Hi, Seeker'
            : walletSession.walletLabel && walletSession.walletLabel !== 'Solana Wallet'
              ? `Hi, ${walletSession.walletLabel}`
              : `Hi, ${shortenAddress(walletSession.publicKeyBase58, 4)}`
          : 'AnyPay';

  return (
    <View style={[styles.topBar, { paddingTop: insets.top + 8 }]}>
      <Pressable
        onPress={() => {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
          setSettingsOpen(true);
        }}
        style={({ pressed }) => [styles.brandRow, pressed && { opacity: 0.78 }]}
      >
        <AnyPayLogo size={34} />
        <View style={{ flex: 1 }}>
          <Text style={styles.greeting} numberOfLines={1}>
            {greetingText}
          </Text>
          <View style={styles.clusterRow}>
            <View
              style={[
                styles.liveDot,
                { backgroundColor: isDevnet ? Colors.amber : Colors.emerald },
              ]}
            />
            <Text
              style={[
                styles.clusterLabel,
                { color: isDevnet ? Colors.amber : Colors.textMuted },
              ]}
            >
              {isDevnet ? 'Solana Devnet' : 'Solana Mainnet'}
            </Text>
          </View>
        </View>
      </Pressable>

      <View style={styles.topActions}>
        <Pressable
          onPress={() => {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
            if (navigationRef.isReady()) {
              navigationRef.navigate('Pay', { autoScan: true, scanNonce: Date.now() });
            }
          }}
          style={({ pressed }) => [styles.topIconBtn, pressed && { opacity: 0.7 }]}
          hitSlop={6}
        >
          <ScanIcon size={19} color={Colors.textPrimary} />
        </Pressable>

        <Pressable
          onPress={() => {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
            setSettingsOpen(true);
          }}
          style={({ pressed }) => [styles.topIconBtn, pressed && { opacity: 0.7 }]}
          hitSlop={6}
        >
          <SettingsIcon size={19} color={Colors.textPrimary} />
        </Pressable>
      </View>
    </View>
  );
}

function renderTabIcon(routeName: keyof RootTabParamList, color: string) {
  switch (routeName) {
    case 'Home':
      return <HomeIcon size={21} color={color} />;
    case 'Pay':
      return <ScanIcon size={21} color={color} />;
    case 'Charge':
      return <ChargeIcon size={21} color={color} />;
    case 'Alerts':
      return <BellIcon size={21} color={color} />;
    case 'Convert':
      return <CalculatorIcon size={21} color={color} />;
    case 'Activity':
      return <ActivityIcon size={21} color={color} />;
  }
}

function AppContent() {
  const insets = useSafeAreaInsets();
  const bottomPadding = Math.max(insets.bottom, 10);
  const settingsOpen = useAppStore((s) => s.settingsOpen);
  const setSettingsOpen = useAppStore((s) => s.setSettingsOpen);
  const setExpoPushToken = useAppStore((s) => s.setExpoPushToken);
  const hasOnboarded = useAppStore((s) => s.hasOnboarded);

  useEffect(() => {
    registerForPushNotifications().then((token) => {
      if (token) setExpoPushToken(token);
    });
  }, [setExpoPushToken]);

  // Handle incoming solana: deep links & NFC NDEF_DISCOVERED taps from outside the app
  useEffect(() => {
    const handleIncomingUrl = (url: string | null) => {
      if (!url || !url.toLowerCase().startsWith('solana:')) return;
      const tryNavigate = () => {
        if (navigationRef.isReady()) {
          navigationRef.navigate('Pay', { nfcUri: url, scanNonce: Date.now() });
        } else {
          setTimeout(tryNavigate, 250);
        }
      };
      tryNavigate();
    };

    Linking.getInitialURL().then(handleIncomingUrl).catch(() => {});
    const sub = Linking.addEventListener('url', ({ url }) => handleIncomingUrl(url));
    return () => sub.remove();
  }, []);

  if (!hasOnboarded) {
    return <OnboardingScreen />;
  }

  return (
    <View style={styles.root}>
      <StatusBar barStyle="dark-content" backgroundColor={Colors.bg} />
      <TopBar />
      <NavigationContainer ref={navigationRef} theme={AppTheme}>
        <Tab.Navigator
          initialRouteName="Home"
          screenOptions={({ route }) => ({
            headerShown: false,
            tabBarStyle: [
              styles.tabBar,
              {
                height: 58 + bottomPadding,
                paddingBottom: bottomPadding,
              },
            ],
            tabBarActiveTintColor: Colors.emerald,
            tabBarInactiveTintColor: Colors.textMuted,
            tabBarLabelStyle: styles.tabLabel,
            tabBarIcon: ({ color }) => renderTabIcon(route.name, color),
          })}
        >
          <Tab.Screen name="Home" component={HomeScreen} />
          <Tab.Screen name="Pay" component={PayScreen} />
          <Tab.Screen name="Charge" component={ChargeScreen} />
          <Tab.Screen name="Alerts" component={AlertsScreen} />
          <Tab.Screen name="Convert" component={ConvertScreen} />
          <Tab.Screen name="Activity" component={ActivityScreen} />
        </Tab.Navigator>
      </NavigationContainer>

      <Modal
        visible={settingsOpen}
        animationType="slide"
        onRequestClose={() => setSettingsOpen(false)}
      >
        <SettingsScreen onClose={() => setSettingsOpen(false)} />
      </Modal>
    </View>
  );
}

export default function App() {
  const [fontsLoaded, fontError] = useFonts({
    PlusJakartaSans_400Regular,
    PlusJakartaSans_500Medium,
    PlusJakartaSans_600SemiBold,
    PlusJakartaSans_700Bold,
    PlusJakartaSans_800ExtraBold,
    JetBrainsMono_400Regular,
    JetBrainsMono_700Bold,
  });

  useEffect(() => {
    if (fontsLoaded || fontError) {
      SplashScreen.hideAsync().catch(() => {});
    }
  }, [fontsLoaded, fontError]);

  if (!fontsLoaded && !fontError) return null;

  return (
    <SafeAreaProvider>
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
    paddingHorizontal: 16,
    paddingBottom: 10,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  greeting: {
    fontFamily: Fonts.bold,
    fontSize: 16,
    color: Colors.textPrimary,
    letterSpacing: -0.2,
  },
  clusterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginTop: 1,
  },
  liveDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  clusterLabel: {
    fontFamily: Fonts.medium,
    fontSize: 11,
  },
  topActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  topIconBtn: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: Colors.bgCard,
    borderWidth: 1,
    borderColor: Colors.border,
    alignItems: 'center',
    justifyContent: 'center',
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
