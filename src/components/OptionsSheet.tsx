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
  useWindowDimensions,
  View,
} from 'react-native';
import { BlurView } from 'expo-blur';
import * as Linking from 'expo-linking';
import { router } from 'expo-router';
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import { type Song } from '../api/saavn';
import { usePlayer } from '../store/player';
import { useLibrary } from '../store/library';
import { useDownloads } from '../store/downloads';
import { useUi } from '../store/ui';
import { formatOffsetMs, useLyricsOffsets } from '../store/lyricsCache';
import { useSleepCountdown } from './SleepTimerBadge';
import { searchSongsWithFallback } from '../api/engineFallback';
import { fmtTime } from '../theme/tokens';
import { FONT_MED, FONT_SEMI } from '../theme/fonts';
import { getEntranceConfig } from '../theme/motionConfig';
import { useReducedMotion } from '../theme/useReducedMotion';

type IconName =
  | 'share'
  | 'radio'
  | 'next'
  | 'queue'
  | 'album'
  | 'artist'
  | 'info'
  | 'sleep'
  | 'offset'
  | 'log'
  | 'playlist'
  | 'download';

/** Outline icons, 24-unit viewBox, matching the monochrome frosted-glass sheet. */
function RowIcon({ name, size, color, filled }: { name: IconName; size: number; color: string; filled?: boolean }) {
  const common = {
    fill: 'none' as const,
    stroke: color,
    strokeWidth: 1.8,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
  };
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      {name === 'share' && (
        <>
          <Path {...common} d="M4 12v7a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7" />
          <Path {...common} d="M16 6l-4-4-4 4M12 2v13" />
        </>
      )}
      {name === 'radio' && (
        <>
          <Circle {...common} cx="12" cy="12" r="2" />
          <Path {...common} d="M8.5 8.5a5 5 0 0 0 0 7M15.5 8.5a5 5 0 0 1 0 7M5.6 5.6a9 9 0 0 0 0 12.8M18.4 5.6a9 9 0 0 1 0 12.8" />
        </>
      )}
      {name === 'next' && (
        <>
          <Path {...common} d="M4 6h12M4 11h12M4 16h8" />
          <Path {...common} d="M16 15l5 3-5 3z" />
        </>
      )}
      {name === 'queue' && <Path {...common} d="M4 6h12M4 12h12M4 18h8M18 15v6M15 18h6" />}
      {name === 'album' && (
        <>
          <Rect {...common} x="5" y="6" width="14" height="14" rx="2.5" />
          <Path {...common} d="M8 3.5h8" />
        </>
      )}
      {name === 'artist' && (
        <>
          <Path {...common} d="M15.5 5.5a3 3 0 1 1 3 3L10 17l-4 1 1-4z" />
          <Path {...common} d="M13 8l3 3" />
        </>
      )}
      {name === 'info' && (
        <>
          <Circle {...common} cx="12" cy="12" r="9" />
          <Path {...common} d="M12 11v5M12 8v.01" />
        </>
      )}
      {name === 'sleep' && (
        <>
          <Path {...common} d="M19 14.5A7.5 7.5 0 0 1 9.5 5a7.5 7.5 0 1 0 9.5 9.5z" />
          <Path {...common} d="M15 4h4l-4 4h4" />
        </>
      )}
      {name === 'offset' && (
        <>
          <Path {...common} d="M4 7h16M4 12h16M4 17h16" />
          <Circle cx="9" cy="7" r="2" fill={color} />
          <Circle cx="15" cy="12" r="2" fill={color} />
          <Circle cx="10" cy="17" r="2" fill={color} />
        </>
      )}
      {name === 'log' && (
        <>
          <Rect {...common} x="7" y="7" width="10" height="11" rx="5" />
          <Path {...common} d="M9 7V5a3 3 0 0 1 6 0v2M4 11h3M17 11h3M4 15h3M17 15h3M12 7v11" />
        </>
      )}
      {name === 'playlist' && (
        <>
          <Path {...common} d="M9 18V6l10-2v12" />
          <Circle {...common} cx="6.5" cy="18" r="2.5" />
          <Circle {...common} cx="16.5" cy="16" r="2.5" />
        </>
      )}
      {name === 'download' && (
        <>
          <Circle {...common} cx="12" cy="12" r="9" />
          <Path {...common} d="M12 8v7M9 12.5l3 3 3-3" />
        </>
      )}
    </Svg>
  );
}

