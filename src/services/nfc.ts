import { NativeModules, NativeEventEmitter, Platform } from 'react-native';

interface AnyPayNfcNative {
  getStatus(): Promise<{ supported: boolean; enabled: boolean; broadcasting: boolean }>;
  startBroadcasting(uri: string): Promise<boolean>;
  stopBroadcasting(): Promise<boolean>;
  startReader(): Promise<boolean>;
  stopReader(): Promise<boolean>;
  pinPortfolioWidget(): Promise<boolean>;
}

const nativeNfc: AnyPayNfcNative | undefined =
  Platform.OS === 'android' ? NativeModules.AnyPayNfc : undefined;

const emitter = nativeNfc ? new NativeEventEmitter(NativeModules.AnyPayNfc) : null;

export interface NfcStatus {
  supported: boolean;
  enabled: boolean;
  broadcasting: boolean;
}

export async function getNfcStatus(): Promise<NfcStatus> {
  if (!nativeNfc) return { supported: false, enabled: false, broadcasting: false };
  try {
    return await nativeNfc.getStatus();
  } catch {
    return { supported: false, enabled: false, broadcasting: false };
  }
}

export async function startNfcBroadcast(solanaPayUri: string): Promise<boolean> {
  if (!nativeNfc || !solanaPayUri.trim()) return false;
  try {
    return await nativeNfc.startBroadcasting(solanaPayUri.trim());
  } catch {
    return false;
  }
}

export async function stopNfcBroadcast(): Promise<void> {
  if (!nativeNfc) return;
  try {
    await nativeNfc.stopBroadcasting();
  } catch {
    // non-fatal
  }
}

export async function startNfcReader(): Promise<{ ok: boolean; error?: string }> {
  if (!nativeNfc) {
    return { ok: false, error: 'NFC Tap-to-Pay is available on Android devices with NFC.' };
  }
  try {
    await nativeNfc.startReader();
    return { ok: true };
  } catch (err: any) {
    return { ok: false, error: err?.message || 'Unable to start NFC reader.' };
  }
}

export async function stopNfcReader(): Promise<void> {
  if (!nativeNfc) return;
  try {
    await nativeNfc.stopReader();
  } catch {
    // non-fatal
  }
}

export function subscribeNfcRead(onUri: (uri: string) => void): () => void {
  if (!emitter) return () => {};
  const sub = emitter.addListener('AnyPayNfcRead', (event: { uri?: string }) => {
    if (event?.uri) {
      onUri(event.uri);
    }
  });
  return () => sub.remove();
}

export async function pinPortfolioWidget(): Promise<boolean> {
  if (!nativeNfc) return false;
  try {
    return await nativeNfc.pinPortfolioWidget();
  } catch {
    return false;
  }
}
