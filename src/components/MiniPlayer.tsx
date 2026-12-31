import { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, PanResponder, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Path, Polygon, Rect } from 'react-native-svg';
import { tv } from '../theme/tokens';
import { CHROME } from '../theme/chrome';
import { FONT_MED, FONT_SEMI } from '../theme/fonts';
import { useScale } from '../theme/layout';
import { getEntranceConfig } from '../theme/motionConfig';
import { useReducedMotion } from '../theme/useReducedMotion';
import { usePlayer } from '../store/player';
import { useUi } from '../store/ui';
import type { Song } from '../api/saavn';
import { AnimatedHeart } from './AnimatedHeart';
import { OptionsSheet } from './OptionsSheet';
import { SleepTimerBadge } from './SleepTimerBadge';

/**
 * Floating mini player pill stacked ~10px above the NavDock: translucent dark
 * glass (#1A1A1A at ~88%), artwork on the left, title/artist in the center,
 * and play/pause + skip-next controls on the right.
 */
export function MiniPlayer({ aboveDock = true }: { aboveDock?: boolean } = {}) {
  const current = usePlayer((s) => s.current);
  const playing = usePlayer((s) => s.playing);
  const position = usePlayer((s) => s.position);
  const duration = usePlayer((s) => s.duration);
  const toggle = usePlayer((s) => s.toggle);
  const next = usePlayer((s) => s.next);
  const prev = usePlayer((s) => s.prev);
  const toggleLike = usePlayer((s) => s.toggleLike);
  const isLiked = usePlayer((s) => (s.current ? s.isLiked(s.current.id) : false));
  const swipeToSkip = useUi((s) => s.swipeToSkip);
  const setExpanded = usePlayer((s) => s.setExpanded);
  const [playlistSong, setPlaylistSong] = useState<Song | null>(null);
  const lastHeartTapRef = useRef(0);
  const singleTapTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (singleTapTimerRef.current) clearTimeout(singleTapTimerRef.current);
    };
  }, []);

  const handleHeartPress = (event: { stopPropagation: () => void }) => {
    event.stopPropagation();
    if (!current) return;
    const now = Date.now();
    if (now - lastHeartTapRef.current < 320) {
      if (singleTapTimerRef.current) {
        clearTimeout(singleTapTimerRef.current);
        singleTapTimerRef.current = null;
      }
      lastHeartTapRef.current = 0;
      setPlaylistSong(current);
      return;
    }
    lastHeartTapRef.current = now;
    singleTapTimerRef.current = setTimeout(() => {
      singleTapTimerRef.current = null;
      toggleLike(current);
    }, 240);
  };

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
  const k = useScale();
  const reducedMotion = useReducedMotion();
  const [fade] = useState(() => new Animated.Value(0));
  const [slideY] = useState(() => new Animated.Value(10));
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
  const bottom =
    (aboveDock ? CHROME.navBottom + CHROME.navHeight + CHROME.miniGap : CHROME.navBottom) * k;
  const artSize = tv(42 * k);

  return (
    <Animated.View
      {...panResponder.panHandlers}
      style={[
        s.wrap,
        {
          bottom,
          left: CHROME.side * k,
          right: CHROME.side * k,
          opacity: fade,
          transform: [{ translateY: slideY }],
        },
      ]}
      pointerEvents="box-none"
      testID="mini-player"
    >
      <Pressable
        style={[
          s.bar,
          {
            maxWidth: 560 * k,
            height: CHROME.miniHeight * k,
            borderRadius: CHROME.miniRadius * k,
            paddingLeft: 10 * k,
            paddingRight: 6 * k,
            gap: 10 * k,
          },
        ]}
        onPress={() => setExpanded(true)}
        testID="mini-player-open"
      >
        <BlurView intensity={55} tint="dark" style={StyleSheet.absoluteFill} pointerEvents="none" />
        <View style={[StyleSheet.absoluteFill, s.barTint]} pointerEvents="none" />
        <LinearGradient
          colors={['rgba(255,255,255,0.07)', 'rgba(255,255,255,0)']}
          style={StyleSheet.absoluteFill}
          pointerEvents="none"
        />

        {current.artwork ? (
          <Image
            key={current.id}
            recyclingKey={current.id}
            source={{ uri: current.artwork }}
            style={[s.art, { width: artSize, height: artSize, borderRadius: 10 * k }]}
            contentFit="cover"
            transition={0}
          />
        ) : (
          <View style={[s.art, s.artFallback, { width: artSize, height: artSize, borderRadius: 10 * k }]}>
            <Svg width={20 * k} height={20 * k} viewBox="0 0 24 24">
              <Path
                d="M9 18V5l12-2v13M9 18a2.5 2.5 0 11-5 0 2.5 2.5 0 015 0zM21 16a2.5 2.5 0 11-5 0 2.5 2.5 0 015 0z"
                stroke="#8E8E93"
                strokeWidth={1.8}
                fill="none"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </Svg>
          </View>
        )}

        <View style={[s.meta, { gap: 2 * k }]}>
          <Text numberOfLines={1} style={[s.title, { fontSize: 14.5 * k }]}>
            {current.title}
          </Text>
          <Text numberOfLines={1} style={[s.sub, { fontSize: 12.5 * k }]}>
            {current.artist}
          </Text>
        </View>

        <SleepTimerBadge scale={k} />

        <Pressable
          hitSlop={8}
          accessibilityLabel={isLiked ? 'Unlike (double tap to add to playlist)' : 'Like (double tap to add to playlist)'}
          onPress={handleHeartPress}
          style={({ pressed }) => [
            s.btn,
            { width: 34 * k, height: 34 * k, borderRadius: 17 * k },
            pressed && { opacity: 0.6 },
          ]}
          testID="mini-player-like"
        >
          <AnimatedHeart liked={isLiked} size={18 * k} trackKey={current.id} unlikedColor="#FFFFFF" />
        </Pressable>

        <Pressable
          hitSlop={8}
          accessibilityLabel={playing ? 'Pause' : 'Play'}
          onPress={(event) => {
            event.stopPropagation();
            toggle();
          }}
          style={({ pressed }) => [
            s.btn,
            { width: 38 * k, height: 38 * k, borderRadius: 19 * k },
            pressed && { opacity: 0.6 },
          ]}
          testID="mini-player-toggle"
        >
          {playing ? (
            <Svg width={19 * k} height={19 * k} viewBox="0 0 24 24">
              <Rect x="5.5" y="4" width="4.6" height="16" rx="2" fill="#FFFFFF" />
              <Rect x="13.9" y="4" width="4.6" height="16" rx="2" fill="#FFFFFF" />
            </Svg>
          ) : (
            <Svg width={19 * k} height={19 * k} viewBox="0 0 24 24">
              <Polygon points="6,4 20,12 6,20" fill="#FFFFFF" stroke="#FFFFFF" strokeWidth={1.6} strokeLinejoin="round" />
            </Svg>
          )}
        </Pressable>
        <Pressable
          hitSlop={8}
          accessibilityLabel="Next track"
          onPress={(event) => {
            event.stopPropagation();
            next();
          }}
          style={({ pressed }) => [
            s.btn,
            { width: 38 * k, height: 38 * k, borderRadius: 19 * k },
            pressed && { opacity: 0.6 },
          ]}
          testID="mini-player-next"
        >
          <Svg width={19 * k} height={19 * k} viewBox="0 0 24 24">
            <Polygon points="5,5 15,12 5,19" fill="#FFFFFF" stroke="#FFFFFF" strokeWidth={1.4} strokeLinejoin="round" />
            <Rect x="16.4" y="5" width="2.8" height="14" rx="1.3" fill="#FFFFFF" />
          </Svg>
        </Pressable>

        <View style={s.progressTrack} testID="mini-player-progress">
          <View
            testID="mini-player-progress-fill"
            style={[s.progressFill, { width: `${pct}%` }]}
          />
        </View>
      </Pressable>
      <OptionsSheet
        song={playlistSong}
        initialSection="playlists"
        onClose={() => setPlaylistSong(null)}
      />
    </Animated.View>
  );
}

const s = StyleSheet.create({
  wrap: { position: 'absolute', alignItems: 'center' },
  bar: {
    width: '100%',
    maxWidth: 560,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(26,26,26,0.88)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
    shadowColor: '#000',
    shadowOpacity: 0.5,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: 8 },
    elevation: 14,
    overflow: 'hidden',
  },
  barTint: { backgroundColor: 'rgba(26,26,26,0.86)' },
  art: { backgroundColor: '#242426', flexShrink: 0 },
  artFallback: { alignItems: 'center', justifyContent: 'center' },
  meta: { flex: 1, minWidth: 0, flexShrink: 1 },
  title: { fontFamily: FONT_SEMI, color: '#FFFFFF' },
  sub: { fontFamily: FONT_MED, color: '#9A9AA0' },
  btn: { alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  progressTrack: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: 2,
    backgroundColor: 'rgba(255,255,255,0.10)',
  },
  progressFill: { height: 2, backgroundColor: '#FFFFFF' },
});