interface RowItem {
  id: string;
  icon: IconName;
  label: string;
  sub?: string;
  action: () => void;
}

function shareUrlForSong(song: Song): string {
  const params = new URLSearchParams({
    id: song.id,
    title: song.title,
    artist: song.artist || '',
  });
  return `https://punjabibeats.app/song?${params.toString()}`;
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
}: {
  song: Song | null;
  onClose: () => void;
  /** Player frame size. Omit on screens outside the player (uses the window in a Modal). */
  width?: number;
  height?: number;
  /** Panel fill colour (cover-derived). Falls back to translucent dark glass. */
  tint?: string | null;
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
  const isDownloaded = useDownloads((s) => (song ? Boolean(s.songs[song.id]) : false));
  const isDownloading = useDownloads((s) => (song ? Boolean(s.downloadingIds[song.id]) : false));
  const downloadSong = useDownloads((s) => s.downloadSong);
  const removeDownload = useDownloads((s) => s.removeDownload);
  const showToast = useUi((s) => s.showToast);
  const setSleepTimerMinutes = usePlayer((s) => s.setSleepTimerMinutes);
  const setSleepTimerEndOfTrack = usePlayer((s) => s.setSleepTimerEndOfTrack);
  const cancelSleepTimer = usePlayer((s) => s.cancelSleepTimer);
  const sleepStatus = useSleepCountdown();
  const offsetMs = useLyricsOffsets((s) => (song ? (s.offsets[song.id] ?? 0) : 0));
  const stepOffset = useLyricsOffsets((s) => s.stepOffset);
  const resetOffset = useLyricsOffsets((s) => s.resetOffset);
  const reducedMotion = useReducedMotion();

  const [showInfo, setShowInfo] = useState(false);
  const [showSleep, setShowSleep] = useState(false);
  const [showOffset, setShowOffset] = useState(false);
  const [showPlaylists, setShowPlaylists] = useState(false);

  const fade = useRef(new Animated.Value(0)).current;
  const scaleAnim = useRef(new Animated.Value(0.96)).current;
  const dragY = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!song) return;
    setShowInfo(false);
    setShowSleep(false);
    setShowOffset(false);
    setShowPlaylists(false);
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
  }, [song?.id, reducedMotion, fade, scaleAnim, dragY]);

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

  if (!song) return null;

  const frameW = width ?? win.width;
  const frameH = height ?? win.height;
  const k = Math.min(1.15, Math.max(0.84, frameW / 393));
  const inQueue = queue.some((q) => q.id === song.id);

  const handleShare = async () => {
    const url = shareUrlForSong(song);
    const text = `${song.title} — ${song.artist}`;
    if (Platform.OS === 'web' && typeof navigator !== 'undefined') {
      if (typeof navigator.share === 'function') {
        try {
          await navigator.share({ title: song.title, text, url: url || undefined });
          showToast('Shared');
          onClose();
          return;
        } catch (err) {
          if (err instanceof Error && err.name === 'AbortError') return;
        }
      }
      const copied = await copyText(url ? `${text}\n${url}` : text);
      showToast(copied ? 'Share link copied' : 'Share unavailable');
      onClose();
      return;
    }
    try {
      const res = await Share.share({
        title: song.title,
        message: url ? `${text}\n${url}` : text,
      });
      if (res.action !== Share.dismissedAction) {
        showToast('Shared');
      }
      onClose();
    } catch {
      showToast('Could not share');
    }
  };

  const handleStartRadio = async () => {
    onClose();
    try {
      const related = await searchSongsWithFallback(song.artist || song.title, 15);
      const radioQueue = related.length ? related : [song];
      playSong(song, radioQueue, 'Radio');
      showToast('Radio started');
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

  const groupPlayback: RowItem[] = [
    { id: 'radio', icon: 'radio', label: 'Start radio', action: handleStartRadio },
    { id: 'next', icon: 'next', label: 'Play next', action: handlePlayNext },
    { id: 'queue', icon: 'queue', label: 'Add to queue', action: handleAddToQueue },
    {
      id: 'playlist',
      icon: 'playlist',
      label: 'Add to playlist',
      sub: playlists.length ? `${playlists.length} playlist${playlists.length === 1 ? '' : 's'}` : 'Create one in Library',
      action: () => setShowPlaylists((v) => !v),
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
      label: 'Song Info',
      sub: `${fmtTime(song.duration)} · ${inQueue ? 'In queue' : 'Not in queue'}`,
      action: handleToggleInfo,
    },
  ];

  const groupTools: RowItem[] = [
    {
      id: 'sleep',
      icon: 'sleep',
      label: 'Sleep timer',
      sub: sleepStatus.active ? `Active · ${sleepStatus.label}` : 'Off',
      action: () => setShowSleep((v) => !v),
    },
    {
      id: 'offset',
      icon: 'offset',
      label: 'Lyrics offset',
      sub: formatOffsetMs(offsetMs),
      action: () => setShowOffset((v) => !v),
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
  const bottom = (!width && hasCurrent ? 174 : 31) * k;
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

        {/* Drag handle + Share header */}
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

        {renderDivider('div-top')}

        <ScrollView
          style={{ flexShrink: 1 }}
          contentContainerStyle={{ paddingBottom: 10 * k, paddingTop: 2 * k }}
          showsVerticalScrollIndicator={false}
          bounces
        >
          {groupPlayback.map(renderRow)}
          {showPlaylists && (
            <View
              testID="options-playlist-picker"
              style={[s.infoBox, { marginHorizontal: 18 * k, marginVertical: 4 * k, padding: 10 * k, borderRadius: 14 * k, gap: 6 * k }]}
            >
              {playlists.length === 0 ? (
                <Text style={[s.infoLine, { fontSize: 12 * k }]}>
                  No playlists yet. Create one in Library first.
                </Text>
              ) : (
                playlists.map((pl) => {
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
                          paddingHorizontal: 10 * k,
                          paddingVertical: 8 * k,
                          borderRadius: 10 * k,
                          backgroundColor: 'rgba(255,255,255,0.08)',
                        },
                        pressed && { opacity: 0.75 },
                      ]}
                    >
                      <Text numberOfLines={1} style={[s.infoLine, { fontSize: 13 * k, flex: 1 }]}>
                        {pl.name}
                      </Text>
                      <Text style={{ fontSize: 11 * k, color: 'rgba(255,255,255,0.6)', fontFamily: FONT_MED }}>
                        {alreadyIn ? 'Added' : `+ ${pl.songs.length}`}
                      </Text>
                    </Pressable>
                  );
                })
              )}
            </View>
          )}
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
          {showSleep && (
            <View
              testID="options-sleep-picker"
              style={[s.infoBox, { marginHorizontal: 18 * k, marginVertical: 4 * k, padding: 12 * k, borderRadius: 14 * k, gap: 8 * k }]}
            >
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                <Text style={[s.infoLine, { fontSize: 12 * k }]}>
                  {sleepStatus.active ? `Active: ${sleepStatus.label}` : 'Pause playback after'}
                </Text>
                {sleepStatus.active && (
                  <Pressable
                    testID="sleep-cancel"
                    onPress={() => {
                      cancelSleepTimer();
                      showToast('Sleep timer cancelled');
                    }}
                    style={({ pressed }) => [s.sleepCancelPill, pressed && { opacity: 0.7 }]}
                  >
                    <Text style={[s.sleepCancelText, { fontSize: 11 * k }]}>Cancel</Text>
                  </Pressable>
                )}
              </View>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 * k }}>
                {[15, 30, 45, 60].map((mins) => (
                  <Pressable
                    key={mins}
                    testID={`sleep-preset-${mins}`}
                    onPress={() => {
                      setSleepTimerMinutes(mins);
                      showToast(`Sleep timer: ${mins} min`);
                      onClose();
                    }}
                    style={({ pressed }) => [s.sleepPill, pressed && { opacity: 0.75 }]}
                  >
                    <Text style={[s.sleepPillText, { fontSize: 12 * k }]}>{mins}m</Text>
                  </Pressable>
                ))}
                <Pressable
                  testID="sleep-preset-eot"
                  onPress={() => {
                    setSleepTimerEndOfTrack();
                    showToast('Sleep timer: End of track');
                    onClose();
                  }}
                  style={({ pressed }) => [s.sleepPill, pressed && { opacity: 0.75 }]}
                >
                  <Text style={[s.sleepPillText, { fontSize: 12 * k }]}>End of track</Text>
                </Pressable>
              </View>
            </View>
          )}
          {showOffset && (
            <View
              testID="options-offset-picker"
              style={[s.infoBox, { marginHorizontal: 18 * k, marginVertical: 4 * k, padding: 12 * k, borderRadius: 14 * k, gap: 8 * k }]}
            >
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                <Text style={[s.infoLine, { fontSize: 12 * k }]}>Sync adjustment</Text>
                <Pressable
                  testID="offset-reset"
                  onPress={() => {
                    resetOffset(song.id);
                    showToast('Lyrics offset reset');
                  }}
                  style={({ pressed }) => [s.sleepPill, { paddingVertical: 4, paddingHorizontal: 10 }, pressed && { opacity: 0.7 }]}
                >
                  <Text style={[s.sleepPillText, { fontSize: 11 * k }]}>Reset</Text>
                </Pressable>
              </View>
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
                <Text testID="offset-value" style={[s.infoLine, { fontSize: 13 * k, minWidth: 64 * k, textAlign: 'center' }]}>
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
            </View>
          )}
        </ScrollView>
      </Animated.View>
    </View>
  );

  return width ? content : <Modal visible transparent animationType="none" onRequestClose={onClose}>{content}</Modal>;
}

