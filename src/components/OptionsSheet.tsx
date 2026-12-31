import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  Modal,
  PanResponder,
  Platform,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { BlurView } from 'expo-blur';
import * as Linking from 'expo-linking';
import { router } from 'expo-router';
import { type Song } from '../api/saavn';
import { songShareUrl } from '../api/deepLinks';
import { type IconName, panelFill, RowIcon } from './options/OptionsIcons';
import { usePlayer } from '../store/player';
import { useLibrary } from '../store/library';
import { useDownloads } from '../store/downloads';
import { useUi } from '../store/ui';
import { formatOffsetMs, useLyricsOffsets } from '../store/lyricsCache';
import { useSleepCountdown } from './SleepTimerBadge';
import { ShareCardModal } from './ShareCardModal';
import { StatsForNerdsModal } from './StatsForNerdsModal';
import { TrackCreditsSheet } from './TrackCreditsSheet';
import { VideoPlayerModal } from './VideoPlayerModal';
import { isFeatureEnabled, useFeatureFlags } from '../store/featureFlags';
import { useJam } from '../store/jam';
import { useSharedBlend } from '../store/sharedBlend';
import { generateRadioMix } from '../store/radioMix';
import { fmtTime } from '../theme/tokens';
import { CHROME } from '../theme/chrome';
import { FONT_MED, FONT_SEMI } from '../theme/fonts';
import { getEntranceConfig } from '../theme/motionConfig';
import { useReducedMotion } from '../theme/useReducedMotion';

interface RowItem {
  id: string;
  icon: IconName;
  label: string;
  sub?: string;
  action: () => void;
}

function shareUrlForSong(song: Song): string {
  return songShareUrl(song);
}

function streamHost(url: string): string {
  if (!url) return 'none';
  try {
    return new URL(url).host;
  } catch {
    return 'local/custom';
  }
}

async function copyText(text: string): Promise<boolean> {
  if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      return false;
    }
  }
  return false;
}

/**
 * Song options sheet — frosted-glass floating card with drag handle, grouped working
 * actions, hairline dividers, drag-to-dismiss, outside tap dismiss, and mini-player clearance.
 */
