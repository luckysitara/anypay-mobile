import React, { useCallback } from 'react';
import { View, Text, StyleSheet, StatusBar } from 'react-native';
import { NavigationContainer } from '@react-navigation/native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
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

import { Colors } from './src/theme/colors';
import { Fonts } from './src/theme/typography';
import { PayScreen } from './src/screens/PayScreen';
import { ChargeScreen } from './src/screens/ChargeScreen';
import { WalletScreen } from './src/screens/WalletScreen';
import { ActivityScreen } from './src/screens/ActivityScreen';
import { SettingsScreen } from './src/screens/SettingsScreen';

SplashScreen.preventAutoHideAsync();

const Tab = createBottomTabNavigator();

function TabIcon({ icon, focused }: { icon: string; focused: boolean }) {
  return (
    <Text style={{ fontSize: 20, opacity: focused ? 1 : 0.5 }}>{icon}</Text>
  );
}

function TopBar() {
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.topBar, { paddingTop: insets.top + 8 }]}>
      <View style={styles.topBarContent}>
        <View style={styles.brandRow}>
          <View style={styles.brandCircle}>
            <Text style={styles.brandLetter}>A</Text>
          </View>
          <Text style={styles.brandName}>AnyPay</Text>
        </View>
        <View style={styles.pillSwitcher}>
          <View style={styles.pillActive}>
            <Text style={styles.pillActiveText}>Solana Mobile</Text>
          </View>
        </View>
      </View>
    </View>
  );
}

function AppContent() {
  return (
    <View style={styles.root}>
      <StatusBar barStyle="dark-content" backgroundColor={Colors.paperCanvas} />
      <TopBar />
      <NavigationContainer>
        <Tab.Navigator
          screenOptions={{
            headerShown: false,
            tabBarStyle: styles.tabBar,
            tabBarActiveTintColor: Colors.botanicalEmerald,
            tabBarInactiveTintColor: Colors.mutedStone,
            tabBarLabelStyle: styles.tabLabel,
          }}
        >
          <Tab.Screen
            name="Pay"
            component={PayScreen}
            options={{
              tabBarIcon: ({ focused }) => <TabIcon icon={'🔍'} focused={focused} />,
            }}
          />
          <Tab.Screen
            name="Charge"
            component={ChargeScreen}
            options={{
              tabBarIcon: ({ focused }) => <TabIcon icon={'📡'} focused={focused} />,
            }}
          />
          <Tab.Screen
            name="Wallet"
            component={WalletScreen}
            options={{
              tabBarIcon: ({ focused }) => <TabIcon icon={'💳'} focused={focused} />,
            }}
          />
          <Tab.Screen
            name="Activity"
            component={ActivityScreen}
            options={{
              tabBarIcon: ({ focused }) => <TabIcon icon={'🧾'} focused={focused} />,
            }}
          />
          <Tab.Screen
            name="Settings"
            component={SettingsScreen}
            options={{
              tabBarIcon: ({ focused }) => <TabIcon icon={'⚙️'} focused={focused} />,
            }}
          />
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

  if (!fontsLoaded) {
    return null;
  }

  return (
    <SafeAreaProvider onLayout={onLayoutRootView}>
      <AppContent />
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: Colors.paperCanvas,
  },
  topBar: {
    backgroundColor: Colors.paperCanvas,
    paddingHorizontal: 20,
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: Colors.hairlineBorder,
  },
  topBarContent: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  brandCircle: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: Colors.botanicalEmerald,
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandLetter: {
    fontFamily: Fonts.extraBold,
    fontSize: 16,
    color: '#FFFFFF',
  },
  brandName: {
    fontFamily: Fonts.bold,
    fontSize: 18,
    color: Colors.espressoInk,
  },
  pillSwitcher: {
    flexDirection: 'row',
  },
  pillActive: {
    backgroundColor: Colors.sageWash,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: Colors.sageBorder,
    paddingHorizontal: 12,
    paddingVertical: 5,
  },
  pillActiveText: {
    fontFamily: Fonts.semiBold,
    fontSize: 11,
    color: Colors.emeraldOnWash,
  },
  tabBar: {
    backgroundColor: Colors.chalkSurface,
    borderTopWidth: 1,
    borderTopColor: Colors.hairlineBorder,
    height: 80,
    paddingTop: 8,
    paddingBottom: 20,
  },
  tabLabel: {
    fontFamily: Fonts.semiBold,
    fontSize: 10,
  },
});
