import { useEffect, useRef } from 'react';
import { Animated, Easing, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { BlurView } from 'expo-blur';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { FONT_BOLD, FONT_MED } from '../theme/fonts';
import { G, UI } from '../theme/glass';
import { getEntranceConfig } from '../theme/motionConfig';
import { useReducedMotion } from '../theme/useReducedMotion';

/**
 * Monochrome frosted-glass boot splash — smooth entrance, progress sweep,
 * and fade-out. Tap anywhere to skip immediately.
 */
export function BootSplash({ onDone }: { onDone: () => void }) {
  const reducedMotion = useReducedMotion();
  const doneRef = useRef(false);
  const opacity = useRef(new Animated.Value(1)).current;
  const cardOpacity = useRef(new Animated.Value(0)).current;
  const cardScale = useRef(new Animated.Value(0.95)).current;
  const progress = useRef(new Animated.Value(0)).current;

  const finish = () => {
    if (doneRef.current) return;
    doneRef.current = true;
    if (reducedMotion) {
      onDone();
      return;
    }
    Animated.timing(opacity, {
      toValue: 0,
      duration: 240,
      easing: Easing.out(Easing.quad),
      useNativeDriver: Platform.OS !== 'web',
    }).start(() => onDone());
  };

  useEffect(() => {
    const cfg = getEntranceConfig(reducedMotion);
    if (cfg.durationMs === 0) {
      cardOpacity.setValue(1);
      cardScale.setValue(1);
      progress.setValue(1);
      const t = setTimeout(finish, 350);
      return () => clearTimeout(t);
    }

    Animated.parallel([
      Animated.timing(cardOpacity, {
        toValue: 1,
        duration: 280,
        easing: Easing.out(Easing.quad),
        useNativeDriver: Platform.OS !== 'web',
      }),
      Animated.timing(cardScale, {
        toValue: 1,
        duration: 320,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: Platform.OS !== 'web',
      }),
      Animated.timing(progress, {
        toValue: 1,
        duration: 1050,
        easing: Easing.inOut(Easing.cubic),
        useNativeDriver: false,
      }),
    ]).start();

    const timer = setTimeout(finish, 1200);
    return () => clearTimeout(timer);
  }, [reducedMotion, cardOpacity, cardScale, progress]);

  const barWidth = progress.interpolate({
    inputRange: [0, 1],
    outputRange: ['12%', '100%'],
  });

  return (
    <Animated.View style={[s.root, { opacity }]} testID="boot-splash">
      <Pressable style={s.press} onPress={finish}>
        <LinearGradient
          colors={['rgba(255,255,255,0.06)', 'rgba(11,13,18,0.96)', '#050608']}
          locations={[0, 0.45, 1]}
          style={StyleSheet.absoluteFill}
          pointerEvents="none"
        />

        <Animated.View style={[s.card, { opacity: cardOpacity, transform: [{ scale: cardScale }] }]}>
          <BlurView intensity={50} tint="dark" style={StyleSheet.absoluteFill} />
          <View style={[StyleSheet.absoluteFill, { backgroundColor: UI.dialogBg }]} />

          <View style={s.iconWrap}>
            <Image
              source={require('../../assets/icon.png')}
              style={s.icon}
              contentFit="cover"
            />
          </View>

          <Text style={s.title}>Punjabi Beats</Text>
          <Text style={s.sub}>Loading your music…</Text>

          <View style={s.track}>
            <Animated.View style={[s.fill, { width: barWidth }]} />
          </View>
        </Animated.View>
      </Pressable>
    </Animated.View>
  );
}

const s = StyleSheet.create({
  root: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    backgroundColor: G.bg,
    zIndex: 100,
    elevation: 40,
  },
  press: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  card: {
    width: '100%',
    maxWidth: 280,
    borderRadius: 28,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: UI.border,
    paddingVertical: 28,
    paddingHorizontal: 24,
    alignItems: 'center',
  },
  iconWrap: {
    width: 68,
    height: 68,
    borderRadius: 20,
    overflow: 'hidden',
    backgroundColor: UI.pillBg,
    borderWidth: 1,
    borderColor: UI.border,
    marginBottom: 16,
  },
  icon: {
    width: '100%',
    height: '100%',
  },
  title: {
    fontFamily: FONT_BOLD,
    fontSize: 22,
    color: UI.text,
    letterSpacing: -0.3,
  },
  sub: {
    fontFamily: FONT_MED,
    fontSize: 13,
    color: UI.muted,
    marginTop: 4,
    marginBottom: 20,
  },
  track: {
    width: '100%',
    height: 4,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.12)',
    overflow: 'hidden',
  },
  fill: {
    height: '100%',
    borderRadius: 999,
    backgroundColor: UI.primaryBg,
  },
});