export function OptionsSheet({
  song,
  onClose,
  width,
  height,
  tint,
  initialSection,
}: {
  song: Song | null;
  onClose: () => void;
  /** Player frame size. Omit on screens outside the player (uses the window in a Modal). */
  width?: number;
  height?: number;
  /** Panel fill colour (cover-derived). Falls back to translucent dark glass. */
  tint?: string | null;
  /** Section expanded on open. Defaults to none. */
  initialSection?: 'playlists';
}) {
  const win = useWindowDimensions();
  const hasCurrent = usePlayer((s) => Boolean(s.current));
  const current = usePlayer((s) => s.current);
  const queue = usePlayer((s) => s.queue);
  const insertNext = usePlayer((s) => s.insertNext);
  const appendQueue = usePlayer((s) => s.appendQueue);
  const playSong = usePlayer((s) => s.playSong);
  const setExpanded = usePlayer((s) => s.setExpanded);
  const playlists = useLibrary((s) => s.playlists);
  const addToPlaylist = useLibrary((s) => s.addToPlaylist);
  const sharedBlends = useSharedBlend((s) => s.blends);
  const addSongToSharedBlend = useSharedBlend((s) => s.addSongToSharedBlend);
  const isDownloaded = useDownloads((s) => (song ? Boolean(s.songs[song.id]) : false));
  const isDownloading = useDownloads((s) => (song ? Boolean(s.downloadingIds[song.id]) : false));
  const downloadSong = useDownloads((s) => s.downloadSong);
  const removeDownload = useDownloads((s) => s.removeDownload);
  const showToast = useUi((s) => s.showToast);
  const fadeOutBeforePausing = useUi((s) => s.fadeOutBeforePausing);
  const setFadeOutBeforePausing = useUi((s) => s.setFadeOutBeforePausing);
  const setSleepTimerMinutes = usePlayer((s) => s.setSleepTimerMinutes);
  const setSleepTimerEndOfTrack = usePlayer((s) => s.setSleepTimerEndOfTrack);
  const cancelSleepTimer = usePlayer((s) => s.cancelSleepTimer);
  const sleepStatus = useSleepCountdown();
  const offsetMs = useLyricsOffsets((s) => (song ? (s.offsets[song.id] ?? 0) : 0));
  const stepOffset = useLyricsOffsets((s) => s.stepOffset);
  const resetOffset = useLyricsOffsets((s) => s.resetOffset);
  const reducedMotion = useReducedMotion();

  const [activeSubView, setActiveSubView] = useState<'main' | 'sleep' | 'offset' | 'playlists'>('main');
  const [customSleepMinutes, setCustomSleepMinutes] = useState('');
  const [showCustomSleep, setShowCustomSleep] = useState(false);
  const [showInfo, setShowInfo] = useState(false);
  const [shareCardSong, setShareCardSong] = useState<Song | null>(null);
  const [creditsSong, setCreditsSong] = useState<Song | null>(null);
  const [nerdsSong, setNerdsSong] = useState<Song | null>(null);
  const [videoSong, setVideoSong] = useState<Song | null>(null);
  const flags = useFeatureFlags((s) => s.flags);
  const creditsEnabled = isFeatureEnabled(flags, 'track_credits_sheet_enabled');
  const jamPhase = useJam((s) => s.phase);

  const fade = useRef(new Animated.Value(0)).current;
  const scaleAnim = useRef(new Animated.Value(0.96)).current;
  const dragY = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!song) return;
    setShowInfo(false);
    setActiveSubView(initialSection === 'playlists' ? 'playlists' : 'main');
    setShowCustomSleep(false);
    setCustomSleepMinutes('');
    dragY.setValue(0);
    const cfg = getEntranceConfig(reducedMotion);
    if (cfg.durationMs === 0) {
      fade.setValue(1);
      scaleAnim.setValue(1);
      return;
    }
    fade.setValue(0);
    scaleAnim.setValue(cfg.initialScale);
    Animated.parallel([
      Animated.timing(fade, {
        toValue: 1,
        duration: cfg.durationMs,
        easing: Easing.out(Easing.quad),
        useNativeDriver: Platform.OS !== 'web',
      }),
      Animated.timing(scaleAnim, {
        toValue: 1,
        duration: cfg.durationMs,
        easing: Easing.out(Easing.quad),
        useNativeDriver: Platform.OS !== 'web',
      }),
    ]).start();
  }, [song?.id, reducedMotion, fade, scaleAnim, dragY, initialSection]);

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, g) => g.dy > 8 && Math.abs(g.dy) > Math.abs(g.dx) * 1.2,
        onPanResponderMove: (_, g) => {
          if (g.dy > 0) dragY.setValue(g.dy);
        },
        onPanResponderRelease: (_, g) => {
          if (g.dy > 70 || g.vy > 0.85) {
            onClose();
          } else {
            Animated.spring(dragY, {
              toValue: 0,
              useNativeDriver: Platform.OS !== 'web',
              bounciness: 6,
            }).start();
          }
        },
        onPanResponderTerminate: () => {
          Animated.spring(dragY, {
            toValue: 0,
            useNativeDriver: Platform.OS !== 'web',
            bounciness: 6,
          }).start();
        },
      }),
    [dragY, onClose],
  );

  if (!song) {
    return (
      <>
        <ShareCardModal
          song={shareCardSong}
          visible={Boolean(shareCardSong)}
          onClose={() => setShareCardSong(null)}
        />
        <TrackCreditsSheet
          song={creditsSong}
          visible={Boolean(creditsSong)}
          onClose={() => setCreditsSong(null)}
        />
      </>
    );
  }

  const frameW = width ?? win.width;
  const frameH = height ?? win.height;
  const k = Math.min(1.15, Math.max(0.84, frameW / 393));
  const inQueue = queue.some((q) => q.id === song.id);

  const handleShare = () => {
    setShareCardSong(song);
    onClose();
  };

  const handleJamAction = () => {
    if (jamPhase === 'room') {
      useJam.getState().suggestTrackInRoom(song);
      onClose();
      return;
    }
    setExpanded(false);
    onClose();
    router.push('/jam');
  };

  const handleStartRadio = async () => {
    onClose();
    try {
      const mix = await generateRadioMix(song, [], 18);
      const radioQueue = mix.length ? [song, ...mix] : [song];
      usePlayer.getState().setAutoplay(true);
      playSong(song, radioQueue, `Radio · ${song.artist.split(',')[0].trim() || song.title}`);
      showToast('Endless Radio started');
    } catch {
      showToast('Could not start radio');
    }
  };

  const handlePlayNext = () => {
    if (current?.id === song.id) {
      showToast('Already playing');
    } else {
      insertNext(song);
      showToast('Playing next');
    }
    onClose();
  };

  const handleAddToQueue = () => {
    if (inQueue) {
      showToast('Already in queue');
    } else {
      appendQueue(song);
      showToast('Added to queue');
    }
    onClose();
  };

  const handleOpenSearch = (q: string, label: string) => {
    setExpanded(false);
    onClose();
    router.push({ pathname: '/search', params: { q } });
    showToast(`Opening ${label}`);
  };

  const handleOpenArtist = (name: string) => {
    setExpanded(false);
    onClose();
    router.push({ pathname: '/artist', params: { name } });
    showToast(`Opening ${name}`);
  };

  const handleOpenAlbum = (name: string) => {
    setExpanded(false);
    onClose();
    router.push({ pathname: '/album', params: { name } });
    showToast(`Opening album ${name}`);
  };

  const handleToggleInfo = () => {
    const next = !showInfo;
    setShowInfo(next);
    if (next) showToast('Song info');
  };

  const handleCopyLog = async () => {
    const st = usePlayer.getState();
    const ui = useUi.getState();
    const lines = [
      `Punjabi Beats Diagnostic Log`,
      `Time: ${new Date().toISOString()}`,
      `Platform: ${Platform.OS}`,
      `Song: ${song.title} — ${song.artist}`,
      `Album: ${song.album || 'Single'}`,
      `ID: ${song.id}`,
      `Duration: ${fmtTime(song.duration)} (${song.duration}s)`,
      `Stream host: ${streamHost(song.streamUrl)}`,
      `Player: ${st.playing ? 'playing' : 'paused'} @ ${fmtTime(st.position)} / ${fmtTime(st.duration)} · queue=${st.queue.length}`,
      `Error: ${st.error || 'none'}`,
      `InnerTubeX: ${ui.innerTubeEnabled ? ui.innerTubeUrl : 'disabled'}`,
    ].join('\n');

    const copied = await copyText(lines);
    if (copied) {
      showToast('Log copied');
      onClose();
      return;
    }
    try {
      await Share.share({ title: 'Punjabi Beats Log', message: lines });
      showToast('Log ready to copy');
      onClose();
    } catch {
      showToast('Could not copy log');
    }
  };

  const handleUpgradeQuality = () => {
    usePlayer.getState().setAudioQuality('high');
    if (current?.id === song.id) {
      playSong(song, queue, usePlayer.getState().from || 'Library');
    }
    showToast('Audio quality upgraded to High');
    onClose();
  };

  const handleConvertToVideo = () => {
    usePlayer.getState().setPlaying(false);
    setVideoSong(song);
    onClose();
  };

  const handleRemoveFromCache = async () => {
    if (isDownloaded) {
      await removeDownload(song.id);
    }
    try {
      await AsyncStorage.removeItem(`lyrics:${song.id}`);
    } catch {
      // ignore missing cache key
    }
    showToast('Removed from cache');
    onClose();
  };

  const groupPlayback: RowItem[] = [
    {
      id: 'upgrade-quality',
      icon: 'radio',
      label: 'Upgrade quality',
      sub: 'Switch to High audio quality',
      action: handleUpgradeQuality,
    },
    {
      id: 'convert-video',
      icon: 'share',
      label: 'Convert to video',
      sub: 'Watch matching YouTube video',
      action: handleConvertToVideo,
    },
    {
      id: 'jam',
      icon: 'radio',
      label: jamPhase === 'room' ? 'Add to Jam queue' : 'Start a Jam',
      sub: jamPhase === 'room' ? 'Send to active Jam room' : 'Listen together in sync',
      action: handleJamAction,
    },
    { id: 'radio', icon: 'radio', label: 'Start radio', action: handleStartRadio },
    { id: 'next', icon: 'next', label: 'Play next', action: handlePlayNext },
    { id: 'queue', icon: 'queue', label: 'Add to queue', action: handleAddToQueue },
    {
      id: 'playlist',
      icon: 'playlist',
      label: 'Add to playlist',
      sub: playlists.length ? `${playlists.length} playlist${playlists.length === 1 ? '' : 's'}` : 'Create one in Library',
      action: () => setActiveSubView('playlists'),
    },
    {
      id: 'download',
      icon: 'download',
      label: isDownloading ? 'Downloading…' : isDownloaded ? 'Downloaded' : 'Download',
      sub: isDownloading
        ? 'Saving for offline play'
        : isDownloaded
          ? 'Saved offline · Tap to remove'
          : 'Save for offline play',
      action: () => {
        if (isDownloading) return;
        if (isDownloaded) {
          void removeDownload(song.id);
        } else {
          void downloadSong(song);
        }
      },
    },
    {
      id: 'remove-cache',
      icon: 'info',
      label: 'Remove from cache',
      sub: 'Clear cached lyrics & offline file',
      action: () => void handleRemoveFromCache(),
    },
  ];

  const groupMeta: RowItem[] = [
    ...(song.album?.trim()
      ? [
          {
            id: 'album',
            icon: 'album' as const,
            label: 'Open album',
            sub: song.album.trim(),
            action: () => handleOpenAlbum(song.album.trim()),
          },
        ]
      : []),
    ...(song.artist?.trim()
      ? [
          {
            id: 'artist',
            icon: 'artist' as const,
            label: 'Open artist',
            sub: song.artist.trim(),
            action: () => handleOpenArtist(song.artist.trim()),
          },
        ]
      : []),
    {
      id: 'info',
      icon: 'info',
      label: 'Stats for nerds',
      sub: 'Source, format, bitrate & duration',
      action: () => {
        setNerdsSong(song);
        onClose();
      },
    },
    ...(creditsEnabled
      ? [
          {
            id: 'credits',
            icon: 'info' as const,
            label: 'View Credits',
            sub: 'Artists, album, year & source',
            action: () => {
              setCreditsSong(song);
              onClose();
            },
          },
        ]
      : []),
  ];

  const groupTools: RowItem[] = [
    {
      id: 'sleep',
      icon: 'sleep',
      label: 'Sleep timer',
      sub: sleepStatus.active ? `Active · ${sleepStatus.label}` : 'Off',
      action: () => {
        setShowCustomSleep(false);
        setActiveSubView('sleep');
      },
    },
    {
      id: 'offset',
      icon: 'offset',
      label: 'Lyrics offset',
      sub: formatOffsetMs(offsetMs),
      action: () => setActiveSubView('offset'),
    },
    { id: 'log', icon: 'log', label: 'Copy log', action: handleCopyLog },
  ];

  const renderRow = (r: RowItem) => (
    <Pressable
      key={r.id}
      testID={`options-row-${r.id}`}
      onPress={r.action}
      style={({ pressed }) => [
        s.row,
        {
          minHeight: (r.sub ? 48 : 42) * k,
          paddingHorizontal: 20 * k,
          paddingVertical: 5 * k,
          gap: 15 * k,
        },
        pressed && s.rowPressed,
      ]}
    >
      <RowIcon name={r.icon} size={20 * k} color="#FFFFFF" />
      <View style={{ flex: 1, justifyContent: 'center', minWidth: 0 }}>
        <Text numberOfLines={1} style={[s.label, { fontSize: 15.5 * k }]}>
          {r.label}
        </Text>
        {r.sub ? (
          <Text numberOfLines={1} style={[s.sub, { fontSize: 12 * k }]}>
            {r.sub}
          </Text>
        ) : null}
      </View>
    </Pressable>
  );

  const renderDivider = (key: string) => (
    <View key={key} style={[s.divider, { marginHorizontal: 18 * k, marginVertical: 5 * k }]} />
  );

  // Reserve space for NavDock + MiniPlayer when rendered outside the full-screen player.
  const top = Math.max(24, (frameH < 680 ? 32 : 48) * k);
  const bottom = (!width && hasCurrent
    ? CHROME.navBottom + CHROME.navHeight + CHROME.miniGap + CHROME.miniHeight + 10
    : 31) * k;
  const panelWidth = Math.min(284 * k, frameW - 32 * k);
  const maxHeight = Math.max(220, frameH - top - bottom);

  const content = (
    <View style={[StyleSheet.absoluteFill, { zIndex: 50, elevation: 20 }]} pointerEvents="box-none">
      {/* Tap outside closes — transparent backdrop so MiniPlayer stays visible */}
      <Pressable style={StyleSheet.absoluteFill} onPress={onClose} testID="options-backdrop" />
      <Animated.View
        {...panResponder.panHandlers}
        testID="options-sheet-card"
        style={[
          s.panel,
          {
            right: Math.max(16, (frameW - panelWidth) / 2 > 28 ? 22 * k : 16 * k),
            top,
            width: panelWidth,
            maxHeight,
            borderRadius: 28 * k,
            opacity: fade,
            transform: [{ scale: scaleAnim }, { translateY: dragY }],
          },
        ]}
      >
        <BlurView intensity={55} tint="dark" style={StyleSheet.absoluteFill} />
        <View
          style={[
            StyleSheet.absoluteFill,
            { backgroundColor: tint ? panelFill(tint) : 'rgba(18,18,22,0.88)' },
          ]}
        />

        {/* Drag handle + Share header (or sub-view Back header) */}
        {activeSubView === 'main' ? (
          <View style={{ paddingTop: 10 * k, paddingBottom: 6 * k, paddingHorizontal: 18 * k, alignItems: 'center' }}>
            <View style={[s.handle, { width: 34 * k, height: 4 * k, marginBottom: 8 * k }]} />
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', width: '100%' }}>
              <View style={{ width: playlists.length > 0 ? 78 * k : 48 * k }} />

              <Pressable
                testID="options-share"
                onPress={handleShare}
                style={({ pressed }) => [s.shareHead, pressed && { opacity: 0.7 }]}
                hitSlop={6}
              >
                <Text style={[s.shareText, { fontSize: 13 * k }]}>Share</Text>
              </Pressable>

              {playlists.length > 0 ? (
                <Pressable
                  testID="options-quick-playlist"
                  onPress={() => {
                    addToPlaylist(playlists[0].id, song);
                    showToast(`Added to ${playlists[0].name}`);
                    onClose();
                  }}
                  style={({ pressed }) => [s.quickPill, pressed && { opacity: 0.7 }]}
                  hitSlop={6}
                >
                  <RowIcon name="playlist" size={14 * k} color="#FFFFFF" />
                  <Text numberOfLines={1} style={[s.quickText, { fontSize: 12 * k, maxWidth: 68 * k }]}>
                    +{playlists[0].name}
                  </Text>
                </Pressable>
              ) : (
                <View style={{ width: 48 * k }} />
              )}
            </View>
          </View>
        ) : (
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              paddingHorizontal: 14 * k,
              paddingTop: 14 * k,
              paddingBottom: 10 * k,
              gap: 10 * k,
            }}
          >
            <Pressable
              hitSlop={10}
              accessibilityLabel="Back"
              onPress={() => setActiveSubView('main')}
              style={({ pressed }) => [
                { width: 30 * k, height: 30 * k, alignItems: 'center', justifyContent: 'center' },
                pressed && { opacity: 0.65 },
              ]}
            >
              <Text style={{ color: '#FFFFFF', fontSize: 24 * k, lineHeight: 26 * k, fontFamily: FONT_MED }}>‹</Text>
            </Pressable>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text numberOfLines={1} style={[s.label, { fontSize: 16.5 * k }]}>
                {activeSubView === 'sleep'
                  ? 'Sleep timer'
                  : activeSubView === 'offset'
                    ? 'Lyrics offset'
                    : 'Add to playlist'}
              </Text>
              <Text numberOfLines={1} style={[s.sub, { fontSize: 12 * k, marginTop: 1 }]}>
                {activeSubView === 'sleep'
                  ? sleepStatus.active
                    ? `Active · ${sleepStatus.label}`
                    : 'Pause playback after a while'
                  : activeSubView === 'offset'
                    ? 'Sync adjustment'
                    : `${playlists.length} playlist${playlists.length === 1 ? '' : 's'}`}
              </Text>
            </View>
          </View>
        )}

        {renderDivider('div-top')}

        {activeSubView === 'sleep' ? (
          <ScrollView
            testID="options-sleep-picker"
            style={{ flexShrink: 1 }}
            contentContainerStyle={{ paddingBottom: 10 * k, paddingTop: 2 * k }}
            showsVerticalScrollIndicator={false}
            bounces
          >
            {[
              { id: 'eot', label: 'After this song', onPress: () => { setSleepTimerEndOfTrack(); showToast('Sleep timer: End of track'); onClose(); } },
              { id: '15', label: '15 minutes', onPress: () => { setSleepTimerMinutes(15); showToast('Sleep timer: 15 min'); onClose(); } },
              { id: '30', label: '30 minutes', onPress: () => { setSleepTimerMinutes(30); showToast('Sleep timer: 30 min'); onClose(); } },
              { id: '45', label: '45 minutes', onPress: () => { setSleepTimerMinutes(45); showToast('Sleep timer: 45 min'); onClose(); } },
              { id: '60', label: '1 hour', onPress: () => { setSleepTimerMinutes(60); showToast('Sleep timer: 1 hour'); onClose(); } },
            ].map((item) => (
              <Pressable
                key={item.id}
                testID={`sleep-preset-${item.id}`}
                onPress={item.onPress}
                style={({ pressed }) => [
                  s.row,
                  { minHeight: 46 * k, paddingHorizontal: 24 * k },
                  pressed && s.rowPressed,
                ]}
              >
                <Text style={[s.label, { fontSize: 15.5 * k }]}>{item.label}</Text>
              </Pressable>
            ))}

            <Pressable
              testID="sleep-preset-custom"
              onPress={() => setShowCustomSleep((v) => !v)}
              style={({ pressed }) => [
                s.row,
                { minHeight: 46 * k, paddingHorizontal: 24 * k },
                pressed && s.rowPressed,
              ]}
            >
              <Text style={[s.label, { fontSize: 15.5 * k }]}>Custom</Text>
            </Pressable>

            {showCustomSleep && (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 * k, paddingHorizontal: 22 * k, paddingBottom: 10 * k }}>
                <TextInput
                  testID="sleep-custom-input"
                  value={customSleepMinutes}
                  onChangeText={(t) => setCustomSleepMinutes(t.replace(/[^0-9]/g, ''))}
                  placeholder="Minutes (1–360)"
                  placeholderTextColor="rgba(255,255,255,0.45)"
                  keyboardType="number-pad"
                  maxLength={3}
                  style={{
                    flex: 1,
                    height: 36 * k,
                    borderRadius: 10 * k,
                    backgroundColor: 'rgba(255,255,255,0.12)',
                    paddingHorizontal: 12 * k,
                    color: '#FFFFFF',
                    fontFamily: FONT_MED,
                    fontSize: 13.5 * k,
                  }}
                />
                <Pressable
                  testID="sleep-custom-set"
                  onPress={() => {
                    const mins = parseInt(customSleepMinutes, 10);
                    if (!Number.isFinite(mins) || mins < 1 || mins > 360) {
                      showToast('Enter 1–360 minutes');
                      return;
                    }
                    setSleepTimerMinutes(mins);
                    showToast(`Sleep timer: ${mins} min`);
                    onClose();
                  }}
                  style={({ pressed }) => [s.sleepPill, { paddingHorizontal: 14 * k }, pressed && { opacity: 0.75 }]}
                >
                  <Text style={[s.sleepPillText, { fontSize: 13 * k }]}>Set</Text>
                </Pressable>
              </View>
            )}

            {renderDivider('div-sleep-fade')}

            <Pressable
              testID="sleep-fade-toggle"
              onPress={() => setFadeOutBeforePausing(!fadeOutBeforePausing)}
              style={({ pressed }) => [
                s.row,
                { minHeight: 46 * k, paddingHorizontal: 20 * k, gap: 12 * k },
                pressed && s.rowPressed,
              ]}
            >
              <Text style={{ width: 18 * k, color: '#FFFFFF', fontSize: 16 * k, fontFamily: FONT_SEMI, textAlign: 'center' }}>
                {fadeOutBeforePausing ? '✓' : ''}
              </Text>
              <Text style={[s.label, { fontSize: 15 * k }]}>Fade out before pausing</Text>
            </Pressable>

            {sleepStatus.active && (
              <>
                {renderDivider('div-sleep-cancel')}
                <Pressable
                  testID="sleep-cancel"
                  onPress={() => {
                    cancelSleepTimer();
                    showToast('Sleep timer cancelled');
                    setActiveSubView('main');
                  }}
                  style={({ pressed }) => [
                    s.row,
                    { minHeight: 44 * k, paddingHorizontal: 24 * k },
                    pressed && s.rowPressed,
                  ]}
                >
                  <Text style={[s.label, { fontSize: 14.5 * k, color: '#FF6961' }]}>Cancel sleep timer</Text>
                </Pressable>
              </>
            )}
          </ScrollView>
        ) : activeSubView === 'offset' ? (
          <View
            testID="options-offset-picker"
            style={{ paddingHorizontal: 18 * k, paddingVertical: 14 * k, gap: 12 * k }}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 * k }}>
              <Pressable
                testID="offset-minus"
                onPress={() => {
                  stepOffset(song.id, -100);
                  showToast(`Offset ${formatOffsetMs(offsetMs - 100)}`);
                }}
                style={({ pressed }) => [s.sleepPill, { flex: 1, alignItems: 'center' }, pressed && { opacity: 0.75 }]}
              >
                <Text style={[s.sleepPillText, { fontSize: 13 * k }]}>-100 ms</Text>
              </Pressable>
              <Text testID="offset-value" style={[s.infoLine, { fontSize: 14 * k, minWidth: 68 * k, textAlign: 'center', fontFamily: FONT_SEMI }]}>
                {formatOffsetMs(offsetMs)}
              </Text>
              <Pressable
                testID="offset-plus"
                onPress={() => {
                  stepOffset(song.id, 100);
                  showToast(`Offset ${formatOffsetMs(offsetMs + 100)}`);
                }}
                style={({ pressed }) => [s.sleepPill, { flex: 1, alignItems: 'center' }, pressed && { opacity: 0.75 }]}
              >
                <Text style={[s.sleepPillText, { fontSize: 13 * k }]}>+100 ms</Text>
              </Pressable>
            </View>
            <Pressable
              testID="offset-reset"
              onPress={() => {
                resetOffset(song.id);
                showToast('Lyrics offset reset');
              }}
              style={({ pressed }) => [s.sleepPill, { alignItems: 'center', paddingVertical: 9 * k }, pressed && { opacity: 0.7 }]}
            >
              <Text style={[s.sleepPillText, { fontSize: 13 * k }]}>Reset to 0 ms</Text>
            </Pressable>
          </View>
        ) : activeSubView === 'playlists' ? (
          <ScrollView
            testID="options-playlist-picker"
            style={{ flexShrink: 1 }}
            contentContainerStyle={{ paddingHorizontal: 14 * k, paddingVertical: 10 * k, gap: 6 * k }}
            showsVerticalScrollIndicator={false}
          >
            {playlists.length === 0 && sharedBlends.length === 0 ? (
              <Text style={[s.infoLine, { fontSize: 13 * k, paddingHorizontal: 8 * k, paddingVertical: 12 * k }]}>
                No playlists yet. Create one in Library first.
              </Text>
            ) : (
              <>
                {sharedBlends.map((bl) => {
                  const alreadyIn = bl.songs.some((x) => x.id === song.id);
                  return (
                    <Pressable
                      key={`blend-${bl.code}`}
                      testID={`options-add-blend-${bl.code}`}
                      onPress={() => {
                        if (!alreadyIn) {
                          void addSongToSharedBlend(bl.code, song).then(
                            () => showToast(`Added to Shared Blend "${bl.name}"`),
                            () => showToast('Could not sync to Shared Blend'),
                          );
                        } else {
                          showToast(`Already in ${bl.name}`);
                        }
                        onClose();
                      }}
                      style={({ pressed }) => [
                        {
                          flexDirection: 'row',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          paddingHorizontal: 12 * k,
                          paddingVertical: 10 * k,
                          borderRadius: 12 * k,
                          backgroundColor: 'rgba(255,196,106,0.14)',
                          borderWidth: 1,
                          borderColor: 'rgba(255,196,106,0.28)',
                        },
                        pressed && { opacity: 0.75 },
                      ]}
                    >
                      <Text numberOfLines={1} style={[s.infoLine, { fontSize: 13.5 * k, flex: 1, color: '#FFE08A' }]}>
                        ✦ {bl.name} (Shared)
                      </Text>
                      <Text style={{ fontSize: 11.5 * k, color: '#FFE08A', fontFamily: FONT_MED }}>
                        {alreadyIn ? 'Added' : `+ ${bl.songs.length}`}
                      </Text>
                    </Pressable>
                  );
                })}
                {playlists.map((pl) => {
                  const alreadyIn = pl.songs.some((x) => x.id === song.id);
                  return (
                    <Pressable
                      key={pl.id}
                      testID={`options-add-to-${pl.id}`}
                      onPress={() => {
                        addToPlaylist(pl.id, song);
                        showToast(alreadyIn ? `Already in ${pl.name}` : `Added to ${pl.name}`);
                        onClose();
                      }}
                      style={({ pressed }) => [
                        {
                          flexDirection: 'row',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          paddingHorizontal: 12 * k,
                          paddingVertical: 10 * k,
                          borderRadius: 12 * k,
                          backgroundColor: 'rgba(255,255,255,0.08)',
                        },
                        pressed && { opacity: 0.75 },
                      ]}
                    >
                      <Text numberOfLines={1} style={[s.infoLine, { fontSize: 13.5 * k, flex: 1 }]}>
                        {pl.name}
                      </Text>
                      <Text style={{ fontSize: 11.5 * k, color: 'rgba(255,255,255,0.6)', fontFamily: FONT_MED }}>
                        {alreadyIn ? 'Added' : `+ ${pl.songs.length}`}
                      </Text>
                    </Pressable>
                  );
                })}
              </>
            )}
          </ScrollView>
        ) : (
        <ScrollView
          style={{ flexShrink: 1 }}
          contentContainerStyle={{ paddingBottom: 10 * k, paddingTop: 2 * k }}
          showsVerticalScrollIndicator={false}
          bounces
        >
          {groupPlayback.map(renderRow)}
          {renderDivider('div-meta')}
          {groupMeta.map(renderRow)}
          {showInfo && (
            <View
              testID="options-song-info-box"
              style={[s.infoBox, { marginHorizontal: 18 * k, marginVertical: 4 * k, padding: 12 * k, borderRadius: 14 * k }]}
            >
              <Text style={[s.infoLine, { fontSize: 12 * k }]}>Title: {song.title}</Text>
              <Text style={[s.infoLine, { fontSize: 12 * k }]}>Artist: {song.artist || 'Unknown'}</Text>
              <Text style={[s.infoLine, { fontSize: 12 * k }]}>Album: {song.album || 'Single'}</Text>
              <Text style={[s.infoLine, { fontSize: 12 * k }]}>Duration: {fmtTime(song.duration)}</Text>
              <Text style={[s.infoLine, { fontSize: 12 * k }]}>ID: {song.id}</Text>
              <Text style={[s.infoLine, { fontSize: 12 * k }]}>Source: {streamHost(song.streamUrl)}</Text>
            </View>
          )}
          {renderDivider('div-tools')}
          {groupTools.map(renderRow)}
        </ScrollView>
        )}
      </Animated.View>
    </View>
  );

  return (
    <>
      {width ? content : <Modal visible transparent animationType="none" onRequestClose={onClose}>{content}</Modal>}
      <ShareCardModal
        song={shareCardSong}
        visible={Boolean(shareCardSong)}
        onClose={() => setShareCardSong(null)}
      />
      <TrackCreditsSheet
        song={creditsSong}
        visible={Boolean(creditsSong)}
        onClose={() => setCreditsSong(null)}
      />
      <StatsForNerdsModal
        song={nerdsSong}
        visible={Boolean(nerdsSong)}
        onClose={() => setNerdsSong(null)}
      />
      <VideoPlayerModal
        song={videoSong}
        visible={Boolean(videoSong)}
        onClose={() => setVideoSong(null)}
      />
    </>
  );
}

