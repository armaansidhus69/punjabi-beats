import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import Svg, { Path } from 'react-native-svg';
import { type Song } from '../src/api/saavn';
import { searchSongsWithFallback } from '../src/api/engineFallback';
import { usePlayer } from '../src/store/player';
import { SongListRow } from '../src/components/SongListRow';
import { OptionsSheet } from '../src/components/OptionsSheet';
import { useBottomInsetPadding, useScale } from '../src/theme/layout';
import { FONT_BOLD, FONT_MED, FONT_SEMI } from '../src/theme/fonts';
import { UI } from '../src/theme/glass';

/** Artist screen — lists all songs by the tapped artist with Play all & Shuffle. */
export default function Artist() {
  const params = useLocalSearchParams<{ name?: string }>();
  const rawName = typeof params.name === 'string' ? params.name.trim() : '';
  const queryName = rawName.split(',')[0]?.trim() || rawName;

  const [songs, setSongs] = useState<Song[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<Song | null>(null);

  const playSong = usePlayer((s) => s.playSong);
  const k = useScale();
  const bottomPad = useBottomInsetPadding();

  const load = useCallback(() => {
    if (!queryName) {
      setSongs([]);
      setLoading(false);
      return;
    }
    const ac = new AbortController();
    setLoading(true);
    setError(null);
    searchSongsWithFallback(queryName, 40, ac.signal)
      .then((res) => {
        if (!ac.signal.aborted) setSongs(res);
      })
      .catch(() => {
        if (!ac.signal.aborted) {
          setSongs([]);
          setError('Could not load artist songs. Check your connection and retry.');
        }
      })
      .finally(() => {
        if (!ac.signal.aborted) setLoading(false);
      });
    return () => ac.abort();
  }, [queryName]);

  useEffect(() => {
    const cancel = load();
    return cancel;
  }, [load]);

  const playAll = () => {
    if (!songs.length) return;
    playSong(songs[0], songs, queryName);
  };

  const shufflePlay = () => {
    if (!songs.length) return;
    const copy = [...songs];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    playSong(copy[0], copy, queryName);
  };

  return (
    <View style={s.root}>
      <FlatList
        data={songs}
        keyExtractor={(item) => item.id}
        contentContainerStyle={{ padding: 20 * k, paddingTop: 14 * k, paddingBottom: bottomPad }}
        showsVerticalScrollIndicator={false}
        ListHeaderComponent={
          <View style={{ marginBottom: 14 * k }}>
            <Pressable
              hitSlop={10}
              accessibilityLabel="Back"
              onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
              style={({ pressed }) => [
                s.backBtn,
                { height: 36 * k, paddingHorizontal: 12 * k, borderRadius: 999, gap: 4 * k, marginBottom: 14 * k },
                pressed && { opacity: 0.75 },
              ]}
            >
              <Svg width={16 * k} height={16 * k} viewBox="0 0 24 24">
                <Path d="M15 18l-6-6 6-6" stroke="#FFFFFF" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" fill="none" />
              </Svg>
              <Text style={{ fontFamily: FONT_MED, fontSize: 14 * k, color: UI.text }}>Back</Text>
            </Pressable>

            <Text testID="artist-screen-title" numberOfLines={2} style={{ fontFamily: FONT_BOLD, fontSize: 30 * k, color: UI.text }}>
              {rawName || 'Artist'}
            </Text>
            <Text style={{ fontFamily: FONT_MED, fontSize: 13 * k, color: UI.muted, marginTop: 4 * k }}>
              {loading ? 'Loading songs…' : `${songs.length} songs`}
            </Text>

            {songs.length > 0 && (
              <View style={{ flexDirection: 'row', gap: 10 * k, marginTop: 16 * k }}>
                <Pressable
                  testID="artist-play-all"
                  onPress={playAll}
                  style={({ pressed }) => [s.primaryPill, { paddingHorizontal: 18 * k, paddingVertical: 10 * k }, pressed && { opacity: 0.85 }]}
                >
                  <Text style={{ fontFamily: FONT_SEMI, fontSize: 14 * k, color: UI.primaryText }}>Play all</Text>
                </Pressable>
                <Pressable
                  testID="artist-shuffle"
                  onPress={shufflePlay}
                  style={({ pressed }) => [s.secondaryPill, { paddingHorizontal: 18 * k, paddingVertical: 10 * k }, pressed && { opacity: 0.75 }]}
                >
                  <Text style={{ fontFamily: FONT_SEMI, fontSize: 14 * k, color: UI.text }}>Shuffle</Text>
                </Pressable>
              </View>
            )}
          </View>
        }
        renderItem={({ item }) => (
          <SongListRow song={item} queue={songs} from={queryName} onOptions={setSelected} />
        )}
        ListEmptyComponent={
          loading ? (
            <ActivityIndicator color="#FFFFFF" style={{ marginTop: 32 * k }} />
          ) : error ? (
            <View style={{ marginTop: 20 * k, gap: 10 * k, alignItems: 'flex-start' }}>
              <Text style={{ fontFamily: FONT_MED, fontSize: 14 * k, color: UI.danger }}>{error}</Text>
              <Pressable
                onPress={load}
                style={({ pressed }) => [s.secondaryPill, { paddingHorizontal: 16 * k, paddingVertical: 8 * k }, pressed && { opacity: 0.75 }]}
              >
                <Text style={{ fontFamily: FONT_SEMI, fontSize: 13 * k, color: UI.text }}>Retry</Text>
              </Pressable>
            </View>
          ) : (
            <Text style={{ fontFamily: FONT_MED, fontSize: 14 * k, color: UI.muted, marginTop: 20 * k }}>
              No songs found for "{queryName}".
            </Text>
          )
        }
      />

      <OptionsSheet song={selected} onClose={() => setSelected(null)} />
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#000000' },
  backBtn: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: UI.pillBg,
    borderWidth: 1,
    borderColor: UI.cardBorder,
  },
  primaryPill: {
    borderRadius: 999,
    backgroundColor: UI.primaryBg,
  },
  secondaryPill: {
    borderRadius: 999,
    backgroundColor: UI.pillBg,
    borderWidth: 1,
    borderColor: UI.border,
  },
});
