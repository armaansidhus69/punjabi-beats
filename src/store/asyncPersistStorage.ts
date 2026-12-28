import AsyncStorage from '@react-native-async-storage/async-storage';
import type { StateStorage } from 'zustand/middleware';

/** Latest value queued for each key; older queued values are coalesced away. */
const pendingValues = new Map<string, string>();
const draining = new Map<string, Promise<void>>();

/** Yield a tick so large JSON parse/serialize work does not block the UI frame. */
function yieldFrame(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

function drainKey(name: string): Promise<void> {
  const existing = draining.get(name);
  if (existing) return existing;
  const chain = (async () => {
    try {
      await yieldFrame();
      // Coalesce: always write the newest value queued for this key.
      while (pendingValues.has(name)) {
        const value = pendingValues.get(name)!;
        pendingValues.delete(name);
        await AsyncStorage.setItem(name, value);
      }
    } catch {
      pendingValues.delete(name);
    } finally {
      draining.delete(name);
    }
  })();
  draining.set(name, chain);
  return chain;
}

/**
 * Non-blocking StateStorage wrapper around AsyncStorage:
 * - Yields before/after reads so rehydration does not block the main thread.
 * - Coalesces and serializes writes per key (only the latest value is written).
 * - Swallows lifecycle storage errors.
 */
export const nonBlockingStorage: StateStorage = {
  getItem: async (name: string): Promise<string | null> => {
    try {
      await yieldFrame();
      // A newer write may still be queued; return it instead of stale storage.
      const pending = pendingValues.get(name);
      if (pending !== undefined) return pending;
      const raw = await AsyncStorage.getItem(name);
      await yieldFrame();
      return raw;
    } catch {
      return null;
    }
  },
  setItem: (name: string, value: string): Promise<void> => {
    pendingValues.set(name, value);
    return drainKey(name);
  },
  removeItem: async (name: string): Promise<void> => {
    pendingValues.delete(name);
    try {
      await AsyncStorage.removeItem(name);
    } catch {
      // ignore storage removal errors
    }
  },
};

/**
 * Best-effort immediate write for web pagehide/beforeunload/visibility-hidden
 * flushes. AsyncStorage's web driver writes localStorage synchronously inside
 * setItem, so bypassing the frame yield gets the value persisted before unload
 * (a queued non-blocking write would be lost when the page closes).
 */
export function setItemImmediate(name: string, value: string): void {
  pendingValues.set(name, value);
  if (typeof window !== 'undefined' && typeof document !== 'undefined') {
    try {
      void AsyncStorage.setItem(name, value);
    } catch {
      // ignore storage errors during unload
    }
  }
  void drainKey(name);
}
