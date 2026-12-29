import { useEffect, useRef } from 'react';
import { Animated, Easing, Platform, StyleSheet, Text, View } from 'react-native';
import { BlurView } from 'expo-blur';
import { useUi } from '../store/ui';
import { usePlayer } from '../store/player';
import { useScale } from '../theme/layout';
import { CHROME } from '../theme/chrome';
import { FONT_SEMI } from '../theme/fonts';
import { UI } from '../theme/glass';

/** Floating frosted-glass toast pill for brief action confirmations. */
export function ToastHost({ insidePlayer = false }: { insidePlayer?: boolean }) {
  const toast = useUi((s) => s.toast);
  const clearToast = useUi((s) => s.clearToast);
  const hasCurrent = usePlayer((s) => Boolean(s.current));
  const k = useScale();
  const opacity = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!toast) return;
    opacity.setValue(0);
    Animated.timing(opacity, {
      toValue: 1,
      duration: 160,
      easing: Easing.out(Easing.quad),
      useNativeDriver: Platform.OS !== 'web',
    }).start();

    const timer = setTimeout(() => {
      Animated.timing(opacity, {
        toValue: 0,
        duration: 180,
        easing: Easing.in(Easing.quad),
        useNativeDriver: Platform.OS !== 'web',
      }).start(({ finished }) => {
        if (finished && useUi.getState().toast?.id === toast.id) {
          clearToast();
        }
      });
    }, 2000);

    return () => clearTimeout(timer);
  }, [toast?.id, clearToast, opacity]);

  if (!toast) return null;

  const bottom = insidePlayer
    ? 44 * k
    : (hasCurrent
        ? CHROME.navBottom + CHROME.navHeight + CHROME.miniGap + CHROME.miniHeight + 10
        : CHROME.navBottom + CHROME.navHeight + 10) * k;

  return (
    <View style={[s.wrap, { bottom }]} pointerEvents="none" testID="toast-host">
      <Animated.View style={[s.pill, { opacity, borderRadius: 999, paddingHorizontal: 16 * k, paddingVertical: 9 * k }]}>
        <BlurView intensity={50} tint="dark" style={StyleSheet.absoluteFill} />
        <View style={[StyleSheet.absoluteFill, { backgroundColor: UI.dialogBg }]} />
        <Text numberOfLines={1} style={[s.text, { fontSize: 13 * k }]}>
          {toast.message}
        </Text>
      </Animated.View>
    </View>
  );
}

const s = StyleSheet.create({
  wrap: {
    position: 'absolute',
    left: 20,
    right: 20,
    alignItems: 'center',
    zIndex: 100,
    elevation: 30,
  },
  pill: {
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: UI.border,
    maxWidth: 320,
  },
  text: {
    fontFamily: FONT_SEMI,
    color: UI.text,
  },
});
