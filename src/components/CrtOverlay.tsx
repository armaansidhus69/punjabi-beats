import { Platform, StyleSheet, View } from 'react-native';
import { C } from '../theme/tokens';

/** CRT scanlines + vignette overlay (purely decorative). */
export function CrtOverlay() {
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {Platform.OS === 'web' ? (
        <View
          style={[StyleSheet.absoluteFill, { backgroundImage: `repeating-linear-gradient(0deg, ${C.greenFaint} 0px, transparent 2px, transparent 4px)` }]}
        />
      ) : (
        <>
          {[...Array(60)].map((_, i) => (
            <View key={i} style={{ position: 'absolute', left: 0, right: 0, top: i * 14, height: 1, backgroundColor: C.greenFaint }} />
          ))}
        </>
      )}
      <View style={[StyleSheet.absoluteFill, s.vignette]} />
    </View>
  );
}

const s = StyleSheet.create({
  vignette: {
    borderWidth: 10,
    borderColor: 'rgba(0,0,0,0.35)',
    borderRadius: 6,
  },
});
