import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

export type UiMode = 'bitchord' | 'glass';

interface UiState {
  mode: UiMode;
}

/** Glass is the only skin. Saved BitChord preferences migrate to Glass. */
export const useUi = create<UiState>()(
  persist(
    () => ({ mode: 'glass' as UiMode }),
    {
      name: 'pb-ui',
      version: 1,
      storage: createJSONStorage(() => AsyncStorage),
      migrate: () => ({ mode: 'glass' as UiMode }),
      onRehydrateStorage: () => (state) => {
        if (state && state.mode !== 'glass') useUi.setState({ mode: 'glass' });
      },
    },
  ),
);
