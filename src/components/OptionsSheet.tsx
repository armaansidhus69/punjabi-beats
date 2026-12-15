import { useEffect, useMemo, useRef } from 'react';
import {
  Animated,
  Easing,
  Modal,
  PanResponder,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { BlurView } from 'expo-blur';
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import { usePlayer } from '../store/player';
import { useLibrary } from '../store/library';
import { searchSongsWithFallback } from '../api/engineFallback';
import { fmtTime } from '../theme/tokens';
import { FONT_MED, FONT_SEMI } from '../theme/fonts';
import { getEntranceConfig } from '../theme/motionConfig';
import { useReducedMotion } from '../theme/useReducedMotion';

type IconName =
  | 'share'
  | 'quality'
  | 'video'
  | 'radio'
  | 'next'
  | 'queue'
  | 'download'
  | 'trash'
  | 'album'
  | 'artist'
  | 'info'
  | 'sleep'
  | 'offset'
  | 'log'
  | 'heart'
  | 'playlist';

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
      {name === 'quality' && (
        <>
          <Path {...common} d="M12 3l1.8 4.2L18 9l-4.2 1.8L12 15l-1.8-4.2L6 9l4.2-1.8L12 3z" />
          <Path {...common} d="M19 15l.9 2.1L22 18l-2.1.9L19 21l-.9-2.1L16 18l2.1-.9L19 15z" />
        </>
      )}
      {name === 'video' && (
        <>
          <Rect {...common} x="3" y="6" width="13" height="12" rx="2" />
          <Path {...common} d="M16 10l5-3v10l-5-3z" />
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
      {name === 'download' && (
        <>
          <Circle {...common} cx="12" cy="12" r="9" />
          <Path {...common} d="M12 8v8M8.5 12.5L12 16l3.5-3.5" />
        </>
      )}
      {name === 'trash' && (
        <>
          <Path {...common} d="M4 7h16M10 11v6M14 11v6" />
          <Path {...common} d="M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3" />
        </>
      )}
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
      {name === 'heart' && (
        <Path
          {...common}
          fill={filled ? color : 'none'}
          d="M12 20s-7-4.5-7-10a4 4 0 0 1 7-2.5A4 4 0 0 1 19 10c0 5.5-7 10-7 10z"
        />
      )}
      {name === 'playlist' && (
        <>
          <Path {...common} d="M9 18V6l10-2v12" />
          <Circle {...common} cx="6.5" cy="18" r="2.5" />
          <Circle {...common} cx="16.5" cy="16" r="2.5" />
        </>
      )}
    </Svg>
  );
}

interface RowItem {
  icon: IconName;
  label: string;
  sub?: string;
  action: () => void;
}

/**
 * Song options sheet — frosted-glass floating card with drag handle, grouped rows,
 * hairline dividers, drag-to-dismiss, outside tap dismiss, and mini-player clearance.
 */
export function OptionsSheet({
  song,
  onClose,
  width,
  height,
  tint,
}: {
  song: import('../api/saavn').Song | null;
  onClose: () => void;
  /** Player frame size. Omit on screens outside the player (uses the window in a Modal). */
  width?: number;
  height?: number;
  /** Panel fill colour (cover-derived). Falls back to translucent dark glass. */
  tint?: string | null;
}) {
  const win = useWindowDimensions();
  const hasCurrent = usePlayer((s) => Boolean(s.current));
  const insertNext = usePlayer((s) => s.insertNext);
  const appendQueue = usePlayer((s) => s.appendQueue);
  const playSong = usePlayer((s) => s.playSong);
  const toggleLike = usePlayer((s) => s.toggleLike);
  const liked = usePlayer((s) => (song ? s.isLiked(song.id) : false));
  const playlists = useLibrary((s) => s.playlists);
  const addToPlaylist = useLibrary((s) => s.addToPlaylist);
  const reducedMotion = useReducedMotion();

  const fade = useRef(new Animated.Value(0)).current;
  const scaleAnim = useRef(new Animated.Value(0.96)).current;
  const dragY = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!song) return;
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
  const act = (fn: () => void) => () => {
    fn();
    onClose();
  };

  const startRadio = async () => {
    const related = await searchSongsWithFallback(song.artist || song.title, 15);
    const queue = related.length ? related : [song];
    playSong(song, queue, 'Radio');
    onClose();
  };

  const inQueue = usePlayer.getState().queue.some((q) => q.id === song.id);

  // Groups matching the reference sheet:
  // 1. Share header + quick buttons above/with it
  // 2. Upgrade quality automatic (+ Convert to video)
  // 3. Start radio, Play next, Add to queue, Download, Remove from cache
  // 4. Open album, Open artist, Song Info
  // 5. Sleep timer, Lyrics offset, Copy log
  const groupQuality: RowItem[] = [
    { icon: 'quality', label: 'Upgrade quality', sub: 'Automatic', action: () => {} },
    { icon: 'video', label: 'Convert to video', action: () => {} },
  ];

  const groupPlayback: RowItem[] = [
    { icon: 'radio', label: 'Start radio', action: startRadio },
    { icon: 'next', label: 'Play next', action: act(() => insertNext(song)) },
    { icon: 'queue', label: 'Add to queue', action: act(() => appendQueue(song)) },
    { icon: 'download', label: 'Download', action: () => {} },
    { icon: 'trash', label: 'Remove from cache', action: () => {} },
  ];

  const groupMeta: RowItem[] = [
    {
      icon: 'album',
      label: 'Open album',
      sub: song.album || 'Single',
      action: () => {},
    },
    {
      icon: 'artist',
      label: 'Open artist',
      sub: song.artist || 'Unknown artist',
      action: () => {},
    },
    {
      icon: 'info',
      label: 'Song Info',
      sub: `${fmtTime(song.duration)} · ${inQueue ? 'In queue' : 'Not in queue'}`,
      action: () => {},
    },
  ];

  const groupTools: RowItem[] = [
    { icon: 'sleep', label: 'Sleep timer', action: () => {} },
    { icon: 'offset', label: 'Lyrics offset', action: () => {} },
    { icon: 'log', label: 'Copy log', action: () => {} },
  ];

  const renderRow = (r: RowItem, key: string) => (
    <Pressable
      key={key}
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
      <RowIcon name={r.icon} size={20 * k} color="#FFF4EA" />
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
            { backgroundColor: tint ? panelFill(tint) : withAlpha('rgb(42,30,24)', PANEL_ALPHA) },
          ]}
        />

        {/* Drag handle + Group 1: quick buttons & Share header */}
        <View style={{ paddingTop: 10 * k, paddingBottom: 6 * k, paddingHorizontal: 18 * k, alignItems: 'center' }}>
          <View style={[s.handle, { width: 34 * k, height: 4 * k, marginBottom: 8 * k }]} />
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', width: '100%' }}>
            <Pressable
              onPress={act(() => toggleLike(song))}
              style={({ pressed }) => [s.quickPill, pressed && { opacity: 0.7 }]}
              hitSlop={6}
            >
              <RowIcon name="heart" size={14 * k} color={liked ? '#FF6B81' : '#FFF4EA'} filled={liked} />
              <Text style={[s.quickText, { fontSize: 12 * k }]}>{liked ? 'Liked' : 'Like'}</Text>
            </Pressable>

            <Pressable onPress={() => {}} style={({ pressed }) => [s.shareHead, pressed && { opacity: 0.7 }]} hitSlop={6}>
              <Text style={[s.shareText, { fontSize: 13 * k }]}>Share</Text>
            </Pressable>

            {playlists.length > 0 ? (
              <Pressable
                onPress={act(() => addToPlaylist(playlists[0].id, song))}
                style={({ pressed }) => [s.quickPill, pressed && { opacity: 0.7 }]}
                hitSlop={6}
              >
                <RowIcon name="playlist" size={14 * k} color="#FFF4EA" />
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
          {groupQuality.map((r, i) => renderRow(r, `q-${i}`))}
          {renderDivider('div-1')}
          {groupPlayback.map((r, i) => renderRow(r, `p-${i}`))}
          {renderDivider('div-2')}
          {groupMeta.map((r, i) => renderRow(r, `m-${i}`))}
          {renderDivider('div-3')}
          {groupTools.map((r, i) => renderRow(r, `t-${i}`))}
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
const TEXT_RGB = [255, 244, 234];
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
  if (!c || c.length !== 3) return withAlpha('rgb(42,30,24)', PANEL_ALPHA);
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
    color: '#FFF4EA',
  },
  shareHead: {
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  shareText: {
    fontFamily: FONT_SEMI,
    color: 'rgba(255,244,234,0.85)',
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
    color: '#FFF4EA',
  },
  sub: {
    fontFamily: FONT_MED,
    color: 'rgba(255,244,234,0.58)',
    marginTop: 1,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: 'rgba(255,255,255,0.14)',
  },
});
