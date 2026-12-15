/**
 * UI preferences. Glass is the only skin; a saved legacy theme preference
 * (pb-ui) is migrated to glass once, then ignored. Also holds the
 * lyrics typography, haptics, and optional InnerTubeX fallback settings.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { DEFAULT_INNERTUBEX_URL } from '../api/innertubex';

export interface ToastMessage {
  id: number;
  message: string;
}

interface UiState {
  mode: 'glass';
  lyricsTextSize: number;
  lyricsLineSpacing: number;
  haptics: boolean;
  innerTubeEnabled: boolean;
  innerTubeUrl: string;
  toast: ToastMessage | null;
  setLyricsTextSize: (n: number) => void;
  setLyricsLineSpacing: (n: number) => void;
  setHaptics: (v: boolean) => void;
  setInnerTubeEnabled: (v: boolean) => void;
  setInnerTubeUrl: (url: string) => void;
  showToast: (message: string) => void;
  clearToast: () => void;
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
      innerTubeEnabled: true,
      innerTubeUrl: DEFAULT_INNERTUBEX_URL,
      toast: null,
      setLyricsTextSize: (n) => set({ lyricsTextSize: Math.min(LYRICS_TEXT_SIZE.max, Math.max(LYRICS_TEXT_SIZE.min, n)) }),
      setLyricsLineSpacing: (n) => set({ lyricsLineSpacing: Math.min(LYRICS_LINE_SPACING.max, Math.max(LYRICS_LINE_SPACING.min, n)) }),
      setHaptics: (v) => set({ haptics: v }),
      setInnerTubeEnabled: (v) => set({ innerTubeEnabled: v }),
      setInnerTubeUrl: (url) => set({ innerTubeUrl: url }),
      showToast: (message) => set({ toast: { id: Date.now() + Math.random(), message } }),
      clearToast: () => set({ toast: null }),
    }),
    {
      name: 'pb-ui',
      version: 3,
      storage: createJSONStorage(() => AsyncStorage),
      partialize: (state) => ({
        mode: state.mode,
        lyricsTextSize: state.lyricsTextSize,
        lyricsLineSpacing: state.lyricsLineSpacing,
        haptics: state.haptics,
        innerTubeEnabled: state.innerTubeEnabled,
        innerTubeUrl: state.innerTubeUrl,
      }),
      migrate: (persisted: unknown, fromVersion: number) => {
        const prev = (persisted && typeof persisted === 'object' ? persisted : {}) as Partial<UiState>;
        return {
          mode: 'glass' as const,
          lyricsTextSize: prev.lyricsTextSize ?? LYRICS_TEXT_SIZE.default,
          lyricsLineSpacing: prev.lyricsLineSpacing ?? LYRICS_LINE_SPACING.default,
          haptics: prev.haptics ?? true,
          innerTubeEnabled: fromVersion < 3 ? true : (prev.innerTubeEnabled ?? true),
          innerTubeUrl: prev.innerTubeUrl || DEFAULT_INNERTUBEX_URL,
        };
      },
      onRehydrateStorage: () => (state) => {
        if (state && state.mode !== 'glass') useUi.setState({ mode: 'glass' });
      },
    },
  ),
);
