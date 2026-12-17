import { useEffect, useMemo, useRef } from 'react';
import { Animated, Easing, PanResponder, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Polygon, Rect } from 'react-native-svg';
import { C, F, tv } from '../theme/tokens';
import { G, UI } from '../theme/glass';
import { FONT_MED, FONT_SEMI } from '../theme/fonts';
import { useScale } from '../theme/layout';
import { getEntranceConfig } from '../theme/motionConfig';
import { useReducedMotion } from '../theme/useReducedMotion';
import { useSkin } from '../theme/useSkin';
import { usePlayer } from '../store/player';
import { useUi } from '../store/ui';
import { SpecRim } from './GlassBackdrop';
import { SleepTimerBadge } from './SleepTimerBadge';
import { useCoverTint } from './player/useCoverTint';

/** Floating mini player bar — aligned with NavDock, frosted glass capsule. */
export function MiniPlayer({ aboveDock = true }: { aboveDock?: boolean } = {}) {
  const current = usePlayer((s) => s.current);
  const playing = usePlayer((s) => s.playing);
  const position = usePlayer((s) => s.position);
  const duration = usePlayer((s) => s.duration);
  const toggle = usePlayer((s) => s.toggle);
  const next = usePlayer((s) => s.next);
  const prev = usePlayer((s) => s.prev);
  const swipeToSkip = useUi((s) => s.swipeToSkip);
  const setExpanded = usePlayer((s) => s.setExpanded);

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_evt, g) =>
          swipeToSkip && Math.abs(g.dx) > 14 && Math.abs(g.dx) > Math.abs(g.dy) * 1.3,
        onPanResponderRelease: (_evt, g) => {
          if (!swipeToSkip) return;
          if (g.dx <= -45) next();
          else if (g.dx >= 45) prev();
        },
      }),
    [swipeToSkip, next, prev],
  );
  const skin = useSkin();
  const coverTint = useCoverTint(current?.artwork);
  const k = useScale();
  const reducedMotion = useReducedMotion();
  const fade = useRef(new Animated.Value(0)).current;
  const slideY = useRef(new Animated.Value(10)).current;
  const hasCurrent = Boolean(current);

  useEffect(() => {
    if (!hasCurrent) return;
    const cfg = getEntranceConfig(reducedMotion);
    if (cfg.durationMs === 0) {
      fade.setValue(1);
      slideY.setValue(0);
      return;
    }
    fade.setValue(0);
    slideY.setValue(cfg.translateY);
    Animated.parallel([
      Animated.timing(fade, {
        toValue: 1,
        duration: cfg.durationMs,
        easing: Easing.out(Easing.quad),
        useNativeDriver: Platform.OS !== 'web',
      }),
      Animated.timing(slideY, {
        toValue: 0,
        duration: cfg.durationMs,
        easing: Easing.out(Easing.quad),
        useNativeDriver: Platform.OS !== 'web',
      }),
    ]).start();
  }, [hasCurrent, reducedMotion, fade, slideY]);

  if (!current) return null;

  const pct = duration > 0 ? Math.min(100, Math.max(0, (position / duration) * 100)) : 0;
  const topTint = coverTint
    ? (coverTint.startsWith('rgb(') ? coverTint.replace('rgb(', 'rgba(').replace(')', ',0.72)') : coverTint)
    : 'rgba(28,30,38,0.78)';

  return (
    <Animated.View
      {...panResponder.panHandlers}
      style={[s.wrap, { bottom: (aboveDock ? 25 + 67 + 10 : 25) * k, opacity: fade, transform: [{ translateY: slideY }] }]}
      pointerEvents="box-none"
      testID="mini-player"
    >
      <Pressable
        style={[
          skin.isGlass ? g.bar : s.bar,
          { width: '89.3%', maxWidth: 351 * k, height: 60 * k, borderRadius: skin.isGlass ? 18 * k : 10 },
        ]}
        onPress={() => setExpanded(true)}
        testID="mini-player-open"
      >
        {skin.isGlass && (
          <>
            {current.artwork ? (
              <Image source={{ uri: current.artwork }} style={g.coverBackdrop} contentFit="cover" transition={150} />
            ) : null}
            <BlurView intensity={44} tint="dark" style={StyleSheet.absoluteFill} />
            <LinearGradient
              colors={[topTint, 'rgba(12,13,18,0.86)']}
              style={StyleSheet.absoluteFill}
              pointerEvents="none"
            />
            <SpecRim radius={18 * k} />
          </>
        )}
        {current.artwork ? (
          <Image source={{ uri: current.artwork }} style={[s.art, { width: tv(42 * k), height: tv(42 * k), borderRadius: 8 * k }]} contentFit="cover" />
        ) : (
          <View style={[s.art, { width: tv(42 * k), height: tv(42 * k), borderRadius: 8 * k, backgroundColor: 'rgba(255,255,255,0.06)' }]} />
        )}
        <View style={s.meta}>
          <Text numberOfLines={1} style={[skin.isGlass ? [g.title, { fontSize: 13.5 * k }] : s.title]}>
            {current.title}
          </Text>
          <Text numberOfLines={1} style={[skin.isGlass ? [g.sub, { fontSize: 11.5 * k }] : s.sub]}>
            {current.artist}
          </Text>
        </View>
        <SleepTimerBadge scale={k} />
        <Pressable
          hitSlop={10}
          onPress={(event) => { event.stopPropagation(); toggle(); }}
          style={({ pressed }) => [s.btn, { width: 34 * k, height: 34 * k }, pressed && { opacity: 0.7 }]}
          testID="mini-player-toggle"
        >
          {playing ? (
            <Svg width={16 * k} height={16 * k} viewBox="0 0 24 24">
              <Rect x="5" y="4" width="5" height="16" rx="2" fill="#FFFFFF" />
              <Rect x="14" y="4" width="5" height="16" rx="2" fill="#FFFFFF" />
            </Svg>
          ) : (
            <Svg width={16 * k} height={16 * k} viewBox="0 0 24 24">
              <Polygon points="6,4 20,12 6,20" fill="#FFFFFF" stroke="#FFFFFF" strokeWidth={2} strokeLinejoin="round" />
            </Svg>
          )}
        </Pressable>
        <Pressable
          hitSlop={10}
          onPress={(event) => { event.stopPropagation(); next(); }}
          style={({ pressed }) => [s.btn, { width: 34 * k, height: 34 * k }, pressed && { opacity: 0.7 }]}
          testID="mini-player-next"
        >
          <Svg width={18 * k} height={18 * k} viewBox="0 0 24 24">
            <Polygon points="3,6 12,12 3,18" fill="#FFFFFF" stroke="#FFFFFF" strokeWidth={1.5} strokeLinejoin="round" />
            <Polygon points="12,6 21,12 12,18" fill="#FFFFFF" stroke="#FFFFFF" strokeWidth={1.5} strokeLinejoin="round" />
          </Svg>
        </Pressable>
        <View style={s.progressTrack} testID="mini-player-progress">
          <View
            testID="mini-player-progress-fill"
            style={[s.progressFill, { width: `${pct}%`, backgroundColor: skin.isGlass ? '#FFFFFF' : C.green }]}
          />
        </View>
      </Pressable>
    </Animated.View>
  );
}

