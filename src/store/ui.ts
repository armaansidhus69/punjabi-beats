import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

export type UiMode = 'bitchord' | 'glass';

interface UiState {
  mode: UiMode;
  setMode: (m: UiMode) => void;
  toggleMode: () => void;
}

export const useUi = create<UiState>()(
  persist(
    (set, get) => ({
      mode: 'bitchord',
      setMode: (mode) => set({ mode }),
      toggleMode: () => set({ mode: get().mode === 'bitchord' ? 'glass' : 'bitchord' }),
    }),
    { name: 'pb-ui', storage: createJSONStorage(() => AsyncStorage) },
  ),
);
