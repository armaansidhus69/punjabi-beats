import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import type { Song } from '../api/saavn';
import { usePlayer } from '../store/player';
import { useScale } from '../theme/layout';
import { FONT_MED, FONT_SEMI } from '../theme/fonts';
import { AnimatedHeart } from './AnimatedHeart';

/** Plain list row: artwork, title and artist, with the current track highlighted. */
export function SongListRow({ song, queue, from }: { song: Song; queue: Song[]; from: string }) {
  const playSong = usePlayer((s) => s.playSong);
  const current = usePlayer((s) => s.current);
  const isLiked = usePlayer((s) => s.isLiked(song.id));
  const toggleLike = usePlayer((s) => s.toggleLike);
  const k = useScale();
  const isCurrent = current?.id === song.id;
  return (
    <Pressable
      onPress={() => playSong(song, queue, from)}
      style={({ pressed }) => [s.row, { gap: 12 * k, paddingVertical: 8 * k }, pressed && { opacity: 0.75 }]}
    >
      <View style={{ width: 52 * k, height: 52 * k, borderRadius: 8 * k, overflow: 'hidden', backgroundColor: '#1C1C1E' }}>
        {song.artwork ? <Image source={{ uri: song.artwork }} style={StyleSheet.absoluteFill} contentFit="cover" transition={120} /> : null}
      </View>
      <View style={{ flex: 1 }}>
        <Text numberOfLines={1} style={{ fontFamily: FONT_SEMI, fontSize: 15 * k, color: isCurrent ? '#0A84FF' : '#FFFFFF' }}>{song.title}</Text>
        <Text numberOfLines={1} style={{ fontFamily: FONT_MED, fontSize: 13 * k, color: '#8E8E93', marginTop: 2 * k }}>{song.artist}</Text>
      </View>
      <Pressable
        hitSlop={12}
        testID={`heart-${song.id}`}
        onPress={(e) => { e.stopPropagation(); toggleLike(song); }}
        style={{ paddingHorizontal: 8 * k, paddingVertical: 10 * k }}
      >
        <AnimatedHeart liked={isLiked} size={19 * k} trackKey={song.id} unlikedColor="#8E8E93" />
      </Pressable>
    </Pressable>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
});
