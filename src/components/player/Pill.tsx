import { View, type StyleProp, type ViewStyle } from 'react-native';
import { BlurView } from 'expo-blur';

const FILL: ViewStyle = { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 };

/**
 * Frosted pill — 15% white fill, 1px 30%-white border, light blur behind.
 * Used for the Best Part pill and the ⋯ button.
 */
export function PillBox({ children, style, radius = 999, testID }: { children: React.ReactNode; style?: StyleProp<ViewStyle>; radius?: number; testID?: string }) {
  return (
    <View style={[{ overflow: 'hidden', borderRadius: radius }, style]} testID={testID}>
      <BlurView intensity={24} tint="systemMaterial" style={FILL} pointerEvents="none" />
      <View pointerEvents="none" style={[FILL, { backgroundColor: 'rgba(255,255,255,0.15)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.3)', borderRadius: radius }]} />
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>{children}</View>
    </View>
  );
}
