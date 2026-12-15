import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import Svg, { Circle, Path } from 'react-native-svg';
import { type Song } from '../src/api/saavn';
import { searchSongsWithFallback } from '../src/api/engineFallback';
import { SongListRow } from '../src/components/SongListRow';
import { OptionsSheet } from '../src/components/OptionsSheet';
import { useBottomInsetPadding, useScale } from '../src/theme/layout';
import { FONT_MED, FONT_SEMI } from '../src/theme/fonts';

const CHIPS = ['Diljit', 'AP Dhillon', 'Karan Aujla', 'Sidhu Moose Wala', 'Shubh', 'Guru Randhawa'];

export default function Search() {
  const params = useLocalSearchParams<{ q?: string }>();
  const [query, setQuery] = useState(typeof params.q === 'string' ? params.q : '');
  const [results, setResults] = useState<Song[]>([]);
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<Song | null>(null);
  const abort = useRef<AbortController | null>(null);
  const k = useScale();
  const bottomPad = useBottomInsetPadding();

  const run = (q: string) => {
    abort.current?.abort();
    if (!q.trim()) {
      setLoading(false);
      setError(null);
      return;
    }
    const ac = new AbortController();
    abort.current = ac;
    setLoading(true);
    setError(null);
    setSearched(q);
    searchSongsWithFallback(q, 30, ac.signal)
      .then((res) => {
        if (!ac.signal.aborted) setResults(res);
      })
      .catch((err) => {
        if (ac.signal.aborted || (err instanceof Error && err.name === 'AbortError')) return;
        setResults([]);
        setError('Could not reach music search. Check your connection and retry.');
      })
      .finally(() => {
        if (!ac.signal.aborted) setLoading(false);
      });
  };

  useEffect(() => {
    if (typeof params.q === 'string' && params.q.trim()) {
      setQuery(params.q);
    }
  }, [params.q]);

  useEffect(() => {
    const t = setTimeout(() => run(query), 450);
    return () => clearTimeout(t);
  }, [query]);

  const clearQuery = () => {
    abort.current?.abort();
    setQuery('');
    setResults([]);
    setSearched('');
    setError(null);
    setLoading(false);
  };

  return (
    <ScrollView
      style={s.scroll}
      contentContainerStyle={{ padding: 20 * k, paddingTop: 16 * k, paddingBottom: bottomPad }}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
    >
      <Text style={{ fontFamily: FONT_SEMI, fontSize: 36 * k, color: '#FFFFFF', marginBottom: 16 * k }}>Search</Text>

      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 * k, height: 44 * k, borderRadius: 999, backgroundColor: 'rgba(255,255,255,0.06)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.09)', paddingHorizontal: 14 * k }}>
        <Svg width={18 * k} height={18 * k} viewBox="0 0 24 24">
          <Circle cx="11" cy="11" r="7" stroke="#8E8E93" strokeWidth={2} fill="none" />
          <Path d="M20 20l-4-4" stroke="#8E8E93" strokeWidth={2} strokeLinecap="round" />
        </Svg>
        <TextInput
          testID="search-input"
          style={[
            { flex: 1, fontFamily: FONT_MED, fontSize: 16 * k, color: '#FFFFFF', padding: 0 },
            Platform.OS === 'web' ? ({ outlineStyle: 'none', outlineWidth: 0 } as object) : null,
          ]}
          value={query}
          onChangeText={setQuery}
          placeholder="Songs, artists, albums"
          placeholderTextColor="#8E8E93"
          autoFocus={false}
        />
        {loading && <ActivityIndicator color="#FFFFFF" size="small" />}
        {!loading && query.length > 0 && (
          <Pressable
            hitSlop={10}
            testID="search-clear"
            accessibilityLabel="Clear search"
            onPress={clearQuery}
            style={({ pressed }) => [
              { width: 22 * k, height: 22 * k, borderRadius: 11 * k, backgroundColor: 'rgba(255,255,255,0.10)', alignItems: 'center', justifyContent: 'center' },
              pressed && { opacity: 0.7 },
            ]}
          >
            <Svg width={12 * k} height={12 * k} viewBox="0 0 24 24">
              <Path d="M6 6l12 12M18 6L6 18" stroke="#FFFFFF" strokeWidth={2.4} strokeLinecap="round" />
            </Svg>
          </Pressable>
        )}
      </View>

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 * k, marginTop: 14 * k }}>
        {CHIPS.map((c) => (
          <Pressable
            key={c}
            onPress={() => setQuery(c)}
            style={({ pressed }) => [{ borderRadius: 999, backgroundColor: 'rgba(255,255,255,0.06)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.09)', paddingHorizontal: 14 * k, paddingVertical: 8 * k }, pressed && { opacity: 0.75 }]}
          >
            <Text style={{ fontFamily: FONT_MED, fontSize: 13 * k, color: '#FFFFFF' }}>{c}</Text>
          </Pressable>
        ))}
      </View>

      {error && !loading && (
        <View style={{ marginTop: 24 * k, gap: 10 * k, alignItems: 'flex-start' }}>
          <Text style={{ fontFamily: FONT_MED, fontSize: 14 * k, color: '#FF6961' }}>{error}</Text>
          <Pressable
            onPress={() => run(query)}
            style={({ pressed }) => [{ borderRadius: 999, backgroundColor: 'rgba(255,255,255,0.08)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.14)', paddingHorizontal: 16 * k, paddingVertical: 8 * k }, pressed && { opacity: 0.75 }]}
          >
            <Text style={{ fontFamily: FONT_SEMI, fontSize: 13 * k, color: '#FFFFFF' }}>Retry</Text>
          </Pressable>
        </View>
      )}

      {!error && searched && !loading && results.length === 0 && (
        <Text style={{ fontFamily: FONT_MED, fontSize: 14 * k, color: '#8E8E93', marginTop: 24 * k }}>No results for "{searched}". Try another search.</Text>
      )}

      {results.length > 0 && (
        <View style={{ marginTop: 20 * k }}>
          {results.map((song) => (
            <SongListRow key={song.id} song={song} queue={results} from="Search" onOptions={setSelected} />
          ))}
        </View>
      )}

      <OptionsSheet song={selected} onClose={() => setSelected(null)} />
    </ScrollView>
  );
}

const s = StyleSheet.create({
  scroll: { flex: 1, backgroundColor: '#000000' },
});
