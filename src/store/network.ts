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
const FALLBACK_PROBE_URL = 'https://clients3.google.com/generate_204';
let monitorStarted = false;
let probePromise: Promise<boolean> | null = null;

async function fetchWithTimeout(url: string, timeoutMs: number, noCors: boolean): Promise<Response> {
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), timeoutMs);
  try {
    return await fetch(url, {
      method: 'GET',
      cache: 'no-store',
      signal: ac.signal,
      ...(noCors ? { mode: 'no-cors' as RequestMode } : {}),
    });
  } finally {
    clearTimeout(timer);
  }
}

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
    const isWeb = Platform.OS === 'web';
    try {
      const res = await fetchWithTimeout(PROBE_URL, 6000, isWeb);
      const ok = isWeb || res.ok || res.status < 500;
      useNetwork.getState().setOffline(!ok);
      return ok;
    } catch {
      try {
        await fetchWithTimeout(FALLBACK_PROBE_URL, 5000, isWeb);
        useNetwork.getState().setOffline(false);
        return true;
      } catch {
        // Avoid false "You're offline" on web/Electron if the browser reports online
        if (isWeb && typeof navigator !== 'undefined' && navigator.onLine === true) {
          useNetwork.getState().setOffline(false);
          return true;
        }
        useNetwork.getState().setOffline(true);
        return false;
      }
    } finally {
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
