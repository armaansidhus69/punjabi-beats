import { Platform, StyleSheet, useWindowDimensions, View } from 'react-native';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';

/**
 * L1+L2 — same artwork full-bleed, zoomed ~1.4×, blur 70, then a dark tint
 * black 5% top → 20% bottom. Web filter: brightness 1.15, saturate 1.6.
 *
 * The blurred image is oversized by PAD on every side and clipped by its own
 * View, so the blur's soft edge falls outside the screen (no dark band at the
 * left/right edges). The scale is adjusted so the visible framing stays the same.
 */
const PAD = 140;

export function Background({ uri, bright = false }: { uri: string; bright?: boolean }) {
  const { width, height } = useWindowDimensions();
  const m = Math.max(width, height);
  const scale = (1.4 * m) / (m + 2 * PAD);
  // brightness 0.85 for bright covers, 1.15 for dark (original)
  const brightness = bright ? 0.85 : 1.15;
  return (
    <>
      <View style={[StyleSheet.absoluteFill, { overflow: 'hidden' }]} pointerEvents="none">
        <Image
          source={{ uri }}
          style={[
            { position: 'absolute', left: -PAD, right: -PAD, top: -PAD, bottom: -PAD },
            { transform: [{ scale }] },
            // brightness + saturate(1.6): web-only CSS filter (no RN equivalent)
            Platform.OS === 'web' ? ({ filter: `brightness(${brightness}) saturate(1.6)` } as object) : null,
          ]}
          contentFit="cover"
          blurRadius={70}
          transition={300}
        />
      </View>
      <LinearGradient
        colors={['rgba(0,0,0,0.05)', 'rgba(0,0,0,0.20)']}
        locations={[0, 1]}
        style={StyleSheet.absoluteFill}
        pointerEvents="none"
      />
    </>
  );
}
