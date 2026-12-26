import { useEffect, useRef } from 'react';
import { Animated, View } from 'react-native';
import { useReducedMotion } from '../theme/useReducedMotion';

/**
 * 3-bar equalizer indicator for the currently playing track.
 * Animates smoothly while playing; rests cleanly when paused or reduced-motion is enabled.
 */
export function NowPlayingBars({
  playing,
  size = 16,
  color = '#FFE08A',
}: {
  playing: boolean;
  size?: number;
  color?: string;
}) {
  const reducedMotion = useReducedMotion();
  const b1 = useRef(new Animated.Value(0.45)).current;
  const b2 = useRef(new Animated.Value(0.9)).current;
  const b3 = useRef(new Animated.Value(0.6)).current;

  useEffect(() => {
    if (!playing || reducedMotion) {
      b1.setValue(0.45);
      b2.setValue(0.75);
      b3.setValue(0.55);
      return;
    }

    const pulse = (val: Animated.Value, min: number, max: number, dur: number) =>
      Animated.loop(
        Animated.sequence([
          Animated.timing(val, { toValue: max, duration: dur, useNativeDriver: true }),
          Animated.timing(val, { toValue: min, duration: dur, useNativeDriver: true }),
        ]),
      );

    const a1 = pulse(b1, 0.3, 1.0, 340);
    const a2 = pulse(b2, 0.35, 1.0, 260);
    const a3 = pulse(b3, 0.25, 0.95, 400);
    a1.start();
    a2.start();
    a3.start();
    return () => {
      a1.stop();
      a2.stop();
      a3.stop();
    };
  }, [playing, reducedMotion, b1, b2, b3]);

  const barW = Math.max(2, Math.round(size * 0.2));
  const gap = Math.max(1.5, Math.round(size * 0.14));

  return (
    <View style={{ width: size, height: size, flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'center', gap }}>
      {[b1, b2, b3].map((anim, i) => (
        <Animated.View
          key={i}
          style={{
            width: barW,
            height: size,
            borderRadius: barW / 2,
            backgroundColor: color,
            transform: [{ scaleY: anim }],
          }}
        />
      ))}
    </View>
  );
}