/** rgb(r,g,b) → rgba(r,g,b,a). */
function withAlpha(rgb: string, a: number) {
  return rgb.replace('rgb(', 'rgba(').replace(')', `,${a})`);
}

const PANEL_ALPHA = 0.72;
const MAX_ALPHA = 0.78;
const TEXT_RGB = [255, 255, 255];
const MIN_CONTRAST = 4.5;

function relLum([r, g, b]: number[]) {
  const f = (v: number) => {
    v /= 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}

/**
 * Panel fill as rgba. Opacity starts at PANEL_ALPHA and goes up to MAX_ALPHA only if
 * needed. Past that, the tint is darkened at MAX_ALPHA. Contrast is checked against a
 * white backdrop (worst case: bright artwork behind the blur).
 */
function panelFill(rgb: string): string {
  const c = rgb.match(/\d+/g)?.map(Number);
  if (!c || c.length !== 3) return 'rgba(18,18,22,0.88)';
  const textL = relLum(TEXT_RGB);
  const passes = (rgbC: number[], a: number) => {
    const panelL = relLum(rgbC.map((v) => a * v + (1 - a) * 255));
    return (Math.max(textL, panelL) + 0.05) / (Math.min(textL, panelL) + 0.05) >= MIN_CONTRAST;
  };
  for (const a of [PANEL_ALPHA, MAX_ALPHA]) {
    if (passes(c, a)) return withAlpha(rgb, a);
  }
  let dark = c;
  while (!passes(dark, MAX_ALPHA) && dark.some((v) => v > 0)) dark = dark.map((v) => Math.floor(v * 0.97));
  return withAlpha(`rgb(${dark.join(',')})`, MAX_ALPHA);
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
