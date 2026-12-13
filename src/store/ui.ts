/**
 * UI preferences. Glass is the only skin; this store stays so a saved
 * BitChord preference (pb-ui) is migrated to glass once, then ignored.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

/** Glass is the only UI skin. Saved BitChord preferences migrate to Glass. */
export const useUi = create<{ mode: 'glass' }>()(
  persist(
    () => ({ mode: 'glass' as const }),
    {
      name: 'pb-ui',
      version: 1,
      storage: createJSONStorage(() => AsyncStorage),
      migrate: () => ({ mode: 'glass' as const }),
      onRehydrateStorage: () => (state) => {
        if (state && state.mode !== 'glass') useUi.setState({ mode: 'glass' });
      },
    },
  ),
);
