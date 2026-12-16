import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import Svg, { Circle } from 'react-native-svg';
import type { Song } from '../api/saavn';
import { usePlayer } from '../store/player';
import { useScale } from '../theme/layout';
import { FONT_MED, FONT_SEMI } from '../theme/fonts';
import { AnimatedHeart } from './AnimatedHeart';

/** Plain list row: artwork, title, artist, heart, and optional options trigger. */
export function SongListRow({
  song,
  queue,
  from,
  onOptions,
  onPressTrack,
  showDuration,
}: {
  song: Song;
  queue: Song[];
  from: string;
  onOptions?: (song: Song) => void;
  onPressTrack?: (song: Song) => void;
  showDuration?: boolean;
}) {
  const playSong = usePlayer((s) => s.playSong);
  const current = usePlayer((s) => s.current);
  const isLiked = usePlayer((s) => s.isLiked(song.id));
  const toggleLike = usePlayer((s) => s.toggleLike);
  const k = useScale();
  const isCurrent = current?.id === song.id;
  return (
    <Pressable
      onPress={() => {
        onPressTrack?.(song);
        playSong(song, queue, from);
      }}
      onLongPress={onOptions ? () => onOptions(song) : undefined}
      style={({ pressed }) => [s.row, { gap: 12 * k, paddingVertical: 8 * k }, pressed && { opacity: 0.75 }]}
    >
      <View style={{ width: 52 * k, height: 52 * k, borderRadius: 8 * k, overflow: 'hidden', backgroundColor: 'rgba(255,255,255,0.06)' }}>
        {song.artwork ? <Image source={{ uri: song.artwork }} style={StyleSheet.absoluteFill} contentFit="cover" transition={120} /> : null}
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text numberOfLines={1} style={{ fontFamily: FONT_SEMI, fontSize: 15 * k, color: '#FFFFFF' }}>
          {isCurrent ? `♪  ${song.title}` : song.title}
        </Text>
        <Text numberOfLines={1} style={{ fontFamily: FONT_MED, fontSize: 13 * k, color: isCurrent ? 'rgba(255,255,255,0.72)' : '#8E8E93', marginTop: 2 * k }}>{song.artist}</Text>
      </View>
      {showDuration && song.duration > 0 && (
        <Text style={{ fontFamily: FONT_MED, fontSize: 12.5 * k, color: '#8E8E93' }}>
          {`${Math.floor(song.duration / 60)}:${String(song.duration % 60).padStart(2, '0')}`}
        </Text>
      )}
      <Pressable
        hitSlop={12}
        testID={`heart-${song.id}`}
        onPress={(e) => { e.stopPropagation(); toggleLike(song); }}
        style={{ paddingHorizontal: 6 * k, paddingVertical: 10 * k }}
      >
        <AnimatedHeart liked={isLiked} size={19 * k} trackKey={song.id} unlikedColor="#8E8E93" />
      </Pressable>
      {onOptions && (
        <Pressable
          hitSlop={10}
          accessibilityLabel="Song options"
          testID={`options-${song.id}`}
          onPress={(e) => { e.stopPropagation(); onOptions(song); }}
          style={({ pressed }) => [{ paddingHorizontal: 6 * k, paddingVertical: 10 * k }, pressed && { opacity: 0.6 }]}
        >
          <Svg width={18 * k} height={18 * k} viewBox="0 0 24 24">
            <Circle cx="5" cy="12" r="1.8" fill="#8E8E93" />
            <Circle cx="12" cy="12" r="1.8" fill="#8E8E93" />
            <Circle cx="19" cy="12" r="1.8" fill="#8E8E93" />
          </Svg>
        </Pressable>
      )}
    </Pressable>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
});
