import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { FONT, FONT_BOLD } from '../../theme/fonts';
import { PillBox } from './Pill';
import { AnimatedHeart } from '../AnimatedHeart';
import { usePlayer } from '../../store/player';
import type { Song } from '../../api/saavn';

/**
 * Title (21 bold) + artist (21 regular, warm tint) + 36px heart pill.
 * The three-dots track menu now lives in the top-right corner of the player.
 */
export function TrackInfo({
  title,
  artist,
  song,
  scale,
  pad,
  titleTop,
  artistTop,
  heartTop,
}: {
  title: string;
  artist: string;
  song: Song;
  scale: number;
  pad: number;
  titleTop: number;
  artistTop: number;
  heartTop: number;
}) {
  // Reserve space for the 36px heart pill on the right
  const textRight = pad + 46 * scale;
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
      <PillBox radius={18 * scale} style={{ position: 'absolute', right: pad, top: heartTop, width: 36 * scale, height: 36 * scale }} testID="player-heart">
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
