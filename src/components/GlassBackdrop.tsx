import { Image } from 'expo-image';
import { Platform, StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useUi } from '../store/ui';

/** Full-bleed blurred artwork backdrop — warm, vivid, artwork-driven. */
export function GlassBackdrop({ uri }: { uri?: string }) {
  const reduceBlur = useUi((s) => s.reduceBlur);
  if (!uri) return <View style={[StyleSheet.absoluteFill, { backgroundColor: '#0B0D12' }]} />;
  const blurStyle = Platform.OS === 'web' && !reduceBlur
    ? { filter: 'blur(38px) saturate(1.9) brightness(0.92)', transform: [{ scale: 1.4 }] }
    : {};
  return (
    <View style={[StyleSheet.absoluteFill, { overflow: 'hidden', backgroundColor: '#1C1006' }]} pointerEvents="none">
      <Image
        source={{ uri }}
        style={[{ flex: 1, opacity: reduceBlur ? 0.42 : 1 }, blurStyle]}
        contentFit="cover"
        blurRadius={reduceBlur ? 0 : 40}
        transition={reduceBlur ? 0 : 300}
      />
      <LinearGradient
        colors={['rgba(18,10,4,0.18)', 'rgba(18,10,4,0.10)', 'rgba(10,6,3,0.55)']}
        locations={[0, 0.55, 1]}
        style={StyleSheet.absoluteFill}
      />
    </View>
  );
}

/** Specular highlight rim — thin light line along a panel's top edge. */
export function SpecRim({ radius = 18 }: { radius?: number }) {
  return (
    <View
      pointerEvents="none"
      style={{
        position: 'absolute',
        top: 0,
        left: 12,
        right: 12,
        height: 1,
        backgroundColor: 'rgba(255,255,255,0.35)',
        borderRadius: radius,
      }}
    />
  );
}