const s = StyleSheet.create({
  panel: {
    position: 'absolute',
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.14)',
  },
  handle: {
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.45)',
  },
  quickPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.08)',
  },
  quickText: {
    fontFamily: FONT_MED,
    color: '#FFFFFF',
  },
  shareHead: {
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  shareText: {
    fontFamily: FONT_SEMI,
    color: 'rgba(255,255,255,0.85)',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  rowPressed: {
    backgroundColor: 'rgba(255,255,255,0.08)',
  },
  label: {
    fontFamily: FONT_MED,
    color: '#FFFFFF',
  },
  sub: {
    fontFamily: FONT_MED,
    color: '#8E8E93',
    marginTop: 1,
  },
  infoBox: {
    backgroundColor: 'rgba(255,255,255,0.07)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
    gap: 3,
  },
  infoLine: {
    fontFamily: FONT_MED,
    color: 'rgba(255,255,255,0.86)',
  },
  sleepPill: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.10)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.16)',
  },
  sleepPillText: {
    fontFamily: FONT_SEMI,
    color: '#FFFFFF',
  },
  sleepCancelPill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: 'rgba(255,105,97,0.18)',
    borderWidth: 1,
    borderColor: 'rgba(255,105,97,0.4)',
  },
  sleepCancelText: {
    fontFamily: FONT_SEMI,
    color: '#FF6961',
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: 'rgba(255,255,255,0.14)',
  },
});
