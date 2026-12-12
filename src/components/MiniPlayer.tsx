import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { C, F, asciiBar, fmtTime, tv } from '../theme/tokens';
import { G } from '../theme/glass';
import { useSkin } from '../theme/useSkin';
import { usePlayer } from '../store/player';
import { SpecRim } from './GlassBackdrop';

/** Floating mini player bar — terminal strip or frosted glass capsule. */
export function MiniPlayer() {
  const current = usePlayer((s) => s.current);
  const playing = usePlayer((s) => s.playing);
  const position = usePlayer((s) => s.position);
  const duration = usePlayer((s) => s.duration);
  const toggle = usePlayer((s) => s.toggle);
  const next = usePlayer((s) => s.next);
  const setExpanded = usePlayer((s) => s.setExpanded);
  const skin = useSkin();

  if (!current) return null;

  return (
    <View style={s.wrap}>
      <Pressable style={[skin.isGlass ? g.bar : s.bar]} onPress={() => setExpanded(true)}>
        {skin.isGlass && <SpecRim radius={16} />}
        {current.artwork ? <Image source={{ uri: current.artwork }} style={s.art} contentFit="cover" /> : <View style={[s.art, { backgroundColor: '#000' }]} />}
        <View style={s.meta}>
          <Text numberOfLines={1} style={[skin.isGlass ? g.title : s.title]}>{'> '}{current.title}</Text>
          <Text numberOfLines={1} style={[skin.isGlass ? g.sub : s.sub]}>
            {playing ? 'PLAYING' : 'PAUSED'} | {asciiBar(position, duration, 14)} {fmtTime(position)}/{fmtTime(duration)}
          </Text>
        </View>
        <Pressable hitSlop={12} onPress={toggle} style={s.btn}>
          <Text style={skin.isGlass ? g.btn : s.btnText}>{playing ? '[‖]' : '[▶]'}</Text>
        </Pressable>
        <Pressable hitSlop={12} onPress={next} style={s.btn}>
          <Text style={[skin.isGlass ? g.btn : s.btnText, { color: skin.isGlass ? G.pink : C.amber }]}>{'[▶▶]'}</Text>
        </Pressable>
      </Pressable>
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { position: 'absolute', left: 10, right: 10, bottom: 100 },
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#03140A',
    borderWidth: 1.2,
    borderColor: C.green,
    borderRadius: 10,
    padding: 10,
    shadowColor: C.green,
    shadowOpacity: 0.35,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 0 },
    elevation: 8,
    overflow: 'hidden',
  },
  art: { width: tv(40), height: tv(40), borderRadius: 4, borderWidth: 1, borderColor: 'rgba(255,255,255,0.25)' },
  meta: { flex: 1, gap: 3 },
  title: { fontFamily: F.mono, fontSize: tv(12), fontWeight: '700', color: C.green },
  sub: { fontFamily: F.mono, fontSize: tv(10), color: C.amber },
  btn: { paddingHorizontal: 4 },
  btnText: { fontFamily: F.mono, fontSize: 15, color: C.green, fontWeight: '700' },
});

const g = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: G.panelStrong,
    borderWidth: 1,
    borderColor: G.borderStrong,
    borderRadius: 18,
    padding: 12,
    shadowColor: '#000',
    shadowOpacity: 0.55,
    shadowRadius: 22,
    shadowOffset: { width: 0, height: 10 },
    elevation: 10,
    overflow: 'hidden',
  },
  title: { fontFamily: F.mono, fontSize: 12.5, fontWeight: '700', color: G.text },
  sub: { fontFamily: F.mono, fontSize: 10, color: G.muted },
  btn: { fontFamily: F.mono, fontSize: 15, color: G.text, fontWeight: '700' },
});
