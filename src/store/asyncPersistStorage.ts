import AsyncStorage from '@react-native-async-storage/async-storage';
import type { StateStorage } from 'zustand/middleware';

const pendingWrites = new Map<string, Promise<void>>();

/** Yield a tick so large JSON parse/serialize work does not block the UI frame. */
function yieldFrame(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

/**
 * Non-blocking StateStorage wrapper around AsyncStorage:
 * - Yields before/after reads so rehydration does not block the main thread.
 * - Serializes concurrent writes per key and swallows lifecycle storage errors.
 */
export const nonBlockingStorage: StateStorage = {
  getItem: async (name: string): Promise<string | null> => {
    try {
      await yieldFrame();
      const raw = await AsyncStorage.getItem(name);
      await yieldFrame();
      return raw;
    } catch {
      return null;
    }
  },
  setItem: async (name: string, value: string): Promise<void> => {
    const prev = pendingWrites.get(name) ?? Promise.resolve();
    const next = prev
      .catch(() => {})
      .then(async () => {
        await yieldFrame();
        await AsyncStorage.setItem(name, value);
      })
      .catch(() => {})
      .finally(() => {
        if (pendingWrites.get(name) === next) pendingWrites.delete(name);
      });
    pendingWrites.set(name, next);
    return next;
  },
  removeItem: async (name: string): Promise<void> => {
    try {
      await AsyncStorage.removeItem(name);
    } catch {
      // ignore storage removal errors
    }
  },
};
