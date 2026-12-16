import { useEffect, useState } from 'react';
import { Image } from 'expo-image';
import { Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { MOODS, searchSongs } from '../src/api/saavn';
import { searchSongsWithFallback } from '../src/api/engineFallback';
import { usePlayer } from '../src/store/player';
import { useBottomInsetPadding, useScale } from '../src/theme/layout';
import { FONT_BOLD, FONT_MED } from '../src/theme/fonts';

/** Explore — artwork-backed mood grid: art + colour wash + label. */
export default function Explore() {
  const [art, setArt] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState<string | null>(null);
  const playSong = usePlayer((s) => s.playSong);
  const k = useScale();
  const bottomPad = useBottomInsetPadding();
  const { width } = useWindowDimensions();

  const pad = 20 * k;
  const gap = 13 * k;
  const cols = width >= 900 ? 4 : width >= 620 ? 3 : 2;
  const tileSize = Math.floor((width - pad * 2 - gap * (cols - 1)) / cols);

  useEffect(() => {
    let alive = true;
    (async () => {
      const results = await Promise.allSettled(MOODS.map((m) => searchSongs(m.query, 2)));
      if (!alive) return;
      const map: Record<string, string> = {};
      results.forEach((r, i) => {
        if (r.status === 'fulfilled' && r.value[0]?.artwork) map[MOODS[i].label] = r.value[0].artwork;
      });
      setArt(map);
    })();
    return () => { alive = false; };
  }, []);

  const start = async (mood: (typeof MOODS)[number]) => {
    setLoading(mood.label);
    try {
      const songs = await searchSongsWithFallback(mood.query, 15);
      if (songs.length) playSong(songs[0], songs, mood.label);
    } finally {
      setLoading(null);
    }
  };

  return (
    <ScrollView style={s.scroll} contentContainerStyle={{ padding: pad, paddingTop: 16 * k, paddingBottom: bottomPad }} showsVerticalScrollIndicator={false}>
      <Text style={{ fontFamily: FONT_BOLD, fontSize: 36 * k, color: '#FFFFFF', marginBottom: 18 * k }}>Explore</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap }}>
        {MOODS.map((m) => (
          <Pressable
            key={m.label}
            testID={`explore-mood-${m.label.toLowerCase()}`}
            onPress={() => start(m)}
            style={({ pressed }) => [
              { width: tileSize, height: tileSize, borderRadius: 13 * k, overflow: 'hidden', backgroundColor: 'rgba(255,255,255,0.05)', padding: 12 * k, justifyContent: 'space-between' },
              pressed && { opacity: 0.85 },
            ]}
          >
            {art[m.label] ? <Image source={{ uri: art[m.label] }} style={StyleSheet.absoluteFill} contentFit="cover" transition={200} /> : null}
            <LinearGradient
              colors={[`${m.color}F2`, `${m.color}B3`, `${m.color}33`]}
              locations={[0, 0.45, 1]}
              start={{ x: 0, y: 0.5 }}
              end={{ x: 1, y: 0.5 }}
              style={StyleSheet.absoluteFill}
            />
            <Text style={{ fontFamily: FONT_BOLD, fontSize: 17 * k, color: '#FFFFFF' }}>{m.label}</Text>
            <Text style={{ fontFamily: FONT_MED, fontSize: 11 * k, color: 'rgba(255,255,255,0.85)' }}>
              {loading === m.label ? 'Loading…' : m.query.split(' ').slice(0, 3).join(' ')}
            </Text>
          </Pressable>
        ))}
      </View>
    </ScrollView>
  );
}

const s = StyleSheet.create({
  scroll: { flex: 1, backgroundColor: '#000000' },
});
