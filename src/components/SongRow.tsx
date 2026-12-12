import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { C, F, asciiBar, fmtTime, tv, IS_TV } from '../theme/tokens';
import type { Song } from '../api/saavn';
import { usePlayer } from '../store/player';
import { useSkin } from '../theme/useSkin';
import { G } from '../theme/glass';

interface Props {
  song: Song;
  queue?: Song[];
  index?: number;
  from?: string;
  onOptions?: (song: Song) => void;
}

/** One row in a song list: [idx] artwork TITLE / artist bar */
export function SongRow({ song, queue, index, from, onOptions }: Props) {
  const playSong = usePlayer((s) => s.playSong);
  const current = usePlayer((s) => s.current);
  const playing = usePlayer((s) => s.playing);
  const skin = useSkin();
  const isCurrent = current?.id === song.id;

  return (
    <Pressable
      onPress={() => playSong(song, queue, from)}
      onLongPress={() => onOptions?.(song)}
      delayLongPress={280}
      style={({ pressed }) => [
        skin.isGlass ? g.row : s.row,
        isCurrent && (skin.isGlass ? g.rowActive : s.rowActive),
        pressed && s.pressed,
        IS_TV && (skin.isGlass ? g.tvFocus : s.tvFocus),
      ]}
    >
      <Text style={[s.idx, { color: isCurrent ? skin.accent : skin.muted }]}>{String((index ?? 0) + 1).padStart(2, '0')}</Text>
      {song.artwork ? <Image source={{ uri: song.artwork }} style={skin.isGlass ? g.art : s.art} contentFit="cover" transition={120} /> : <View style={[s.art, s.artPlaceholder]} />}
      <View style={s.meta}>
        <Text numberOfLines={1} style={[skin.isGlass ? g.title : s.title, isCurrent && { color: skin.accent }]}>
          {isCurrent && playing ? '▶ ' : isCurrent ? '‖ ' : skin.isGlass ? '' : '> '}
          {song.title}
        </Text>
        <Text numberOfLines={1} style={[skin.isGlass ? g.sub : s.sub]}>
          ARTIST: {song.artist} {song.duration ? `| ${fmtTime(song.duration)}` : ''}
        </Text>
        {isCurrent && <Text style={[skin.isGlass ? g.sub : s.bar, { color: skin.muted }]}>{asciiBar(0, 0)}</Text>}
      </View>
      <Heart song={song} />
    </Pressable>
  );
}

function Heart({ song }: { song: Song }) {
  const isLiked = usePlayer((s) => s.isLiked(song.id));
  const toggleLike = usePlayer((s) => s.toggleLike);
  const skin = useSkin();
  return (
    <Pressable hitSlop={10} onPress={() => toggleLike(song)} style={s.heart}>
      <Text style={[skin.isGlass ? g.heartText : s.heartText, { color: isLiked ? (skin.isGlass ? G.pink : C.red) : skin.muted }]}>
        {isLiked ? (skin.isGlass ? '♥' : '[♥]') : skin.isGlass ? '♡' : '[+]'}
      </Text>
    </Pressable>
  );
}

const s = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 8,
    paddingHorizontal: 6,
    borderRadius: 6,
  },
  rowActive: {
    backgroundColor: C.greenFaint,
  },
  pressed: { opacity: 0.7 },
  idx: { fontFamily: F.mono, fontSize: 11, width: 22, textAlign: 'right' },
  art: { width: tv(44), height: tv(44), borderRadius: 4, borderWidth: 1, borderColor: C.greenDim, backgroundColor: '#000' },
  artPlaceholder: { opacity: 0.4 },
  meta: { flex: 1, gap: 2 },
  title: { fontFamily: F.mono, fontSize: tv(13), fontWeight: '700', color: C.green },
  sub: { fontFamily: F.mono, fontSize: tv(10), color: C.amber },
  tvFocus: IS_TV ? { borderWidth: 2, borderColor: C.green, borderRadius: 8 } : {},
  bar: { fontFamily: F.mono, fontSize: 10, color: C.muted },
  heart: { paddingHorizontal: 6 },
  heartText: { fontFamily: F.mono, fontSize: 14 },
});

const g = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8, paddingHorizontal: 8, borderRadius: 12 },
  rowActive: { backgroundColor: 'rgba(255,255,255,0.10)' },
  art: { width: 44, height: 44, borderRadius: 8, borderWidth: 1, borderColor: 'rgba(255,255,255,0.25)' },
  title: { fontFamily: F.mono, fontSize: 13, fontWeight: '700', color: G.text },
  sub: { fontFamily: F.mono, fontSize: tv(10), color: G.muted },
  heartText: { fontFamily: F.mono, fontSize: 15 },
  tvFocus: IS_TV ? { borderWidth: 2, borderColor: 'rgba(255,255,255,0.7)', borderRadius: 12 } : {},
});
