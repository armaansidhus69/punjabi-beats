/**
 * UI preferences. Glass is the only skin; a saved BitChord preference
 * (pb-ui) is migrated to glass once, then ignored. Also holds the
 * lyrics typography and haptics preferences from Settings.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

interface UiState {
  mode: 'glass';
  lyricsTextSize: number;
  lyricsLineSpacing: number;
  haptics: boolean;
  setLyricsTextSize: (n: number) => void;
  setLyricsLineSpacing: (n: number) => void;
  setHaptics: (v: boolean) => void;
}

export const LYRICS_TEXT_SIZE = { min: 12, max: 24, step: 1, default: 16 };
export const LYRICS_LINE_SPACING = { min: 24, max: 48, step: 2, default: 34 };

export const useUi = create<UiState>()(
  persist(
    (set) => ({
      mode: 'glass' as const,
      lyricsTextSize: LYRICS_TEXT_SIZE.default,
      lyricsLineSpacing: LYRICS_LINE_SPACING.default,
      haptics: true,
      setLyricsTextSize: (n) => set({ lyricsTextSize: Math.min(LYRICS_TEXT_SIZE.max, Math.max(LYRICS_TEXT_SIZE.min, n)) }),
      setLyricsLineSpacing: (n) => set({ lyricsLineSpacing: Math.min(LYRICS_LINE_SPACING.max, Math.max(LYRICS_LINE_SPACING.min, n)) }),
      setHaptics: (v) => set({ haptics: v }),
    }),
    {
      name: 'pb-ui',
      version: 1,
      storage: createJSONStorage(() => AsyncStorage),
      migrate: () => ({ mode: 'glass' as const, lyricsTextSize: LYRICS_TEXT_SIZE.default, lyricsLineSpacing: LYRICS_LINE_SPACING.default, haptics: true }),
      onRehydrateStorage: () => (state) => {
        if (state && state.mode !== 'glass') useUi.setState({ mode: 'glass' });
      },
    },
  ),
);
