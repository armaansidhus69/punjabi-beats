/**
 * UI preferences. Glass is the only skin; a saved legacy theme preference
 * (pb-ui) is migrated to glass once, then ignored. Also holds the
 * lyrics typography, haptics, and optional InnerTubeX fallback settings.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { DEFAULT_INNERTUBEX_URL } from '../api/innertubex';
import type { Song } from '../api/saavn';
import type { ReplayPeriod } from './listeningStatsLogic';
import { normalizeThemeMode, type ThemeMode } from './uiLogic';

export interface ToastMessage {
  id: number;
  message: string;
}

export type { ThemeMode };
export type MusicLanguage = 'global' | 'punjabi' | 'hindi' | 'english';
export type AppIconStyle = 'default' | 'monochrome' | 'liquid_glass';
export type StreamQualityTier = 'lossless' | 'high' | 'medium' | 'low';
export type DownloadQualityTier = 'lossless' | 'high' | 'standard';
export type OutputPrecision = 'pcm16' | 'float32';
export type AutomixPerformance = 'efficient' | 'balanced' | 'performance';
export type EqMode = 'dynamic' | 'manual';
export type PlayerThemeStyle = 'default' | 'legacy' | 'simple';
export type LockScreenClockStyle = 'large' | 'compact';

export interface HomeSectionConfig {
  id: string;
  label: string;
  visible: boolean;
}

export const DEFAULT_HOME_SECTIONS: HomeSectionConfig[] = [
  { id: 'top_picks', label: 'Top Picks', visible: true },
  { id: 'year_end', label: 'Year end bangers 💥', visible: true },
  { id: 'mood', label: 'Find Your Mood', visible: true },
  { id: 'nostalgic', label: 'Brb, Being Nostalgic!', visible: true },
  { id: 'albums_singles', label: 'Albums & singles', visible: true },
  { id: 'music_videos', label: 'Music videos', visible: true },
  { id: 'new_albums', label: 'New albums & singles', visible: true },
];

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
  localTracks: Song[];
  smartTrackBuffering: boolean;
  jioSaavnEnabled: boolean;
  trackLengthToleranceSec: number;
  wifiQualityTier: StreamQualityTier;
  mobileQualityTier: StreamQualityTier;
  downloadQuality: DownloadQualityTier;
  downloadOverWifiOnly: boolean;
  exportCompatibleDownloads: boolean;
  keepPlaylistsUpdated: boolean;
  downloadLikedSongs: boolean;
  outputPrecision: OutputPrecision;
  preferUsbDac: boolean;
  disableNormOnSpeaker: boolean;
  automixEnabled: boolean;
  karaokeEnabled: boolean;
  automixPerformance: AutomixPerformance;
  skipSilence: boolean;
  fadeOutBeforePausing: boolean;
  autoPlayOnBluetooth: boolean;
  spatialAudioEnabled: boolean;
  eqMode: EqMode;
  eqPresetName: string;
  eqSevenBands: number[];
  eqBalance: number;
  homeSections: HomeSectionConfig[];
  contentSpeedDial: boolean;
  replaceVideosWithAudio: boolean;
  hideRecents: boolean;
  hideVideosFromHome: boolean;
  hideTopPicks: boolean;
  hideFindYourMood: boolean;
  hideCategoryChips: boolean;
  squareVideoThumbnails: boolean;
  disableBlendEffects: boolean;
  liquidGlassEnabled: boolean;
  fullScreenCoverArt: boolean;
  fourThreeCoverArt: boolean;
  fullScreenAlbumCover: boolean;
  showTotalDuration: boolean;
  playerThemeStyle: PlayerThemeStyle;
  animatedCoverArt: boolean;
  disableArtistLoopingVideo: boolean;
  animatedCoverOverCellular: boolean;
  artistSignatures: boolean;
  hideLyricsPreview: boolean;
  blurUnfocusedLyrics: boolean;
  lockScreenPlayer: boolean;
  lockScreenShowPaused: boolean;
  lockScreenClock: LockScreenClockStyle;
  lockScreenAnimatedArt: boolean;
  lockScreenTallArt: boolean;
  lockScreenQuickButtons: boolean;
  lockScreenKeepAwake: boolean;
  highPerformanceMode: boolean;
  showCachedSongsFolder: boolean;
  workOutGenres: boolean;
  hideVolumeBar: boolean;
  bestPartButton: boolean;
  showStatsForNerds: boolean;
  visibleToPc: boolean;
  pcDeviceName: string;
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
  setLocalTracks: (tracks: Song[]) => void;
  setSmartTrackBuffering: (enabled: boolean) => void;
  setJioSaavnEnabled: (enabled: boolean) => void;
  setTrackLengthToleranceSec: (sec: number) => void;
  setWifiQualityTier: (tier: StreamQualityTier) => void;
  setMobileQualityTier: (tier: StreamQualityTier) => void;
  setDownloadQuality: (tier: DownloadQualityTier) => void;
  setDownloadOverWifiOnly: (enabled: boolean) => void;
  setExportCompatibleDownloads: (enabled: boolean) => void;
  setKeepPlaylistsUpdated: (enabled: boolean) => void;
  setDownloadLikedSongs: (enabled: boolean) => void;
  setOutputPrecision: (mode: OutputPrecision) => void;
  setPreferUsbDac: (enabled: boolean) => void;
  setDisableNormOnSpeaker: (enabled: boolean) => void;
  setAutomixEnabled: (enabled: boolean) => void;
  setKaraokeEnabled: (enabled: boolean) => void;
  setAutomixPerformance: (perf: AutomixPerformance) => void;
  setSkipSilence: (enabled: boolean) => void;
  setFadeOutBeforePausing: (enabled: boolean) => void;
  setAutoPlayOnBluetooth: (enabled: boolean) => void;
  setSpatialAudioEnabled: (enabled: boolean) => void;
  setEqMode: (mode: EqMode) => void;
  setEqPresetName: (name: string) => void;
  setEqSevenBands: (bands: number[]) => void;
  setEqBalance: (val: number) => void;
  setHomeSections: (sections: HomeSectionConfig[]) => void;
  resetHomeSections: () => void;
  setContentToggle: (
    key:
      | 'contentSpeedDial'
      | 'replaceVideosWithAudio'
      | 'hideRecents'
      | 'hideVideosFromHome'
      | 'hideTopPicks'
      | 'hideFindYourMood'
      | 'hideCategoryChips'
      | 'squareVideoThumbnails',
    value: boolean,
  ) => void;
  setPlayerThemeStyle: (style: PlayerThemeStyle) => void;
  setAppearanceToggle: (
    key:
      | 'disableBlendEffects'
      | 'liquidGlassEnabled'
      | 'fullScreenCoverArt'
      | 'fourThreeCoverArt'
      | 'fullScreenAlbumCover'
      | 'showTotalDuration'
      | 'animatedCoverArt'
      | 'disableArtistLoopingVideo'
      | 'animatedCoverOverCellular'
      | 'artistSignatures'
      | 'hideLyricsPreview'
      | 'blurUnfocusedLyrics'
      | 'lockScreenPlayer'
      | 'lockScreenShowPaused'
      | 'lockScreenAnimatedArt'
      | 'lockScreenTallArt'
      | 'lockScreenQuickButtons'
      | 'lockScreenKeepAwake'
      | 'highPerformanceMode'
      | 'showCachedSongsFolder'
      | 'workOutGenres'
      | 'hideVolumeBar'
      | 'bestPartButton'
      | 'showStatsForNerds'
      | 'visibleToPc',
    value: boolean,
  ) => void;
  setLockScreenClock: (style: LockScreenClockStyle) => void;
  setPcDeviceName: (name: string) => void;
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
      localTracks: [],
      smartTrackBuffering: false,
      jioSaavnEnabled: true,
      trackLengthToleranceSec: 5,
      wifiQualityTier: 'high',
      mobileQualityTier: 'low',
      downloadQuality: 'high',
      downloadOverWifiOnly: true,
      exportCompatibleDownloads: false,
      keepPlaylistsUpdated: false,
      downloadLikedSongs: false,
      outputPrecision: 'pcm16',
      preferUsbDac: false,
      disableNormOnSpeaker: true,
      automixEnabled: false,
      karaokeEnabled: false,
      automixPerformance: 'balanced',
      skipSilence: false,
      fadeOutBeforePausing: true,
      autoPlayOnBluetooth: false,
      spatialAudioEnabled: false,
      eqMode: 'manual',
      eqPresetName: 'Flat',
      eqSevenBands: [0, 0, 0, 0, 0, 0, 0],
      eqBalance: 0,
      homeSections: DEFAULT_HOME_SECTIONS,
      contentSpeedDial: false,
      replaceVideosWithAudio: false,
      hideRecents: false,
      hideVideosFromHome: false,
      hideTopPicks: false,
      hideFindYourMood: false,
      hideCategoryChips: false,
      squareVideoThumbnails: false,
      disableBlendEffects: false,
      liquidGlassEnabled: false,
      fullScreenCoverArt: true,
      fourThreeCoverArt: false,
      fullScreenAlbumCover: false,
      showTotalDuration: false,
      playerThemeStyle: 'default',
      animatedCoverArt: true,
      disableArtistLoopingVideo: false,
      animatedCoverOverCellular: false,
      artistSignatures: false,
      hideLyricsPreview: false,
      blurUnfocusedLyrics: true,
      lockScreenPlayer: false,
      lockScreenShowPaused: false,
      lockScreenClock: 'large',
      lockScreenAnimatedArt: true,
      lockScreenTallArt: true,
      lockScreenQuickButtons: true,
      lockScreenKeepAwake: false,
      highPerformanceMode: false,
      showCachedSongsFolder: false,
      workOutGenres: true,
      hideVolumeBar: false,
      bestPartButton: true,
      showStatsForNerds: false,
      visibleToPc: true,
      pcDeviceName: 'This device',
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
      setLocalTracks: (localTracks) => set({ localTracks }),
      setSmartTrackBuffering: (smartTrackBuffering) => set({ smartTrackBuffering }),
      setJioSaavnEnabled: (jioSaavnEnabled) => set({ jioSaavnEnabled }),
      setTrackLengthToleranceSec: (sec) =>
        set({ trackLengthToleranceSec: Math.min(15, Math.max(1, Math.round(sec))) }),
      setWifiQualityTier: (wifiQualityTier) => set({ wifiQualityTier }),
      setMobileQualityTier: (mobileQualityTier) => set({ mobileQualityTier }),
      setDownloadQuality: (downloadQuality) => set({ downloadQuality }),
      setDownloadOverWifiOnly: (downloadOverWifiOnly) => set({ downloadOverWifiOnly }),
      setExportCompatibleDownloads: (exportCompatibleDownloads) => set({ exportCompatibleDownloads }),
      setKeepPlaylistsUpdated: (keepPlaylistsUpdated) => set({ keepPlaylistsUpdated }),
      setDownloadLikedSongs: (downloadLikedSongs) => set({ downloadLikedSongs }),
      setOutputPrecision: (outputPrecision) => set({ outputPrecision }),
      setPreferUsbDac: (preferUsbDac) => set({ preferUsbDac }),
      setDisableNormOnSpeaker: (disableNormOnSpeaker) => set({ disableNormOnSpeaker }),
      setAutomixEnabled: (automixEnabled) => set({ automixEnabled }),
      setKaraokeEnabled: (karaokeEnabled) => set({ karaokeEnabled }),
      setAutomixPerformance: (automixPerformance) => set({ automixPerformance }),
      setSkipSilence: (skipSilence) => set({ skipSilence }),
      setFadeOutBeforePausing: (fadeOutBeforePausing) => set({ fadeOutBeforePausing }),
      setAutoPlayOnBluetooth: (autoPlayOnBluetooth) => set({ autoPlayOnBluetooth }),
      setSpatialAudioEnabled: (spatialAudioEnabled) => set({ spatialAudioEnabled }),
      setEqMode: (eqMode) => set({ eqMode }),
      setEqPresetName: (eqPresetName) => set({ eqPresetName }),
      setEqSevenBands: (eqSevenBands) => set({ eqSevenBands }),
      setEqBalance: (val) => set({ eqBalance: Math.max(-1, Math.min(1, Math.round(val * 10) / 10)) }),
      setHomeSections: (homeSections) => set({ homeSections }),
      resetHomeSections: () => set({ homeSections: DEFAULT_HOME_SECTIONS.map((x) => ({ ...x })) }),
      setContentToggle: (key, value) => set({ [key]: value } as Partial<UiState>),
      setPlayerThemeStyle: (playerThemeStyle) => set({ playerThemeStyle }),
      setAppearanceToggle: (key, value) => set({ [key]: value } as Partial<UiState>),
      setLockScreenClock: (lockScreenClock) => set({ lockScreenClock }),
      setPcDeviceName: (pcDeviceName) => set({ pcDeviceName }),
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
        localTracks: state.localTracks,
        smartTrackBuffering: state.smartTrackBuffering,
        jioSaavnEnabled: state.jioSaavnEnabled,
        trackLengthToleranceSec: state.trackLengthToleranceSec,
        wifiQualityTier: state.wifiQualityTier,
        mobileQualityTier: state.mobileQualityTier,
        downloadQuality: state.downloadQuality,
        downloadOverWifiOnly: state.downloadOverWifiOnly,
        exportCompatibleDownloads: state.exportCompatibleDownloads,
        keepPlaylistsUpdated: state.keepPlaylistsUpdated,
        downloadLikedSongs: state.downloadLikedSongs,
        outputPrecision: state.outputPrecision,
        preferUsbDac: state.preferUsbDac,
        disableNormOnSpeaker: state.disableNormOnSpeaker,
        automixEnabled: state.automixEnabled,
        karaokeEnabled: state.karaokeEnabled,
        automixPerformance: state.automixPerformance,
        skipSilence: state.skipSilence,
        fadeOutBeforePausing: state.fadeOutBeforePausing,
        autoPlayOnBluetooth: state.autoPlayOnBluetooth,
        spatialAudioEnabled: state.spatialAudioEnabled,
        eqMode: state.eqMode,
        eqPresetName: state.eqPresetName,
        eqSevenBands: state.eqSevenBands,
        eqBalance: state.eqBalance,
        homeSections: state.homeSections,
        contentSpeedDial: state.contentSpeedDial,
        replaceVideosWithAudio: state.replaceVideosWithAudio,
        hideRecents: state.hideRecents,
        hideVideosFromHome: state.hideVideosFromHome,
        hideTopPicks: state.hideTopPicks,
        hideFindYourMood: state.hideFindYourMood,
        hideCategoryChips: state.hideCategoryChips,
        squareVideoThumbnails: state.squareVideoThumbnails,
        disableBlendEffects: state.disableBlendEffects,
        liquidGlassEnabled: state.liquidGlassEnabled,
        fullScreenCoverArt: state.fullScreenCoverArt,
        fourThreeCoverArt: state.fourThreeCoverArt,
        fullScreenAlbumCover: state.fullScreenAlbumCover,
        showTotalDuration: state.showTotalDuration,
        playerThemeStyle: state.playerThemeStyle,
        animatedCoverArt: state.animatedCoverArt,
        disableArtistLoopingVideo: state.disableArtistLoopingVideo,
        animatedCoverOverCellular: state.animatedCoverOverCellular,
        artistSignatures: state.artistSignatures,
        hideLyricsPreview: state.hideLyricsPreview,
        blurUnfocusedLyrics: state.blurUnfocusedLyrics,
        lockScreenPlayer: state.lockScreenPlayer,
        lockScreenShowPaused: state.lockScreenShowPaused,
        lockScreenClock: state.lockScreenClock,
        lockScreenAnimatedArt: state.lockScreenAnimatedArt,
        lockScreenTallArt: state.lockScreenTallArt,
        lockScreenQuickButtons: state.lockScreenQuickButtons,
        lockScreenKeepAwake: state.lockScreenKeepAwake,
        highPerformanceMode: state.highPerformanceMode,
        showCachedSongsFolder: state.showCachedSongsFolder,
        workOutGenres: state.workOutGenres,
        hideVolumeBar: state.hideVolumeBar,
        bestPartButton: state.bestPartButton,
        showStatsForNerds: state.showStatsForNerds,
        visibleToPc: state.visibleToPc,
        pcDeviceName: state.pcDeviceName,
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
          jioSaavnEnabled: prev.jioSaavnEnabled ?? true,
          trackLengthToleranceSec: prev.trackLengthToleranceSec ?? 5,
          wifiQualityTier: prev.wifiQualityTier ?? 'high',
          mobileQualityTier: prev.mobileQualityTier ?? 'low',
          downloadQuality: prev.downloadQuality ?? 'high',
          downloadOverWifiOnly: prev.downloadOverWifiOnly ?? true,
          exportCompatibleDownloads: prev.exportCompatibleDownloads ?? false,
          keepPlaylistsUpdated: prev.keepPlaylistsUpdated ?? false,
          downloadLikedSongs: prev.downloadLikedSongs ?? false,
          outputPrecision: prev.outputPrecision ?? 'pcm16',
          preferUsbDac: prev.preferUsbDac ?? false,
          disableNormOnSpeaker: prev.disableNormOnSpeaker ?? true,
          automixEnabled: prev.automixEnabled ?? false,
          karaokeEnabled: prev.karaokeEnabled ?? false,
          automixPerformance: prev.automixPerformance ?? 'balanced',
          skipSilence: prev.skipSilence ?? false,
          fadeOutBeforePausing: prev.fadeOutBeforePausing ?? true,
          autoPlayOnBluetooth: prev.autoPlayOnBluetooth ?? false,
          spatialAudioEnabled: prev.spatialAudioEnabled ?? false,
          eqMode: prev.eqMode ?? 'manual',
          eqPresetName: prev.eqPresetName ?? 'Flat',
          eqSevenBands: Array.isArray(prev.eqSevenBands) && prev.eqSevenBands.length === 7 ? prev.eqSevenBands : [0, 0, 0, 0, 0, 0, 0],
          eqBalance: typeof prev.eqBalance === 'number' ? prev.eqBalance : 0,
          homeSections:
            Array.isArray(prev.homeSections) && prev.homeSections.length > 0
              ? prev.homeSections
              : DEFAULT_HOME_SECTIONS.map((x) => ({ ...x })),
          contentSpeedDial: prev.contentSpeedDial ?? false,
          replaceVideosWithAudio: prev.replaceVideosWithAudio ?? false,
          hideRecents: prev.hideRecents ?? false,
          hideVideosFromHome: prev.hideVideosFromHome ?? false,
          hideTopPicks: prev.hideTopPicks ?? false,
          hideFindYourMood: prev.hideFindYourMood ?? false,
          hideCategoryChips: prev.hideCategoryChips ?? false,
          squareVideoThumbnails: prev.squareVideoThumbnails ?? false,
          disableBlendEffects: prev.disableBlendEffects ?? false,
          liquidGlassEnabled: prev.liquidGlassEnabled ?? false,
          fullScreenCoverArt: prev.fullScreenCoverArt ?? true,
          fourThreeCoverArt: prev.fourThreeCoverArt ?? false,
          fullScreenAlbumCover: prev.fullScreenAlbumCover ?? false,
          showTotalDuration: prev.showTotalDuration ?? false,
          playerThemeStyle: prev.playerThemeStyle ?? 'default',
          animatedCoverArt: prev.animatedCoverArt ?? true,
          disableArtistLoopingVideo: prev.disableArtistLoopingVideo ?? false,
          animatedCoverOverCellular: prev.animatedCoverOverCellular ?? false,
          artistSignatures: prev.artistSignatures ?? false,
          hideLyricsPreview: prev.hideLyricsPreview ?? false,
          blurUnfocusedLyrics: prev.blurUnfocusedLyrics ?? true,
          lockScreenPlayer: prev.lockScreenPlayer ?? false,
          lockScreenShowPaused: prev.lockScreenShowPaused ?? false,
          lockScreenClock: prev.lockScreenClock ?? 'large',
          lockScreenAnimatedArt: prev.lockScreenAnimatedArt ?? true,
          lockScreenTallArt: prev.lockScreenTallArt ?? true,
          lockScreenQuickButtons: prev.lockScreenQuickButtons ?? true,
          lockScreenKeepAwake: prev.lockScreenKeepAwake ?? false,
          highPerformanceMode: prev.highPerformanceMode ?? false,
          showCachedSongsFolder: prev.showCachedSongsFolder ?? false,
          workOutGenres: prev.workOutGenres ?? true,
          hideVolumeBar: prev.hideVolumeBar ?? false,
          bestPartButton: prev.bestPartButton ?? true,
          showStatsForNerds: prev.showStatsForNerds ?? false,
          visibleToPc: prev.visibleToPc ?? true,
          pcDeviceName: prev.pcDeviceName ?? 'This device',
        };
      },
      onRehydrateStorage: () => (state) => {
        if (state && state.mode !== 'glass') useUi.setState({ mode: 'glass' });
      },
    },
  ),
);
