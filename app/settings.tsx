import { useCallback, useEffect, useState } from 'react';
import { BackHandler, Modal, Platform, Pressable, ScrollView, Share, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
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
import { useUi, LYRICS_TEXT_SIZE, LYRICS_LINE_SPACING, type AppIconStyle, type MiscToggleKey, type MusicLanguage, type ThemeMode } from '../src/store/ui';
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

  useEffect(() => {
    if (!isSubPage || Platform.OS === 'web') return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      setActiveSection(null);
      return true;
    });
    return () => sub.remove();
  }, [isSubPage]);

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

  const handleSignOut = async () => {
    if (!confirmSignOut) {
      setConfirmSignOut(true);
      setTimeout(() => setConfirmSignOut(false), 3000);
      return;
    }
    setSigningOut(true);
    clearLibrarySyncTimer();
    try {
      await supabase.auth.signOut();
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
              setActiveSection(null);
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
              <Pressable
                testID="settings-sign-out"
                disabled={signingOut}
                onPress={() => void handleSignOut()}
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
              onPress={() => useUi.getState().showToast('Desktop & Web sync active')}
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
            onPress={() => setActiveSection('Network')}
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
          onPress={() => {
            const next = QUALITY_ORDER[(QUALITY_ORDER.indexOf(wifiAudioQuality) + 1) % QUALITY_ORDER.length];
            setWifiAudioQuality(next);
          }}
          style={({ pressed }) => [s.row, { padding: 16 * k }, pressed && { opacity: 0.75 }]}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 * k, flex: 1 }}>
            <Text style={{ fontFamily: FONT_SEMI, fontSize: 15 * k, color: '#FFFFFF' }}>On Wi-Fi</Text>
            <View style={{ backgroundColor: 'rgba(255,255,255,0.12)', paddingHorizontal: 6 * k, paddingVertical: 2 * k, borderRadius: 4 * k }}>
              <Text style={{ fontFamily: FONT_SEMI, fontSize: 9.5 * k, color: '#FFFFFF' }}>IN USE</Text>
            </View>
          </View>
          <Text style={{ fontFamily: FONT_MED, fontSize: 13.5 * k, color: '#8E8E93' }}>
            {`${QUALITY_LABELS[wifiAudioQuality].split(' ')[0]} ›`}
          </Text>
        </Pressable>
        <View style={[s.divider, { marginHorizontal: 16 * k }]} />
        <Pressable
          onPress={() => {
            const next = QUALITY_ORDER[(QUALITY_ORDER.indexOf(mobileAudioQuality) + 1) % QUALITY_ORDER.length];
            setMobileAudioQuality(next);
          }}
          style={({ pressed }) => [s.row, { padding: 16 * k }, pressed && { opacity: 0.75 }]}
        >
          <Text style={{ fontFamily: FONT_SEMI, fontSize: 15 * k, color: '#FFFFFF', flex: 1 }}>On mobile data</Text>
          <Text style={{ fontFamily: FONT_MED, fontSize: 13.5 * k, color: '#8E8E93' }}>
            {`${QUALITY_LABELS[mobileAudioQuality].split(' ')[0]} ›`}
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
                  } else if (label === 'Downloads') {
                    router.push('/library');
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
            {`Punjabi Beats ${APP_VERSION} — cross-platform music player built with React Native + Expo.\nCatalogue: YouTube Music (InnerTubeX), JioSaavn & Audius · Synced lyrics: LRCLIB.`}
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
      </View>

        </>
      )}

      {showSec('Language', 'Content Preferences') && (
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
      <Text style={[s.sectionTitle, { fontSize: 18 * k, marginBottom: 10 * k }]}>Playback</Text>
      <View style={[s.card, { borderRadius: 16 * k, marginBottom: 22 * k }]}>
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
          onPress={() => setEqOpen(true)}
          style={({ pressed }) => [s.row, { paddingHorizontal: 16 * k, paddingVertical: 14 * k }, pressed && { opacity: 0.75 }]}
        >
          <View style={{ flex: 1, paddingRight: 16 * k }}>
            <Text style={{ fontFamily: FONT_SEMI, fontSize: 15 * k, color: '#FFFFFF' }}>Equalizer</Text>
            <Text style={{ fontFamily: FONT, fontSize: 12.5 * k, color: '#8E8E93', marginTop: 3 * k, lineHeight: 17 * k }}>
              {eqEnabled ? `Active · ${eqPreset.replace('_', ' ')}` : 'Off · Tap to adjust Bass, Mid & Treble'}
            </Text>
          </View>
          <Text style={{ fontFamily: FONT_SEMI, fontSize: 13 * k, color: '#FFE08A' }}>Open</Text>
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

      {showSec('Lock Screen', 'Appearance') && (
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

      {showSec('Storage', 'Backup and Restore') && (
        <>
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

      {showSec('Miscellaneous') && (
        <>
      <Text style={[s.sectionTitle, { fontSize: 18 * k, marginBottom: 10 * k }]}>Miscellaneous</Text>
      <View style={[s.card, { borderRadius: 16 * k, marginBottom: 24 * k }]}>
        {([
          { key: 'playNextOnSwipe', label: 'Play next on swipe', val: playNextOnSwipe },
          { key: 'dontRepeatSessionSongs', label: "Don't repeat songs in session", val: dontRepeatSessionSongs },
          { key: 'stopMusicOnClose', label: 'Stop music on close', val: stopMusicOnClose },
          { key: 'hidePlayerHandle', label: 'Hide player handle', val: hidePlayerHandle },
          { key: 'showListenTogetherButton', label: 'Show Listen Together button', val: showListenTogetherButton },
          { key: 'keepScreenOn', label: 'Keep screen on', val: keepScreenOn },
          { key: 'hideStatusBar', label: 'Hide status bar', val: hideStatusBar },
          { key: 'showQueueHistory', label: 'Show queue history', val: showQueueHistory },
          { key: 'hideSongStatus', label: 'Hide Song Status', val: hideSongStatus },
        ] as { key: MiscToggleKey; label: string; val: boolean }[]).map((item, idx) => (
          <View key={item.key}>
            {idx > 0 && <View style={[s.divider, { marginHorizontal: 16 * k }]} />}
            <View style={[s.row, { paddingHorizontal: 16 * k, paddingVertical: 12 * k }]}>
              <Text style={{ fontFamily: FONT_SEMI, fontSize: 14.5 * k, color: '#FFFFFF', flex: 1 }}>{item.label}</Text>
              <Switch value={item.val} onValueChange={(v) => useUi.getState().setMiscToggle(item.key, v)} />
            </View>
          </View>
        ))}
        <View style={[s.divider, { marginHorizontal: 16 * k }]} />
        <View style={[s.row, { paddingHorizontal: 16 * k, paddingVertical: 12 * k }]}>
          <View style={s.rowCopy}>
            <Text style={{ fontFamily: FONT_SEMI, fontSize: 14.5 * k, color: '#FFFFFF' }}>Smart audio alignment</Text>
            <Text style={{ fontFamily: FONT, fontSize: 12 * k, color: '#8E8E93', marginTop: 2 * k }}>
              Waveform-aware cueing & Best Part jump
            </Text>
          </View>
          <Switch
            value={smartAudioAlignment}
            onValueChange={(v) => usePlayer.getState().setSmartAudioAlignment(v)}
          />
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
      <Text style={[s.sectionTitle, { fontSize: 18 * k, marginBottom: 10 * k }]}>About</Text>
      <View style={[s.card, { borderRadius: 16 * k, padding: 16 * k }]}>
        <Text style={{ fontFamily: FONT_SEMI, fontSize: 14 * k, color: '#FFFFFF', marginBottom: 4 * k }}>
          Created by Arman Sidhu
        </Text>
        <Text style={{ fontFamily: FONT, fontSize: 13 * k, color: '#8E8E93', lineHeight: 20 * k }}>
          {`Punjabi Beats ${APP_VERSION} — cross-platform music player built with React Native + Expo.\nCatalogue: YouTube Music (InnerTubeX), JioSaavn & Audius · Synced lyrics: LRCLIB.`}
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
