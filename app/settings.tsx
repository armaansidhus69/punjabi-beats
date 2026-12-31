import { useCallback, useEffect, useState } from 'react';
import { BackHandler, Linking, Modal, Platform, Pressable, ScrollView, Share, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { BlurView } from 'expo-blur';
import { router } from 'expo-router';
import Constants from 'expo-constants';
import Svg, { Circle, Path } from 'react-native-svg';
import { checkInnerTubeHealth } from '../src/api/innertubex';
import { supabase } from '../src/api/supabase';
import { useAppUpdate } from '../src/store/appUpdate';
import { EqualizerModal } from '../src/components/EqualizerModal';
import { usePlayer } from '../src/store/player';
import { QUALITY_LABELS, QUALITY_ORDER, CROSSFARE_PRESETS, type AudioQuality } from '../src/store/audioQualityLogic';
import { useLibrary } from '../src/store/library';
import { useListeningHistory } from '../src/store/listeningHistory';
import { useDownloads } from '../src/store/downloads';
import { useJam } from '../src/store/jam';
import { clearLibrarySyncTimer } from '../src/store/librarySync';
import { probeConnectivity, useNetwork } from '../src/store/network';
import { clearAppCache, clearImageCache, clearSongCache, inspectStorageStats, type StorageStats } from '../src/store/storageManager';
import { CACHE_LIMIT_OPTIONS, formatBytes, isOverCacheLimit, type CacheLimitMb } from '../src/store/storageManagerLogic';
import {
  useUi,
  LYRICS_TEXT_SIZE,
  LYRICS_LINE_SPACING,
  type AppIconStyle,
  type AutomixPerformance,
  type DownloadQualityTier,
  type EqMode,
  type LockScreenClockStyle,
  type MiscToggleKey,
  type MusicLanguage,
  type OutputPrecision,
  type PlayerThemeStyle,
  type StreamQualityTier,
  type ThemeMode,
} from '../src/store/ui';
import { exportDiagnostics } from '../src/utils/logger';
import { useBottomInsetPadding, useScale } from '../src/theme/layout';
import { IS_TV } from '../src/theme/tokens';
import { FONT, FONT_BOLD, FONT_MED, FONT_SEMI } from '../src/theme/fonts';

const APP_VERSION = Constants.expoConfig?.version ?? '1.0.0';

const SYSTEM_INFO = [
  ['Audio Engine', 'Expo Audio'],
  ['Catalogue', 'JioSaavn · Audius'],
  ['Lyrics', 'LRCLIB Synced'],
  ['Interface', 'Liquid Glass'],
];

export default function Settings() {
  const likes = useLibrary((s) => s.likes);
  const playlists = useLibrary((s) => s.playlists);
  const current = usePlayer((s) => s.current);
  const autoplay = usePlayer((s) => s.autoplay);
  const setAutoplay = usePlayer((s) => s.setAutoplay);
  const resumeOnOpen = usePlayer((s) => s.resumeOnOpen);
  const setResumeOnOpen = usePlayer((s) => s.setResumeOnOpen);
  const crossfadeSeconds = usePlayer((s) => s.crossfadeSeconds);
  const setCrossfadeSeconds = usePlayer((s) => s.setCrossfadeSeconds);
  const eqEnabled = usePlayer((s) => s.eqEnabled);
  const setEqEnabled = usePlayer((s) => s.setEqEnabled);
  const eqPreset = usePlayer((s) => s.eqPreset);
  const [eqOpen, setEqOpen] = useState(false);
  const audioQuality = usePlayer((s) => s.audioQuality);
  const setAudioQuality = usePlayer((s) => s.setAudioQuality);
  const wifiAudioQuality = usePlayer((s) => s.wifiAudioQuality);
  const setWifiAudioQuality = usePlayer((s) => s.setWifiAudioQuality);
  const mobileAudioQuality = usePlayer((s) => s.mobileAudioQuality);
  const setMobileAudioQuality = usePlayer((s) => s.setMobileAudioQuality);
  const normalizeVolume = usePlayer((s) => s.normalizeVolume);
  const setNormalizeVolume = usePlayer((s) => s.setNormalizeVolume);
  const clearRecent = useLibrary((s) => s.clearRecent);
  const recentCount = useLibrary((s) => s.recent.length);
  const historyCount = useListeningHistory((s) => s.events.length);
  const clearHistory = useListeningHistory((s) => s.clearHistory);
  const downloadedCount = useDownloads((s) => Object.keys(s.songs).length);
  const clearAllDownloads = useDownloads((s) => s.clearAllDownloads);
  const haptics = useUi((s) => s.haptics);
  const setHaptics = useUi((s) => s.setHaptics);
  const swipeToSkip = useUi((s) => s.swipeToSkip);
  const setSwipeToSkip = useUi((s) => s.setSwipeToSkip);
  const offlineOnly = useUi((s) => s.offlineOnly);
  const setOfflineOnly = useUi((s) => s.setOfflineOnly);
  const themeMode = useUi((s) => s.themeMode);
  const setThemeMode = useUi((s) => s.setThemeMode);
  const reduceMotion = useUi((s) => s.reduceMotion);
  const setReduceMotion = useUi((s) => s.setReduceMotion);
  const reduceBlur = useUi((s) => s.reduceBlur);
  const setReduceBlur = useUi((s) => s.setReduceBlur);
  const musicLanguage = useUi((s) => s.musicLanguage);
  const setMusicLanguage = useUi((s) => s.setMusicLanguage);
  const lyricsTextSize = useUi((s) => s.lyricsTextSize);
  const setLyricsTextSize = useUi((s) => s.setLyricsTextSize);
  const lyricsLineSpacing = useUi((s) => s.lyricsLineSpacing);
  const setLyricsLineSpacing = useUi((s) => s.setLyricsLineSpacing);
  const innerTubeEnabled = useUi((s) => s.innerTubeEnabled);
  const setInnerTubeEnabled = useUi((s) => s.setInnerTubeEnabled);
  const innerTubeUrl = useUi((s) => s.innerTubeUrl);
  const setInnerTubeUrl = useUi((s) => s.setInnerTubeUrl);
  const smartTrackBuffering = useUi((s) => s.smartTrackBuffering);
  const setSmartTrackBuffering = useUi((s) => s.setSmartTrackBuffering);
  const jioSaavnEnabled = useUi((s) => s.jioSaavnEnabled);
  const setJioSaavnEnabled = useUi((s) => s.setJioSaavnEnabled);
  const trackLengthToleranceSec = useUi((s) => s.trackLengthToleranceSec);
  const setTrackLengthToleranceSec = useUi((s) => s.setTrackLengthToleranceSec);
  const wifiQualityTier = useUi((s) => s.wifiQualityTier);
  const setWifiQualityTier = useUi((s) => s.setWifiQualityTier);
  const mobileQualityTier = useUi((s) => s.mobileQualityTier);
  const setMobileQualityTier = useUi((s) => s.setMobileQualityTier);
  const downloadQuality = useUi((s) => s.downloadQuality);
  const setDownloadQuality = useUi((s) => s.setDownloadQuality);
  const downloadOverWifiOnly = useUi((s) => s.downloadOverWifiOnly);
  const setDownloadOverWifiOnly = useUi((s) => s.setDownloadOverWifiOnly);
  const exportCompatibleDownloads = useUi((s) => s.exportCompatibleDownloads);
  const setExportCompatibleDownloads = useUi((s) => s.setExportCompatibleDownloads);
  const keepPlaylistsUpdated = useUi((s) => s.keepPlaylistsUpdated);
  const setKeepPlaylistsUpdated = useUi((s) => s.setKeepPlaylistsUpdated);
  const downloadLikedSongs = useUi((s) => s.downloadLikedSongs);
  const setDownloadLikedSongs = useUi((s) => s.setDownloadLikedSongs);
  const outputPrecision = useUi((s) => s.outputPrecision);
  const setOutputPrecision = useUi((s) => s.setOutputPrecision);
  const preferUsbDac = useUi((s) => s.preferUsbDac);
  const setPreferUsbDac = useUi((s) => s.setPreferUsbDac);
  const disableNormOnSpeaker = useUi((s) => s.disableNormOnSpeaker);
  const setDisableNormOnSpeaker = useUi((s) => s.setDisableNormOnSpeaker);
  const automixEnabled = useUi((s) => s.automixEnabled);
  const setAutomixEnabled = useUi((s) => s.setAutomixEnabled);
  const karaokeEnabled = useUi((s) => s.karaokeEnabled);
  const setKaraokeEnabled = useUi((s) => s.setKaraokeEnabled);
  const automixPerformance = useUi((s) => s.automixPerformance);
  const setAutomixPerformance = useUi((s) => s.setAutomixPerformance);
  const skipSilence = useUi((s) => s.skipSilence);
  const setSkipSilence = useUi((s) => s.setSkipSilence);
  const fadeOutBeforePausing = useUi((s) => s.fadeOutBeforePausing);
  const setFadeOutBeforePausing = useUi((s) => s.setFadeOutBeforePausing);
  const autoPlayOnBluetooth = useUi((s) => s.autoPlayOnBluetooth);
  const setAutoPlayOnBluetooth = useUi((s) => s.setAutoPlayOnBluetooth);
  const spatialAudioEnabled = useUi((s) => s.spatialAudioEnabled);
  const setSpatialAudioEnabled = useUi((s) => s.setSpatialAudioEnabled);
  const eqMode = useUi((s) => s.eqMode);
  const setEqMode = useUi((s) => s.setEqMode);
  const eqPresetName = useUi((s) => s.eqPresetName);
  const setEqPresetName = useUi((s) => s.setEqPresetName);
  const eqSevenBands = useUi((s) => s.eqSevenBands);
  const setEqSevenBands = useUi((s) => s.setEqSevenBands);
  const eqBalance = useUi((s) => s.eqBalance);
  const setEqBalance = useUi((s) => s.setEqBalance);
  const homeSections = useUi((s) => s.homeSections);
  const setHomeSections = useUi((s) => s.setHomeSections);
  const resetHomeSections = useUi((s) => s.resetHomeSections);
  const contentSpeedDial = useUi((s) => s.contentSpeedDial);
  const replaceVideosWithAudio = useUi((s) => s.replaceVideosWithAudio);
  const hideRecents = useUi((s) => s.hideRecents);
  const hideVideosFromHome = useUi((s) => s.hideVideosFromHome);
  const hideTopPicks = useUi((s) => s.hideTopPicks);
  const hideFindYourMood = useUi((s) => s.hideFindYourMood);
  const hideCategoryChips = useUi((s) => s.hideCategoryChips);
  const squareVideoThumbnails = useUi((s) => s.squareVideoThumbnails);
  const setContentToggle = useUi((s) => s.setContentToggle);
  const disableBlendEffects = useUi((s) => s.disableBlendEffects);
  const liquidGlassEnabled = useUi((s) => s.liquidGlassEnabled);
  const fullScreenCoverArt = useUi((s) => s.fullScreenCoverArt);
  const fourThreeCoverArt = useUi((s) => s.fourThreeCoverArt);
  const fullScreenAlbumCover = useUi((s) => s.fullScreenAlbumCover);
  const showTotalDuration = useUi((s) => s.showTotalDuration);
  const playerThemeStyle = useUi((s) => s.playerThemeStyle);
  const setPlayerThemeStyle = useUi((s) => s.setPlayerThemeStyle);
  const animatedCoverArt = useUi((s) => s.animatedCoverArt);
  const disableArtistLoopingVideo = useUi((s) => s.disableArtistLoopingVideo);
  const animatedCoverOverCellular = useUi((s) => s.animatedCoverOverCellular);
  const artistSignatures = useUi((s) => s.artistSignatures);
  const hideLyricsPreview = useUi((s) => s.hideLyricsPreview);
  const blurUnfocusedLyrics = useUi((s) => s.blurUnfocusedLyrics);
  const lockScreenPlayer = useUi((s) => s.lockScreenPlayer);
  const lockScreenShowPaused = useUi((s) => s.lockScreenShowPaused);
  const lockScreenClock = useUi((s) => s.lockScreenClock);
  const setLockScreenClock = useUi((s) => s.setLockScreenClock);
  const lockScreenAnimatedArt = useUi((s) => s.lockScreenAnimatedArt);
  const lockScreenTallArt = useUi((s) => s.lockScreenTallArt);
  const lockScreenQuickButtons = useUi((s) => s.lockScreenQuickButtons);
  const lockScreenKeepAwake = useUi((s) => s.lockScreenKeepAwake);
  const highPerformanceMode = useUi((s) => s.highPerformanceMode);
  const showCachedSongsFolder = useUi((s) => s.showCachedSongsFolder);
  const workOutGenres = useUi((s) => s.workOutGenres);
  const hideVolumeBar = useUi((s) => s.hideVolumeBar);
  const bestPartButton = useUi((s) => s.bestPartButton);
  const showStatsForNerds = useUi((s) => s.showStatsForNerds);
  const visibleToPc = useUi((s) => s.visibleToPc);
  const pcDeviceName = useUi((s) => s.pcDeviceName);
  const setPcDeviceName = useUi((s) => s.setPcDeviceName);
  const setAppearanceToggle = useUi((s) => s.setAppearanceToggle);
  const [customizeHomeOpen, setCustomizeHomeOpen] = useState(false);
  const settingsQuery = useUi((s) => s.settingsQuery);
  const setSettingsQuery = useUi((s) => s.setSettingsQuery);
  const jamPhase = useJam((s) => s.phase);
  const jamState = useJam((s) => s.state);
  const inJamParty = jamPhase === 'room' && jamState !== null;
  const jamParticipantCount = jamState?.participants.length ?? 0;
  const listenTogetherSubtitle = inJamParty
    ? `In party ${jamState.room_code} · ${jamParticipantCount} ${jamParticipantCount === 1 ? 'listener' : 'listeners'}`
    : 'Share a code and play the same music, in time';
  const listenTogetherSectionSubtitle = inJamParty
    ? `In party ${jamState.room_code} · ${jamParticipantCount} ${jamParticipantCount === 1 ? 'listener' : 'listeners'}`
    : 'Listen in sync with friends in a room';
  const checkForUpdates = useAppUpdate((s) => s.checkForUpdates);
  const updatePhase = useAppUpdate((s) => s.phase);
  const [ytStatus, setYtStatus] = useState<'idle' | 'checking' | 'ok' | 'offline'>('idle');
  const [activeSection, setActiveSection] = useState<string | null>(null);
  const [focusedBlurb, setFocusedBlurb] = useState(
    'Playback, sound and display preferences for Punjabi Beats.',
  );
  const normalizedQuery = settingsQuery.trim().toLowerCase();
  const hasQuery = normalizedQuery.length > 0;
  const isSubPage = activeSection !== null && !hasQuery;
  const matchesQuery = (label: string, synonyms: string[] = []): boolean => {
    if (!hasQuery) return true;
    if (label.toLowerCase().includes(normalizedQuery)) return true;
    return synonyms.some((syn) => syn.toLowerCase().includes(normalizedQuery));
  };
  const showSec = (...names: string[]) =>
    hasQuery || (activeSection !== null && names.includes(activeSection));
  const showListenTogetherHub = matchesQuery('Listen together', ['jam', 'party', 'sync', 'friends']);
  const showConnectPcHub = matchesQuery('Connect to PC', ['pc', 'desktop', 'devices', 'connect']);
  const showSourcesRow = matchesQuery('Sources', ['addon', 'direct', 'prefetch']);
  const showDirectStreamRow = matchesQuery('Direct Source Stream', ['addon', 'direct', 'prefetch', 'sources']);
  const playNextOnSwipe = useUi((st) => st.playNextOnSwipe);
  const dontRepeatSessionSongs = useUi((st) => st.dontRepeatSessionSongs);
  const stopMusicOnClose = useUi((st) => st.stopMusicOnClose);
  const hidePlayerHandle = useUi((st) => st.hidePlayerHandle);
  const showListenTogetherButton = useUi((st) => st.showListenTogetherButton);
  const keepScreenOn = useUi((st) => st.keepScreenOn);
  const hideStatusBar = useUi((st) => st.hideStatusBar);
  const showQueueHistory = useUi((st) => st.showQueueHistory);
  const hideSongStatus = useUi((st) => st.hideSongStatus);
  const appIconStyle = useUi((st) => st.appIconStyle);
  const smartAudioAlignment = usePlayer((st) => st.smartAudioAlignment);
  const [focusedRow, setFocusedRow] = useState<'jam' | 'update' | null>(null);
  const [accountEmail, setAccountEmail] = useState<string | null>(null);
  const [accountName, setAccountName] = useState<string | null>(null);
  const [confirmSignOut, setConfirmSignOut] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [storageStats, setStorageStats] = useState<StorageStats>({
    cacheBytes: 0,
    songCacheBytes: 0,
    imageCacheBytes: 0,
    downloadsBytes: 0,
    downloadedCount,
    freeDiskBytes: null,
    isLowDisk: false,
  });
  const [cacheLimitMb, setCacheLimitMb] = useState<CacheLimitMb>(1024);
  const [storageBusy, setStorageBusy] = useState(false);
  const [storageConfirm, setStorageConfirm] = useState<'cache' | 'downloads' | null>(null);
  const k = useScale();
  const bottomPad = useBottomInsetPadding();

  const refreshStorageStats = useCallback(async () => {
    const next = await inspectStorageStats();
    setStorageStats(next);
  }, []);

  useEffect(() => {
    void refreshStorageStats();
  }, [downloadedCount, refreshStorageStats]);

  const STREAM_QUALITY_TIERS: { id: StreamQualityTier; label: string; desc: string }[] = [
    { id: 'lossless', label: 'Lossless', desc: 'Your addons + JioSaavn, bit-exact where available · 300+ MB/hr' },
    { id: 'high', label: 'High', desc: 'JioSaavn up to 320kbps, YouTube fallback · 144 MB/hr' },
    { id: 'medium', label: 'Medium', desc: 'Best available · ~171 kbps Opus · 77 MB/hr' },
    { id: 'low', label: 'Low', desc: '~64 kbps · smallest download · 29 MB/hr' },
  ];
  const DOWNLOAD_QUALITY_TIERS: { id: DownloadQualityTier; label: string; desc: string }[] = [
    { id: 'lossless', label: 'Lossless', desc: 'Bit-exact if a source has it, best Opus if not · ~35 MB per track' },
    { id: 'high', label: 'High', desc: 'Best audio on offer; source quality first · ~8 MB per track' },
    { id: 'standard', label: 'Standard', desc: '~128 kbps Opus · fits more on the device · ~4 MB per track' },
  ];
  const tierLabel = (tier: StreamQualityTier) => tier.charAt(0).toUpperCase() + tier.slice(1);
  const dlTierLabel = (tier: DownloadQualityTier) => tier.charAt(0).toUpperCase() + tier.slice(1);
  const mapTierToAudioQuality = (tier: StreamQualityTier): AudioQuality =>
    tier === 'low' ? 'low' : tier === 'medium' ? 'auto' : 'high';
  const AUTOMIX_PERF_OPTIONS: { id: AutomixPerformance; label: string; desc: string }[] = [
    { id: 'efficient', label: 'Efficient', desc: '1 thread · lowest heat and battery use · analysis may take longer' },
    { id: 'balanced', label: 'Balanced', desc: '2 threads · recommended balance of speed, heat and battery' },
    { id: 'performance', label: 'Performance', desc: '4 threads · fastest analysis · higher heat and battery use' },
  ];
  const EQ_BAND_LABELS = ['60', '150', '400', '1k', '2.5k', '6k', '14k'];
  const EQ_PRESETS: { name: string; bands: number[] }[] = [
    { name: 'Flat', bands: [0, 0, 0, 0, 0, 0, 0] },
    { name: 'Acoustic', bands: [4, 3, 1, 1, 3, 3, 2] },
    { name: 'Bass boost', bands: [6, 5, 3, 0, 0, 0, 0] },
    { name: 'Bass cut', bands: [-6, -4, -2, 0, 0, 0, 0] },
    { name: 'Vocal', bands: [-2, -1, 2, 4, 4, 2, -1] },
    { name: 'Treble boost', bands: [0, 0, 0, 1, 3, 5, 6] },
    { name: 'Treble cut', bands: [0, 0, 0, 0, -2, -4, -6] },
    { name: 'Loudness', bands: [5, 3, 0, -1, 0, 3, 5] },
    { name: 'Spoken word', bands: [-3, -1, 2, 4, 3, 1, -2] },
    { name: 'Electronic', bands: [5, 4, 1, 0, 2, 4, 5] },
    { name: 'Rock', bands: [4, 3, 0, -1, 2, 4, 5] },
    { name: 'Hip-hop', bands: [6, 5, 2, 0, 1, 2, 3] },
    { name: 'Jazz', bands: [3, 2, 0, 2, 1, 2, 3] },
    { name: 'Classical', bands: [3, 2, 1, 0, 1, 2, 4] },
    { name: 'Small speakers', bands: [-2, 1, 3, 4, 2, 0, -1] },
    { name: 'Late night', bands: [-3, -1, 1, 2, 1, -1, -3] },
  ];
  const perfLabel = (p: AutomixPerformance) => p.charAt(0).toUpperCase() + p.slice(1);
  const goBackFromSection = () => {
    if (activeSection === 'Download quality') {
      setActiveSection('Downloads');
    } else if (activeSection === 'Preset') {
      setActiveSection('Equalizer');
    } else if (activeSection === 'Equalizer' || activeSection === 'Automix performance') {
      setActiveSection('Playback');
    } else {
      setActiveSection(null);
    }
  };

  useEffect(() => {
    if (!isSubPage || Platform.OS === 'web') return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      goBackFromSection();
      return true;
    });
    return () => sub.remove();
  }, [isSubPage, activeSection]);

  useEffect(() => {
    let alive = true;
    supabase.auth.getSession().then(({ data }) => {
      if (!alive) return;
      const u = data.session?.user;
      setAccountEmail(u?.email ?? null);
      const metaName = typeof u?.user_metadata?.full_name === 'string' ? u.user_metadata.full_name : null;
      setAccountName(metaName);
    }).catch(() => {});
    return () => { alive = false; };
  }, []);

  const handleSignOut = async (scope: 'local' | 'global' = 'local') => {
    if (!confirmSignOut) {
      setConfirmSignOut(true);
      setTimeout(() => setConfirmSignOut(false), 3000);
      return;
    }
    setSigningOut(true);
    clearLibrarySyncTimer();
    try {
      await supabase.auth.signOut({ scope });
    } finally {
      setSigningOut(false);
      setConfirmSignOut(false);
    }
  };

  const testInnerTube = async () => {
    setYtStatus('checking');
    const ok = await checkInnerTubeHealth(innerTubeUrl);
    setYtStatus(ok ? 'ok' : 'offline');
  };

  const TV_BLURBS: Record<string, string> = {
    Downloads: 'Offline saved tracks and download quality.',
    Playback: 'AutoDJ, crossfade, equalizer, and audio quality.',
    'Content Preferences': 'Music language and feed preferences.',
    Appearance: 'Theme, animations, and blur preferences.',
    'Lock Screen': 'Media notification and lock screen controls.',
    Performance: 'Reduce motion, blur, and cache behavior.',
    'Local music': 'Local music folder picker and non-music audio filter.',
    Storage: 'Inspect and clear song cache, image cache, and downloads.',
    Network: 'Wi-Fi and mobile data quality ceilings.',
    'Backup and Restore': 'Sync playlists and liked songs via cloud.',
    Miscellaneous: 'Player gestures, screen behavior, and app icon.',
    Language: 'Choose music feed language.',
    About: 'App version, updates, and diagnostic logs.',
  };

  const mainScroll = (
    <ScrollView
      style={s.scroll}
      contentContainerStyle={{ paddingHorizontal: 20 * k, paddingTop: 12 * k, paddingBottom: bottomPad }}
      showsVerticalScrollIndicator={false}
    >
      <View style={[s.topRow, { marginBottom: 14 * k }]}>
        <Pressable
          hitSlop={10}
          accessibilityLabel="Back"
          onPress={() => {
            if (isSubPage) {
              goBackFromSection();
            } else if (router.canGoBack()) {
              router.back();
            } else {
              router.replace('/');
            }
          }}
          style={({ pressed }) => [
            s.backBtn,
            { width: 40 * k, height: 40 * k, borderRadius: 20 * k, justifyContent: 'center' },
            pressed && { opacity: 0.72 },
          ]}
        >
          <Svg width={20 * k} height={20 * k} viewBox="0 0 24 24">
            <Path d="M15 18l-6-6 6-6" stroke="#FFFFFF" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" fill="none" />
          </Svg>
        </Pressable>
      </View>

      <Text style={{ fontFamily: FONT_BOLD, fontSize: 38 * k, letterSpacing: -0.6, color: '#FFFFFF', marginBottom: 14 * k }}>
        {isSubPage ? activeSection : 'Settings'}
      </Text>

      {!isSubPage && (
        <>
      {/* BitChord-style Search settings pill */}
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          backgroundColor: '#1C1C1E',
          borderRadius: 999,
          paddingHorizontal: 16 * k,
          height: 44 * k,
          marginBottom: 20 * k,
          borderWidth: 1,
          borderColor: 'rgba(255,255,255,0.08)',
        }}
      >
        <Svg width={17 * k} height={17 * k} viewBox="0 0 24 24" style={{ marginRight: 10 * k }}>
          <Circle cx={11} cy={11} r={7} stroke="#8E8E93" strokeWidth={2.1} fill="none" />
          <Path d="M20 20l-3.5-3.5" stroke="#8E8E93" strokeWidth={2.1} strokeLinecap="round" fill="none" />
        </Svg>
        <TextInput
          testID="settings-search-input"
          value={settingsQuery}
          onChangeText={setSettingsQuery}
          placeholder="Search settings"
          placeholderTextColor="#8E8E93"
          style={{ flex: 1, fontFamily: FONT_MED, fontSize: 15 * k, color: '#FFFFFF', padding: 0 }}
        />
      </View>

      <View style={[s.card, { borderRadius: 20 * k, marginBottom: 20 * k }]}>
        {Boolean(accountEmail) && (
          <>
            <View style={[s.row, { paddingHorizontal: 16 * k, paddingVertical: 14 * k, gap: 12 * k }]}>
              <View style={s.rowCopy}>
                <Text numberOfLines={1} style={{ fontFamily: FONT_SEMI, fontSize: 15 * k, color: '#FFFFFF' }}>
                  {accountName || accountEmail}
                </Text>
                <Text numberOfLines={1} style={{ fontFamily: FONT_MED, fontSize: 12.5 * k, color: '#8E8E93', marginTop: 2 * k }}>
                  {accountName ? `${accountEmail} · Cloud Sync active` : 'Cloud Sync active · Playlists & Liked Songs'}
                </Text>
              </View>
              {confirmSignOut && (
                <Pressable
                  testID="settings-sign-out-all"
                  disabled={signingOut}
                  onPress={() => void handleSignOut('global')}
                  style={({ pressed }) => [
                    {
                      paddingHorizontal: 12 * k,
                      paddingVertical: 8 * k,
                      borderRadius: 999,
                      backgroundColor: 'rgba(255,69,58,0.22)',
                      borderWidth: 1,
                      borderColor: 'rgba(255,69,58,0.45)',
                      marginRight: 8 * k,
                      opacity: signingOut ? 0.5 : pressed ? 0.75 : 1,
                    },
                  ]}
                >
                  <Text style={{ fontFamily: FONT_SEMI, fontSize: 12.5 * k, color: '#FF6961' }}>
                    All devices
                  </Text>
                </Pressable>
              )}
              <Pressable
                testID="settings-sign-out"
                disabled={signingOut}
                onPress={() => void handleSignOut('local')}
                style={({ pressed }) => [
                  {
                    paddingHorizontal: 14 * k,
                    paddingVertical: 8 * k,
                    borderRadius: 999,
                    backgroundColor: confirmSignOut ? '#FF453A' : 'rgba(255,255,255,0.12)',
                    opacity: signingOut ? 0.5 : pressed ? 0.75 : 1,
                  },
                ]}
              >
                <Text style={{ fontFamily: FONT_SEMI, fontSize: 13 * k, color: '#FFFFFF' }}>
                  {signingOut ? 'Signing out…' : confirmSignOut ? 'Confirm?' : 'Sign out'}
                </Text>
              </Pressable>
            </View>
            <View style={s.divider} />
          </>
        )}
        <Pressable
          onPress={() => useUi.getState().showToast(accountEmail ? `Signed in as ${accountEmail}` : 'Not signed in')}
          style={({ pressed }) => [s.row, { padding: 16 * k }, pressed && { opacity: 0.75 }]}
        >
          <View style={s.rowCopy}>
            <Text style={{ fontFamily: FONT_SEMI, fontSize: 15 * k, color: '#FFFFFF' }}>Account & integrations</Text>
            <Text style={{ fontFamily: FONT, fontSize: 12.5 * k, color: '#8E8E93', marginTop: 2 * k }}>
              {accountEmail || 'Not signed in'}
            </Text>
          </View>
          <Text style={{ fontFamily: FONT_SEMI, fontSize: 16 * k, color: '#8E8E93' }}>›</Text>
        </Pressable>
        {showListenTogetherHub && (
          <>
            <View style={[s.divider, { marginHorizontal: 16 * k }]} />
            <Pressable
              testID="settings-listen-together-row"
              onPress={() => router.push('/jam')}
              style={({ pressed }) => [s.row, { padding: 16 * k }, pressed && { opacity: 0.75 }]}
            >
              <View style={s.rowCopy}>
                <Text style={{ fontFamily: FONT_SEMI, fontSize: 15 * k, color: '#FFFFFF' }}>Listen together</Text>
                <Text style={{ fontFamily: FONT, fontSize: 12.5 * k, color: '#8E8E93', marginTop: 2 * k }}>
                  {listenTogetherSubtitle}
                </Text>
              </View>
              <Text style={{ fontFamily: FONT_SEMI, fontSize: 16 * k, color: '#8E8E93' }}>›</Text>
            </Pressable>
          </>
        )}
        {showConnectPcHub && (
          <>
            <View style={[s.divider, { marginHorizontal: 16 * k }]} />
            <Pressable
              testID="settings-connect-pc-row"
              onPress={() => setActiveSection('Connect to PC')}
              style={({ pressed }) => [s.row, { padding: 16 * k }, pressed && { opacity: 0.75 }]}
            >
              <View style={s.rowCopy}>
                <Text style={{ fontFamily: FONT_SEMI, fontSize: 15 * k, color: '#FFFFFF' }}>Connect to PC</Text>
                <Text style={{ fontFamily: FONT, fontSize: 12.5 * k, color: '#8E8E93', marginTop: 2 * k }}>
                  Play on Punjabi Beats desktop over Wi-Fi or web
                </Text>
              </View>
              <Text style={{ fontFamily: FONT_SEMI, fontSize: 16 * k, color: '#8E8E93' }}>›</Text>
            </Pressable>
          </>
        )}
      </View>

      <Text style={{ fontFamily: FONT_SEMI, fontSize: 11.5 * k, letterSpacing: 1.2, color: '#8E8E93', marginBottom: 8 * k }}>
        AUDIO QUALITY
      </Text>
      <View style={[s.card, { borderRadius: 16 * k, marginBottom: 20 * k }]}>
        {showSourcesRow && (
          <Pressable
            testID="settings-sources-row"
            onPress={() => setActiveSection('Sources')}
            style={({ pressed }) => [s.row, { padding: 16 * k }, pressed && { opacity: 0.75 }]}
          >
            <View style={s.rowCopy}>
              <Text style={{ fontFamily: FONT_SEMI, fontSize: 15 * k, color: '#FFFFFF' }}>Sources</Text>
              <Text style={{ fontFamily: FONT, fontSize: 12.5 * k, color: '#8E8E93', marginTop: 2 * k }}>
                YouTube Music (InnerTubeX) · JioSaavn · Audius
              </Text>
            </View>
            <Text style={{ fontFamily: FONT_SEMI, fontSize: 16 * k, color: '#8E8E93' }}>›</Text>
          </Pressable>
        )}
        {showDirectStreamRow && (
          <>
            {showSourcesRow && <View style={[s.divider, { marginHorizontal: 16 * k }]} />}
            <View style={[s.row, { padding: 16 * k, opacity: inJamParty ? 0.5 : 1 }]}>
              <View style={s.rowCopy}>
                <Text style={{ fontFamily: FONT_SEMI, fontSize: 15 * k, color: '#FFFFFF' }}>Direct Source Stream</Text>
                {inJamParty && (
                  <Text style={{ fontFamily: FONT, fontSize: 12.5 * k, color: '#8E8E93', marginTop: 2 * k }}>
                    Disabled during a Listen Together party
                  </Text>
                )}
              </View>
              <Switch
                testID="settings-direct-source-switch"
                value={innerTubeEnabled}
                disabled={inJamParty}
                onValueChange={(v) => {
                  if (!inJamParty) setInnerTubeEnabled(v);
                }}
              />
            </View>
          </>
        )}
        <View style={[s.divider, { marginHorizontal: 16 * k }]} />
        <Pressable
          testID="settings-wifi-quality-row"
          onPress={() => setActiveSection('On Wi-Fi')}
          style={({ pressed }) => [s.row, { padding: 16 * k }, pressed && { opacity: 0.75 }]}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 * k, flex: 1 }}>
            <Text style={{ fontFamily: FONT_SEMI, fontSize: 15 * k, color: '#FFFFFF' }}>On Wi-Fi</Text>
            <View style={{ backgroundColor: 'rgba(255,255,255,0.12)', paddingHorizontal: 6 * k, paddingVertical: 2 * k, borderRadius: 4 * k }}>
              <Text style={{ fontFamily: FONT_SEMI, fontSize: 9.5 * k, color: '#FFFFFF' }}>IN USE</Text>
            </View>
          </View>
          <Text style={{ fontFamily: FONT_MED, fontSize: 13.5 * k, color: '#8E8E93' }}>
            {`${tierLabel(wifiQualityTier)} ›`}
          </Text>
        </Pressable>
        <View style={[s.divider, { marginHorizontal: 16 * k }]} />
        <Pressable
          testID="settings-mobile-quality-row"
          onPress={() => setActiveSection('On mobile data')}
          style={({ pressed }) => [s.row, { padding: 16 * k }, pressed && { opacity: 0.75 }]}
        >
          <Text style={{ fontFamily: FONT_SEMI, fontSize: 15 * k, color: '#FFFFFF', flex: 1 }}>On mobile data</Text>
          <Text style={{ fontFamily: FONT_MED, fontSize: 13.5 * k, color: '#8E8E93' }}>
            {`${tierLabel(mobileQualityTier)} ›`}
          </Text>
        </Pressable>
      </View>

      <View style={[s.card, { borderRadius: 16 * k, marginBottom: 24 * k }]}>
        {[
          'Downloads',
          'Playback',
          'Content Preferences',
          'Appearance',
          'Lock Screen',
          'Performance',
          'Local music',
          'Storage',
          'Network',
          'Backup and Restore',
          'Miscellaneous',
          'Language',
        ]
          .filter((label) => {
            if (label === 'Local music') {
              return matchesQuery(label, ['local music folder', 'filter non-music audio', 'rescan', 'remove folder']);
            }
            if (label === 'Playback') {
              return matchesQuery(label, ['smart track buffering', 'prefetch', 'autodj', 'crossfade', 'equalizer']);
            }
            if (label === 'Network') {
              return matchesQuery(label, ['sources', 'addon', 'direct', 'prefetch', 'innertubex']);
            }
            return matchesQuery(label);
          })
          .map((label, idx) => (
            <View key={label}>
              {idx > 0 && <View style={[s.divider, { marginHorizontal: 16 * k }]} />}
              <Pressable
                onFocus={() => setFocusedBlurb(TV_BLURBS[label] ?? label)}
                onPress={() => {
                  if (label === 'Local music') {
                    router.push('/settings-local-music');
                  } else {
                    setActiveSection(label);
                  }
                }}
                style={({ pressed }) => [s.row, { padding: 16 * k }, pressed && { opacity: 0.75 }]}
              >
                <Text style={{ fontFamily: FONT_SEMI, fontSize: 15 * k, color: '#FFFFFF', flex: 1 }}>{label}</Text>
                <Text style={{ fontFamily: FONT_SEMI, fontSize: 16 * k, color: '#8E8E93' }}>›</Text>
              </Pressable>
            </View>
          ))}
      </View>

      {!hasQuery && (
        <View style={[s.card, { borderRadius: 16 * k, padding: 16 * k, marginBottom: 24 * k }]}>
          <Text style={{ fontFamily: FONT_SEMI, fontSize: 13 * k, color: '#8E8E93', letterSpacing: 0.8, marginBottom: 6 * k }}>
            ABOUT
          </Text>
          <Text style={{ fontFamily: FONT_SEMI, fontSize: 14.5 * k, color: '#FFFFFF', marginBottom: 4 * k }}>
            Created by Arman Sidhu
          </Text>
          <Text style={{ fontFamily: FONT, fontSize: 13 * k, color: '#8E8E93', lineHeight: 20 * k }}>
            {`Punjabi Beats ${APP_VERSION} — cross-platform music player built with React Native + Expo.`}
          </Text>
        </View>
      )}
        </>
      )}

      {(activeSection !== null || settingsQuery.trim().length > 0) && (
        <>
          {hasQuery && (
            <Pressable
              onPress={() => {
                setActiveSection(null);
                setSettingsQuery('');
              }}
              style={({ pressed }) => [
                {
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 6 * k,
                  alignSelf: 'flex-start',
                  paddingHorizontal: 14 * k,
                  paddingVertical: 8 * k,
                  borderRadius: 999,
                  backgroundColor: 'rgba(255,255,255,0.10)',
                  marginBottom: 16 * k,
                },
                pressed && { opacity: 0.75 },
              ]}
            >
              <Text style={{ fontFamily: FONT_SEMI, fontSize: 13 * k, color: '#FFFFFF' }}>
                Clear search
              </Text>
            </Pressable>
          )}

      {showSec('Sources') && (
        <>
          <Text style={{ fontFamily: FONT_SEMI, fontSize: 11.5 * k, letterSpacing: 1.2, color: '#8E8E93', marginBottom: 8 * k }}>
            SOURCES, TRIED IN THIS ORDER
          </Text>
          <View style={[s.card, { borderRadius: 20 * k, marginBottom: 14 * k }]}>
            <View style={[s.row, { padding: 16 * k, gap: 12 * k }]}>
              <Text style={{ fontFamily: FONT_SEMI, fontSize: 15 * k, color: '#8E8E93', width: 16 * k, textAlign: 'center' }}>1</Text>
              <View style={s.rowCopy}>
                <Text style={{ fontFamily: FONT_SEMI, fontSize: 15.5 * k, color: '#FFFFFF' }}>JioSaavn</Text>
                <Text style={{ fontFamily: FONT, fontSize: 12.5 * k, color: '#8E8E93', marginTop: 2 * k, lineHeight: 17 * k }}>
                  May match the wrong version of a song. Enable at your own risk.
                </Text>
              </View>
              <Switch
                testID="settings-sources-jiosaavn-switch"
                value={jioSaavnEnabled}
                onValueChange={setJioSaavnEnabled}
              />
            </View>
            <View style={[s.divider, { marginHorizontal: 16 * k }]} />
            <View style={[s.row, { padding: 16 * k, gap: 12 * k }]}>
              <Text style={{ fontFamily: FONT_SEMI, fontSize: 15 * k, color: '#8E8E93', width: 16 * k, textAlign: 'center' }}>2</Text>
              <View style={s.rowCopy}>
                <Text style={{ fontFamily: FONT_SEMI, fontSize: 15.5 * k, color: '#FFFFFF' }}>YouTube Music</Text>
                <Text style={{ fontFamily: FONT, fontSize: 12.5 * k, color: '#8E8E93', marginTop: 2 * k }}>
                  Lossy · Full catalogue · Radio
                </Text>
              </View>
              <Text style={{ fontFamily: FONT_MED, fontSize: 13 * k, color: '#8E8E93' }}>Always on</Text>
            </View>
            <View style={[s.divider, { marginHorizontal: 16 * k }]} />
            <Pressable
              testID="settings-sources-add-addon"
              onPress={() => setActiveSection('Network')}
              style={({ pressed }) => [s.row, { padding: 16 * k, gap: 12 * k }, pressed && { opacity: 0.75 }]}
            >
              <Text style={{ fontFamily: FONT_SEMI, fontSize: 22 * k, color: '#FFFFFF', width: 16 * k, textAlign: 'center' }}>+</Text>
              <View style={s.rowCopy}>
                <Text style={{ fontFamily: FONT_SEMI, fontSize: 15.5 * k, color: '#FFFFFF' }}>Add an addon</Text>
                <Text style={{ fontFamily: FONT, fontSize: 12.5 * k, color: '#8E8E93', marginTop: 2 * k, lineHeight: 17 * k }}>
                  Point Punjabi Beats at an addon server you host or were given a link to
                </Text>
              </View>
            </Pressable>
          </View>
          <Text style={{ fontFamily: FONT, fontSize: 12.5 * k, color: '#8E8E93', lineHeight: 18 * k, marginBottom: 14 * k }}>
            If a source does not have a track or cannot be reached, Punjabi Beats tries the next one. Sources above YouTube can replace its recording when they return a better version.
          </Text>
          <Text style={{ fontFamily: FONT, fontSize: 12.5 * k, color: '#8E8E93', lineHeight: 18 * k, marginBottom: 22 * k }}>
            No enabled source can provide lossless audio. Add an addon to play lossless files without transcoding.
          </Text>

          <Text style={{ fontFamily: FONT_SEMI, fontSize: 11.5 * k, letterSpacing: 1.2, color: '#8E8E93', marginBottom: 8 * k }}>
            WEBDAV
          </Text>
          <View style={[s.card, { borderRadius: 20 * k, marginBottom: 8 * k }]}>
            <Pressable
              onPress={() => useUi.getState().showToast('WebDAV support coming soon')}
              style={({ pressed }) => [s.row, { padding: 16 * k, gap: 12 * k }, pressed && { opacity: 0.75 }]}
            >
              <View style={s.rowCopy}>
                <Text style={{ fontFamily: FONT_SEMI, fontSize: 15.5 * k, color: '#FFFFFF' }}>WebDAV</Text>
                <Text style={{ fontFamily: FONT, fontSize: 12.5 * k, color: '#8E8E93', marginTop: 2 * k }}>
                  Connect a server under Sources
                </Text>
              </View>
              <Text style={{ fontFamily: FONT_SEMI, fontSize: 18 * k, color: '#8E8E93' }}>›</Text>
            </Pressable>
          </View>
          <Text style={{ fontFamily: FONT, fontSize: 12.5 * k, color: '#8E8E93', lineHeight: 18 * k, marginBottom: 22 * k }}>
            Point Punjabi Beats at a WebDAV music folder — your Nextcloud Music directory or any server speaking WebDAV.
          </Text>

          <Text style={{ fontFamily: FONT_SEMI, fontSize: 11.5 * k, letterSpacing: 1.2, color: '#8E8E93', marginBottom: 8 * k }}>
            SMB
          </Text>
          <View style={[s.card, { borderRadius: 20 * k, marginBottom: 8 * k }]}>
            <Pressable
              onPress={() => useUi.getState().showToast('SMB support coming soon')}
              style={({ pressed }) => [s.row, { padding: 16 * k, gap: 12 * k }, pressed && { opacity: 0.75 }]}
            >
              <View style={s.rowCopy}>
                <Text style={{ fontFamily: FONT_SEMI, fontSize: 15.5 * k, color: '#FFFFFF' }}>SMB</Text>
                <Text style={{ fontFamily: FONT, fontSize: 12.5 * k, color: '#8E8E93', marginTop: 2 * k }}>
                  Connect a share under Sources
                </Text>
              </View>
              <Text style={{ fontFamily: FONT_SEMI, fontSize: 18 * k, color: '#8E8E93' }}>›</Text>
            </Pressable>
          </View>
          <Text style={{ fontFamily: FONT, fontSize: 12.5 * k, color: '#8E8E93', lineHeight: 18 * k, marginBottom: 22 * k }}>
            Point Punjabi Beats at a shared music folder — a NAS or Windows share speaking SMB.
          </Text>

          <Text style={{ fontFamily: FONT_SEMI, fontSize: 11.5 * k, letterSpacing: 1.2, color: '#8E8E93', marginBottom: 8 * k }}>
            SOURCE MATCHING
          </Text>
          <View style={[s.card, { borderRadius: 20 * k, padding: 16 * k, marginBottom: 8 * k }]}>
            <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 14 * k }}>
              <View style={s.rowCopy}>
                <Text style={{ fontFamily: FONT_SEMI, fontSize: 15.5 * k, color: '#FFFFFF' }}>Track length tolerance</Text>
                <Text style={{ fontFamily: FONT, fontSize: 12.5 * k, color: '#8E8E93', marginTop: 2 * k, lineHeight: 17 * k }}>
                  Maximum duration difference allowed for a replacement stream
                </Text>
              </View>
              <Text style={{ fontFamily: FONT_SEMI, fontSize: 15 * k, color: '#8E8E93', marginLeft: 10 * k }}>
                {`${trackLengthToleranceSec} s`}
              </Text>
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 * k }}>
              <Pressable
                testID="settings-tolerance-minus"
                onPress={() => setTrackLengthToleranceSec(trackLengthToleranceSec - 1)}
                style={({ pressed }) => [s.stepBtn, { width: 38 * k, height: 34 * k, borderRadius: 10 * k }, pressed && { opacity: 0.72 }]}
              >
                <Text style={{ fontFamily: FONT_SEMI, fontSize: 18 * k, color: '#FFFFFF', marginTop: -2 }}>−</Text>
              </Pressable>
              <View style={{ flex: 1, height: 10 * k, borderRadius: 999, backgroundColor: 'rgba(255,255,255,0.12)', overflow: 'hidden' }}>
                <View style={{ width: `${((trackLengthToleranceSec - 1) / 14) * 100}%`, height: '100%', backgroundColor: '#FFFFFF', borderRadius: 999 }} />
              </View>
              <Pressable
                testID="settings-tolerance-plus"
                onPress={() => setTrackLengthToleranceSec(trackLengthToleranceSec + 1)}
                style={({ pressed }) => [s.stepBtn, { width: 38 * k, height: 34 * k, borderRadius: 10 * k }, pressed && { opacity: 0.72 }]}
              >
                <Text style={{ fontFamily: FONT_SEMI, fontSize: 18 * k, color: '#FFFFFF', marginTop: -2 }}>+</Text>
              </Pressable>
            </View>
          </View>
          <Text style={{ fontFamily: FONT, fontSize: 12.5 * k, color: '#8E8E93', lineHeight: 18 * k, marginBottom: 24 * k }}>
            A larger tolerance accepts more source matches; a smaller tolerance is stricter. The default is 5 seconds.
          </Text>
        </>
      )}

      {showSec('On Wi-Fi') && (
        <>
          <View style={[s.card, { borderRadius: 20 * k, marginBottom: 10 * k }]}>
            {STREAM_QUALITY_TIERS.map((opt, idx) => {
              const selected = wifiQualityTier === opt.id;
              return (
                <View key={opt.id}>
                  {idx > 0 && <View style={[s.divider, { marginHorizontal: 16 * k }]} />}
                  <Pressable
                    testID={`settings-wifi-tier-${opt.id}`}
                    onPress={() => {
                      setWifiQualityTier(opt.id);
                      setWifiAudioQuality(mapTierToAudioQuality(opt.id));
                    }}
                    style={({ pressed }) => [s.row, { padding: 16 * k, gap: 12 * k }, pressed && { opacity: 0.75 }]}
                  >
                    <View style={s.rowCopy}>
                      <Text style={{ fontFamily: FONT_SEMI, fontSize: 15.5 * k, color: '#FFFFFF' }}>{opt.label}</Text>
                      <Text style={{ fontFamily: FONT, fontSize: 12.5 * k, color: '#8E8E93', marginTop: 2 * k, lineHeight: 17 * k }}>
                        {opt.desc}
                      </Text>
                    </View>
                    {selected && <Text style={{ fontFamily: FONT_BOLD, fontSize: 18 * k, color: '#FFFFFF' }}>✓</Text>}
                  </Pressable>
                </View>
              );
            })}
          </View>
          <Text style={{ fontFamily: FONT, fontSize: 12.5 * k, color: '#8E8E93', marginBottom: 24 * k }}>
            While on wi-fi
          </Text>
        </>
      )}

      {showSec('On mobile data') && (
        <>
          <View style={[s.card, { borderRadius: 20 * k, marginBottom: 10 * k }]}>
            {STREAM_QUALITY_TIERS.map((opt, idx) => {
              const selected = mobileQualityTier === opt.id;
              return (
                <View key={opt.id}>
                  {idx > 0 && <View style={[s.divider, { marginHorizontal: 16 * k }]} />}
                  <Pressable
                    testID={`settings-mobile-tier-${opt.id}`}
                    onPress={() => {
                      setMobileQualityTier(opt.id);
                      setMobileAudioQuality(mapTierToAudioQuality(opt.id));
                    }}
                    style={({ pressed }) => [s.row, { padding: 16 * k, gap: 12 * k }, pressed && { opacity: 0.75 }]}
                  >
                    <View style={s.rowCopy}>
                      <Text style={{ fontFamily: FONT_SEMI, fontSize: 15.5 * k, color: '#FFFFFF' }}>{opt.label}</Text>
                      <Text style={{ fontFamily: FONT, fontSize: 12.5 * k, color: '#8E8E93', marginTop: 2 * k, lineHeight: 17 * k }}>
                        {opt.desc}
                      </Text>
                    </View>
                    {selected && <Text style={{ fontFamily: FONT_BOLD, fontSize: 18 * k, color: '#FFFFFF' }}>✓</Text>}
                  </Pressable>
                </View>
              );
            })}
          </View>
          <Text style={{ fontFamily: FONT, fontSize: 12.5 * k, color: '#8E8E93', marginBottom: 24 * k }}>
            While on mobile data
          </Text>
        </>
      )}

      {showSec('Downloads') && (
        <>
          <View style={[s.card, { borderRadius: 20 * k, marginBottom: 24 * k }]}>
            <Pressable
              testID="settings-download-quality-row"
              onPress={() => setActiveSection('Download quality')}
              style={({ pressed }) => [s.row, { padding: 16 * k, gap: 12 * k }, pressed && { opacity: 0.75 }]}
            >
              <View style={s.rowCopy}>
                <Text style={{ fontFamily: FONT_SEMI, fontSize: 15.5 * k, color: '#FFFFFF' }}>Download quality</Text>
                <Text style={{ fontFamily: FONT, fontSize: 12.5 * k, color: '#8E8E93', marginTop: 2 * k }}>
                  {downloadQuality === 'lossless'
                    ? '~35 MB per track, whatever the connection'
                    : downloadQuality === 'high'
                      ? '~8 MB per track, best audio first'
                      : '~4 MB per track, saves storage'}
                </Text>
              </View>
              <Text style={{ fontFamily: FONT_MED, fontSize: 13.5 * k, color: '#8E8E93' }}>
                {`${dlTierLabel(downloadQuality)} ›`}
              </Text>
            </Pressable>
            <View style={[s.divider, { marginHorizontal: 16 * k }]} />
            <View style={[s.row, { padding: 16 * k, gap: 12 * k }]}>
              <Text style={{ fontFamily: FONT_SEMI, fontSize: 15.5 * k, color: '#FFFFFF', flex: 1 }}>
                Download over Wi-Fi only
              </Text>
              <Switch
                testID="settings-download-wifi-only-switch"
                value={downloadOverWifiOnly}
                onValueChange={setDownloadOverWifiOnly}
                trackColor={{ false: 'rgba(255,255,255,0.16)', true: '#34C759' }}
              />
            </View>
            <View style={[s.divider, { marginHorizontal: 16 * k }]} />
            <View style={[s.row, { padding: 16 * k, gap: 12 * k }]}>
              <Text style={{ fontFamily: FONT_SEMI, fontSize: 15.5 * k, color: '#FFFFFF', flex: 1 }}>
                Export compatible downloads
              </Text>
              <Switch
                testID="settings-export-compatible-switch"
                value={exportCompatibleDownloads}
                onValueChange={setExportCompatibleDownloads}
              />
            </View>
            <View style={[s.divider, { marginHorizontal: 16 * k }]} />
            <View style={[s.row, { padding: 16 * k, gap: 12 * k }]}>
              <View style={s.rowCopy}>
                <Text style={{ fontFamily: FONT_SEMI, fontSize: 15.5 * k, color: '#FFFFFF' }}>Keep playlists updated</Text>
                <Text style={{ fontFamily: FONT, fontSize: 12.5 * k, color: '#8E8E93', marginTop: 2 * k, lineHeight: 17 * k }}>
                  Checks twice a day and downloads songs newly added to your downloaded playlists
                </Text>
              </View>
              <Switch
                testID="settings-keep-playlists-updated-switch"
                value={keepPlaylistsUpdated}
                onValueChange={setKeepPlaylistsUpdated}
              />
            </View>
            <View style={[s.divider, { marginHorizontal: 16 * k }]} />
            <View style={[s.row, { padding: 16 * k, gap: 12 * k }]}>
              <View style={s.rowCopy}>
                <Text style={{ fontFamily: FONT_SEMI, fontSize: 15.5 * k, color: '#FFFFFF' }}>Download liked songs</Text>
                <Text style={{ fontFamily: FONT, fontSize: 12.5 * k, color: '#8E8E93', marginTop: 2 * k, lineHeight: 17 * k }}>
                  Downloads your Liked Music and every song you like from now on
                </Text>
              </View>
              <Switch
                testID="settings-download-liked-switch"
                value={downloadLikedSongs}
                onValueChange={setDownloadLikedSongs}
              />
            </View>
          </View>
        </>
      )}

      {showSec('Download quality') && (
        <>
          <View style={[s.card, { borderRadius: 20 * k, marginBottom: 10 * k }]}>
            {DOWNLOAD_QUALITY_TIERS.map((opt, idx) => {
              const selected = downloadQuality === opt.id;
              return (
                <View key={opt.id}>
                  {idx > 0 && <View style={[s.divider, { marginHorizontal: 16 * k }]} />}
                  <Pressable
                    testID={`settings-dl-tier-${opt.id}`}
                    onPress={() => setDownloadQuality(opt.id)}
                    style={({ pressed }) => [s.row, { padding: 16 * k, gap: 12 * k }, pressed && { opacity: 0.75 }]}
                  >
                    <View style={s.rowCopy}>
                      <Text style={{ fontFamily: FONT_SEMI, fontSize: 15.5 * k, color: '#FFFFFF' }}>{opt.label}</Text>
                      <Text style={{ fontFamily: FONT, fontSize: 12.5 * k, color: '#8E8E93', marginTop: 2 * k, lineHeight: 17 * k }}>
                        {opt.desc}
                      </Text>
                    </View>
                    {selected && <Text style={{ fontFamily: FONT_BOLD, fontSize: 18 * k, color: '#FFFFFF' }}>✓</Text>}
                  </Pressable>
                </View>
              );
            })}
          </View>
          <Text style={{ fontFamily: FONT, fontSize: 12.5 * k, color: '#8E8E93', marginBottom: 24 * k }}>
            For files kept on this device
          </Text>
        </>
      )}

      {showSec('Appearance') && (
        <>
      <Text style={[s.sectionTitle, { fontSize: 18 * k, marginBottom: 10 * k }]}>Appearance</Text>
      <View style={[s.card, { borderRadius: 16 * k, marginBottom: 22 * k }]}>
        <View style={{ paddingHorizontal: 16 * k, paddingVertical: 14 * k }}>
          <Text style={{ fontFamily: FONT_SEMI, fontSize: 15 * k, color: '#FFFFFF', marginBottom: 10 * k }}>Theme</Text>
          <View style={{ flexDirection: 'row', gap: 8 * k }}>
            {(['system', 'light', 'dark'] as ThemeMode[]).map((mode) => {
              const active = themeMode === mode;
              return (
                <Pressable
                  key={mode}
                  testID={`settings-theme-${mode}`}
                  onPress={() => setThemeMode(mode)}
                  style={[
                    {
                      flex: 1,
                      paddingVertical: 9 * k,
                      borderRadius: 999,
                      alignItems: 'center',
                      backgroundColor: active ? '#FFFFFF' : 'rgba(255,255,255,0.08)',
                    },
                  ]}
                >
                  <Text
                    style={{
                      fontFamily: FONT_SEMI,
                      fontSize: 13 * k,
                      color: active ? '#111111' : '#FFFFFF',
                      textTransform: 'capitalize',
                    }}
                  >
                    {mode}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>
        <View style={s.divider} />
        <View style={[s.row, { padding: 16 * k, gap: 12 * k }]}>
          <View style={s.rowCopy}>
            <Text style={{ fontFamily: FONT_SEMI, fontSize: 15 * k, color: '#FFFFFF' }}>Reduce animation</Text>
            <Text style={{ fontFamily: FONT, fontSize: 12.5 * k, color: '#8E8E93', marginTop: 2 * k }}>
              Minimize motion and transition effects across the app
            </Text>
          </View>
          <Pressable
            testID="settings-reduce-motion-toggle"
            accessibilityRole="switch"
            accessibilityState={{ checked: reduceMotion }}
            onPress={() => setReduceMotion(!reduceMotion)}
            style={[s.switch, reduceMotion && s.switchOn]}
          >
            <View style={[s.switchThumb, reduceMotion && s.switchThumbOn]} />
          </Pressable>
        </View>
        <View style={s.divider} />
        <View style={[s.row, { padding: 16 * k, gap: 12 * k }]}>
          <View style={s.rowCopy}>
            <Text style={{ fontFamily: FONT_SEMI, fontSize: 15 * k, color: '#FFFFFF' }}>Reduce blur</Text>
            <Text style={{ fontFamily: FONT, fontSize: 12.5 * k, color: '#8E8E93', marginTop: 2 * k }}>
              Replace heavy glass blur with solid translucent surfaces
            </Text>
          </View>
          <Pressable
            testID="settings-reduce-blur-toggle"
            accessibilityRole="switch"
            accessibilityState={{ checked: reduceBlur }}
            onPress={() => setReduceBlur(!reduceBlur)}
            style={[s.switch, reduceBlur && s.switchOn]}
          >
            <View style={[s.switchThumb, reduceBlur && s.switchThumbOn]} />
          </Pressable>
        </View>
        <View style={s.divider} />
        <Pressable
          onPress={() => useUi.getState().showToast('Font: Default (Inter / System)')}
          style={({ pressed }) => [s.row, { padding: 16 * k, gap: 12 * k }, pressed && { opacity: 0.75 }]}
        >
          <View style={s.rowCopy}>
            <Text style={{ fontFamily: FONT_SEMI, fontSize: 15.5 * k, color: '#FFFFFF' }}>Font</Text>
            <Text style={{ fontFamily: FONT, fontSize: 12.5 * k, color: '#8E8E93', marginTop: 2 * k }}>
              Default · App weights
            </Text>
          </View>
          <Text style={{ fontFamily: FONT_MED, fontSize: 13.5 * k, color: '#8E8E93' }}>Default ›</Text>
        </Pressable>
        {([
          { key: 'disableBlendEffects' as const, label: 'Disable blend effects', desc: 'Shows player icons, text and dark menus in plain white instead of tinting them with the artwork', val: disableBlendEffects, green: false },
          { key: 'liquidGlassEnabled' as const, label: 'Liquid Glass', desc: 'Real refracting glass on the floating nav bar (uses more GPU)', val: liquidGlassEnabled, green: false },
          { key: 'fullScreenCoverArt' as const, label: 'Full-screen cover art', desc: 'Runs the cover to the edges of the player instead of a square sleeve', val: fullScreenCoverArt, green: true },
          { key: 'fourThreeCoverArt' as const, label: '4:3 cover art', desc: '', val: fourThreeCoverArt, green: false },
          { key: 'fullScreenAlbumCover' as const, label: 'Full-screen album/playlist cover', desc: 'Runs album and playlist covers to the edges of the page instead of a framed sleeve', val: fullScreenAlbumCover, green: false },
          { key: 'showTotalDuration' as const, label: 'Show total duration', desc: "Shows the song's full length instead of the time remaining", val: showTotalDuration, green: false },
        ]).map((item) => (
          <View key={item.key}>
            <View style={[s.divider, { marginHorizontal: 16 * k }]} />
            <View style={[s.row, { padding: 16 * k, gap: 12 * k }]}>
              <View style={s.rowCopy}>
                <Text style={{ fontFamily: FONT_SEMI, fontSize: 15.5 * k, color: '#FFFFFF' }}>{item.label}</Text>
                {Boolean(item.desc) && (
                  <Text style={{ fontFamily: FONT, fontSize: 12.5 * k, color: '#8E8E93', marginTop: 2 * k, lineHeight: 17 * k }}>
                    {item.desc}
                  </Text>
                )}
              </View>
              <Switch
                value={item.val}
                onValueChange={(v) => setAppearanceToggle(item.key, v)}
                trackColor={item.green ? { false: 'rgba(255,255,255,0.16)', true: '#34C759' } : undefined}
              />
            </View>
          </View>
        ))}
        <View style={[s.divider, { marginHorizontal: 16 * k }]} />
        <View style={{ padding: 16 * k }}>
          <Text style={{ fontFamily: FONT_SEMI, fontSize: 15.5 * k, color: '#FFFFFF' }}>Player theme</Text>
          <Text style={{ fontFamily: FONT, fontSize: 12.5 * k, color: '#8E8E93', marginTop: 2 * k, marginBottom: 12 * k }}>
            The cover's own colours carry on below it
          </Text>
          <View style={{ flexDirection: 'row', backgroundColor: 'rgba(255,255,255,0.08)', borderRadius: 999, padding: 3 * k }}>
            {([
              { id: 'default', label: 'Default' },
              { id: 'legacy', label: 'Legacy' },
              { id: 'simple', label: 'Simple' },
            ] as { id: PlayerThemeStyle; label: string }[]).map((opt) => {
              const active = playerThemeStyle === opt.id;
              return (
                <Pressable
                  key={opt.id}
                  onPress={() => setPlayerThemeStyle(opt.id)}
                  style={{
                    flex: 1,
                    paddingVertical: 8 * k,
                    borderRadius: 999,
                    alignItems: 'center',
                    backgroundColor: active ? 'rgba(255,255,255,0.22)' : 'transparent',
                  }}
                >
                  <Text style={{ fontFamily: FONT_SEMI, fontSize: 13 * k, color: '#FFFFFF' }}>{opt.label}</Text>
                </Pressable>
              );
            })}
          </View>
        </View>
        {([
          { key: 'animatedCoverArt' as const, label: 'Animated cover art', desc: 'Plays the looping video some releases ship instead of a still sleeve', val: animatedCoverArt, green: true },
          { key: 'disableArtistLoopingVideo' as const, label: "Disable artist's looping video", desc: 'Shows a still photo instead of the looping video on artist pages and Home top picks', val: disableArtistLoopingVideo, green: false },
          { key: 'animatedCoverOverCellular' as const, label: 'Play animated cover over cellular', desc: '', val: animatedCoverOverCellular, green: false },
        ]).map((item) => (
          <View key={item.key}>
            <View style={[s.divider, { marginHorizontal: 16 * k }]} />
            <View style={[s.row, { padding: 16 * k, gap: 12 * k }]}>
              <View style={s.rowCopy}>
                <Text style={{ fontFamily: FONT_SEMI, fontSize: 15.5 * k, color: '#FFFFFF' }}>{item.label}</Text>
                {Boolean(item.desc) && (
                  <Text style={{ fontFamily: FONT, fontSize: 12.5 * k, color: '#8E8E93', marginTop: 2 * k, lineHeight: 17 * k }}>
                    {item.desc}
                  </Text>
                )}
              </View>
              <Switch
                value={item.val}
                onValueChange={(v) => setAppearanceToggle(item.key, v)}
                trackColor={item.green ? { false: 'rgba(255,255,255,0.16)', true: '#34C759' } : undefined}
              />
            </View>
          </View>
        ))}
        <View style={[s.divider, { marginHorizontal: 16 * k }]} />
        <Pressable
          onPress={() => useUi.getState().showToast('Spotify Canvas setup coming soon')}
          style={({ pressed }) => [s.row, { padding: 16 * k, gap: 12 * k }, pressed && { opacity: 0.75 }]}
        >
          <Text style={{ fontFamily: FONT_SEMI, fontSize: 15.5 * k, color: '#FFFFFF', flex: 1 }}>Set up Spotify Canvas</Text>
          <Text style={{ fontFamily: FONT_SEMI, fontSize: 18 * k, color: '#8E8E93' }}>›</Text>
        </Pressable>
        {([
          { key: 'artistSignatures' as const, label: 'Artist signatures', desc: 'Shows a handwritten signature when no title logo is available', val: artistSignatures, green: false },
          { key: 'hideLyricsPreview' as const, label: 'Hide Lyrics Preview', desc: 'Hides the lyrics line on the main player screen', val: hideLyricsPreview, green: false },
          { key: 'blurUnfocusedLyrics' as const, label: 'Blur unfocused lyrics', desc: 'Keeps the spotlight on the current line', val: blurUnfocusedLyrics, green: true },
        ]).map((item) => (
          <View key={item.key}>
            <View style={[s.divider, { marginHorizontal: 16 * k }]} />
            <View style={[s.row, { padding: 16 * k, gap: 12 * k }]}>
              <View style={s.rowCopy}>
                <Text style={{ fontFamily: FONT_SEMI, fontSize: 15.5 * k, color: '#FFFFFF' }}>{item.label}</Text>
                {Boolean(item.desc) && (
                  <Text style={{ fontFamily: FONT, fontSize: 12.5 * k, color: '#8E8E93', marginTop: 2 * k, lineHeight: 17 * k }}>
                    {item.desc}
                  </Text>
                )}
              </View>
              <Switch
                value={item.val}
                onValueChange={(v) => setAppearanceToggle(item.key, v)}
                trackColor={item.green ? { false: 'rgba(255,255,255,0.16)', true: '#34C759' } : undefined}
              />
            </View>
          </View>
        ))}
        <View style={[s.divider, { marginHorizontal: 16 * k }]} />
        <Pressable
          onPress={() => useUi.getState().showToast('Lyrics sources: LRCLIB active')}
          style={({ pressed }) => [s.row, { padding: 16 * k, gap: 12 * k }, pressed && { opacity: 0.75 }]}
        >
          <View style={s.rowCopy}>
            <Text style={{ fontFamily: FONT_SEMI, fontSize: 15.5 * k, color: '#FFFFFF' }}>Lyrics sources</Text>
            <Text style={{ fontFamily: FONT, fontSize: 12.5 * k, color: '#8E8E93', marginTop: 2 * k, lineHeight: 17 * k }}>
              lrc.red, BiniLyrics, BetterLyrics, LyricsPlus, YouTube Music, KuGou, LRCLIB, Genius
            </Text>
          </View>
          <Text style={{ fontFamily: FONT_SEMI, fontSize: 18 * k, color: '#8E8E93' }}>›</Text>
        </Pressable>
        <View style={[s.divider, { marginHorizontal: 16 * k }]} />
        <Pressable
          onPress={() => useUi.getState().showToast('Translation language follows app language')}
          style={({ pressed }) => [s.row, { padding: 16 * k, gap: 12 * k }, pressed && { opacity: 0.75 }]}
        >
          <View style={s.rowCopy}>
            <Text style={{ fontFamily: FONT_SEMI, fontSize: 15.5 * k, color: '#FFFFFF' }}>Translation language</Text>
            <Text style={{ fontFamily: FONT, fontSize: 12.5 * k, color: '#8E8E93', marginTop: 2 * k }}>
              Follows the app language
            </Text>
          </View>
          <Text style={{ fontFamily: FONT_SEMI, fontSize: 18 * k, color: '#8E8E93' }}>›</Text>
        </Pressable>
      </View>

        </>
      )}

      {showSec('Content Preferences') && (
        <>
          <View style={[s.card, { borderRadius: 20 * k, marginBottom: 24 * k }]}>
            <Pressable
              testID="settings-customize-home-row"
              onPress={() => setCustomizeHomeOpen(true)}
              style={({ pressed }) => [s.row, { padding: 16 * k, gap: 12 * k }, pressed && { opacity: 0.75 }]}
            >
              <View style={s.rowCopy}>
                <Text style={{ fontFamily: FONT_SEMI, fontSize: 15.5 * k, color: '#FFFFFF' }}>Customize Home</Text>
                <Text style={{ fontFamily: FONT, fontSize: 12.5 * k, color: '#8E8E93', marginTop: 2 * k }}>
                  Show, hide and reorder sections
                </Text>
              </View>
              <Text style={{ fontFamily: FONT_SEMI, fontSize: 18 * k, color: '#8E8E93' }}>›</Text>
            </Pressable>
            {([
              { key: 'contentSpeedDial' as const, label: 'Speed dial', desc: "Show YouTube's Listen again as a grid at the top of Home", val: contentSpeedDial },
              { key: 'replaceVideosWithAudio' as const, label: 'Replace music videos with audio', desc: 'Play the audio track instead of the video. Installed addons are tried first, then the YouTube Music audio version.', val: replaceVideosWithAudio },
              { key: 'hideRecents' as const, label: 'Hide Recents', desc: '', val: hideRecents },
              { key: 'hideVideosFromHome' as const, label: 'Hide videos from Home', desc: 'Shelves of only videos go too. Search, artists and playlists still show them', val: hideVideosFromHome },
              { key: 'hideTopPicks' as const, label: 'Hide Top Picks for You', desc: '', val: hideTopPicks },
              { key: 'hideFindYourMood' as const, label: 'Hide Find Your Mood', desc: '', val: hideFindYourMood },
              { key: 'hideCategoryChips' as const, label: 'Hide Category Chips', desc: '', val: hideCategoryChips },
              { key: 'squareVideoThumbnails' as const, label: 'Square video thumbnails', desc: 'Show music videos as squares everywhere, including the player', val: squareVideoThumbnails },
            ]).map((item) => (
              <View key={item.key}>
                <View style={[s.divider, { marginHorizontal: 16 * k }]} />
                <View style={[s.row, { padding: 16 * k, gap: 12 * k }]}>
                  <View style={s.rowCopy}>
                    <Text style={{ fontFamily: FONT_SEMI, fontSize: 15.5 * k, color: '#FFFFFF' }}>{item.label}</Text>
                    {Boolean(item.desc) && (
                      <Text style={{ fontFamily: FONT, fontSize: 12.5 * k, color: '#8E8E93', marginTop: 2 * k, lineHeight: 17 * k }}>
                        {item.desc}
                      </Text>
                    )}
                  </View>
                  <Switch
                    testID={`settings-content-${item.key}`}
                    value={item.val}
                    onValueChange={(v) => setContentToggle(item.key, v)}
                  />
                </View>
              </View>
            ))}
          </View>
        </>
      )}

      {showSec('Language') && (
        <>
      <Text style={[s.sectionTitle, { fontSize: 18 * k, marginBottom: 10 * k }]}>Music Language</Text>
      <View style={[s.card, { borderRadius: 16 * k, padding: 14 * k, marginBottom: 22 * k }]}>
        <Text style={{ fontFamily: FONT_MED, fontSize: 12.5 * k, color: '#8E8E93', marginBottom: 10 * k }}>
          Choose what songs appear on your Home feed (Global shows all languages)
        </Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 * k }}>
          {(['global', 'punjabi', 'hindi', 'english'] as MusicLanguage[]).map((lang) => {
            const active = musicLanguage === lang;
            return (
              <Pressable
                key={lang}
                testID={`settings-lang-${lang}`}
                onPress={() => {
                  setMusicLanguage(lang);
                  useUi.getState().showToast(`Music language: ${lang.charAt(0).toUpperCase() + lang.slice(1)}`);
                }}
                style={({ pressed }) => [
                  {
                    paddingHorizontal: 14 * k,
                    paddingVertical: 9 * k,
                    borderRadius: 10 * k,
                    alignItems: 'center',
                    backgroundColor: active ? '#FFFFFF' : 'rgba(255,255,255,0.08)',
                  },
                  pressed && { opacity: 0.78 },
                ]}
              >
                <Text
                  style={{
                    fontFamily: FONT_SEMI,
                    fontSize: 13 * k,
                    color: active ? '#111111' : '#FFFFFF',
                    textTransform: 'capitalize',
                  }}
                >
                  {lang}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      <Text style={[s.sectionTitle, { fontSize: 18 * k, marginBottom: 10 * k }]}>Account</Text>
      <View style={[s.card, { borderRadius: 16 * k, marginBottom: 22 * k }]}>
        <Pressable
          testID="settings-login-entry"
          accessibilityRole="button"
          accessibilityLabel="Sign in with Google"
          onPress={() => router.push('/login')}
          style={({ pressed }) => [
            s.row,
            { paddingHorizontal: 16 * k, paddingVertical: 14 * k },
            pressed && { opacity: 0.75 },
          ]}
        >
          <View style={{ flex: 1 }}>
            <Text style={{ fontFamily: FONT_SEMI, fontSize: 15 * k, color: '#FFFFFF' }}>Sign in with Google</Text>
            <Text style={{ fontFamily: FONT_MED, fontSize: 12 * k, color: '#8E8E93', marginTop: 2 * k }}>
              Connect your Google account via Supabase
            </Text>
          </View>
          <Svg width={18 * k} height={18 * k} viewBox="0 0 24 24">
            <Path d="M9 18l6-6-6-6" stroke="#8E8E93" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" fill="none" />
          </Svg>
        </Pressable>
      </View>

      <Text style={[s.sectionTitle, { fontSize: 18 * k, marginBottom: 10 * k }]}>Listen Together</Text>
      <View style={[s.card, { borderRadius: 16 * k, marginBottom: 22 * k }, focusedRow === 'jam' && s.cardFocused]}>
        <Pressable
          testID="settings-jam-entry"
          accessibilityRole="button"
          accessibilityLabel="Jam — Listen Together"
          onPress={() => router.push('/jam')}
          onFocus={() => setFocusedRow('jam')}
          onBlur={() => setFocusedRow((cur) => (cur === 'jam' ? null : cur))}
          style={({ pressed }) => [
            s.row,
            { padding: 16 * k, gap: 12 * k, minHeight: 56 * k },
            focusedRow === 'jam' && s.rowFocused,
            pressed && { opacity: 0.8 },
          ]}
        >
          <Svg width={24 * k} height={24 * k} viewBox="0 0 24 24">
            <Path d="M9 18V6l10-2v12" stroke="#FFFFFF" strokeWidth={1.8} fill="none" strokeLinecap="round" strokeLinejoin="round" />
            <Circle cx="7" cy="18" r="2.4" fill="#FFFFFF" />
            <Circle cx="17" cy="16" r="2.4" fill="#FFFFFF" />
          </Svg>
          <View style={s.rowCopy}>
            <Text style={{ fontFamily: FONT_SEMI, fontSize: 15 * k, color: '#FFFFFF' }}>Jam — Listen Together</Text>
            <Text style={{ fontFamily: FONT, fontSize: 12.5 * k, color: '#8E8E93', marginTop: 2 * k, lineHeight: 17 * k }}>
              {listenTogetherSectionSubtitle}
            </Text>
          </View>
          <Svg width={18 * k} height={18 * k} viewBox="0 0 24 24">
            <Path d="M9 6l6 6-6 6" stroke="#8E8E93" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" fill="none" />
          </Svg>
        </Pressable>
      </View>

        </>
      )}

      {showSec('Playback') && (
        <>
      <View style={[s.card, { borderRadius: 20 * k, marginBottom: 22 * k }]}>
        <View style={{ padding: 16 * k }}>
          <Text style={{ fontFamily: FONT_SEMI, fontSize: 15.5 * k, color: '#FFFFFF' }}>Output precision</Text>
          <Text style={{ fontFamily: FONT, fontSize: 12.5 * k, color: '#8E8E93', marginTop: 2 * k, marginBottom: 12 * k }}>
            {`Expo Audio · 48.0 kHz · ${outputPrecision === 'pcm16' ? '16-bit PCM' : '32-bit float'}`}
          </Text>
          <View style={{ flexDirection: 'row', backgroundColor: 'rgba(255,255,255,0.08)', borderRadius: 999, padding: 3 * k }}>
            {([
              { id: 'pcm16', label: '16-bit PCM' },
              { id: 'float32', label: '32-bit float' },
            ] as { id: OutputPrecision; label: string }[]).map((opt) => {
              const active = outputPrecision === opt.id;
              return (
                <Pressable
                  key={opt.id}
                  onPress={() => setOutputPrecision(opt.id)}
                  style={{
                    flex: 1,
                    paddingVertical: 8 * k,
                    borderRadius: 999,
                    alignItems: 'center',
                    backgroundColor: active ? 'rgba(255,255,255,0.22)' : 'transparent',
                  }}
                >
                  <Text style={{ fontFamily: FONT_SEMI, fontSize: 13 * k, color: '#FFFFFF' }}>{opt.label}</Text>
                </Pressable>
              );
            })}
          </View>
        </View>
        <View style={[s.divider, { marginHorizontal: 16 * k }]} />
        <View style={[s.row, { padding: 16 * k, gap: 12 * k }]}>
          <Text style={{ fontFamily: FONT_SEMI, fontSize: 15.5 * k, color: '#FFFFFF', flex: 1 }}>Prefer USB DAC</Text>
          <Switch value={preferUsbDac} onValueChange={setPreferUsbDac} />
        </View>
        <View style={[s.divider, { marginHorizontal: 16 * k }]} />
        <Pressable
          onPress={() => useUi.getState().showToast('Bit-perfect output requires native USB DAC driver')}
          style={({ pressed }) => [s.row, { padding: 16 * k, gap: 12 * k }, pressed && { opacity: 0.75 }]}
        >
          <View style={s.rowCopy}>
            <Text style={{ fontFamily: FONT_SEMI, fontSize: 15.5 * k, color: '#FFFFFF' }}>Bit-perfect output</Text>
            <Text style={{ fontFamily: FONT, fontSize: 12.5 * k, color: '#8E8E93', marginTop: 2 * k, lineHeight: 17 * k }}>
              Audio goes through Android's mixer and app effects. Off
            </Text>
          </View>
          <Text style={{ fontFamily: FONT_SEMI, fontSize: 18 * k, color: '#8E8E93' }}>›</Text>
        </Pressable>
        <View style={[s.divider, { marginHorizontal: 16 * k }]} />
        <View style={[s.row, { padding: 16 * k, gap: 12 * k }]}>
          <Text style={{ fontFamily: FONT_SEMI, fontSize: 15.5 * k, color: '#FFFFFF', flex: 1 }}>Disable on Phone Speaker</Text>
          <Switch
            value={disableNormOnSpeaker}
            onValueChange={setDisableNormOnSpeaker}
            trackColor={{ false: 'rgba(255,255,255,0.16)', true: '#34C759' }}
          />
        </View>
        <View style={[s.divider, { marginHorizontal: 16 * k }]} />
        <View style={[s.row, { padding: 16 * k, gap: 12 * k }]}>
          <View style={s.rowCopy}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 * k }}>
              <Text style={{ fontFamily: FONT_SEMI, fontSize: 15.5 * k, color: '#FFFFFF' }}>Automix</Text>
              <View style={{ backgroundColor: 'rgba(255,255,255,0.12)', paddingHorizontal: 6 * k, paddingVertical: 2 * k, borderRadius: 4 * k }}>
                <Text style={{ fontFamily: FONT_BOLD, fontSize: 9.5 * k, color: '#FFFFFF' }}>BETA</Text>
              </View>
            </View>
            <Text style={{ fontFamily: FONT, fontSize: 12.5 * k, color: '#8E8E93', marginTop: 3 * k, lineHeight: 17 * k }}>
              Times and blends transitions automatically, without a slider. Performance may vary on slower devices.
            </Text>
          </View>
          <Switch value={automixEnabled} onValueChange={setAutomixEnabled} />
        </View>
        <View style={[s.divider, { marginHorizontal: 16 * k }]} />
        <View style={[s.row, { padding: 16 * k, gap: 12 * k }]}>
          <View style={s.rowCopy}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 * k }}>
              <Text style={{ fontFamily: FONT_SEMI, fontSize: 15.5 * k, color: '#FFFFFF' }}>Karaoke</Text>
              <View style={{ backgroundColor: 'rgba(255,255,255,0.12)', paddingHorizontal: 6 * k, paddingVertical: 2 * k, borderRadius: 4 * k }}>
                <Text style={{ fontFamily: FONT_BOLD, fontSize: 9.5 * k, color: '#FFFFFF' }}>BETA</Text>
              </View>
            </View>
            <Text style={{ fontFamily: FONT, fontSize: 12.5 * k, color: '#8E8E93', marginTop: 3 * k, lineHeight: 17 * k }}>
              A mic in the lyrics turns the vocals up or down. Drums, bass and instruments need a faster phone.
            </Text>
          </View>
          <Switch value={karaokeEnabled} onValueChange={setKaraokeEnabled} />
        </View>
        <View style={[s.divider, { marginHorizontal: 16 * k }]} />
        <Pressable
          testID="settings-automix-perf-row"
          onPress={() => setActiveSection('Automix performance')}
          style={({ pressed }) => [s.row, { padding: 16 * k, gap: 12 * k }, pressed && { opacity: 0.75 }]}
        >
          <View style={s.rowCopy}>
            <Text style={{ fontFamily: FONT_SEMI, fontSize: 15.5 * k, color: '#FFFFFF' }}>Automix performance</Text>
            <Text style={{ fontFamily: FONT, fontSize: 12.5 * k, color: '#8E8E93', marginTop: 2 * k }}>
              Sets how much CPU background analysis may use
            </Text>
          </View>
          <Text style={{ fontFamily: FONT_MED, fontSize: 13.5 * k, color: '#8E8E93' }}>
            {`${perfLabel(automixPerformance)} ›`}
          </Text>
        </Pressable>
        <View style={[s.divider, { marginHorizontal: 16 * k }]} />
        <View style={[s.row, { padding: 16 * k, gap: 12 * k }]}>
          <View style={s.rowCopy}>
            <Text style={{ fontFamily: FONT_SEMI, fontSize: 15.5 * k, color: '#FFFFFF' }}>Skip silence</Text>
            <Text style={{ fontFamily: FONT, fontSize: 12.5 * k, color: '#8E8E93', marginTop: 2 * k }}>
              Trim gaps longer than a second
            </Text>
          </View>
          <Switch value={skipSilence} onValueChange={setSkipSilence} />
        </View>
        <View style={[s.divider, { marginHorizontal: 16 * k }]} />
        <View style={[s.row, { padding: 16 * k, gap: 12 * k }]}>
          <View style={s.rowCopy}>
            <Text style={{ fontFamily: FONT_SEMI, fontSize: 15.5 * k, color: '#FFFFFF' }}>Fade out before pausing</Text>
            <Text style={{ fontFamily: FONT, fontSize: 12.5 * k, color: '#8E8E93', marginTop: 2 * k }}>
              Gradually lowers volume over the last 30 seconds
            </Text>
          </View>
          <Switch
            value={fadeOutBeforePausing}
            onValueChange={setFadeOutBeforePausing}
            trackColor={{ false: 'rgba(255,255,255,0.16)', true: '#34C759' }}
          />
        </View>
        <View style={[s.divider, { marginHorizontal: 16 * k }]} />
        <View style={[s.row, { padding: 16 * k, gap: 12 * k }]}>
          <View style={s.rowCopy}>
            <Text style={{ fontFamily: FONT_SEMI, fontSize: 15.5 * k, color: '#FFFFFF' }}>Auto-play on Bluetooth connect</Text>
            <Text style={{ fontFamily: FONT, fontSize: 12.5 * k, color: '#8E8E93', marginTop: 2 * k, lineHeight: 17 * k }}>
              Resumes playback when Bluetooth headphones or a speaker connect, unless you paused it yourself
            </Text>
          </View>
          <Switch value={autoPlayOnBluetooth} onValueChange={setAutoPlayOnBluetooth} />
        </View>
        <View style={[s.divider, { marginHorizontal: 16 * k }]} />
        <View style={[s.row, { padding: 16 * k, gap: 12 * k }]}>
          <View style={s.rowCopy}>
            <Text style={{ fontFamily: FONT_SEMI, fontSize: 15.5 * k, color: '#FFFFFF' }}>Spatial audio</Text>
            <Text style={{ fontFamily: FONT, fontSize: 12.5 * k, color: '#8E8E93', marginTop: 2 * k }}>
              Widens stereo tracks for a more immersive feel
            </Text>
          </View>
          <Switch value={spatialAudioEnabled} onValueChange={setSpatialAudioEnabled} />
        </View>
        <View style={[s.divider, { marginHorizontal: 16 * k }]} />
        <View style={[s.row, { padding: 16 * k, gap: 12 * k }]}>
          <View style={s.rowCopy}>
            <Text style={{ fontFamily: FONT_SEMI, fontSize: 15 * k, color: '#FFFFFF' }}>AutoDJ</Text>
            <Text style={{ fontFamily: FONT, fontSize: 12.5 * k, color: '#8E8E93', marginTop: 3 * k, lineHeight: 17 * k }}>
              Keep adding similar tracks after the queue ends
            </Text>
          </View>
          <Pressable
            testID="settings-autodj-toggle"
            accessibilityRole="switch"
            accessibilityState={{ checked: autoplay }}
            onPress={() => setAutoplay(!autoplay)}
            style={[s.switch, autoplay && s.switchOn]}
          >
            <View style={[s.switchThumb, autoplay && s.switchThumbOn]} />
          </Pressable>
        </View>
        <View style={s.divider} />
        <View style={[s.row, { padding: 16 * k, gap: 12 * k }]}>
          <View style={s.rowCopy}>
            <Text style={{ fontFamily: FONT_SEMI, fontSize: 15 * k, color: '#FFFFFF' }}>Smart track buffering</Text>
            <Text style={{ fontFamily: FONT, fontSize: 12.5 * k, color: '#8E8E93', marginTop: 3 * k, lineHeight: 17 * k }}>
              Pre-buffer upcoming audio for smoother playback. Uses extra storage and data.
            </Text>
          </View>
          <Pressable
            testID="settings-smart-buffering-toggle"
            accessibilityRole="switch"
            accessibilityState={{ checked: smartTrackBuffering }}
            onPress={() => setSmartTrackBuffering(!smartTrackBuffering)}
            style={[s.switch, smartTrackBuffering && s.switchOn]}
          >
            <View style={[s.switchThumb, smartTrackBuffering && s.switchThumbOn]} />
          </Pressable>
        </View>
        <View style={s.divider} />
        <View style={[s.row, { padding: 16 * k, gap: 12 * k }]}>
          <View style={s.rowCopy}>
            <Text style={{ fontFamily: FONT_SEMI, fontSize: 15 * k, color: '#FFFFFF' }}>Auto-play when I reopen the app</Text>
            <Text style={{ fontFamily: FONT, fontSize: 12.5 * k, color: '#8E8E93', marginTop: 3 * k, lineHeight: 17 * k }}>
              Pick up the last song and queue automatically when the app opens
            </Text>
          </View>
          <Pressable
            testID="settings-resume-on-open-toggle"
            accessibilityRole="switch"
            accessibilityState={{ checked: resumeOnOpen }}
            onPress={() => setResumeOnOpen(!resumeOnOpen)}
            style={[s.switch, resumeOnOpen && s.switchOn]}
          >
            <View style={[s.switchThumb, resumeOnOpen && s.switchThumbOn]} />
          </Pressable>
        </View>
        <View style={s.divider} />
        <View style={[s.row, { padding: 16 * k, gap: 12 * k }]}>
          <View style={s.rowCopy}>
            <Text style={{ fontFamily: FONT_SEMI, fontSize: 15 * k, color: '#FFFFFF' }}>Haptics</Text>
            <Text style={{ fontFamily: FONT, fontSize: 12.5 * k, color: '#8E8E93', marginTop: 3 * k, lineHeight: 17 * k }}>
              Vibrate feedback when playback controls are used
            </Text>
          </View>
          <Pressable
            testID="settings-haptics-toggle"
            accessibilityRole="switch"
            accessibilityState={{ checked: haptics }}
            onPress={() => setHaptics(!haptics)}
            style={[s.switch, haptics && s.switchOn]}
          >
            <View style={[s.switchThumb, haptics && s.switchThumbOn]} />
          </Pressable>
        </View>
        <View style={s.divider} />
        <View style={[s.row, { paddingHorizontal: 16 * k, paddingVertical: 14 * k }]}>
          <View style={{ flex: 1, paddingRight: 16 * k }}>
            <Text style={{ fontFamily: FONT_SEMI, fontSize: 15 * k, color: '#FFFFFF' }}>Swipe to skip</Text>
            <Text style={{ fontFamily: FONT, fontSize: 12.5 * k, color: '#8E8E93', marginTop: 3 * k, lineHeight: 17 * k }}>
              Swipe left or right on the player to skip to next or previous song
            </Text>
          </View>
          <Pressable
            testID="settings-swipe-toggle"
            accessibilityRole="switch"
            accessibilityState={{ checked: swipeToSkip }}
            onPress={() => setSwipeToSkip(!swipeToSkip)}
            style={[s.switch, swipeToSkip && s.switchOn]}
          >
            <View style={[s.switchThumb, swipeToSkip && s.switchThumbOn]} />
          </Pressable>
        </View>
        <View style={s.divider} />
        <View style={[s.row, { paddingHorizontal: 16 * k, paddingVertical: 14 * k }]}>
          <View style={{ flex: 1, paddingRight: 16 * k }}>
            <Text style={{ fontFamily: FONT_SEMI, fontSize: 15 * k, color: '#FFFFFF' }}>Crossfade</Text>
            <Text style={{ fontFamily: FONT, fontSize: 12.5 * k, color: '#8E8E93', marginTop: 3 * k, lineHeight: 17 * k }}>
              Fade between tracks instead of a hard cut {crossfadeSeconds > 0 ? `(${crossfadeSeconds}s)` : '(off)'}
            </Text>
          </View>
          <View style={{ flexDirection: 'row', gap: 6 * k, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
            {CROSSFARE_PRESETS.map((sec) => {
              const active = crossfadeSeconds === sec;
              return (
                <Pressable
                  key={sec}
                  testID={`settings-crossfade-${sec}`}
                  onPress={() => setCrossfadeSeconds(sec)}
                  style={({ pressed }) => [
                    {
                      paddingHorizontal: 10 * k,
                      paddingVertical: 6 * k,
                      borderRadius: 8 * k,
                      backgroundColor: active ? '#FFFFFF' : 'rgba(255,255,255,0.08)',
                    },
                    pressed && { opacity: 0.78 },
                  ]}
                >
                  <Text style={{ fontFamily: FONT_SEMI, fontSize: 12 * k, color: active ? '#111111' : '#FFFFFF' }}>{sec}s</Text>
                </Pressable>
              );
            })}
            <Pressable
              testID="settings-crossfade-off"
              onPress={() => setCrossfadeSeconds(0)}
              style={({ pressed }) => [
                {
                  paddingHorizontal: 10 * k,
                  paddingVertical: 6 * k,
                  borderRadius: 8 * k,
                  backgroundColor: crossfadeSeconds === 0 ? '#FFFFFF' : 'rgba(255,255,255,0.08)',
                },
                pressed && { opacity: 0.78 },
              ]}
            >
              <Text style={{ fontFamily: FONT_SEMI, fontSize: 12 * k, color: crossfadeSeconds === 0 ? '#111111' : '#FFFFFF' }}>Off</Text>
            </Pressable>
          </View>
        </View>
        <View style={s.divider} />
        <Pressable
          testID="settings-equalizer-row"
          onPress={() => setActiveSection('Equalizer')}
          style={({ pressed }) => [s.row, { paddingHorizontal: 16 * k, paddingVertical: 14 * k }, pressed && { opacity: 0.75 }]}
        >
          <View style={{ flex: 1, paddingRight: 16 * k }}>
            <Text style={{ fontFamily: FONT_SEMI, fontSize: 15 * k, color: '#FFFFFF' }}>Equalizer</Text>
            <Text style={{ fontFamily: FONT, fontSize: 12.5 * k, color: '#8E8E93', marginTop: 3 * k, lineHeight: 17 * k }}>
              Tone, seven bands and balance
            </Text>
          </View>
          <Text style={{ fontFamily: FONT_SEMI, fontSize: 18 * k, color: '#8E8E93' }}>›</Text>
        </Pressable>
        <View style={s.divider} />
        <View style={[s.row, { paddingHorizontal: 16 * k, paddingVertical: 14 * k }]}>
          <View style={{ flex: 1, paddingRight: 16 * k }}>
            <Text style={{ fontFamily: FONT_SEMI, fontSize: 15 * k, color: '#FFFFFF' }}>Audio quality</Text>
            <Text style={{ fontFamily: FONT, fontSize: 12.5 * k, color: '#8E8E93', marginTop: 3 * k, lineHeight: 17 * k }}>
              Stream bitrate preference — lower quality saves data
            </Text>
          </View>
          <View style={{ flexDirection: 'row', gap: 6 * k, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
            {QUALITY_ORDER.map((q) => {
              const active = audioQuality === q;
              return (
                <Pressable
                  key={q}
                  testID={`settings-quality-${q}`}
                  onPress={() => setAudioQuality(q)}
                  style={({ pressed }) => [
                    {
                      paddingHorizontal: 10 * k,
                      paddingVertical: 6 * k,
                      borderRadius: 8 * k,
                      backgroundColor: active ? '#FFFFFF' : 'rgba(255,255,255,0.08)',
                    },
                    pressed && { opacity: 0.78 },
                  ]}
                >
                  <Text style={{ fontFamily: FONT_SEMI, fontSize: 12 * k, color: active ? '#111111' : '#FFFFFF' }}>{QUALITY_LABELS[q]}</Text>
                </Pressable>
              );
            })}
          </View>
        </View>
        <View style={[s.divider, { marginHorizontal: 16 * k }]} />
        <View style={[s.row, { paddingHorizontal: 16 * k, paddingVertical: 14 * k }]}>
          <View style={{ flex: 1, paddingRight: 16 * k }}>
            <Text style={{ fontFamily: FONT_SEMI, fontSize: 15 * k, color: '#FFFFFF' }}>Wi-Fi quality</Text>
            <Text style={{ fontFamily: FONT, fontSize: 12.5 * k, color: '#8E8E93', marginTop: 3 * k }}>
              Quality ceiling when connected to Wi-Fi
            </Text>
          </View>
          <View style={{ flexDirection: 'row', gap: 6 * k, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
            {QUALITY_ORDER.map((q) => {
              const active = wifiAudioQuality === q;
              return (
                <Pressable
                  key={`wifi-${q}`}
                  testID={`settings-wifi-quality-${q}`}
                  onPress={() => setWifiAudioQuality(q)}
                  style={({ pressed }) => [
                    {
                      paddingHorizontal: 10 * k,
                      paddingVertical: 6 * k,
                      borderRadius: 999,
                      backgroundColor: active ? '#FFFFFF' : 'rgba(255,255,255,0.08)',
                      borderWidth: 1,
                      borderColor: active ? '#FFFFFF' : 'rgba(255,255,255,0.14)',
                    },
                    pressed && { opacity: 0.75 },
                  ]}
                >
                  <Text style={{ fontFamily: FONT_SEMI, fontSize: 11.5 * k, color: active ? '#111111' : '#FFFFFF' }}>
                    {QUALITY_LABELS[q].split(' ')[0]}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>
        <View style={[s.divider, { marginHorizontal: 16 * k }]} />
        <View style={[s.row, { paddingHorizontal: 16 * k, paddingVertical: 14 * k }]}>
          <View style={{ flex: 1, paddingRight: 16 * k }}>
            <Text style={{ fontFamily: FONT_SEMI, fontSize: 15 * k, color: '#FFFFFF' }}>Mobile data quality</Text>
            <Text style={{ fontFamily: FONT, fontSize: 12.5 * k, color: '#8E8E93', marginTop: 3 * k }}>
              Quality ceiling on cellular data
            </Text>
          </View>
          <View style={{ flexDirection: 'row', gap: 6 * k, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
            {QUALITY_ORDER.map((q) => {
              const active = mobileAudioQuality === q;
              return (
                <Pressable
                  key={`mobile-${q}`}
                  testID={`settings-mobile-quality-${q}`}
                  onPress={() => setMobileAudioQuality(q)}
                  style={({ pressed }) => [
                    {
                      paddingHorizontal: 10 * k,
                      paddingVertical: 6 * k,
                      borderRadius: 999,
                      backgroundColor: active ? '#FFFFFF' : 'rgba(255,255,255,0.08)',
                      borderWidth: 1,
                      borderColor: active ? '#FFFFFF' : 'rgba(255,255,255,0.14)',
                    },
                    pressed && { opacity: 0.75 },
                  ]}
                >
                  <Text style={{ fontFamily: FONT_SEMI, fontSize: 11.5 * k, color: active ? '#111111' : '#FFFFFF' }}>
                    {QUALITY_LABELS[q].split(' ')[0]}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>
        <View style={s.divider} />
        <View style={[s.row, { paddingHorizontal: 16 * k, paddingVertical: 14 * k }]}>
          <View style={{ flex: 1, paddingRight: 16 * k }}>
            <Text style={{ fontFamily: FONT_SEMI, fontSize: 15 * k, color: '#FFFFFF' }}>Volume normalization</Text>
            <Text style={{ fontFamily: FONT, fontSize: 12.5 * k, color: '#8E8E93', marginTop: 3 * k, lineHeight: 17 * k }}>
              Keep loudness consistent across songs so volume doesn't jump
            </Text>
          </View>
          <Pressable
            testID="settings-normalize-toggle"
            accessibilityRole="switch"
            accessibilityState={{ checked: normalizeVolume }}
            onPress={() => setNormalizeVolume(!normalizeVolume)}
            style={[s.switch, normalizeVolume && s.switchOn]}
          >
            <View style={[s.switchThumb, normalizeVolume && s.switchThumbOn]} />
          </Pressable>
        </View>
        <View style={[s.divider, { marginHorizontal: 16 * k }]} />
        <View style={{ paddingHorizontal: 16 * k, paddingVertical: 11 * k }}>
          <Text style={{ fontFamily: FONT, fontSize: 12 * k, color: '#8E8E93', lineHeight: 16 * k }}>
            Dolby Atmos is handled by your device's system spatializer.
          </Text>
        </View>
      </View>

        </>
      )}

      {showSec('Automix performance') && (
        <>
          <View style={[s.card, { borderRadius: 20 * k, marginBottom: 10 * k }]}>
            {AUTOMIX_PERF_OPTIONS.map((opt, idx) => {
              const selected = automixPerformance === opt.id;
              return (
                <View key={opt.id}>
                  {idx > 0 && <View style={[s.divider, { marginHorizontal: 16 * k }]} />}
                  <Pressable
                    testID={`settings-automix-perf-${opt.id}`}
                    onPress={() => setAutomixPerformance(opt.id)}
                    style={({ pressed }) => [s.row, { padding: 16 * k, gap: 12 * k }, pressed && { opacity: 0.75 }]}
                  >
                    <View style={s.rowCopy}>
                      <Text style={{ fontFamily: FONT_SEMI, fontSize: 15.5 * k, color: '#FFFFFF' }}>{opt.label}</Text>
                      <Text style={{ fontFamily: FONT, fontSize: 12.5 * k, color: '#8E8E93', marginTop: 2 * k, lineHeight: 17 * k }}>
                        {opt.desc}
                      </Text>
                    </View>
                    {selected && <Text style={{ fontFamily: FONT_BOLD, fontSize: 18 * k, color: '#FFFFFF' }}>✓</Text>}
                  </Pressable>
                </View>
              );
            })}
          </View>
          <Text style={{ fontFamily: FONT, fontSize: 12.5 * k, color: '#8E8E93', lineHeight: 18 * k, marginBottom: 24 * k }}>
            Higher performance analyses tracks faster, but can use more battery and make the phone warmer.
          </Text>
        </>
      )}

      {showSec('Equalizer') && (
        <>
          <View style={[s.card, { borderRadius: 20 * k, marginBottom: 10 * k }]}>
            <View style={[s.row, { padding: 16 * k, gap: 12 * k }]}>
              <Text style={{ fontFamily: FONT_SEMI, fontSize: 15.5 * k, color: '#FFFFFF', flex: 1 }}>Equalizer</Text>
              <Switch
                testID="settings-eq-enable-switch"
                value={eqEnabled}
                onValueChange={setEqEnabled}
                trackColor={{ false: 'rgba(255,255,255,0.16)', true: '#34C759' }}
              />
            </View>
          </View>
          <Text style={{ fontFamily: FONT, fontSize: 12.5 * k, color: '#8E8E93', lineHeight: 18 * k, marginBottom: 18 * k }}>
            Shapes the sound inside Punjabi Beats, before it reaches the system.
          </Text>

          <View style={{ flexDirection: 'row', backgroundColor: '#1C1C1E', borderRadius: 999, padding: 4 * k, marginBottom: 22 * k }}>
            {([
              { id: 'dynamic', label: 'Dynamic' },
              { id: 'manual', label: 'Manual' },
            ] as { id: EqMode; label: string }[]).map((opt) => {
              const active = eqMode === opt.id;
              return (
                <Pressable
                  key={opt.id}
                  onPress={() => setEqMode(opt.id)}
                  style={{
                    flex: 1,
                    paddingVertical: 9 * k,
                    borderRadius: 999,
                    alignItems: 'center',
                    backgroundColor: active ? 'rgba(255,255,255,0.20)' : 'transparent',
                  }}
                >
                  <Text style={{ fontFamily: FONT_SEMI, fontSize: 13.5 * k, color: '#FFFFFF' }}>{opt.label}</Text>
                </Pressable>
              );
            })}
          </View>

          {eqMode === 'dynamic' ? (
            <>
              <Text style={{ fontFamily: FONT_SEMI, fontSize: 11.5 * k, letterSpacing: 1.2, color: '#8E8E93', marginBottom: 8 * k }}>
                TONE
              </Text>
              <View style={[s.card, { borderRadius: 20 * k, padding: 20 * k, marginBottom: 22 * k, alignItems: 'center', justifyContent: 'center', height: 220 * k }]}>
                <View style={{ width: '100%', height: '100%', justifyContent: 'space-between' }}>
                  {[0, 1, 2, 3, 4, 5].map((r) => (
                    <View key={r} style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                      {[0, 1, 2, 3, 4, 5, 6, 7].map((c) => (
                        <View
                          key={c}
                          style={{
                            width: r === 1 && c === 2 ? 22 * k : 4 * k,
                            height: r === 1 && c === 2 ? 22 * k : 4 * k,
                            borderRadius: 999,
                            backgroundColor: r === 1 && c === 2 ? '#FFFFFF' : 'rgba(255,255,255,0.22)',
                          }}
                        />
                      ))}
                    </View>
                  ))}
                </View>
              </View>
            </>
          ) : (
            <>
              <View style={[s.card, { borderRadius: 20 * k, marginBottom: 20 * k }]}>
                <Pressable
                  testID="settings-eq-preset-row"
                  onPress={() => setActiveSection('Preset')}
                  style={({ pressed }) => [s.row, { padding: 16 * k, gap: 12 * k }, pressed && { opacity: 0.75 }]}
                >
                  <Text style={{ fontFamily: FONT_SEMI, fontSize: 15.5 * k, color: '#FFFFFF', flex: 1 }}>Preset</Text>
                  <Text style={{ fontFamily: FONT_MED, fontSize: 13.5 * k, color: '#8E8E93' }}>
                    {`${eqPresetName} ›`}
                  </Text>
                </Pressable>
              </View>

              <Text style={{ fontFamily: FONT_SEMI, fontSize: 11.5 * k, letterSpacing: 1.2, color: '#8E8E93', marginBottom: 8 * k }}>
                BANDS
              </Text>
              <View style={[s.card, { borderRadius: 20 * k, padding: 16 * k, marginBottom: 10 * k }]}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', marginBottom: 16 * k }}>
                  {EQ_BAND_LABELS.map((freq, idx) => {
                    const val = eqSevenBands[idx] ?? 0;
                    const pct = Math.max(0, Math.min(100, ((val + 12) / 24) * 100));
                    return (
                      <View key={freq} style={{ alignItems: 'center', flex: 1, gap: 6 * k }}>
                        <Text style={{ fontFamily: FONT_MED, fontSize: 11 * k, color: '#8E8E93' }}>
                          {val > 0 ? `+${val}` : `${val}`}
                        </Text>
                        <Pressable
                          onPress={() => {
                            const next = [...eqSevenBands];
                            next[idx] = Math.min(12, val + 2);
                            setEqSevenBands(next);
                            setEqPresetName('Custom');
                          }}
                          style={{ width: 28 * k, height: 22 * k, alignItems: 'center', justifyContent: 'center' }}
                        >
                          <Text style={{ color: '#8E8E93', fontSize: 14 * k }}>+</Text>
                        </Pressable>
                        <View style={{ width: 6 * k, height: 84 * k, borderRadius: 999, backgroundColor: 'rgba(255,255,255,0.12)', justifyContent: 'flex-end', overflow: 'hidden' }}>
                          <View style={{ width: '100%', height: `${pct}%`, backgroundColor: '#FFFFFF', borderRadius: 999 }} />
                        </View>
                        <Pressable
                          onPress={() => {
                            const next = [...eqSevenBands];
                            next[idx] = Math.max(-12, val - 2);
                            setEqSevenBands(next);
                            setEqPresetName('Custom');
                          }}
                          style={{ width: 28 * k, height: 22 * k, alignItems: 'center', justifyContent: 'center' }}
                        >
                          <Text style={{ color: '#8E8E93', fontSize: 16 * k }}>−</Text>
                        </Pressable>
                        <Text style={{ fontFamily: FONT_MED, fontSize: 11 * k, color: '#8E8E93' }}>{freq}</Text>
                      </View>
                    );
                  })}
                </View>
                <View style={s.divider} />
                <Pressable
                  onPress={() => {
                    setEqSevenBands([0, 0, 0, 0, 0, 0, 0]);
                    setEqPresetName('Flat');
                  }}
                  style={({ pressed }) => [{ paddingTop: 14 * k, alignItems: 'center' }, pressed && { opacity: 0.72 }]}
                >
                  <Text style={{ fontFamily: FONT_SEMI, fontSize: 14.5 * k, color: '#FFFFFF' }}>Reset all bands</Text>
                </Pressable>
              </View>
              <Text style={{ fontFamily: FONT, fontSize: 12.5 * k, color: '#8E8E93', lineHeight: 18 * k, marginBottom: 22 * k }}>
                Moving a band leaves the preset behind and the curve becomes your own.
              </Text>
            </>
          )}

          <Text style={{ fontFamily: FONT_SEMI, fontSize: 11.5 * k, letterSpacing: 1.2, color: '#8E8E93', marginBottom: 8 * k }}>
            BALANCE
          </Text>
          <View style={[s.card, { borderRadius: 20 * k, padding: 16 * k, marginBottom: 8 * k }]}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 * k }}>
              <Text style={{ fontFamily: FONT_SEMI, fontSize: 14 * k, color: '#FFFFFF' }}>L</Text>
              <Text style={{ fontFamily: FONT_MED, fontSize: 14 * k, color: '#8E8E93' }}>
                {eqBalance.toFixed(2)}
              </Text>
              <Text style={{ fontFamily: FONT_SEMI, fontSize: 14 * k, color: '#FFFFFF' }}>R</Text>
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 * k }}>
              <Pressable
                onPress={() => setEqBalance(eqBalance - 0.1)}
                style={({ pressed }) => [s.stepBtn, { width: 38 * k, height: 34 * k, borderRadius: 10 * k }, pressed && { opacity: 0.72 }]}
              >
                <Text style={{ fontFamily: FONT_SEMI, fontSize: 18 * k, color: '#FFFFFF', marginTop: -2 }}>−</Text>
              </Pressable>
              <View style={{ flex: 1, height: 6 * k, borderRadius: 999, backgroundColor: 'rgba(255,255,255,0.12)', justifyContent: 'center' }}>
                <View style={{ width: 16 * k, height: 16 * k, borderRadius: 8 * k, backgroundColor: '#FFFFFF', alignSelf: 'flex-start', marginLeft: `${((eqBalance + 1) / 2) * 92}%` }} />
              </View>
              <Pressable
                onPress={() => setEqBalance(eqBalance + 0.1)}
                style={({ pressed }) => [s.stepBtn, { width: 38 * k, height: 34 * k, borderRadius: 10 * k }, pressed && { opacity: 0.72 }]}
              >
                <Text style={{ fontFamily: FONT_SEMI, fontSize: 18 * k, color: '#FFFFFF', marginTop: -2 }}>+</Text>
              </Pressable>
            </View>
          </View>
          <Text style={{ fontFamily: FONT, fontSize: 12.5 * k, color: '#8E8E93', lineHeight: 18 * k, marginBottom: 20 * k }}>
            Shifts the sound towards one ear by quietening the other.
          </Text>

          <View style={[s.card, { borderRadius: 20 * k, marginBottom: 8 * k }]}>
            <Pressable
              onPress={() => setEqOpen(true)}
              style={({ pressed }) => [s.row, { padding: 16 * k, gap: 12 * k }, pressed && { opacity: 0.75 }]}
            >
              <View style={s.rowCopy}>
                <Text style={{ fontFamily: FONT_SEMI, fontSize: 15.5 * k, color: '#FFFFFF' }}>System equalizer</Text>
                <Text style={{ fontFamily: FONT, fontSize: 12.5 * k, color: '#8E8E93', marginTop: 2 * k }}>
                  Your device's own panel
                </Text>
              </View>
              <Text style={{ fontFamily: FONT_SEMI, fontSize: 18 * k, color: '#8E8E93' }}>›</Text>
            </Pressable>
          </View>
          <Text style={{ fontFamily: FONT, fontSize: 12.5 * k, color: '#8E8E93', lineHeight: 18 * k, marginBottom: 24 * k }}>
            Runs after Punjabi Beats' EQ, on the whole audio session. Using both applies both.
          </Text>
        </>
      )}

      {showSec('Preset') && (
        <>
          <View style={[s.card, { borderRadius: 20 * k, marginBottom: 24 * k }]}>
            {EQ_PRESETS.map((preset, idx) => {
              const selected = eqPresetName === preset.name;
              return (
                <View key={preset.name}>
                  {idx > 0 && <View style={[s.divider, { marginHorizontal: 16 * k }]} />}
                  <Pressable
                    onPress={() => {
                      setEqPresetName(preset.name);
                      setEqSevenBands(preset.bands);
                      setActiveSection('Equalizer');
                    }}
                    style={({ pressed }) => [s.row, { paddingHorizontal: 16 * k, paddingVertical: 15 * k }, pressed && { opacity: 0.75 }]}
                  >
                    <Text style={{ fontFamily: FONT_SEMI, fontSize: 15.5 * k, color: '#FFFFFF', flex: 1 }}>
                      {preset.name}
                    </Text>
                    {selected && <Text style={{ fontFamily: FONT_BOLD, fontSize: 18 * k, color: '#FFFFFF' }}>✓</Text>}
                  </Pressable>
                </View>
              );
            })}
          </View>
        </>
      )}

      {showSec('Lock Screen') && (
        <>
          <View style={[s.card, { borderRadius: 20 * k, marginBottom: 10 * k }]}>
            <View style={[s.row, { padding: 16 * k, gap: 12 * k }]}>
              <View style={s.rowCopy}>
                <Text style={{ fontFamily: FONT_SEMI, fontSize: 15.5 * k, color: '#FFFFFF' }}>Lock screen player</Text>
                <Text style={{ fontFamily: FONT, fontSize: 12.5 * k, color: '#8E8E93', marginTop: 2 * k, lineHeight: 17 * k }}>
                  Shows the song full screen over the lock screen while music plays. Swipe up to unlock
                </Text>
              </View>
              <Switch
                value={lockScreenPlayer}
                onValueChange={(v) => setAppearanceToggle('lockScreenPlayer', v)}
              />
            </View>
            <View style={[s.divider, { marginHorizontal: 16 * k }]} />
            <View style={[s.row, { padding: 16 * k, gap: 12 * k, opacity: lockScreenPlayer ? 1 : 0.45 }]}>
              <View style={s.rowCopy}>
                <Text style={{ fontFamily: FONT_SEMI, fontSize: 15.5 * k, color: '#FFFFFF' }}>Show while paused</Text>
                <Text style={{ fontFamily: FONT, fontSize: 12.5 * k, color: '#8E8E93', marginTop: 2 * k, lineHeight: 17 * k }}>
                  Also appears when a song is paused, not only while music plays
                </Text>
              </View>
              <Switch
                disabled={!lockScreenPlayer}
                value={lockScreenShowPaused}
                onValueChange={(v) => setAppearanceToggle('lockScreenShowPaused', v)}
              />
            </View>
            <View style={[s.divider, { marginHorizontal: 16 * k }]} />
            <View style={{ padding: 16 * k }}>
              <Text style={{ fontFamily: FONT_SEMI, fontSize: 15.5 * k, color: '#FFFFFF' }}>Clock</Text>
              <Text style={{ fontFamily: FONT, fontSize: 12.5 * k, color: '#8E8E93', marginTop: 2 * k, marginBottom: 12 * k }}>
                A compact line beside the date, or the large clock above the artwork
              </Text>
              <View style={{ flexDirection: 'row', backgroundColor: 'rgba(255,255,255,0.08)', borderRadius: 999, padding: 3 * k }}>
                {([
                  { id: 'large', label: 'Large' },
                  { id: 'compact', label: 'Compact' },
                ] as { id: LockScreenClockStyle; label: string }[]).map((opt) => {
                  const active = lockScreenClock === opt.id;
                  return (
                    <Pressable
                      key={opt.id}
                      onPress={() => setLockScreenClock(opt.id)}
                      style={{
                        flex: 1,
                        paddingVertical: 8 * k,
                        borderRadius: 999,
                        alignItems: 'center',
                        backgroundColor: active ? 'rgba(255,255,255,0.22)' : 'transparent',
                      }}
                    >
                      <Text style={{ fontFamily: FONT_SEMI, fontSize: 13 * k, color: '#FFFFFF' }}>{opt.label}</Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
            {([
              { key: 'lockScreenAnimatedArt' as const, label: 'Animated artwork', desc: 'Plays Canvas and motion covers on the lock screen. Spotify Canvas fills the screen', val: lockScreenAnimatedArt, green: true },
              { key: 'lockScreenTallArt' as const, label: 'Tall artwork', desc: 'Crops still covers to a tall 3:4 frame instead of a square', val: lockScreenTallArt, green: true },
              { key: 'lockScreenQuickButtons' as const, label: 'Flashlight and app buttons', desc: 'The two round buttons under the player: the flashlight, and one that unlocks into the app', val: lockScreenQuickButtons, green: true },
              { key: 'lockScreenKeepAwake' as const, label: 'Keep screen awake', desc: 'Stops the screen timing out while the player shows. Uses more battery', val: lockScreenKeepAwake, green: false },
            ]).map((item) => (
              <View key={item.key}>
                <View style={[s.divider, { marginHorizontal: 16 * k }]} />
                <View style={[s.row, { padding: 16 * k, gap: 12 * k, opacity: lockScreenPlayer ? 1 : 0.45 }]}>
                  <View style={s.rowCopy}>
                    <Text style={{ fontFamily: FONT_SEMI, fontSize: 15.5 * k, color: '#FFFFFF' }}>{item.label}</Text>
                    <Text style={{ fontFamily: FONT, fontSize: 12.5 * k, color: '#8E8E93', marginTop: 2 * k, lineHeight: 17 * k }}>
                      {item.desc}
                    </Text>
                  </View>
                  <Switch
                    disabled={!lockScreenPlayer}
                    value={item.val}
                    onValueChange={(v) => setAppearanceToggle(item.key, v)}
                    trackColor={item.green ? { false: 'rgba(255,255,255,0.16)', true: '#34C759' } : undefined}
                  />
                </View>
              </View>
            ))}
          </View>
          <Text style={{ fontFamily: FONT, fontSize: 12.5 * k, color: '#8E8E93', lineHeight: 18 * k, marginBottom: 24 * k }}>
            The player stands over your phone's own lock screen rather than replacing it, so your PIN, pattern and fingerprint still guard the phone. Swipe up or press Back to reach it.
          </Text>
        </>
      )}

      {showSec('Appearance') && (
        <>
      <Text style={[s.sectionTitle, { fontSize: 18 * k, marginBottom: 10 * k }]}>Lyrics</Text>
      <View style={[s.card, { borderRadius: 16 * k, marginBottom: 22 * k }]}>
        <View style={[s.row, { padding: 16 * k, gap: 12 * k }]}>
          <View style={s.rowCopy}>
            <Text style={{ fontFamily: FONT_SEMI, fontSize: 15 * k, color: '#FFFFFF' }}>Text size</Text>
            <Text style={{ fontFamily: FONT_MED, fontSize: 12.5 * k, color: '#8E8E93', marginTop: 2 * k }}>{lyricsTextSize} px</Text>
          </View>
          <View style={[s.stepperRow, { gap: 8 * k }]}>
            <Pressable
              testID="lyrics-size-minus"
              style={({ pressed }) => [s.stepBtn, { width: 38 * k, height: 34 * k, borderRadius: 10 * k }, pressed && { opacity: 0.7 }]}
              onPress={() => setLyricsTextSize(lyricsTextSize - LYRICS_TEXT_SIZE.step)}
            >
              <Text style={{ fontFamily: FONT_SEMI, fontSize: 18 * k, color: '#FFFFFF', marginTop: -2 }}>−</Text>
            </Pressable>
            <Pressable
              testID="lyrics-size-plus"
              style={({ pressed }) => [s.stepBtn, { width: 38 * k, height: 34 * k, borderRadius: 10 * k }, pressed && { opacity: 0.7 }]}
              onPress={() => setLyricsTextSize(lyricsTextSize + LYRICS_TEXT_SIZE.step)}
            >
              <Text style={{ fontFamily: FONT_SEMI, fontSize: 18 * k, color: '#FFFFFF', marginTop: -2 }}>+</Text>
            </Pressable>
          </View>
        </View>
        <View style={s.divider} />
        <View style={[s.row, { padding: 16 * k, gap: 12 * k }]}>
          <View style={s.rowCopy}>
            <Text style={{ fontFamily: FONT_SEMI, fontSize: 15 * k, color: '#FFFFFF' }}>Line spacing</Text>
            <Text style={{ fontFamily: FONT_MED, fontSize: 12.5 * k, color: '#8E8E93', marginTop: 2 * k }}>{lyricsLineSpacing} px</Text>
          </View>
          <View style={[s.stepperRow, { gap: 8 * k }]}>
            <Pressable
              testID="lyrics-spacing-minus"
              style={({ pressed }) => [s.stepBtn, { width: 38 * k, height: 34 * k, borderRadius: 10 * k }, pressed && { opacity: 0.7 }]}
              onPress={() => setLyricsLineSpacing(lyricsLineSpacing - LYRICS_LINE_SPACING.step)}
            >
              <Text style={{ fontFamily: FONT_SEMI, fontSize: 18 * k, color: '#FFFFFF', marginTop: -2 }}>−</Text>
            </Pressable>
            <Pressable
              testID="lyrics-spacing-plus"
              style={({ pressed }) => [s.stepBtn, { width: 38 * k, height: 34 * k, borderRadius: 10 * k }, pressed && { opacity: 0.7 }]}
              onPress={() => setLyricsLineSpacing(lyricsLineSpacing + LYRICS_LINE_SPACING.step)}
            >
              <Text style={{ fontFamily: FONT_SEMI, fontSize: 18 * k, color: '#FFFFFF', marginTop: -2 }}>+</Text>
            </Pressable>
          </View>
        </View>
      </View>

        </>
      )}

      {showSec('Network') && (
        <>
      <Text style={[s.sectionTitle, { fontSize: 18 * k, marginBottom: 10 * k }]}>Primary Engine (InnerTubeX)</Text>
      <View style={[s.card, { borderRadius: 16 * k, marginBottom: 22 * k }]}>
        <View style={[s.row, { padding: 16 * k, gap: 12 * k }]}>
          <View style={s.rowCopy}>
            <Text style={{ fontFamily: FONT_SEMI, fontSize: 15 * k, color: '#FFFFFF' }}>YouTube Music primary engine</Text>
            <Text style={{ fontFamily: FONT, fontSize: 12.5 * k, color: '#8E8E93', marginTop: 3 * k, lineHeight: 17 * k }}>
              Use InnerTubeX (YouTube Music) as primary search and stream engine, with JioSaavn as fallback
            </Text>
          </View>
          <Pressable
            testID="settings-innertube-toggle"
            accessibilityRole="switch"
            accessibilityState={{ checked: innerTubeEnabled }}
            onPress={() => setInnerTubeEnabled(!innerTubeEnabled)}
            style={[s.switch, innerTubeEnabled && s.switchOn]}
          >
            <View style={[s.switchThumb, innerTubeEnabled && s.switchThumbOn]} />
          </Pressable>
        </View>
        <View style={s.divider} />
        <View style={{ padding: 16 * k, gap: 8 * k }}>
          <Text style={{ fontFamily: FONT_MED, fontSize: 12.5 * k, color: '#8E8E93' }}>Server URL</Text>
          <View style={{ flexDirection: 'row', gap: 8 * k, alignItems: 'center' }}>
            <TextInput
              testID="settings-innertube-url"
              value={innerTubeUrl}
              onChangeText={(t) => {
                setInnerTubeUrl(t);
                if (ytStatus !== 'idle') setYtStatus('idle');
              }}
              placeholder="http://127.0.0.1:8080"
              placeholderTextColor="#636366"
              autoCapitalize="none"
              autoCorrect={false}
              style={[s.urlInput, { flex: 1, height: 38 * k, borderRadius: 10 * k, paddingHorizontal: 12 * k, fontSize: 13.5 * k }]}
            />
            <Pressable
              testID="settings-innertube-test"
              onPress={testInnerTube}
              style={({ pressed }) => [s.stepBtn, { height: 38 * k, paddingHorizontal: 14 * k, borderRadius: 10 * k }, pressed && { opacity: 0.75 }]}
            >
              <Text style={{ fontFamily: FONT_SEMI, fontSize: 13 * k, color: '#FFFFFF' }}>
                {ytStatus === 'checking' ? '…' : 'Test'}
              </Text>
            </Pressable>
          </View>
          {Platform.OS === 'android' && innerTubeEnabled && /^http:\/\//i.test(innerTubeUrl.trim()) && (
            <Text style={{ fontFamily: FONT_MED, fontSize: 12 * k, color: '#FFD60A' }}>
              Android requires https:// URLs (cleartext http:// is blocked).
            </Text>
          )}
          {ytStatus !== 'idle' && ytStatus !== 'checking' && (
            <Text style={{ fontFamily: FONT_MED, fontSize: 12 * k, color: ytStatus === 'ok' ? '#FFFFFF' : '#FF6961' }}>
              {ytStatus === 'ok' ? 'Connected to InnerTubeX server.' : 'Could not reach InnerTubeX server at this URL.'}
            </Text>
          )}
        </View>
      </View>

        </>
      )}

      {showSec('Backup and Restore') && (
        <>
          <View style={[s.card, { borderRadius: 20 * k, marginBottom: 24 * k }]}>
            <Pressable
              testID="settings-backup-replay-row"
              onPress={() => router.push('/replay')}
              style={({ pressed }) => [s.row, { padding: 16 * k, gap: 12 * k }, pressed && { opacity: 0.75 }]}
            >
              <View style={s.rowCopy}>
                <Text style={{ fontFamily: FONT_SEMI, fontSize: 15.5 * k, color: '#FFFFFF' }}>Replay</Text>
                <Text style={{ fontFamily: FONT, fontSize: 12.5 * k, color: '#8E8E93', marginTop: 2 * k }}>
                  Your top songs, artists, albums and genres
                </Text>
              </View>
              <Text style={{ fontFamily: FONT_SEMI, fontSize: 18 * k, color: '#8E8E93' }}>›</Text>
            </Pressable>
            <View style={[s.divider, { marginHorizontal: 16 * k }]} />
            <View style={[s.row, { padding: 16 * k, gap: 12 * k }]}>
              <View style={s.rowCopy}>
                <Text style={{ fontFamily: FONT_SEMI, fontSize: 15.5 * k, color: '#FFFFFF' }}>Work out genres</Text>
                <Text style={{ fontFamily: FONT, fontSize: 12.5 * k, color: '#8E8E93', marginTop: 2 * k, lineHeight: 17 * k }}>
                  Asks MusicBrainz for an artist's genres. Only the artist name is sent.
                </Text>
              </View>
              <Switch
                value={workOutGenres}
                onValueChange={(v) => setAppearanceToggle('workOutGenres', v)}
                trackColor={{ false: 'rgba(255,255,255,0.16)', true: '#34C759' }}
              />
            </View>
            <View style={[s.divider, { marginHorizontal: 16 * k }]} />
            <Pressable
              testID="settings-backup-export-row"
              onPress={() => {
                const payload = JSON.stringify(
                  {
                    exportedAt: new Date().toISOString(),
                    appVersion: APP_VERSION,
                    historyCount,
                    recentCount,
                    likesCount: likes.length,
                    playlistsCount: playlists.length,
                  },
                  null,
                  2,
                );
                if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.clipboard) {
                  navigator.clipboard.writeText(payload).then(() => useUi.getState().showToast('Backup JSON copied')).catch(() => {});
                } else {
                  Share.share({ title: 'Punjabi Beats Backup', message: payload }).catch(() => {});
                }
              }}
              style={({ pressed }) => [s.row, { padding: 16 * k, gap: 12 * k }, pressed && { opacity: 0.75 }]}
            >
              <View style={s.rowCopy}>
                <Text style={{ fontFamily: FONT_SEMI, fontSize: 15.5 * k, color: '#FFFFFF' }}>Export data</Text>
                <Text style={{ fontFamily: FONT, fontSize: 12.5 * k, color: '#8E8E93', marginTop: 2 * k }}>
                  Settings and listening history, as one JSON file
                </Text>
              </View>
              <Text style={{ fontFamily: FONT_SEMI, fontSize: 18 * k, color: '#8E8E93' }}>›</Text>
            </Pressable>
            <View style={[s.divider, { marginHorizontal: 16 * k }]} />
            <Pressable
              onPress={() => useUi.getState().showToast('Import from JSON coming soon')}
              style={({ pressed }) => [s.row, { padding: 16 * k, gap: 12 * k }, pressed && { opacity: 0.75 }]}
            >
              <View style={s.rowCopy}>
                <Text style={{ fontFamily: FONT_SEMI, fontSize: 15.5 * k, color: '#FFFFFF' }}>Import data</Text>
                <Text style={{ fontFamily: FONT, fontSize: 12.5 * k, color: '#8E8E93', marginTop: 2 * k }}>
                  Replaces the settings and history on this device
                </Text>
              </View>
              <Text style={{ fontFamily: FONT_SEMI, fontSize: 18 * k, color: '#8E8E93' }}>›</Text>
            </Pressable>
            <View style={[s.divider, { marginHorizontal: 16 * k }]} />
            <Pressable
              onPress={() => useUi.getState().showToast('Cloud Sync via Supabase is active; Google Drive backup coming soon')}
              style={({ pressed }) => [s.row, { padding: 16 * k, gap: 12 * k }, pressed && { opacity: 0.75 }]}
            >
              <View style={s.rowCopy}>
                <Text style={{ fontFamily: FONT_SEMI, fontSize: 15.5 * k, color: '#FFFFFF' }}>Google Drive backup</Text>
                <Text style={{ fontFamily: FONT, fontSize: 12.5 * k, color: '#8E8E93', marginTop: 2 * k }}>
                  Back up and sync Replay across your devices
                </Text>
              </View>
              <Text style={{ fontFamily: FONT_MED, fontSize: 13.5 * k, color: '#8E8E93' }}>Off ›</Text>
            </Pressable>
          </View>
        </>
      )}

      {showSec('Storage') && (
        <>
          <View style={[s.card, { borderRadius: 20 * k, marginBottom: 20 * k }]}>
            <View style={[s.row, { padding: 16 * k, gap: 12 * k }]}>
              <View style={s.rowCopy}>
                <Text style={{ fontFamily: FONT_SEMI, fontSize: 15.5 * k, color: '#FFFFFF' }}>Show cached songs folder</Text>
                <Text style={{ fontFamily: FONT, fontSize: 12.5 * k, color: '#8E8E93', marginTop: 2 * k, lineHeight: 17 * k }}>
                  Adds a Cached songs folder to Library with the YouTube and JioSaavn songs kept in the song cache
                </Text>
              </View>
              <Switch
                value={showCachedSongsFolder}
                onValueChange={(v) => setAppearanceToggle('showCachedSongsFolder', v)}
              />
            </View>
          </View>
      <Text style={[s.sectionTitle, { fontSize: 18 * k, marginBottom: 10 * k }]}>Storage & Cache</Text>
      {storageStats.isLowDisk && (
        <View
          testID="settings-low-disk-banner"
          style={{
            borderRadius: 14 * k,
            backgroundColor: 'rgba(255,159,10,0.16)',
            borderWidth: 1,
            borderColor: 'rgba(255,159,10,0.45)',
            paddingHorizontal: 14 * k,
            paddingVertical: 11 * k,
            marginBottom: 10 * k,
          }}
        >
          <Text style={{ fontFamily: FONT_SEMI, fontSize: 13 * k, color: '#FFD60A' }}>
            {`Low disk space (${formatBytes(storageStats.freeDiskBytes ?? 0)} free)`}
          </Text>
          <Text style={{ fontFamily: FONT, fontSize: 12 * k, color: 'rgba(255,255,255,0.82)', marginTop: 2 * k }}>
            Clear cached data or remove offline downloads to free up storage.
          </Text>
        </View>
      )}
      <View style={[s.card, { borderRadius: 16 * k, marginBottom: 22 * k }]}>
        <View style={[s.row, { padding: 16 * k, gap: 12 * k }]}>
          <View style={s.rowCopy}>
            <Text style={{ fontFamily: FONT_SEMI, fontSize: 15 * k, color: '#FFFFFF' }}>App cache</Text>
            <Text style={{ fontFamily: FONT, fontSize: 12.5 * k, color: '#8E8E93', marginTop: 2 * k }}>
              {`${formatBytes(storageStats.cacheBytes)} used by artwork, lyrics & stream cache`}
            </Text>
          </View>
          <Pressable
            testID="settings-clear-cache"
            disabled={storageBusy}
            style={({ pressed }) => [
              s.clearBtn,
              { paddingHorizontal: 14 * k, height: 34 * k, borderRadius: 10 * k, opacity: storageBusy ? 0.5 : pressed ? 0.75 : 1 },
            ]}
            onPress={() => setStorageConfirm('cache')}
          >
            <Text style={{ fontFamily: FONT_SEMI, fontSize: 13 * k, color: '#FF453A' }}>Clear all</Text>
          </Pressable>
        </View>
        <View style={[s.divider, { marginHorizontal: 16 * k }]} />
        <View style={[s.row, { paddingHorizontal: 16 * k, paddingVertical: 12 * k, gap: 8 * k, flexWrap: 'wrap' }]}>
          <Pressable
            testID="settings-clear-song-cache"
            disabled={storageBusy}
            onPress={() => {
              setStorageBusy(true);
              void clearSongCache()
                .then(() => {
                  useUi.getState().showToast('Song cache cleared');
                  return refreshStorageStats();
                })
                .finally(() => setStorageBusy(false));
            }}
            style={({ pressed }) => [
              { paddingHorizontal: 12 * k, paddingVertical: 7 * k, borderRadius: 999, backgroundColor: 'rgba(255,255,255,0.08)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.14)' },
              pressed && { opacity: 0.75 },
            ]}
          >
            <Text style={{ fontFamily: FONT_SEMI, fontSize: 12 * k, color: '#FFFFFF' }}>
              {`Clear song cache (${formatBytes(storageStats.songCacheBytes)})`}
            </Text>
          </Pressable>
          <Pressable
            testID="settings-clear-image-cache"
            disabled={storageBusy}
            onPress={() => {
              setStorageBusy(true);
              void clearImageCache()
                .then(() => {
                  useUi.getState().showToast('Image cache cleared');
                  return refreshStorageStats();
                })
                .finally(() => setStorageBusy(false));
            }}
            style={({ pressed }) => [
              { paddingHorizontal: 12 * k, paddingVertical: 7 * k, borderRadius: 999, backgroundColor: 'rgba(255,255,255,0.08)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.14)' },
              pressed && { opacity: 0.75 },
            ]}
          >
            <Text style={{ fontFamily: FONT_SEMI, fontSize: 12 * k, color: '#FFFFFF' }}>
              {`Clear image cache (${formatBytes(storageStats.imageCacheBytes)})`}
            </Text>
          </Pressable>
        </View>
        <View style={[s.divider, { marginHorizontal: 16 * k }]} />
        <View style={[s.row, { padding: 16 * k, gap: 12 * k }]}>
          <View style={s.rowCopy}>
            <Text style={{ fontFamily: FONT_SEMI, fontSize: 15 * k, color: '#FFFFFF' }}>Cache limit</Text>
            <Text style={{ fontFamily: FONT, fontSize: 12.5 * k, color: '#8E8E93', marginTop: 2 * k }}>
              {isOverCacheLimit(storageStats.cacheBytes, cacheLimitMb)
                ? 'Cache exceeds your selected limit'
                : 'Set maximum cache threshold'}
            </Text>
          </View>
          <View style={{ flexDirection: 'row', gap: 6 * k, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
            {CACHE_LIMIT_OPTIONS.map((opt) => {
              const active = cacheLimitMb === opt.mb;
              return (
                <Pressable
                  key={opt.mb}
                  testID={`settings-cache-limit-${opt.mb}`}
                  onPress={() => setCacheLimitMb(opt.mb)}
                  style={({ pressed }) => [
                    {
                      paddingHorizontal: 10 * k,
                      paddingVertical: 6 * k,
                      borderRadius: 999,
                      backgroundColor: active ? '#FFFFFF' : 'rgba(255,255,255,0.08)',
                      borderWidth: 1,
                      borderColor: active ? '#FFFFFF' : 'rgba(255,255,255,0.14)',
                    },
                    pressed && { opacity: 0.75 },
                  ]}
                >
                  <Text style={{ fontFamily: FONT_SEMI, fontSize: 11.5 * k, color: active ? '#111111' : '#FFFFFF' }}>
                    {opt.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>
        <View style={[s.divider, { marginHorizontal: 16 * k }]} />
        <View style={[s.row, { padding: 16 * k, gap: 12 * k }]}>
          <View style={s.rowCopy}>
            <Text style={{ fontFamily: FONT_SEMI, fontSize: 15 * k, color: '#FFFFFF' }}>Offline downloads</Text>
            <Text style={{ fontFamily: FONT, fontSize: 12.5 * k, color: '#8E8E93', marginTop: 2 * k }}>
              {`${downloadedCount} ${downloadedCount === 1 ? 'track' : 'tracks'} · ${formatBytes(storageStats.downloadsBytes)}`}
            </Text>
          </View>
          <Pressable
            testID="settings-clear-downloads"
            disabled={downloadedCount === 0 || storageBusy}
            style={({ pressed }) => [
              s.clearBtn,
              { paddingHorizontal: 14 * k, height: 34 * k, borderRadius: 10 * k, opacity: downloadedCount === 0 || storageBusy ? 0.4 : pressed ? 0.75 : 1 },
            ]}
            onPress={() => setStorageConfirm('downloads')}
          >
            <Text style={{ fontFamily: FONT_SEMI, fontSize: 13 * k, color: '#FF453A' }}>Remove all</Text>
          </Pressable>
        </View>
        <View style={[s.divider, { marginHorizontal: 16 * k }]} />
        <View style={[s.row, { padding: 16 * k, gap: 12 * k }]}>
          <View style={s.rowCopy}>
            <Text style={{ fontFamily: FONT_SEMI, fontSize: 15 * k, color: '#FFFFFF' }}>Offline-only mode</Text>
            <Text style={{ fontFamily: FONT, fontSize: 12.5 * k, color: '#8E8E93', marginTop: 2 * k }}>
              Play only downloaded tracks and pause network requests
            </Text>
          </View>
          <Pressable
            testID="settings-offline-only-toggle"
            accessibilityRole="switch"
            accessibilityState={{ checked: offlineOnly }}
            onPress={() => {
              const next = !offlineOnly;
              setOfflineOnly(next);
              if (next) {
                useNetwork.getState().setOffline(true);
                useUi.getState().showToast('Offline-only mode enabled');
              } else {
                useNetwork.getState().setOffline(false);
                void probeConnectivity();
                useUi.getState().showToast('Offline-only mode disabled');
              }
            }}
            style={[s.switch, offlineOnly && s.switchOn]}
          >
            <View style={[s.switchThumb, offlineOnly && s.switchThumbOn]} />
          </Pressable>
        </View>
        <View style={[s.divider, { marginHorizontal: 16 * k }]} />
        <View style={[s.row, { padding: 16 * k, gap: 12 * k }]}>
          <View style={s.rowCopy}>
            <Text style={{ fontFamily: FONT_SEMI, fontSize: 15 * k, color: '#FFFFFF' }}>Listening history</Text>
            <Text style={{ fontFamily: FONT, fontSize: 12.5 * k, color: '#8E8E93', marginTop: 2 * k }}>
              {`${historyCount} ${historyCount === 1 ? 'play' : 'plays'} (30s+) · ${recentCount} recent`}
            </Text>
          </View>
          <Pressable
            testID="settings-clear-history"
            style={({ pressed }) => [s.clearBtn, { paddingHorizontal: 14 * k, height: 34 * k, borderRadius: 10 * k }, pressed && { opacity: 0.75 }]}
            onPress={() => {
              clearHistory();
              clearRecent();
              useUi.getState().showToast('Listening history cleared');
            }}
          >
            <Text style={{ fontFamily: FONT_SEMI, fontSize: 13 * k, color: '#FF453A' }}>Clear</Text>
          </Pressable>
        </View>
      </View>

      <Text style={[s.sectionTitle, { fontSize: 18 * k, marginBottom: 10 * k }]}>Library</Text>
      <View style={[s.card, { borderRadius: 16 * k, marginBottom: 22 * k }]}>
        <View style={[s.kvRow, { paddingHorizontal: 16 * k, paddingVertical: 13 * k }]}>
          <Text style={{ fontFamily: FONT_MED, fontSize: 14 * k, color: '#8E8E93' }}>Liked tracks</Text>
          <Text style={{ fontFamily: FONT_SEMI, fontSize: 14 * k, color: '#FFFFFF' }}>{likes.length}</Text>
        </View>
        <View style={s.divider} />
        <View style={[s.kvRow, { paddingHorizontal: 16 * k, paddingVertical: 13 * k }]}>
          <Text style={{ fontFamily: FONT_MED, fontSize: 14 * k, color: '#8E8E93' }}>Playlists</Text>
          <Text style={{ fontFamily: FONT_SEMI, fontSize: 14 * k, color: '#FFFFFF' }}>{playlists.length}</Text>
        </View>
        <View style={s.divider} />
        <View style={[s.kvRow, { paddingHorizontal: 16 * k, paddingVertical: 13 * k }]}>
          <Text style={{ fontFamily: FONT_MED, fontSize: 14 * k, color: '#8E8E93' }}>Now loaded</Text>
          <Text numberOfLines={1} style={{ flexShrink: 1, marginLeft: 16 * k, textAlign: 'right', fontFamily: FONT_SEMI, fontSize: 14 * k, color: '#FFFFFF' }}>
            {current ? current.title : 'Idle'}
          </Text>
        </View>
      </View>

        </>
      )}

      {showSec('Performance') && (
        <>
      <View style={[s.card, { borderRadius: 20 * k, marginBottom: 22 * k }]}>
        <View style={[s.row, { padding: 16 * k, gap: 12 * k }]}>
          <View style={s.rowCopy}>
            <Text style={{ fontFamily: FONT_SEMI, fontSize: 15.5 * k, color: '#FFFFFF' }}>High performance mode</Text>
            <Text style={{ fontFamily: FONT, fontSize: 12.5 * k, color: '#8E8E93', marginTop: 2 * k, lineHeight: 17 * k }}>
              Uses full animations and blur, and requests a higher display refresh rate
            </Text>
          </View>
          <Switch
            testID="settings-high-perf-switch"
            value={highPerformanceMode}
            onValueChange={(v) => setAppearanceToggle('highPerformanceMode', v)}
          />
        </View>
      </View>
      <Text style={[s.sectionTitle, { fontSize: 18 * k, marginBottom: 10 * k }]}>System</Text>
      <View style={[s.card, { borderRadius: 16 * k, marginBottom: 22 * k }]}>
        {SYSTEM_INFO.map(([label, value], i) => (
          <View key={label}>
            {i > 0 && <View style={s.divider} />}
            <View style={[s.kvRow, { paddingHorizontal: 16 * k, paddingVertical: 13 * k }]}>
              <Text style={{ fontFamily: FONT_MED, fontSize: 14 * k, color: '#8E8E93' }}>{label}</Text>
              <Text style={{ fontFamily: FONT_MED, fontSize: 14 * k, color: '#FFFFFF' }}>{value}</Text>
            </View>
          </View>
        ))}
        <View style={s.divider} />
        <Pressable
          testID="settings-check-update"
          accessibilityRole="button"
          accessibilityLabel="Check for updates"
          onPress={() => void checkForUpdates(true)}
          onFocus={() => setFocusedRow('update')}
          onBlur={() => setFocusedRow((cur) => (cur === 'update' ? null : cur))}
          style={({ pressed }) => [
            s.row,
            { paddingHorizontal: 16 * k, paddingVertical: 13 * k, gap: 12 * k, minHeight: 48 * k },
            focusedRow === 'update' && s.rowFocused,
            pressed && { opacity: 0.78 },
          ]}
        >
          <View style={s.rowCopy}>
            <Text style={{ fontFamily: FONT_SEMI, fontSize: 15 * k, color: '#FFFFFF' }}>Check for updates</Text>
            <Text style={{ fontFamily: FONT, fontSize: 12.5 * k, color: '#8E8E93', marginTop: 2 * k }}>
              {updatePhase.kind === 'checking' ? 'Checking for updates…' : `Current version v${APP_VERSION}`}
            </Text>
          </View>
          <Text style={{ fontFamily: FONT_MED, fontSize: 13 * k, color: '#8E8E93' }}>{`v${APP_VERSION}`}</Text>
          <Svg width={18 * k} height={18 * k} viewBox="0 0 24 24">
            <Path d="M9 6l6 6-6 6" stroke="#8E8E93" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" fill="none" />
          </Svg>
        </Pressable>
        <View style={s.divider} />
        <Pressable
          testID="settings-export-diagnostics"
          accessibilityRole="button"
          accessibilityLabel="Export diagnostic logs"
          onPress={() => {
            const payload = JSON.stringify({ appVersion: APP_VERSION, platform: Platform.OS, ...exportDiagnostics(100) }, null, 2);
            if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.clipboard) {
              navigator.clipboard.writeText(payload).then(() => useUi.getState().showToast('Diagnostic logs copied')).catch(() => {});
            } else {
              Share.share({ title: 'Punjabi Beats Diagnostics', message: payload }).catch(() => {});
            }
          }}
          style={({ pressed }) => [
            s.row,
            { paddingHorizontal: 16 * k, paddingVertical: 13 * k, gap: 12 * k, minHeight: 48 * k },
            pressed && { opacity: 0.78 },
          ]}
        >
          <View style={s.rowCopy}>
            <Text style={{ fontFamily: FONT_SEMI, fontSize: 15 * k, color: '#FFFFFF' }}>Export diagnostic logs</Text>
            <Text style={{ fontFamily: FONT, fontSize: 12.5 * k, color: '#8E8E93', marginTop: 2 * k }}>
              Share redacted error & sync logs for debugging
            </Text>
          </View>
          <Svg width={18 * k} height={18 * k} viewBox="0 0 24 24">
            <Path d="M9 6l6 6-6 6" stroke="#8E8E93" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" fill="none" />
          </Svg>
        </Pressable>
      </View>

        </>
      )}

      {showSec('Connect to PC') && (
        <>
          <View style={[s.card, { borderRadius: 20 * k, marginBottom: 22 * k }]}>
            <View style={[s.row, { padding: 16 * k, gap: 12 * k }]}>
              <View style={s.rowCopy}>
                <Text style={{ fontFamily: FONT_SEMI, fontSize: 15.5 * k, color: '#FFFFFF' }}>Visible to your PC</Text>
                <Text style={{ fontFamily: FONT, fontSize: 12.5 * k, color: '#8E8E93', marginTop: 2 * k, lineHeight: 17 * k }}>
                  Lets Punjabi Beats on a PC on this network find this phone. Only PCs you pair can control it.
                </Text>
              </View>
              <Switch
                value={visibleToPc}
                onValueChange={(v) => setAppearanceToggle('visibleToPc', v)}
                trackColor={{ false: 'rgba(255,255,255,0.16)', true: '#34C759' }}
              />
            </View>
            <View style={[s.divider, { marginHorizontal: 16 * k }]} />
            <View style={[s.row, { padding: 16 * k, gap: 12 * k }]}>
              <Text style={{ fontFamily: FONT_SEMI, fontSize: 15.5 * k, color: '#FFFFFF', flex: 1 }}>Name</Text>
              <TextInput
                value={pcDeviceName}
                onChangeText={setPcDeviceName}
                placeholder="Device name"
                placeholderTextColor="#636366"
                style={{
                  fontFamily: FONT_MED,
                  fontSize: 14 * k,
                  color: '#8E8E93',
                  textAlign: 'right',
                  minWidth: 120 * k,
                  padding: 0,
                }}
              />
            </View>
          </View>

          <Text style={{ fontFamily: FONT_SEMI, fontSize: 11.5 * k, letterSpacing: 1.2, color: '#8E8E93', marginBottom: 8 * k }}>
            YOUR PCS
          </Text>
          <View style={[s.card, { borderRadius: 20 * k, padding: 16 * k, marginBottom: 20 * k }]}>
            <Text style={{ fontFamily: FONT_SEMI, fontSize: 15.5 * k, color: '#FFFFFF' }}>No PCs paired yet</Text>
            <Text style={{ fontFamily: FONT, fontSize: 12.5 * k, color: '#8E8E93', marginTop: 3 * k, lineHeight: 17 * k }}>
              On your PC, open Punjabi Beats → Devices → Pair a phone, then accept the code here.
            </Text>
          </View>

          <View style={[s.card, { borderRadius: 20 * k, marginBottom: 10 * k }]}>
            <Pressable
              onPress={() => void Linking.openURL('https://github.com/armaansidhus69/punjabi-beats/releases')}
              style={({ pressed }) => [s.row, { padding: 16 * k, gap: 12 * k }, pressed && { opacity: 0.75 }]}
            >
              <View style={s.rowCopy}>
                <Text style={{ fontFamily: FONT_SEMI, fontSize: 15.5 * k, color: '#FFFFFF' }}>Download Punjabi Beats for PC</Text>
                <Text style={{ fontFamily: FONT, fontSize: 12.5 * k, color: '#8E8E93', marginTop: 2 * k }}>
                  The desktop app, free on GitHub
                </Text>
              </View>
              <Text style={{ fontFamily: FONT_SEMI, fontSize: 18 * k, color: '#8E8E93' }}>›</Text>
            </Pressable>
          </View>
          <Text style={{ fontFamily: FONT, fontSize: 12.5 * k, color: '#8E8E93', lineHeight: 18 * k, marginBottom: 24 * k }}>
            Works on the same Wi-Fi or Ethernet network, on this phone's hotspot, and over USB tethering. A paired PC reconnects by itself, even after a restart or an IP address change.
          </Text>
        </>
      )}

      {showSec('Miscellaneous') && (
        <>
      <View style={[s.card, { borderRadius: 20 * k, marginBottom: 24 * k }]}>
        {([
          { key: 'playNextOnSwipe', label: 'Play next on swipe', desc: 'When disabled, swiping adds the song to the end of the queue', val: playNextOnSwipe, green: false },
          { key: 'dontRepeatSessionSongs', label: "Don't repeat songs in current session", desc: "AutoPlay won't suggest a song already played or suggested this session", val: dontRepeatSessionSongs, green: false },
          { key: 'stopMusicOnClose', label: 'Stop music on close from recents', desc: 'Stops playback when swiped away from recent apps', val: stopMusicOnClose, green: true },
          { key: 'hidePlayerHandle', label: 'Hide player handle', desc: 'Removes the dash at the top of the main player', val: hidePlayerHandle, green: false },
          { key: 'showListenTogetherButton', label: 'Show Listen Together button', desc: 'Off, the player shows only the audio output button between lyrics and the queue', val: showListenTogetherButton, green: false },
          { key: 'keepScreenOn', label: 'Keep screen on', desc: 'Keeps the screen awake while Now Playing is open; your device timeout stays unchanged', val: keepScreenOn, green: false },
          { key: 'hideStatusBar', label: 'Hide status bar in player', desc: 'Hides the clock, battery and notification icons while the main player is open', val: hideStatusBar, green: false },
          { key: 'showQueueHistory', label: 'Show queue history', desc: 'Show up to 25 previously played songs above Now playing in the queue', val: showQueueHistory, green: false },
          { key: 'hideSongStatus', label: 'Hide Song Status', desc: 'Hides the “Playing from” or “Played by” text in the main player', val: hideSongStatus, green: true },
        ] as { key: MiscToggleKey; label: string; desc: string; val: boolean; green: boolean }[]).map((item, idx) => (
          <View key={item.key}>
            {idx > 0 && <View style={[s.divider, { marginHorizontal: 16 * k }]} />}
            <View style={[s.row, { paddingHorizontal: 16 * k, paddingVertical: 14 * k, gap: 12 * k }]}>
              <View style={s.rowCopy}>
                <Text style={{ fontFamily: FONT_SEMI, fontSize: 15 * k, color: '#FFFFFF' }}>{item.label}</Text>
                <Text style={{ fontFamily: FONT, fontSize: 12 * k, color: '#8E8E93', marginTop: 2 * k, lineHeight: 16.5 * k }}>
                  {item.desc}
                </Text>
              </View>
              <Switch
                value={item.val}
                onValueChange={(v) => useUi.getState().setMiscToggle(item.key, v)}
                trackColor={item.green ? { false: 'rgba(255,255,255,0.16)', true: '#34C759' } : undefined}
              />
            </View>
          </View>
        ))}
        <View style={[s.divider, { marginHorizontal: 16 * k }]} />
        <View style={[s.row, { paddingHorizontal: 16 * k, paddingVertical: 14 * k, gap: 12 * k }]}>
          <View style={s.rowCopy}>
            <Text style={{ fontFamily: FONT_SEMI, fontSize: 15 * k, color: '#FFFFFF' }}>Hide volume bar</Text>
            <Text style={{ fontFamily: FONT, fontSize: 12 * k, color: '#8E8E93', marginTop: 2 * k }}>
              Removes the volume slider from the main player
            </Text>
          </View>
          <Switch value={hideVolumeBar} onValueChange={(v) => setAppearanceToggle('hideVolumeBar', v)} />
        </View>
        <View style={[s.divider, { marginHorizontal: 16 * k }]} />
        <View style={[s.row, { paddingHorizontal: 16 * k, paddingVertical: 14 * k, gap: 12 * k }]}>
          <View style={s.rowCopy}>
            <Text style={{ fontFamily: FONT_SEMI, fontSize: 15 * k, color: '#FFFFFF' }}>Smart audio alignment</Text>
            <Text style={{ fontFamily: FONT, fontSize: 12 * k, color: '#8E8E93', marginTop: 2 * k, lineHeight: 16.5 * k }}>
              Analyze audio waveforms to match the exact corresponding playback moment
            </Text>
          </View>
          <Switch
            value={smartAudioAlignment}
            onValueChange={(v) => usePlayer.getState().setSmartAudioAlignment(v)}
            trackColor={{ false: 'rgba(255,255,255,0.16)', true: '#34C759' }}
          />
        </View>
        <View style={[s.divider, { marginHorizontal: 16 * k }]} />
        <View style={[s.row, { paddingHorizontal: 16 * k, paddingVertical: 14 * k, gap: 12 * k }]}>
          <View style={s.rowCopy}>
            <Text style={{ fontFamily: FONT_SEMI, fontSize: 15 * k, color: '#FFFFFF' }}>Best Part button</Text>
            <Text style={{ fontFamily: FONT, fontSize: 12 * k, color: '#8E8E93', marginTop: 2 * k, lineHeight: 16.5 * k }}>
              A button on the artwork that skips to the part of the song people replay most
            </Text>
          </View>
          <Switch
            value={bestPartButton}
            onValueChange={(v) => setAppearanceToggle('bestPartButton', v)}
            trackColor={{ false: 'rgba(255,255,255,0.16)', true: '#34C759' }}
          />
        </View>
        <View style={[s.divider, { marginHorizontal: 16 * k }]} />
        <View style={[s.row, { paddingHorizontal: 16 * k, paddingVertical: 14 * k, gap: 12 * k }]}>
          <View style={s.rowCopy}>
            <Text style={{ fontFamily: FONT_SEMI, fontSize: 15 * k, color: '#FFFFFF' }}>Show stats for nerds</Text>
            <Text style={{ fontFamily: FONT, fontSize: 12 * k, color: '#8E8E93', marginTop: 2 * k }}>
              Codec, bitrate and sample rate on the player
            </Text>
          </View>
          <Switch value={showStatsForNerds} onValueChange={(v) => setAppearanceToggle('showStatsForNerds', v)} />
        </View>
        <View style={[s.divider, { marginHorizontal: 16 * k }]} />
        <View style={[s.row, { padding: 16 * k, gap: 12 * k }]}>
          <View style={s.rowCopy}>
            <Text style={{ fontFamily: FONT_SEMI, fontSize: 14.5 * k, color: '#FFFFFF' }}>App icon</Text>
            <Text style={{ fontFamily: FONT, fontSize: 12 * k, color: '#8E8E93', marginTop: 2 * k }}>
              Customize launcher icon style
            </Text>
          </View>
          <View style={{ flexDirection: 'row', gap: 6 * k, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
            {([
              { id: 'default', label: 'Default' },
              { id: 'monochrome', label: 'Monochrome' },
              { id: 'liquid_glass', label: 'Liquid Glass' },
            ] as { id: AppIconStyle; label: string }[]).map((icon) => {
              const active = appIconStyle === icon.id;
              return (
                <Pressable
                  key={icon.id}
                  testID={`settings-app-icon-${icon.id}`}
                  onPress={() => useUi.getState().setAppIconStyle(icon.id)}
                  style={({ pressed }) => [
                    {
                      paddingHorizontal: 10 * k,
                      paddingVertical: 6 * k,
                      borderRadius: 999,
                      backgroundColor: active ? '#FFFFFF' : 'rgba(255,255,255,0.08)',
                      borderWidth: 1,
                      borderColor: active ? '#FFFFFF' : 'rgba(255,255,255,0.14)',
                    },
                    pressed && { opacity: 0.75 },
                  ]}
                >
                  <Text style={{ fontFamily: FONT_SEMI, fontSize: 11.5 * k, color: active ? '#111111' : '#FFFFFF' }}>
                    {icon.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      </View>
        </>
      )}

      {showSec('About') && (
        <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Check for updates"
        onPress={() => void checkForUpdates(true)}
        style={({ pressed }) => [
          s.card,
          {
            borderRadius: 16 * k,
            paddingHorizontal: 16 * k,
            paddingVertical: 14 * k,
            marginBottom: 14 * k,
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            opacity: pressed ? 0.8 : 1,
          },
        ]}
      >
        <View style={{ flex: 1, paddingRight: 12 * k }}>
          <Text style={{ fontFamily: FONT_SEMI, fontSize: 15 * k, color: '#FFFFFF' }}>Check for updates</Text>
          <Text style={{ fontFamily: FONT, fontSize: 12.5 * k, color: '#8E8E93', marginTop: 2 * k }}>
            {updatePhase.kind === 'checking' ? 'Checking for updates…' : `Current version v${APP_VERSION}`}
          </Text>
        </View>
        <Text style={{ color: '#8E8E93', fontSize: 20 * k }}>›</Text>
      </Pressable>
      <Text style={[s.sectionTitle, { fontSize: 18 * k, marginBottom: 10 * k }]}>About</Text>
      <View style={[s.card, { borderRadius: 16 * k, padding: 16 * k }]}>
        <Text style={{ fontFamily: FONT_SEMI, fontSize: 14 * k, color: '#FFFFFF', marginBottom: 4 * k }}>
          Created by Arman Sidhu
        </Text>
        <Text style={{ fontFamily: FONT, fontSize: 13 * k, color: '#8E8E93', lineHeight: 20 * k }}>
          {`Punjabi Beats ${APP_VERSION} — cross-platform music player built with React Native + Expo.`}
        </Text>
      </View>

        </>
      )}

      <Modal
        visible={storageConfirm !== null}
        transparent
        animationType="fade"
        onRequestClose={() => {
          if (!storageBusy) setStorageConfirm(null);
        }}
      >
        <View style={s.modalBackdrop} testID="settings-storage-confirm-modal">
          <BlurView intensity={40} tint="dark" style={StyleSheet.absoluteFill} />
          <View style={s.modalCard}>
            <Text style={s.modalTitle}>
              {storageConfirm === 'cache' ? 'Clear app cache?' : 'Remove all downloads?'}
            </Text>
            <Text style={s.modalBody}>
              {storageConfirm === 'cache'
                ? `This will free ${formatBytes(storageStats.cacheBytes)} of cached artwork, lyrics, and temporary stream files. Your playlists and downloads stay intact.`
                : `This will remove ${downloadedCount} downloaded ${downloadedCount === 1 ? 'track' : 'tracks'} (${formatBytes(storageStats.downloadsBytes)}) from this device.`}
            </Text>
            <View style={s.modalActions}>
              <Pressable
                disabled={storageBusy}
                onPress={() => setStorageConfirm(null)}
                style={({ pressed }) => [s.modalCancelBtn, pressed && { opacity: 0.75 }]}
              >
                <Text style={s.modalCancelText}>Cancel</Text>
              </Pressable>
              <Pressable
                testID="settings-storage-confirm-action"
                disabled={storageBusy}
                onPress={() => {
                  const action = storageConfirm;
                  setStorageBusy(true);
                  const run = action === 'cache' ? clearAppCache() : clearAllDownloads();
                  void run
                    .then(() => {
                      if (action === 'cache') {
                        useUi.getState().showToast('Cache cleared');
                      }
                      return refreshStorageStats();
                    })
                    .finally(() => {
                      setStorageBusy(false);
                      setStorageConfirm(null);
                    });
                }}
                style={({ pressed }) => [s.modalDangerBtn, (pressed || storageBusy) && { opacity: 0.8 }]}
              >
                <Text style={s.modalDangerText}>
                  {storageBusy ? 'Working…' : storageConfirm === 'cache' ? 'Clear cache' : 'Remove all'}
                </Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
        </>
      )}
      <EqualizerModal visible={eqOpen} onClose={() => setEqOpen(false)} />

      <Modal
        visible={customizeHomeOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setCustomizeHomeOpen(false)}
      >
        <View style={s.modalBackdrop} testID="settings-customize-home-modal">
          <BlurView intensity={40} tint="dark" style={StyleSheet.absoluteFill} />
          <View style={[s.modalCard, { maxWidth: 380, padding: 0, overflow: 'hidden' }]}>
            <View style={{ alignItems: 'center', paddingTop: 20, paddingBottom: 14, paddingHorizontal: 20 }}>
              <Text style={{ fontFamily: FONT_BOLD, fontSize: 19, color: '#FFFFFF' }}>Customize Home</Text>
              <Text style={{ fontFamily: FONT_MED, fontSize: 13, color: '#8E8E93', marginTop: 4 }}>
                Show, hide and reorder sections
              </Text>
            </View>
            <View style={s.divider} />
            {homeSections.map((sec, idx) => (
              <View key={sec.id}>
                {idx > 0 && <View style={s.divider} />}
                <View style={[s.row, { paddingHorizontal: 16, paddingVertical: 13, gap: 10 }]}>
                  <View style={{ flexDirection: 'row', gap: 4 }}>
                    <Pressable
                      disabled={idx === 0}
                      onPress={() => {
                        const copy = [...homeSections];
                        const [moved] = copy.splice(idx, 1);
                        copy.splice(idx - 1, 0, moved);
                        setHomeSections(copy);
                      }}
                      style={{ opacity: idx === 0 ? 0.25 : 0.85, paddingHorizontal: 4 }}
                    >
                      <Text style={{ color: '#8E8E93', fontSize: 14 }}>↑</Text>
                    </Pressable>
                    <Pressable
                      disabled={idx === homeSections.length - 1}
                      onPress={() => {
                        const copy = [...homeSections];
                        const [moved] = copy.splice(idx, 1);
                        copy.splice(idx + 1, 0, moved);
                        setHomeSections(copy);
                      }}
                      style={{ opacity: idx === homeSections.length - 1 ? 0.25 : 0.85, paddingHorizontal: 4 }}
                    >
                      <Text style={{ color: '#8E8E93', fontSize: 14 }}>↓</Text>
                    </Pressable>
                  </View>
                  <Pressable
                    style={{ flex: 1, flexDirection: 'row', alignItems: 'center' }}
                    onPress={() => {
                      const next = homeSections.map((item) =>
                        item.id === sec.id ? { ...item, visible: !item.visible } : item,
                      );
                      setHomeSections(next);
                    }}
                  >
                    <Text style={{ fontFamily: FONT_SEMI, fontSize: 15, color: sec.visible ? '#FFFFFF' : '#636366', flex: 1 }}>
                      {sec.label}
                    </Text>
                    {sec.visible && <Text style={{ fontFamily: FONT_BOLD, fontSize: 16, color: '#FFFFFF' }}>✓</Text>}
                  </Pressable>
                </View>
              </View>
            ))}
            <View style={s.divider} />
            <Pressable
              onPress={resetHomeSections}
              style={({ pressed }) => [{ paddingVertical: 14, alignItems: 'center' }, pressed && { opacity: 0.7 }]}
            >
              <Text style={{ fontFamily: FONT_MED, fontSize: 14.5, color: '#8E8E93' }}>Reset to default</Text>
            </Pressable>
            <View style={s.divider} />
            <Pressable
              testID="settings-customize-home-done"
              onPress={() => setCustomizeHomeOpen(false)}
              style={({ pressed }) => [{ paddingVertical: 15, alignItems: 'center' }, pressed && { opacity: 0.7 }]}
            >
              <Text style={{ fontFamily: FONT_BOLD, fontSize: 15.5, color: '#FFFFFF' }}>Done</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </ScrollView>
  );

  if (IS_TV) {
    return (
      <View style={{ flex: 1, flexDirection: 'row', backgroundColor: '#000000' }}>
        <View
          style={{
            flex: 0.4,
            alignItems: 'center',
            justifyContent: 'center',
            paddingHorizontal: 28 * k,
          }}
        >
          <View
            style={{
              width: 96 * k,
              height: 96 * k,
              borderRadius: 24 * k,
              backgroundColor: '#1C1C1E',
              alignItems: 'center',
              justifyContent: 'center',
              borderWidth: 1,
              borderColor: 'rgba(255,255,255,0.12)',
              marginBottom: 20 * k,
            }}
          >
            <Text style={{ fontFamily: FONT_BOLD, fontSize: 32 * k, color: '#FFFFFF' }}>PB</Text>
          </View>
          <Text
            style={{
              fontFamily: FONT_MED,
              fontSize: 15 * k,
              color: '#8E8E93',
              textAlign: 'center',
              lineHeight: 22 * k,
              maxWidth: 280 * k,
            }}
          >
            {focusedBlurb}
          </Text>
        </View>
        <View style={{ flex: 0.6 }}>{mainScroll}</View>
      </View>
    );
  }

  return mainScroll;
}

const s = StyleSheet.create({
  scroll: { flex: 1, backgroundColor: '#000000' },
  topRow: { flexDirection: 'row', alignItems: 'center' },
  backBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#1C1C1E',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.10)',
  },
  sectionTitle: { fontFamily: FONT_SEMI, color: '#FFFFFF' },
  card: {
    backgroundColor: '#1C1C1E',
    borderRadius: 20,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.07)',
    overflow: 'hidden',
  },
  cardFocused: {
    borderColor: 'rgba(255,255,255,0.45)',
  },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: 'rgba(255,255,255,0.08)', marginLeft: 16 },
  row: { flexDirection: 'row', alignItems: 'center' },
  rowFocused: { backgroundColor: 'rgba(255,255,255,0.10)' },
  rowCopy: { flex: 1 },
  switch: { width: 50, height: 30, borderRadius: 15, backgroundColor: 'rgba(255,255,255,0.16)', padding: 3, justifyContent: 'center' },
  switchOn: { backgroundColor: '#FFFFFF' },
  switchThumb: { width: 24, height: 24, borderRadius: 12, backgroundColor: '#FFFFFF' },
  switchThumbOn: { alignSelf: 'flex-end', backgroundColor: '#111111' },
  stepperRow: { flexDirection: 'row' },
  stepBtn: { backgroundColor: 'rgba(255,255,255,0.08)', alignItems: 'center', justifyContent: 'center' },
  urlInput: { backgroundColor: 'rgba(255,255,255,0.06)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.10)', color: '#FFFFFF', fontFamily: FONT_MED },
  clearBtn: { backgroundColor: 'rgba(255,69,58,0.16)', borderWidth: 1, borderColor: 'rgba(255,69,58,0.35)', alignItems: 'center', justifyContent: 'center' },
  kvRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.72)', alignItems: 'center', justifyContent: 'center', padding: 24 },
  modalCard: { width: '100%', maxWidth: 360, backgroundColor: '#18181C', borderRadius: 20, borderWidth: 1, borderColor: 'rgba(255,255,255,0.14)', padding: 20 },
  modalTitle: { fontFamily: FONT_BOLD, fontSize: 18, color: '#FFFFFF', marginBottom: 8 },
  modalBody: { fontFamily: FONT, fontSize: 13.5, color: 'rgba(255,255,255,0.76)', lineHeight: 19, marginBottom: 18 },
  modalActions: { flexDirection: 'row', gap: 10 },
  modalCancelBtn: { flex: 1, height: 42, borderRadius: 12, backgroundColor: 'rgba(255,255,255,0.1)', alignItems: 'center', justifyContent: 'center' },
  modalCancelText: { fontFamily: FONT_SEMI, fontSize: 14, color: '#FFFFFF' },
  modalDangerBtn: { flex: 1, height: 42, borderRadius: 12, backgroundColor: '#FF453A', alignItems: 'center', justifyContent: 'center' },
  modalDangerText: { fontFamily: FONT_BOLD, fontSize: 14, color: '#FFFFFF' },
});
