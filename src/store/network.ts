import { AppState, Platform } from 'react-native';
import { create } from 'zustand';
import { useUi } from './ui';

interface NetworkState {
  isOffline: boolean;
  /** False on native until the first connectivity probe settles. */
  connectivityKnown: boolean;
  setOffline: (offline: boolean) => void;
}

const initialKnown =
  useUi.getState().offlineOnly ||
  (Platform.OS === 'web' && typeof navigator !== 'undefined' && typeof navigator.onLine === 'boolean');

export const useNetwork = create<NetworkState>((set, get) => ({
  isOffline:
    useUi.getState().offlineOnly ||
    (Platform.OS === 'web' && typeof navigator !== 'undefined' && typeof navigator.onLine === 'boolean'
      ? !navigator.onLine
      : false),
  connectivityKnown: initialKnown,
  setOffline: (offline) => {
    const effective = useUi.getState().offlineOnly ? true : offline;
    if (get().isOffline !== effective || !get().connectivityKnown) {
      set({ isOffline: effective, connectivityKnown: true });
    }
  },
}));

const PROBE_URL = 'https://zlokwrnztnxwxkwdyeak.supabase.co/functions/v1/jam/health';
let monitorStarted = false;
let probePromise: Promise<boolean> | null = null;

export function probeConnectivity(): Promise<boolean> {
  if (useUi.getState().offlineOnly) {
    useNetwork.getState().setOffline(true);
    return Promise.resolve(false);
  }
  if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.onLine === false) {
    useNetwork.getState().setOffline(true);
    return Promise.resolve(false);
  }
  if (probePromise) return probePromise;
  probePromise = (async () => {
    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), 3000);
    try {
      const res = await fetch(PROBE_URL, { method: 'GET', signal: ac.signal });
      const ok = res.ok || res.status < 500;
      useNetwork.getState().setOffline(!ok);
      return ok;
    } catch {
      useNetwork.getState().setOffline(true);
      return false;
    } finally {
      clearTimeout(timer);
      probePromise = null;
    }
  })();
  return probePromise;
}

export function startNetworkMonitor(): () => void {
  if (monitorStarted) return () => {};
  monitorStarted = true;

  const onOnline = () => {
    useNetwork.getState().setOffline(false);
    void probeConnectivity();
  };
  const onOffline = () => {
    useNetwork.getState().setOffline(true);
  };

  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
  }

  let appSub: { remove: () => void } | null = null;
  if (Platform.OS !== 'web') {
    try {
      appSub = AppState.addEventListener('change', (nextState) => {
        if (nextState === 'active') {
          void probeConnectivity();
        }
      });
    } catch {
      // ignore unsupported AppState
    }
  }

  void probeConnectivity();
  const interval = setInterval(() => {
    void probeConnectivity();
  }, 8000);

  return () => {
    monitorStarted = false;
    clearInterval(interval);
    appSub?.remove();
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    }
  };
}
