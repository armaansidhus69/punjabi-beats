import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';
import { C, F, tv } from '../theme/tokens';
import { G } from '../theme/glass';
import { useSkin } from '../theme/useSkin';
import { usePlayer } from '../store/player';
import { SpecRim } from './GlassBackdrop';
import { useCoverTint } from './player/useCoverTint';

/** Floating mini player bar — terminal strip or frosted glass capsule. */
export function MiniPlayer() {
  const current = usePlayer((s) => s.current);
  const playing = usePlayer((s) => s.playing);
  const position = usePlayer((s) => s.position);
  const duration = usePlayer((s) => s.duration);
  const toggle = usePlayer((s) => s.toggle);
  const isLiked = usePlayer((s) => (s.current ? s.isLiked(s.current.id) : false));
  const toggleLike = usePlayer((s) => s.toggleLike);
  const setExpanded = usePlayer((s) => s.setExpanded);
  const skin = useSkin();
  const coverTint = useCoverTint(current?.artwork);

  if (!current) return null;

  return (
    <View style={s.wrap} testID="mini-player">
      <Pressable style={[skin.isGlass ? g.bar : s.bar]} onPress={() => setExpanded(true)} testID="mini-player-open">
        {skin.isGlass && (
          <>
            {current.artwork ? (
              <Image source={{ uri: current.artwork }} style={g.coverBackdrop} contentFit="cover" transition={150} />
            ) : null}
            <BlurView intensity={38} tint="dark" style={StyleSheet.absoluteFill} />
            <LinearGradient
              colors={[coverTint ? `${coverTint}` : 'rgba(42,52,68,0.78)', 'rgba(10,12,18,0.88)']}
              style={StyleSheet.absoluteFill}
              pointerEvents="none"
            />
            <SpecRim radius={16} />
          </>
        )}
        {current.artwork ? <Image source={{ uri: current.artwork }} style={s.art} contentFit="cover" /> : <View style={[s.art, { backgroundColor: '#000' }]} />}
        <View style={s.meta}>
          <Text numberOfLines={1} style={[skin.isGlass ? g.title : s.title]}>{'> '}{current.title}</Text>
          <Text numberOfLines={1} style={[skin.isGlass ? g.sub : s.sub]}>{current.artist}</Text>
        </View>
        <Pressable
          hitSlop={12}
          onPress={(event) => { event.stopPropagation(); toggleLike(current); }}
          style={s.btn}
          testID="mini-player-heart"
        >
          <Text style={[skin.isGlass ? g.btn : s.btnText, { color: isLiked ? '#FF375F' : '#8E8E93' }]}>{isLiked ? '♥' : '♡'}</Text>
        </Pressable>
        <Pressable hitSlop={12} onPress={(event) => { event.stopPropagation(); toggle(); }} style={s.btn} testID="mini-player-toggle">
          <Text style={skin.isGlass ? g.btn : s.btnText}>{playing ? 'Ⅱ' : '▶'}</Text>
        </Pressable>
        <View style={s.progressTrack} testID="mini-player-progress">
          <View testID="mini-player-progress-fill" style={[s.progressFill, { width: `${duration > 0 ? Math.min(100, Math.max(0, position / duration * 100)) : 0}%`, backgroundColor: skin.isGlass ? '#FFFFFF' : C.green }]} />
        </View>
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
    height: 64,
    backgroundColor: '#03140A',
    borderWidth: 1.2,
    borderColor: C.green,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 7,
    shadowColor: C.green,
    shadowOpacity: 0.35,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 0 },
    elevation: 8,
    overflow: 'hidden',
  },
  art: { width: tv(46), height: tv(46), borderRadius: 4, borderWidth: 1, borderColor: 'rgba(255,255,255,0.25)' },
  meta: { flex: 1, gap: 3 },
  title: { fontFamily: F.mono, fontSize: tv(12), fontWeight: '700', color: C.green },
  sub: { fontFamily: F.mono, fontSize: tv(10), color: C.amber },
  btn: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  btnText: { fontFamily: F.mono, fontSize: 15, color: C.green, fontWeight: '700' },
  progressTrack: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 2, backgroundColor: 'rgba(255,255,255,0.10)' },
  progressFill: { height: 2 },
});

const g = StyleSheet.create({
  coverBackdrop: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, opacity: 0.42 },
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    height: 64,
    backgroundColor: G.panelStrong,
    borderWidth: 1,
    borderColor: G.borderStrong,
    borderRadius: 18,
    paddingHorizontal: 12,
    paddingVertical: 7,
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
