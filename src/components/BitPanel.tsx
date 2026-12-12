import { Pressable, StyleSheet, Text, View, type ViewStyle } from 'react-native';
import { C, F } from '../theme/tokens';
import { G } from '../theme/glass';
import { useSkin } from '../theme/useSkin';
import { SpecRim } from './GlassBackdrop';

/** Skin-aware panel: BitChord terminal box or frosted liquid-glass card. */
export function BitPanel({ children, style, onPress }: { children?: React.ReactNode; style?: ViewStyle; onPress?: () => void }) {
  const skin = useSkin();
  const body = (
    <View style={[skin.isGlass ? g.panel : s.panel, style]}>
      {skin.isGlass && <SpecRim />}
      {children}
    </View>
  );
  return onPress ? <Pressable onPress={onPress}>{body}</Pressable> : body;
}

export function Tag({ text, color }: { text: string; color?: string }) {
  const skin = useSkin();
  return (
    <Text style={[skin.isGlass ? g.tag : s.tag, { color: color ?? (skin.isGlass ? G.pink : C.amber) }]}>
      {skin.isGlass ? text.replace(/[\[\]]/g, '') : text}
    </Text>
  );
}

const s = StyleSheet.create({
  panel: {
    backgroundColor: C.bgPanel,
    borderWidth: 1,
    borderColor: C.greenDim,
    borderRadius: 10,
    padding: 14,
  },
  tag: {
    fontFamily: F.mono,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1,
  },
});

const g = StyleSheet.create({
  panel: {
    backgroundColor: G.panel,
    borderWidth: 1,
    borderColor: G.border,
    borderRadius: 18,
    padding: 14,
    overflow: 'hidden',
  },
  tag: {
    fontFamily: F.mono,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 2.5,
    textTransform: 'uppercase',
  },
});
