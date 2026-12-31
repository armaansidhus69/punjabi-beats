import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Path } from 'react-native-svg';
import type { Song } from '../src/api/saavn';
import { searchSongsWithFallback } from '../src/api/engineFallback';
import { OptionsSheet } from '../src/components/OptionsSheet';
import { SongListRow } from '../src/components/SongListRow';
import { usePlayer } from '../src/store/player';
import { useBottomInsetPadding, useScale } from '../src/theme/layout';
import { FONT_BOLD, FONT_MED, FONT_SEMI } from '../src/theme/fonts';

export default function MoodDetailScreen() {
  const params = useLocalSearchParams<{ label?: string; query?: string; color?: string }>();
  const label = typeof params.label === 'string' && params.label.trim() ? params.label.trim() : 'Mood';
  const query = typeof params.query === 'string' && params.query.trim() ? params.query.trim() : label;
  const accent = typeof params.color === 'string' && params.color.trim() ? params.color.trim() : '#7C3AED';

  const [songs, setSongs] = useState<Song[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedSong, setSelectedSong] = useState<Song | null>(null);

  const playSong = usePlayer((s) => s.playSong);
  const k = useScale();
  const bottomPad = useBottomInsetPadding();

  const load = useCallback(() => {
    const ac = new AbortController();
    setLoading(true);
    setError(null);
    searchSongsWithFallback(query, 24, ac.signal)
      .then((res) => {
        if (!ac.signal.aborted) setSongs(res);
      })
      .catch(() => {
        if (!ac.signal.aborted) {
          setSongs([]);
          setError('Could not load tracks for this category.');
        }
      })
      .finally(() => {
        if (!ac.signal.aborted) setLoading(false);
      });
    return () => ac.abort();
  }, [query]);

  useEffect(() => load(), [load]);

  const featuredPlaylists = useMemo(() => {
    if (songs.length === 0) return [];
    const chunks: { id: string; title: string; subtitle: string; songs: Song[] }[] = [
      { id: 'essentials', title: `${label} Essentials`, subtitle: 'Curated top picks', songs: songs.slice(0, 10) },
      { id: 'mix', title: `${label} Mix`, subtitle: 'Fresh rotation', songs: songs.slice(5, 16).length ? songs.slice(5, 16) : songs },
      { id: 'deep', title: `${label} Deep Cuts`, subtitle: 'Extended session', songs: [...songs].reverse().slice(0, 10) },
    ];
    return chunks.filter((c) => c.songs.length > 0);
  }, [songs, label]);

  return (
    <View style={s.screen}>
      <FlatList
        data={songs}
        keyExtractor={(item, idx) => `${item.id}-${idx}`}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: bottomPad }}
        ListHeaderComponent={
          <View>
            <LinearGradient
              colors={[`${accent}CC`, `${accent}44`, '#000000']}
              style={{ padding: 20 * k, paddingTop: 28 * k, paddingBottom: 22 * k }}
            >
              <Pressable
                testID="mood-detail-back"
                onPress={() => router.back()}
                style={({ pressed }) => [
                  {
                    width: 38 * k,
                    height: 38 * k,
                    borderRadius: 19 * k,
                    backgroundColor: 'rgba(255,255,255,0.14)',
                    alignItems: 'center',
                    justifyContent: 'center',
                    marginBottom: 16 * k,
                  },
                  pressed && { opacity: 0.75 },
                ]}
              >
                <Svg width={18 * k} height={18 * k} viewBox="0 0 24 24">
                  <Path d="M15 18l-6-6 6-6" stroke="#FFFFFF" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" fill="none" />
                </Svg>
              </Pressable>

              <Text style={{ fontFamily: FONT_BOLD, fontSize: 34 * k, color: '#FFFFFF' }}>{label}</Text>
              <Text style={{ fontFamily: FONT_MED, fontSize: 13 * k, color: 'rgba(255,255,255,0.78)', marginTop: 4 * k }}>
                {loading ? 'Loading category…' : `${songs.length} songs · Featured playlists`}
              </Text>

              {songs.length > 0 && (
                <View style={{ flexDirection: 'row', gap: 10 * k, marginTop: 16 * k }}>
                  <Pressable
                    onPress={() => playSong(songs[0], songs, label)}
                    style={({ pressed }) => [
                      { paddingHorizontal: 20 * k, paddingVertical: 10 * k, borderRadius: 999, backgroundColor: '#FFFFFF' },
                      pressed && { opacity: 0.85 },
                    ]}
                  >
                    <Text style={{ fontFamily: FONT_SEMI, fontSize: 14 * k, color: '#111111' }}>Play all</Text>
                  </Pressable>
                  <Pressable
                    onPress={() => {
                      const shuffled = [...songs].sort(() => Math.random() - 0.5);
                      playSong(shuffled[0], shuffled, label);
                    }}
                    style={({ pressed }) => [
                      { paddingHorizontal: 20 * k, paddingVertical: 10 * k, borderRadius: 999, backgroundColor: 'rgba(255,255,255,0.14)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.22)' },
                      pressed && { opacity: 0.85 },
                    ]}
                  >
                    <Text style={{ fontFamily: FONT_SEMI, fontSize: 14 * k, color: '#FFFFFF' }}>Shuffle</Text>
                  </Pressable>
                </View>
              )}
            </LinearGradient>

            {loading && <ActivityIndicator size="large" color="#FFFFFF" style={{ marginVertical: 28 * k }} />}
            {error && !loading && (
              <Text style={{ fontFamily: FONT_MED, fontSize: 14 * k, color: '#FF6961', paddingHorizontal: 20 * k, marginBottom: 16 * k }}>
                {error}
              </Text>
            )}

            {featuredPlaylists.length > 0 && (
              <View style={{ marginBottom: 24 * k }}>
                <Text style={{ fontFamily: FONT_SEMI, fontSize: 19 * k, color: '#FFFFFF', paddingHorizontal: 20 * k, marginBottom: 12 * k }}>
                  Featured playlists
                </Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 12 * k, paddingHorizontal: 20 * k }}>
                  {featuredPlaylists.map((pl) => {
                    const art = pl.songs.find((x) => x.artwork)?.artwork;
                    return (
                      <Pressable
                        key={pl.id}
                        testID={`mood-featured-playlist-${pl.id}`}
                        onPress={() => playSong(pl.songs[0], pl.songs, pl.title)}
                        style={({ pressed }) => [{ width: 152 * k }, pressed && { opacity: 0.82 }]}
                      >
                        <View style={{ width: 152 * k, height: 152 * k, borderRadius: 14 * k, overflow: 'hidden', backgroundColor: 'rgba(255,255,255,0.08)' }}>
                          {art ? <Image source={{ uri: art }} style={StyleSheet.absoluteFill} contentFit="cover" /> : null}
                        </View>
                        <Text numberOfLines={1} style={{ fontFamily: FONT_SEMI, fontSize: 14 * k, color: '#FFFFFF', marginTop: 8 * k }}>
                          {pl.title}
                        </Text>
                        <Text numberOfLines={1} style={{ fontFamily: FONT_MED, fontSize: 12 * k, color: '#8E8E93', marginTop: 2 * k }}>
                          {`${pl.subtitle} · ${pl.songs.length} tracks`}
                        </Text>
                      </Pressable>
                    );
                  })}
                </ScrollView>
              </View>
            )}

            {songs.length > 0 && (
              <Text style={{ fontFamily: FONT_SEMI, fontSize: 19 * k, color: '#FFFFFF', paddingHorizontal: 20 * k, marginBottom: 8 * k }}>
                Songs
              </Text>
            )}
          </View>
        }
        renderItem={({ item }) => (
          <View style={{ paddingHorizontal: 20 * k }}>
            <SongListRow song={item} queue={songs} from={label} onOptions={setSelectedSong} showDuration />
          </View>
        )}
      />
      <OptionsSheet song={selectedSong} onClose={() => setSelectedSong(null)} />
    </View>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#000000' },
});
