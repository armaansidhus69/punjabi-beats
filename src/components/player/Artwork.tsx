import { StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';
import { MaskFade } from './MaskFade';

/**
 * L3 — front artwork at top: full width, fixed height, centred cover,
 * bottom fades out (visible to 65%, invisible at 100%).
 * through a gradient MASK (not a color overlay).
 */
export function Artwork({ uri, width, height }: { uri?: string; width: number; height: number }) {
  return (
    <View style={{ position: 'absolute', top: 0, left: 0, width, height }} pointerEvents="none">
      <MaskFade style={{ flex: 1 }} artwork>
        {uri ? (
          <Image source={{ uri }} style={StyleSheet.absoluteFill} contentFit="cover" transition={250} />
        ) : (
          <View style={[StyleSheet.absoluteFill, { backgroundColor: '#151515' }]} />
        )}
      </MaskFade>
    </View>
  );
}
