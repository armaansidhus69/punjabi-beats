import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { searchSongs, type Song } from '../src/api/saavn';
import { SongListRow } from '../src/components/SongListRow';
import { useScale } from '../src/theme/layout';
import { FONT_MED, FONT_SEMI } from '../src/theme/fonts';

const CHIPS = ['Diljit', 'AP Dhillon', 'Karan Aujla', 'Sidhu Moose Wala', 'Shubh', 'Guru Randhawa'];

export default function Search() {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Song[]>([]);
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState('');
  const abort = useRef<AbortController | null>(null);
  const k = useScale();

  const run = (q: string) => {
    abort.current?.abort();
    if (!q.trim()) return;
    const ac = new AbortController();
    abort.current = ac;
    setLoading(true);
    setSearched(q);
    searchSongs(q, 30, ac.signal)
      .then(setResults)
      .catch(() => setResults([]))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    const t = setTimeout(() => run(query), 450);
    return () => clearTimeout(t);
  }, [query]);

  return (
    <ScrollView style={s.scroll} contentContainerStyle={{ padding: 20 * k, paddingTop: 16 * k, paddingBottom: 224 * k }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
      <Text style={{ fontFamily: FONT_SEMI, fontSize: 36 * k, color: '#FFFFFF', marginBottom: 16 * k }}>Search</Text>

      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 * k, height: 44 * k, borderRadius: 999, backgroundColor: '#1C1C1E', paddingHorizontal: 14 * k }}>
        <Svg width={18 * k} height={18 * k} viewBox="0 0 24 24">
          <Circle cx="11" cy="11" r="7" stroke="#8E8E93" strokeWidth={2} fill="none" />
          <Path d="M20 20l-4-4" stroke="#8E8E93" strokeWidth={2} strokeLinecap="round" />
        </Svg>
        <TextInput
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
      </View>

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 * k, marginTop: 14 * k }}>
        {CHIPS.map((c) => (
          <Pressable
            key={c}
            onPress={() => setQuery(c)}
            style={({ pressed }) => [{ borderRadius: 999, backgroundColor: '#1C1C1E', paddingHorizontal: 14 * k, paddingVertical: 8 * k }, pressed && { opacity: 0.75 }]}
          >
            <Text style={{ fontFamily: FONT_MED, fontSize: 13 * k, color: '#FFFFFF' }}>{c}</Text>
          </Pressable>
        ))}
      </View>

      {searched && !loading && results.length === 0 && (
        <Text style={{ fontFamily: FONT_MED, fontSize: 14 * k, color: '#8E8E93', marginTop: 24 * k }}>No results for "{searched}". Try another search.</Text>
      )}

      {results.length > 0 && (
        <View style={{ marginTop: 20 * k }}>
          {results.map((song) => (
            <SongListRow key={song.id} song={song} queue={results} from="Search" />
          ))}
        </View>
      )}
    </ScrollView>
  );
}

const s = StyleSheet.create({
  scroll: { flex: 1, backgroundColor: '#000000' },
});
