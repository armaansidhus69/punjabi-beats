import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { FONT, FONT_BOLD } from '../../theme/fonts';
import { PillBox } from './Pill';
import { AnimatedHeart } from '../AnimatedHeart';
import { usePlayer } from '../../store/player';
import type { Song } from '../../api/saavn';

/**
 * Title (21 bold, centre at titleTop) + artist (21 regular, warm tint, centre at
 * artistTop) + 36px ⋯ circle (centre at moreTop). Tops are px, from % of height.
 */
export function TrackInfo({
  title,
  artist,
  onMore,
  song,
  scale,
  pad,
  titleTop,
  artistTop,
  moreTop,
}: {
  title: string;
  artist: string;
  onMore: () => void;
  song: Song;
  scale: number;
  pad: number;
  titleTop: number;
  artistTop: number;
  moreTop: number;
}) {
  // Reserve space for both 36px action pills on the right (more + heart)
  const textRight = pad + 94 * scale;
  const isLiked = usePlayer((s) => s.isLiked(song.id));
  const toggleLike = usePlayer((s) => s.toggleLike);
  const setExpanded = usePlayer((s) => s.setExpanded);
  const pillFill = [StyleSheet.absoluteFill, s.pillCenter] as const;

  const openArtist = () => {
    const name = artist.trim();
    if (!name) return;
    setExpanded(false);
    router.push({ pathname: '/artist', params: { name } });
  };
  return (
    <>
      <View style={{ position: 'absolute', left: pad, right: textRight, top: titleTop, height: 26 * scale, justifyContent: 'center' }}>
        <Text numberOfLines={1} style={{ fontFamily: FONT_BOLD, fontSize: 21 * scale, color: '#fff' }}>
          {title}
        </Text>
      </View>
      <Pressable
        testID="player-artist-link"
        onPress={openArtist}
        hitSlop={6}
        style={({ pressed }) => [
          { position: 'absolute', left: pad, right: textRight, top: artistTop, height: 26 * scale, justifyContent: 'center' },
          pressed && { opacity: 0.7 },
        ]}
      >
        <Text numberOfLines={1} style={{ fontFamily: FONT, fontSize: 21 * scale, color: 'rgba(255,220,190,0.7)' }}>
          {artist}
        </Text>
      </Pressable>
      <PillBox radius={18 * scale} style={{ position: 'absolute', right: pad, top: moreTop, width: 36 * scale, height: 36 * scale }}>
        <Pressable onPress={onMore} style={pillFill}>
          <Text style={{ fontFamily: FONT_BOLD, fontSize: 17 * scale, color: '#fff', marginTop: -3 * scale }}>⋯</Text>
        </Pressable>
      </PillBox>
      <PillBox radius={18 * scale} style={{ position: 'absolute', right: pad + 46 * scale, top: moreTop, width: 36 * scale, height: 36 * scale }} testID="player-heart">
        <Pressable onPress={() => toggleLike(song)} style={pillFill}>
          <AnimatedHeart liked={isLiked} size={18 * scale} trackKey={song.id} unlikedColor="#FFFFFF" />
        </Pressable>
      </PillBox>
    </>
  );
}

const s = StyleSheet.create({
  pillCenter: { alignItems: 'center', justifyContent: 'center' },
});
