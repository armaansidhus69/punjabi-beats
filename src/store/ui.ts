/**
 * UI preferences. Glass is the only skin; a saved legacy theme preference
 * (pb-ui) is migrated to glass once, then ignored. Also holds the
 * lyrics typography, haptics, and optional InnerTubeX fallback settings.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { DEFAULT_INNERTUBEX_URL } from '../api/innertubex';
import type { ReplayPeriod } from './listeningStatsLogic';
import { normalizeThemeMode, type ThemeMode } from './uiLogic';

export interface ToastMessage {
  id: number;
  message: string;
}

export type { ThemeMode };
export type MusicLanguage = 'global' | 'punjabi' | 'hindi' | 'english';
export type AppIconStyle = 'default' | 'monochrome' | 'liquid_glass';

export type MiscToggleKey =
  | 'playNextOnSwipe'
  | 'dontRepeatSessionSongs'
  | 'stopMusicOnClose'
  | 'hidePlayerHandle'
  | 'showListenTogetherButton'
  | 'keepScreenOn'
  | 'hideStatusBar'
  | 'showQueueHistory'
  | 'hideSongStatus';

interface UiState {
  mode: 'glass';
  themeMode: ThemeMode;
  musicLanguage: MusicLanguage;
  lyricsTextSize: number;
  lyricsLineSpacing: number;
  haptics: boolean;
  swipeToSkip: boolean;
  reduceMotion: boolean;
  reduceBlur: boolean;
  offlineOnly: boolean;
  innerTubeEnabled: boolean;
  innerTubeUrl: string;
  playNextOnSwipe: boolean;
  dontRepeatSessionSongs: boolean;
  stopMusicOnClose: boolean;
  hidePlayerHandle: boolean;
  showListenTogetherButton: boolean;
  keepScreenOn: boolean;
  hideStatusBar: boolean;
  showQueueHistory: boolean;
  hideSongStatus: boolean;
  appIconStyle: AppIconStyle;
  localMusicFolder: string | null;
  filterNonMusicAudio: boolean;
  smartTrackBuffering: boolean;
  settingsQuery: string;
  replayPeriod: ReplayPeriod;
  replayScrollOffsets: Partial<Record<ReplayPeriod, number>>;
  toast: ToastMessage | null;
  setLyricsTextSize: (n: number) => void;
  setLyricsLineSpacing: (n: number) => void;
  setHaptics: (v: boolean) => void;
  setSwipeToSkip: (v: boolean) => void;
  setReduceMotion: (v: boolean) => void;
  setReduceBlur: (v: boolean) => void;
  setOfflineOnly: (v: boolean) => void;
  setThemeMode: (m: ThemeMode) => void;
  setMusicLanguage: (lang: MusicLanguage) => void;
  setInnerTubeEnabled: (v: boolean) => void;
  setInnerTubeUrl: (url: string) => void;
  setMiscToggle: (key: MiscToggleKey, value: boolean) => void;
  setAppIconStyle: (style: AppIconStyle) => void;
  setLocalMusicFolder: (uri: string | null) => void;
  setFilterNonMusicAudio: (enabled: boolean) => void;
  setSmartTrackBuffering: (enabled: boolean) => void;
  setSettingsQuery: (query: string) => void;
  setReplayPeriod: (period: ReplayPeriod) => void;
  setReplayScrollOffset: (period: ReplayPeriod, offset: number) => void;
  showToast: (message: string) => void;
  clearToast: () => void;
}

export const LYRICS_TEXT_SIZE = { min: 12, max: 24, step: 1, default: 16 };
export const LYRICS_LINE_SPACING = { min: 24, max: 48, step: 2, default: 34 };

export const useUi = create<UiState>()(
  persist(
    (set) => ({
      mode: 'glass' as const,
      themeMode: 'system' as ThemeMode,
      musicLanguage: 'global' as MusicLanguage,
      lyricsTextSize: LYRICS_TEXT_SIZE.default,
      lyricsLineSpacing: LYRICS_LINE_SPACING.default,
      haptics: true,
      swipeToSkip: true,
      reduceMotion: false,
      reduceBlur: false,
      offlineOnly: false,
      innerTubeEnabled: true,
      innerTubeUrl: DEFAULT_INNERTUBEX_URL,
      playNextOnSwipe: true,
      dontRepeatSessionSongs: false,
      stopMusicOnClose: true,
      hidePlayerHandle: false,
      showListenTogetherButton: true,
      keepScreenOn: false,
      hideStatusBar: false,
      showQueueHistory: true,
      hideSongStatus: false,
      appIconStyle: 'default',
      localMusicFolder: null,
      filterNonMusicAudio: true,
      smartTrackBuffering: false,
      settingsQuery: '',
      replayPeriod: 'weekly',
      replayScrollOffsets: {},
      toast: null,
      setLyricsTextSize: (n) => set({ lyricsTextSize: Math.min(LYRICS_TEXT_SIZE.max, Math.max(LYRICS_TEXT_SIZE.min, n)) }),
      setLyricsLineSpacing: (n) => set({ lyricsLineSpacing: Math.min(LYRICS_LINE_SPACING.max, Math.max(LYRICS_LINE_SPACING.min, n)) }),
      setHaptics: (v) => set({ haptics: v }),
      setSwipeToSkip: (v) => set({ swipeToSkip: v }),
      setReduceMotion: (v) => set({ reduceMotion: v }),
      setReduceBlur: (v) => set({ reduceBlur: v }),
      setOfflineOnly: (v) => set({ offlineOnly: v }),
      setThemeMode: (themeMode) => set({ themeMode }),
      setMusicLanguage: (musicLanguage) => set({ musicLanguage }),
      setInnerTubeEnabled: (v) => set({ innerTubeEnabled: v }),
      setInnerTubeUrl: (url) => set({ innerTubeUrl: url }),
      setMiscToggle: (key, value) => set({ [key]: value } as Partial<UiState>),
      setAppIconStyle: (appIconStyle) => set({ appIconStyle }),
      setLocalMusicFolder: (localMusicFolder) => set({ localMusicFolder }),
      setFilterNonMusicAudio: (filterNonMusicAudio) => set({ filterNonMusicAudio }),
      setSmartTrackBuffering: (smartTrackBuffering) => set({ smartTrackBuffering }),
      setSettingsQuery: (settingsQuery) => set({ settingsQuery }),
      setReplayPeriod: (replayPeriod) => set({ replayPeriod }),
      setReplayScrollOffset: (period, offset) =>
        set((state) => ({
          replayScrollOffsets: { ...state.replayScrollOffsets, [period]: Math.max(0, offset) },
        })),
      showToast: (message) => set({ toast: { id: Date.now() + Math.random(), message } }),
      clearToast: () => set({ toast: null }),
    }),
    {
      name: 'pb-ui',
      version: 3,
      storage: createJSONStorage(() => AsyncStorage),
      partialize: (state) => ({
        mode: state.mode,
        themeMode: state.themeMode,
        musicLanguage: state.musicLanguage,
        lyricsTextSize: state.lyricsTextSize,
        lyricsLineSpacing: state.lyricsLineSpacing,
        haptics: state.haptics,
        swipeToSkip: state.swipeToSkip,
        reduceMotion: state.reduceMotion,
        reduceBlur: state.reduceBlur,
        offlineOnly: state.offlineOnly,
        innerTubeEnabled: state.innerTubeEnabled,
        innerTubeUrl: state.innerTubeUrl,
        playNextOnSwipe: state.playNextOnSwipe,
        dontRepeatSessionSongs: state.dontRepeatSessionSongs,
        stopMusicOnClose: state.stopMusicOnClose,
        hidePlayerHandle: state.hidePlayerHandle,
        showListenTogetherButton: state.showListenTogetherButton,
        keepScreenOn: state.keepScreenOn,
        hideStatusBar: state.hideStatusBar,
        showQueueHistory: state.showQueueHistory,
        hideSongStatus: state.hideSongStatus,
        appIconStyle: state.appIconStyle,
        localMusicFolder: state.localMusicFolder,
        filterNonMusicAudio: state.filterNonMusicAudio,
        smartTrackBuffering: state.smartTrackBuffering,
      }),
      migrate: (persisted: unknown, fromVersion: number) => {
        const prev = (persisted && typeof persisted === 'object' ? persisted : {}) as Partial<UiState>;
        return {
          mode: 'glass' as const,
          themeMode: normalizeThemeMode(prev.themeMode),
          musicLanguage: prev.musicLanguage ?? 'global',
          lyricsTextSize: prev.lyricsTextSize ?? LYRICS_TEXT_SIZE.default,
          lyricsLineSpacing: prev.lyricsLineSpacing ?? LYRICS_LINE_SPACING.default,
          haptics: prev.haptics ?? true,
          swipeToSkip: prev.swipeToSkip ?? true,
          reduceMotion: prev.reduceMotion ?? false,
          reduceBlur: prev.reduceBlur ?? false,
          offlineOnly: prev.offlineOnly ?? false,
          innerTubeEnabled: fromVersion < 3 ? true : (prev.innerTubeEnabled ?? true),
          innerTubeUrl: prev.innerTubeUrl || DEFAULT_INNERTUBEX_URL,
          smartTrackBuffering: prev.smartTrackBuffering ?? false,
        };
      },
      onRehydrateStorage: () => (state) => {
        if (state && state.mode !== 'glass') useUi.setState({ mode: 'glass' });
      },
    },
  ),
);