const s = StyleSheet.create({
  wrap: { position: 'absolute', left: 0, right: 0, alignItems: 'center' },
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#03140A',
    borderWidth: 1.2,
    borderColor: C.green,
    paddingHorizontal: 10,
    paddingVertical: 7,
    shadowColor: C.green,
    shadowOpacity: 0.35,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 0 },
    elevation: 8,
    overflow: 'hidden',
  },
  art: { borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(255,255,255,0.18)' },
  meta: { flex: 1, minWidth: 0, flexShrink: 1, gap: 2 },
  title: { fontFamily: F.mono, fontSize: tv(12), fontWeight: '700', color: C.green },
  sub: { fontFamily: F.mono, fontSize: tv(10), color: C.amber },
  btn: { alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  progressTrack: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 2.5, backgroundColor: 'rgba(255,255,255,0.12)' },
  progressFill: { height: 2.5 },
});

const g = StyleSheet.create({
  coverBackdrop: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, opacity: 0.42 },
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: G.panelStrong,
    borderWidth: 1,
    borderColor: UI.border,
    paddingHorizontal: 10,
    paddingVertical: 7,
    shadowColor: '#000',
    shadowOpacity: 0.55,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: 8 },
    elevation: 10,
    overflow: 'hidden',
  },
  title: { fontFamily: FONT_SEMI, color: '#FFFFFF' },
  sub: { fontFamily: FONT_MED, color: 'rgba(255,255,255,0.68)' },
});
