import * as Notifications from 'expo-notifications';
import * as Device from 'expo-device';
import { Platform } from 'react-native';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: true,
  }),
});

export async function registerForPushNotifications(): Promise<string | null> {
  if (!Device.isDevice) {
    return null;
  }

  const { status: existingStatus } = await Notifications.getPermissionsAsync();
  let finalStatus = existingStatus;

  if (existingStatus !== 'granted') {
    const { status } = await Notifications.requestPermissionsAsync();
    finalStatus = status;
  }

  if (finalStatus !== 'granted') {
    return null;
  }

  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('price-alerts', {
      name: 'Price Alerts',
      importance: Notifications.AndroidImportance.HIGH,
      vibrationPattern: [0, 250, 250, 250],
      lightColor: '#09BE74',
    });
  }

  const tokenData = await Notifications.getExpoPushTokenAsync({
    projectId: 'db156745-d063-4c2a-a668-806bfc7a16d2',
  });

  return tokenData.data;
}

export async function sendLocalAlertNotification(params: {
  tokenSymbol: string;
  alertType: string;
  threshold: number;
  currentPrice: number;
}) {
  const direction = params.alertType.includes('above') ? 'above' : 'below';
  const title = `${params.tokenSymbol} Price Alert`;
  const body = `${params.tokenSymbol} is ${direction} $${params.threshold.toLocaleString()} — now $${params.currentPrice.toLocaleString()}`;

  await Notifications.scheduleNotificationAsync({
    content: {
      title,
      body,
      data: {
        tokenSymbol: params.tokenSymbol,
        alertType: params.alertType,
        threshold: params.threshold,
        currentPrice: params.currentPrice,
        action: 'swap',
      },
      categoryIdentifier: 'price-alert',
      sound: 'default',
    },
    trigger: null,
  });
}
