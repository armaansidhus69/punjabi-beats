import { useEffect, useRef } from 'react';
import { Animated, Platform, StyleSheet, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { REDUCED_FADE_MS, SPRING_SMALL } from '../theme/motionConfig';
import { useReducedMotion } from '../theme/useReducedMotion';

interface Props {
  liked: boolean;
  size: number;
  trackKey?: string;
  likedColor?: string;
  unlikedColor?: string;
}

const USE_NATIVE = Platform.OS !== 'web';
const HEART_PATH =
  'M12 20.5s-7.5-4.7-7.5-10.2A4.3 4.3 0 0 1 12 7.2a4.3 4.3 0 0 1 7.5 3.1c0 5.5-7.5 10.2-7.5 10.2z';

/**
 * Liquid Heart: fills from bottom to top on like, then settles with one soft spring bounce.
 * Uses only transform and opacity, is fully interruptible, and falls back to a short fade
 * when reduced motion is enabled.
 */
export function AnimatedHeart({
  liked,
  size,
  trackKey,
  likedColor = '#FF375F',
  unlikedColor = 'rgba(255,255,255,0.65)',
}: Props) {
  const reducedMotion = useReducedMotion();
  const fillProgress = useRef(new Animated.Value(liked ? 1 : 0)).current;
  const scale = useRef(new Animated.Value(1)).current;
  const burstScale = useRef(new Animated.Value(0.85)).current;
  const burstOpacity = useRef(new Animated.Value(0)).current;
  const prevLikedRef = useRef(liked);
  const prevTrackRef = useRef(trackKey);

  useEffect(() => {
    if (prevTrackRef.current !== trackKey) {
      prevTrackRef.current = trackKey;
      prevLikedRef.current = liked;
      fillProgress.stopAnimation();
      scale.stopAnimation();
      burstOpacity.stopAnimation();
      fillProgress.setValue(liked ? 1 : 0);
      scale.setValue(1);
      burstOpacity.setValue(0);
      return;
    }

    if (prevLikedRef.current === liked) return;
    prevLikedRef.current = liked;

    // Stop any in-flight animations so rapid taps redirect from current value immediately.
    fillProgress.stopAnimation();
    scale.stopAnimation();
    burstScale.stopAnimation();
    burstOpacity.stopAnimation();

    if (reducedMotion) {
      scale.setValue(1);
      burstOpacity.setValue(0);
      Animated.timing(fillProgress, {
        toValue: liked ? 1 : 0,
        duration: REDUCED_FADE_MS,
        useNativeDriver: USE_NATIVE,
      }).start();
      return;
    }

    if (liked) {
      burstScale.setValue(0.82);
      burstOpacity.setValue(0.5);
      Animated.parallel([
        Animated.spring(fillProgress, {
          toValue: 1,
          ...SPRING_SMALL,
          useNativeDriver: USE_NATIVE,
        }),
        Animated.sequence([
          Animated.spring(scale, {
            toValue: 1.22,
            stiffness: 420,
            damping: 18,
            mass: 0.7,
            useNativeDriver: USE_NATIVE,
          }),
          Animated.spring(scale, {
            toValue: 1,
            ...SPRING_SMALL,
            useNativeDriver: USE_NATIVE,
          }),
        ]),
        Animated.timing(burstScale, {
          toValue: 1.65,
          duration: 240,
          useNativeDriver: USE_NATIVE,
        }),
        Animated.timing(burstOpacity, {
          toValue: 0,
          duration: 240,
          useNativeDriver: USE_NATIVE,
        }),
      ]).start();
    } else {
      burstOpacity.setValue(0);
      Animated.parallel([
        Animated.spring(fillProgress, {
          toValue: 0,
          ...SPRING_SMALL,
          useNativeDriver: USE_NATIVE,
        }),
        Animated.spring(scale, {
          toValue: 1,
          ...SPRING_SMALL,
          useNativeDriver: USE_NATIVE,
        }),
      ]).start();
    }
  }, [liked, trackKey, reducedMotion, fillProgress, scale, burstScale, burstOpacity]);

  const liquidTranslateY = fillProgress.interpolate({
    inputRange: [0, 1],
    outputRange: [size, 0],
  });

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
      <Animated.View style={[s.heartBox, { width: size, height: size, transform: [{ scale }] }]}>
        {/* Outline layer */}
        <Svg width={size} height={size} viewBox="0 0 24 24" style={StyleSheet.absoluteFill}>
          <Path
            d={HEART_PATH}
            fill="none"
            stroke={liked ? likedColor : unlikedColor}
            strokeWidth={1.9}
            strokeLinejoin="round"
          />
        </Svg>
        {/* Bottom-up liquid fill layer (transform/opacity only) */}
        <Animated.View
          style={[
            s.clip,
            {
              width: size,
              height: size,
              opacity: fillProgress,
              transform: [{ translateY: reducedMotion ? 0 : liquidTranslateY }],
            },
          ]}
        >
          <Svg width={size} height={size} viewBox="0 0 24 24">
            <Path d={HEART_PATH} fill={likedColor} stroke={likedColor} strokeWidth={1.9} strokeLinejoin="round" />
          </Svg>
        </Animated.View>
      </Animated.View>
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { alignItems: 'center', justifyContent: 'center' },
  heartBox: { alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  clip: { position: 'absolute', left: 0, top: 0 },
  ring: { position: 'absolute', borderWidth: 1.5 },
});
