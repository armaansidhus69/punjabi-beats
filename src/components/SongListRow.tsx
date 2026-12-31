import { memo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import Svg, { Circle } from 'react-native-svg';
import type { Song } from '../api/saavn';
import { usePlayer } from '../store/player';
import { extractPrimaryArtist } from '../utils/artistLink';
import { useScale } from '../theme/layout';
import { FONT_BOLD, FONT_MED, FONT_SEMI } from '../theme/fonts';
import { AnimatedHeart } from './AnimatedHeart';
import { NowPlayingBars } from './NowPlayingBars';

/** Plain list row: artwork, title, artist, heart, and optional options trigger. */
export const SongListRow = memo(function SongListRow({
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
  const isCurrent = usePlayer((s) => s.current?.id === song.id);
  const playing = usePlayer((s) => (s.current?.id === song.id ? s.playing : false));
  const isLiked = usePlayer((s) => s.isLiked(song.id));
  const toggleLike = usePlayer((s) => s.toggleLike);
  const k = useScale();
  return (
    <Pressable
      onPress={() => {
        onPressTrack?.(song);
        playSong(song, queue, from);
      }}
      onLongPress={onOptions ? () => onOptions(song) : undefined}
      style={({ pressed }) => [
        s.row,
        { gap: 12 * k, paddingVertical: 8 * k },
        isCurrent && {
          backgroundColor: 'rgba(255,196,106,0.12)',
          borderRadius: 12 * k,
          paddingHorizontal: 8 * k,
          borderWidth: 1,
          borderColor: 'rgba(255,196,106,0.28)',
        },
        pressed && { opacity: 0.75 },
      ]}
    >
      <View style={{ width: 52 * k, height: 52 * k, borderRadius: 8 * k, overflow: 'hidden', backgroundColor: 'rgba(255,255,255,0.06)', alignItems: 'center', justifyContent: 'center' }}>
        {song.artwork ? (
          <Image
            source={{ uri: song.artwork }}
            recyclingKey={song.id}
            cachePolicy="memory-disk"
            style={StyleSheet.absoluteFill}
            contentFit="cover"
            transition={100}
          />
        ) : null}
        {isCurrent && (
          <View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(0,0,0,0.52)', alignItems: 'center', justifyContent: 'center' }]}>
            <NowPlayingBars playing={playing} size={18 * k} />
          </View>
        )}
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text numberOfLines={1} style={{ fontFamily: isCurrent ? FONT_BOLD : FONT_SEMI, fontSize: 15 * k, color: isCurrent ? '#FFE08A' : '#FFFFFF' }}>
          {song.title}
        </Text>
        <Pressable
          hitSlop={6}
          testID={`song-artist-${song.id}`}
          accessibilityRole="link"
          accessibilityLabel={`Open artist ${song.artist}`}
          onPress={(e) => {
            e.stopPropagation();
            const name = extractPrimaryArtist(song.artist);
            if (!name) return;
            router.push({ pathname: '/artist', params: { name } });
          }}
          style={({ pressed }) => [{ alignSelf: 'flex-start', maxWidth: '100%' }, pressed && { opacity: 0.7 }]}
        >
          <Text numberOfLines={1} style={{ fontFamily: FONT_MED, fontSize: 13 * k, color: isCurrent ? 'rgba(255,224,138,0.8)' : '#8E8E93', marginTop: 2 * k }}>{song.artist}</Text>
        </Pressable>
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
});

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
});
