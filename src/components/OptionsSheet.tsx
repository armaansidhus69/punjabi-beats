import { useEffect, useRef } from 'react';
import { Animated, Easing, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { BlurView } from 'expo-blur';
import Svg, { Circle, Path } from 'react-native-svg';
import { usePlayer } from '../store/player';
import { useLibrary } from '../store/library';
import { searchSongsWithFallback } from '../api/engineFallback';
import { fmtTime } from '../theme/tokens';
import { FONT_MED, FONT_SEMI } from '../theme/fonts';
import { getEntranceConfig } from '../theme/motionConfig';
import { useReducedMotion } from '../theme/useReducedMotion';

type IconName = 'next' | 'queue' | 'radio' | 'heart' | 'playlist' | 'info';

/** Outline icons, 24-unit viewBox, drawn at the row icon size. */
function RowIcon({ name, size, color }: { name: IconName; size: number; color: string }) {
  const common = { fill: 'none', stroke: color, strokeWidth: 1.8, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      {name === 'next' && (<><Path {...common} d="M5 5l10 7-10 7z" /><Path {...common} d="M19 5v14" /></>)}
      {name === 'queue' && <Path {...common} d="M4 6h12M4 12h12M4 18h8M18 15v6M15 18h6" />}
      {name === 'radio' && (
        <>
          <Circle {...common} cx="12" cy="12" r="2" />
          <Path {...common} d="M8.5 8.5a5 5 0 0 0 0 7M15.5 8.5a5 5 0 0 1 0 7M5.6 5.6a9 9 0 0 0 0 12.8M18.4 5.6a9 9 0 0 1 0 12.8" />
        </>
      )}
      {name === 'heart' && <Path {...common} d="M12 20s-7-4.5-7-10a4 4 0 0 1 7-2.5A4 4 0 0 1 19 10c0 5.5-7 10-7 10z" />}
      {name === 'playlist' && (<><Path {...common} d="M9 18V6l10-2v12" /><Circle {...common} cx="6.5" cy="18" r="2.5" /><Circle {...common} cx="16.5" cy="16" r="2.5" /></>)}
      {name === 'info' && (<><Circle {...common} cx="12" cy="12" r="9" /><Path {...common} d="M12 11v5M12 8v.01" /></>)}
    </Svg>
  );
}

/**
 * Song options panel — floating glass panel anchored inside the player frame
 * (right 33, top 49, bottom 31 on a 393px screen). No overlay; tap outside closes.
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
  /** Panel fill colour (cover-derived). Falls back to the default brown. */
  tint?: string | null;
}) {
  const win = useWindowDimensions();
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

  useEffect(() => {
    if (!song) return;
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
  }, [song?.id, reducedMotion, fade, scaleAnim]);

  if (!song) return null;

  const frameW = width ?? win.width;
  const frameH = height ?? win.height;
  const k = frameW / 393;
  const act = (fn: () => void) => () => { fn(); onClose(); };

  const startRadio = async () => {
    const related = await searchSongsWithFallback(song.artist || song.title, 15);
    const queue = related.length ? related : [song];
    playSong(song, queue, 'Radio');
    onClose();
  };

  const inQueue = usePlayer.getState().queue.some((q) => q.id === song.id);

  type Row = { icon: IconName; label: string; sub?: string; action: () => void };
  const group1: Row[] = [
    { icon: 'next', label: 'Play next', action: act(() => insertNext(song)) },
    { icon: 'queue', label: 'Add to queue', action: act(() => appendQueue(song)) },
    { icon: 'radio', label: 'Start radio', action: startRadio },
  ];
  const group2: Row[] = [
    { icon: 'heart', label: liked ? 'Liked' : 'Like', action: act(() => toggleLike(song)) },
    ...playlists.map((p): Row => ({
      icon: 'playlist',
      label: `Add to ${p.name}`,
      action: act(() => addToPlaylist(p.id, song)),
    })),
    {
      icon: 'info',
      label: 'Song info',
      action: () => {},
      sub: `${song.artist} · ${fmtTime(song.duration)} · ${inQueue ? 'in queue' : 'not in queue'}`,
    },
  ];

  const renderRow = (r: Row, i: number) => (
    <Pressable key={`${r.label}-${i}`} onPress={r.action} style={[s.row, { height: 48 * k, paddingHorizontal: 26 * k, gap: 19 * k }]}>
      <RowIcon name={r.icon} size={22 * k} color="#FFF4EA" />
      <View style={{ flex: 1, justifyContent: 'center' }}>
        <Text numberOfLines={1} style={[s.label, { fontSize: 17 * k }]}>{r.label}</Text>
        {r.sub ? <Text numberOfLines={1} style={[s.sub, { fontSize: 11 * k }]}>{r.sub}</Text> : null}
      </View>
    </Pressable>
  );

  const top = 86 * k;
  const bottom = 31 * k;

  const content = (
    <View style={[StyleSheet.absoluteFill, { zIndex: 50, elevation: 20 }]} pointerEvents="box-none">
      {/* tap outside closes — transparent, no dark overlay */}
      <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
      <Animated.View
        style={[
          s.panel,
          {
            right: 33 * k,
            top,
            width: 278 * k,
            maxHeight: frameH - top - bottom,
            borderRadius: 36 * k,
            opacity: fade,
            transform: [{ scale: scaleAnim }],
          },
        ]}
      >
        <BlurView intensity={50} tint="dark" style={StyleSheet.absoluteFill} />
        <View style={[StyleSheet.absoluteFill, { backgroundColor: tint ? panelFill(tint) : withAlpha('rgb(60,30,20)', PANEL_ALPHA) }]} />
        <ScrollView style={{ flexShrink: 1 }} contentContainerStyle={{ paddingVertical: 8 * k }} showsVerticalScrollIndicator={false}>
          {group1.map(renderRow)}
          <View style={[s.divider, { marginHorizontal: 26 * k }]} />
          {group2.map((r, i) => renderRow(r, i + group1.length))}
        </ScrollView>
      </Animated.View>
    </View>
  );

  // Inside the player frame the panel is part of the frame; elsewhere it floats over the window.
  return width ? content : <Modal visible transparent onRequestClose={onClose}>{content}</Modal>;
}

/** rgb(r,g,b) → rgba(r,g,b,a). */
function withAlpha(rgb: string, a: number) {
  return rgb.replace('rgb(', 'rgba(').replace(')', `,${a})`);
}

const PANEL_ALPHA = 0.7;
const MAX_ALPHA = 0.75;
const TEXT_RGB = [255, 244, 234];
const MIN_CONTRAST = 4.5;

function relLum([r, g, b]: number[]) {
  const f = (v: number) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}

/**
 * Panel fill as rgba. Opacity starts at PANEL_ALPHA and goes up to MAX_ALPHA only if
 * needed. Past that, the tint is darkened at MAX_ALPHA. Contrast is checked against a
 * white backdrop (worst case: bright artwork behind the blur).
 */
function panelFill(rgb: string): string {
  const c = rgb.match(/\d+/g)?.map(Number);
  if (!c || c.length !== 3) return withAlpha('rgb(60,30,20)', PANEL_ALPHA);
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
    borderColor: 'rgba(255,255,255,0.1)',
  },
  row: { flexDirection: 'row', alignItems: 'center' },
  label: { fontFamily: FONT_MED, color: '#FFF4EA' },
  sub: { fontFamily: FONT_SEMI, color: 'rgba(255,244,234,0.55)', marginTop: 1 },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: 'rgba(255,255,255,0.12)', marginVertical: 6 },
});
