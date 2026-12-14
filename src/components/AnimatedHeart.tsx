import { useEffect, useRef } from 'react';
import { Animated, Easing, Platform, StyleSheet, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { getHeartAnimationConfig } from '../theme/motionConfig';
import { useReducedMotion } from '../theme/useReducedMotion';

interface Props {
  liked: boolean;
  size: number;
  trackKey?: string;
  likedColor?: string;
  unlikedColor?: string;
}

const USE_NATIVE = Platform.OS !== 'web';

/** Animated vector heart — pops smoothly on like toggles and respects reduced motion. */
export function AnimatedHeart({
  liked,
  size,
  trackKey,
  likedColor = '#FF375F',
  unlikedColor = 'rgba(255,255,255,0.65)',
}: Props) {
  const reducedMotion = useReducedMotion();
  const scale = useRef(new Animated.Value(1)).current;
  const burstScale = useRef(new Animated.Value(0.8)).current;
  const burstOpacity = useRef(new Animated.Value(0)).current;
  const prevLikedRef = useRef(liked);
  const prevTrackRef = useRef(trackKey);

  useEffect(() => {
    if (prevTrackRef.current !== trackKey) {
      prevTrackRef.current = trackKey;
      prevLikedRef.current = liked;
      scale.setValue(1);
      burstOpacity.setValue(0);
      return;
    }

    if (prevLikedRef.current === liked) return;
    prevLikedRef.current = liked;

    const cfg = getHeartAnimationConfig(liked, reducedMotion);
    if (cfg.durationMs === 0) {
      scale.setValue(1);
      burstOpacity.setValue(0);
      return;
    }

    const half = Math.round(cfg.durationMs * 0.5);
    const animations: Animated.CompositeAnimation[] = [
      Animated.sequence([
        Animated.timing(scale, {
          toValue: cfg.peakScale,
          duration: half,
          easing: Easing.out(Easing.quad),
          useNativeDriver: USE_NATIVE,
        }),
        Animated.timing(scale, {
          toValue: 1,
          duration: cfg.durationMs - half,
          easing: Easing.out(Easing.quad),
          useNativeDriver: USE_NATIVE,
        }),
      ]),
    ];

    if (cfg.showBurst) {
      burstScale.setValue(0.85);
      burstOpacity.setValue(0.55);
      animations.push(
        Animated.parallel([
          Animated.timing(burstScale, {
            toValue: 1.65,
            duration: 210,
            easing: Easing.out(Easing.quad),
            useNativeDriver: USE_NATIVE,
          }),
          Animated.timing(burstOpacity, {
            toValue: 0,
            duration: 210,
            easing: Easing.out(Easing.quad),
            useNativeDriver: USE_NATIVE,
          }),
        ]),
      );
    }

    Animated.parallel(animations).start();
  }, [liked, trackKey, reducedMotion, scale, burstScale, burstOpacity]);

  const color = liked ? likedColor : unlikedColor;

  return (
    <View style={[s.wrap, { width: size, height: size }]} pointerEvents="none">
      <Animated.View
        style={[
          s.ring,
          {
            width: size,
            height: size,
            borderRadius: size / 2,
            borderColor: likedColor,
            opacity: burstOpacity,
            transform: [{ scale: burstScale }],
          },
        ]}
      />
      <Animated.View style={{ transform: [{ scale }] }}>
        <Svg width={size} height={size} viewBox="0 0 24 24">
          <Path
            d="M12 20.5s-7.5-4.7-7.5-10.2A4.3 4.3 0 0 1 12 7.2a4.3 4.3 0 0 1 7.5 3.1c0 5.5-7.5 10.2-7.5 10.2z"
            fill={liked ? color : 'none'}
            stroke={color}
            strokeWidth={1.9}
            strokeLinejoin="round"
          />
        </Svg>
      </Animated.View>
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { alignItems: 'center', justifyContent: 'center' },
  ring: { position: 'absolute', borderWidth: 1.5 },
});
