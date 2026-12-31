import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Animated, FlatList, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import Svg, { Circle, Path } from 'react-native-svg';
import { type Song } from '../src/api/saavn';
import { searchSongsWithFallback } from '../src/api/engineFallback';
import { SongListRow } from '../src/components/SongListRow';
import { OptionsSheet } from '../src/components/OptionsSheet';
import { useLibrary } from '../src/store/library';
import { MAX_SEARCH_HISTORY, useSearchHistory } from '../src/store/searchHistory';
import { useUi } from '../src/store/ui';
import { useBottomInsetPadding, useScale } from '../src/theme/layout';
import { FONT_MED, FONT_SEMI } from '../src/theme/fonts';
import { SPRING_SMALL } from '../src/theme/motionConfig';
import { useReducedMotion } from '../src/theme/useReducedMotion';

type SearchScope = 'youtube' | 'library' | 'addons';

const CHIPS = ['Diljit', 'AP Dhillon', 'Karan Aujla', 'Sidhu Moose Wala', 'Shubh', 'Guru Randhawa'];

const NOISE_TAG_RE = /\s*[\(\[](?:from\s+["'“”]?[^)\]]*["'“”]?|official\s+(?:music\s+)?(?:video|audio|lyric(?:s|al)?)|lyrics?|lyrical|full\s+(?:song|video|audio)|audio|video|music\s+video|hd|4k|visualizer)[\)\]]/gi;
const VARIANT_RE = /\b(slowed|reverb|remix|lo-?fi|acoustic|live|unplugged|sped\s*up|nightcore|instrumental|karaoke|mashup|version)\b/gi;

function cleanSongTitle(raw: string): string {
  return raw
    .split('|')[0]
    .replace(NOISE_TAG_RE, '')
    .replace(/\s+/g, ' ')
    .trim();
}

const FAN_CHANNEL_RE = /\b(creations?|edits?|creator|muze|lyrics?\b|status|shorts|reverb|slowed|lo-?fi|fan\s*page|unofficial|jukebox|compilation)\b/i;

function isNoisyYouTubeResult(song: Song): boolean {
  const isYt = song.id.startsWith('yt:');
  if (!isYt) return false;
  if (FAN_CHANNEL_RE.test(song.artist || '')) return true;
  if (/\bsong'?s\s*\|/i.test(song.title)) return true;
  if (/\b(official\s+(?:visualis?er|lyric|video)|\[lyrics?\]|\(lyrics?\))\b/i.test(song.title)) return true;
  return false;
}

function dedupeSearchSongs(list: Song[]): Song[] {
  // Prioritize clean official tracks (non-yt / JioSaavn) ahead of raw YouTube video uploads.
  const ranked = [...list].sort((a, b) => {
    const aYt = a.id.startsWith('yt:') ? 1 : 0;
    const bYt = b.id.startsWith('yt:') ? 1 : 0;
    if (aYt !== bYt) return aYt - bYt;
    const aNoisy = isNoisyYouTubeResult(a) ? 1 : 0;
    const bNoisy = isNoisyYouTubeResult(b) ? 1 : 0;
    return aNoisy - bNoisy;
  });

  const bestByKey = new Map<string, { song: Song; noiseScore: number }>();
  const cleanTitlesSeen = new Set<string>();
  const out: Song[] = [];

  for (const song of ranked) {
    const baseTitle = cleanSongTitle(song.title).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    const primaryArtist = (song.artist || '')
      .split(/,|&|\bfeat\.?\b|\bft\.?\b/i)[0]
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();
    const variants = (baseTitle.match(VARIANT_RE) ?? []).sort().join(',');
    const isYt = song.id.startsWith('yt:');
    const noisy = isNoisyYouTubeResult(song);

    // Only skip duplicate exact matches; keep other versions/artists visible
    const titleVariantKey = `${baseTitle}::${variants}`;
    const key = `${titleVariantKey}::${primaryArtist}`;
    const noiseScore =
      (isYt ? 2 : 0) +
      (noisy ? 3 : 0) +
      (song.title.match(NOISE_TAG_RE)?.length ?? 0) +
      (song.title.includes('|') ? 2 : 0) +
      (/records|music label|official/i.test(song.artist) ? 1 : 0);

    const existing = bestByKey.get(key);
    if (!existing) {
      bestByKey.set(key, { song, noiseScore });
      if (!isYt && !noisy) cleanTitlesSeen.add(titleVariantKey);
      out.push(song);
    } else if (noiseScore < existing.noiseScore) {
      const idx = out.indexOf(existing.song);
      if (idx >= 0) out[idx] = song;
      bestByKey.set(key, { song, noiseScore });
      if (!isYt && !noisy) cleanTitlesSeen.add(titleVariantKey);
    }
  }

  return out;
}

export default function Search() {
  const params = useLocalSearchParams<{ q?: string }>();
  const [query, setQuery] = useState(typeof params.q === 'string' ? params.q : '');
  const [results, setResults] = useState<Song[]>([]);
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<Song | null>(null);
  const [focusedKey, setFocusedKey] = useState<string | null>(null);
  const [scope, setScope] = useState<SearchScope>('youtube');
  const abort = useRef<AbortController | null>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const skipNextDebounceRef = useRef<string | null>(null);

  const history = useSearchHistory((st) => st.history);
  const addQuery = useSearchHistory((st) => st.addQuery);
  const removeQuery = useSearchHistory((st) => st.removeQuery);
  const clearHistory = useSearchHistory((st) => st.clearHistory);

  const k = useScale();
  const bottomPad = useBottomInsetPadding();

  const clearPendingDebounce = () => {
    if (debounceRef.current) {
      clearTimeout(debounceRef.current);
      debounceRef.current = null;
    }
  };

  const run = (q: string, recordOnDebouncedSuccess = false) => {
    abort.current?.abort();
    const trimmed = q.trim();
    if (!trimmed) {
      setResults([]);
      setSearched('');
      setError(null);
      setLoading(false);
      return;
    }
    const ac = new AbortController();
    abort.current = ac;
    setLoading(true);
    setError(null);
    setSearched(trimmed);
    if (scope === 'library') {
      const lib = useLibrary.getState();
      const localTracks = useUi.getState().localTracks;
      const pool: Song[] = [
        ...lib.likes,
        ...lib.recent,
        ...lib.playlists.flatMap((p) => p.songs),
        ...localTracks,
      ];
      const needle = trimmed.toLowerCase();
      const seen = new Set<string>();
      const matched: Song[] = [];
      for (const item of pool) {
        if (seen.has(item.id)) continue;
        if (
          (item.title || '').toLowerCase().includes(needle) ||
          (item.artist || '').toLowerCase().includes(needle) ||
          (item.album || '').toLowerCase().includes(needle)
        ) {
          seen.add(item.id);
          matched.push(item);
        }
      }
      setResults(matched);
      setLoading(false);
      return;
    }
    searchSongsWithFallback(trimmed, 30, ac.signal)
      .then((res) => {
        if (ac.signal.aborted) return;
        const deduped = dedupeSearchSongs(res);
        setResults(deduped);
        if (recordOnDebouncedSuccess && deduped.length > 0 && trimmed.length >= 2) {
          addQuery(trimmed);
        }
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

  const triggerImmediateSearch = (nextRaw: string, syncInput = true) => {
    clearPendingDebounce();
    const trimmed = nextRaw.trim();
    if (!trimmed) {
      skipNextDebounceRef.current = null;
      run('');
      return;
    }
    addQuery(trimmed);
    if (syncInput && nextRaw !== query) {
      skipNextDebounceRef.current = trimmed;
      setQuery(nextRaw);
    }
    run(trimmed, false);
  };

  useEffect(() => {
    if (typeof params.q === 'string' && params.q.trim()) {
      setQuery(params.q);
    }
  }, [params.q]);

  useEffect(() => {
    clearPendingDebounce();
    const trimmed = query.trim();
    if (!trimmed) {
      skipNextDebounceRef.current = null;
      run('');
      return;
    }
    if (skipNextDebounceRef.current === trimmed) {
      skipNextDebounceRef.current = null;
      return;
    }
    debounceRef.current = setTimeout(() => {
      debounceRef.current = null;
      run(trimmed, true);
    }, 220);
    return clearPendingDebounce;
  }, [query, scope]);

  useEffect(() => {
    return () => {
      clearPendingDebounce();
      abort.current?.abort();
    };
  }, []);

  const handleChangeText = (text: string) => {
    skipNextDebounceRef.current = null;
    setQuery(text);
  };

  const clearQuery = () => {
    clearPendingDebounce();
    skipNextDebounceRef.current = null;
    abort.current?.abort();
    setQuery('');
    setResults([]);
    setSearched('');
    setError(null);
    setLoading(false);
  };

  const recordActiveSearch = () => {
    const term = (searched || query).trim();
    if (term) addQuery(term);
  };

  const hasQuery = query.trim().length > 0;
  const visibleHistory = history.slice(0, MAX_SEARCH_HISTORY);

  return (
    <View style={s.scroll}>
      <FlatList
        data={hasQuery ? results : []}
        keyExtractor={(item, idx) => `${item.id}-${idx}`}
        initialNumToRender={12}
        maxToRenderPerBatch={12}
        windowSize={5}
        removeClippedSubviews={Platform.OS !== 'web'}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ padding: 20 * k, paddingTop: 16 * k, paddingBottom: bottomPad }}
        ListHeaderComponent={
          <>
      {/* Top search bar + Profile/Settings button */}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 * k, marginBottom: 14 * k }}>
        <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10 * k, height: 46 * k, borderRadius: 999, backgroundColor: '#1C1C1E', borderWidth: 1, borderColor: 'rgba(255,255,255,0.09)', paddingHorizontal: 15 * k }}>
          <Svg width={18 * k} height={18 * k} viewBox="0 0 24 24">
            <Circle cx="11" cy="11" r="7" stroke="#8E8E93" strokeWidth={2} fill="none" />
            <Path d="M20 20l-4-4" stroke="#8E8E93" strokeWidth={2} strokeLinecap="round" />
          </Svg>
          <TextInput
            testID="search-input"
            accessibilityLabel="Artists, Songs, Lyrics and More"
            style={[
              { flex: 1, fontFamily: FONT_MED, fontSize: 15.5 * k, color: '#FFFFFF', padding: 0 },
              Platform.OS === 'web' ? ({ outlineStyle: 'none', outlineWidth: 0 } as object) : null,
            ]}
            value={query}
            onChangeText={handleChangeText}
            onSubmitEditing={() => triggerImmediateSearch(query, false)}
            returnKeyType="search"
            placeholder="Artists, Songs, Lyrics and More"
            placeholderTextColor="#8E8E93"
            autoFocus={false}
          />
          {loading && <ActivityIndicator color="#FFFFFF" size="small" />}
          {!loading && query.length > 0 && (
            <Pressable
              hitSlop={10}
              testID="search-clear"
              accessibilityRole="button"
              accessibilityLabel="Clear search"
              onPress={clearQuery}
              onFocus={() => setFocusedKey('clear')}
              onBlur={() => setFocusedKey((prev) => (prev === 'clear' ? null : prev))}
              style={({ pressed }) => [
                {
                  width: 24 * k,
                  height: 24 * k,
                  borderRadius: 12 * k,
                  backgroundColor: focusedKey === 'clear' ? 'rgba(255,255,255,0.22)' : 'rgba(255,255,255,0.10)',
                  borderWidth: focusedKey === 'clear' ? 1 : 0,
                  borderColor: '#FFFFFF',
                  alignItems: 'center',
                  justifyContent: 'center',
                },
                pressed && { opacity: 0.7 },
              ]}
            >
              <Svg width={12 * k} height={12 * k} viewBox="0 0 24 24">
                <Path d="M6 6l12 12M18 6L6 18" stroke="#FFFFFF" strokeWidth={2.4} strokeLinecap="round" />
              </Svg>
            </Pressable>
          )}
        </View>

        <Pressable
          accessibilityLabel="Profile"
          onPress={() => router.push('/settings')}
          style={({ pressed }) => [
            {
              width: 46 * k,
              height: 46 * k,
              borderRadius: 23 * k,
              backgroundColor: '#1C1C1E',
              borderWidth: 1,
              borderColor: 'rgba(255,255,255,0.09)',
              alignItems: 'center',
              justifyContent: 'center',
            },
            pressed && { opacity: 0.75 },
          ]}
        >
          <Svg width={20 * k} height={20 * k} viewBox="0 0 24 24">
            <Circle cx="12" cy="8" r="3.5" stroke="#FFFFFF" strokeWidth={1.8} fill="none" />
            <Path d="M5 19c1.5-3 4-4.5 7-4.5s5.5 1.5 7 4.5" stroke="#FFFFFF" strokeWidth={1.8} strokeLinecap="round" fill="none" />
          </Svg>
        </Pressable>
      </View>

      {/* Source segmented pill: YouTube | Library | Addons (spring-gliding pill) */}
      <SearchScopePill scope={scope} onChange={setScope} k={k} />

      {!hasQuery && (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 * k, marginTop: 14 * k }}>
          {CHIPS.map((c) => {
            const chipKey = `chip-${c}`;
            const focused = focusedKey === chipKey;
            return (
              <Pressable
                key={c}
                accessibilityRole="button"
                accessibilityLabel={`Search ${c}`}
                onPress={() => triggerImmediateSearch(c)}
                onFocus={() => setFocusedKey(chipKey)}
                onBlur={() => setFocusedKey((prev) => (prev === chipKey ? null : prev))}
                style={({ pressed }) => [
                  {
                    minHeight: 40 * k,
                    justifyContent: 'center',
                    borderRadius: 999,
                    backgroundColor: focused ? 'rgba(255,255,255,0.14)' : 'rgba(255,255,255,0.06)',
                    borderWidth: 1,
                    borderColor: focused ? '#FFFFFF' : 'rgba(255,255,255,0.09)',
                    paddingHorizontal: 14 * k,
                    paddingVertical: 8 * k,
                  },
                  pressed && { opacity: 0.75 },
                ]}
              >
                <Text style={{ fontFamily: FONT_MED, fontSize: 13 * k, color: '#FFFFFF' }}>{c}</Text>
              </Pressable>
            );
          })}
        </View>
      )}

      {!hasQuery && visibleHistory.length > 0 && (
        <View style={{ marginTop: 22 * k }}>
          <View
            testID="search-history-section"
            style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 * k }}
          >
            <Text style={{ fontFamily: FONT_SEMI, fontSize: 16 * k, color: '#FFFFFF' }}>Recent searches</Text>
            <Pressable
              testID="search-history-clear"
              hitSlop={10}
              accessibilityRole="button"
              accessibilityLabel="Clear search history"
              onPress={clearHistory}
              onFocus={() => setFocusedKey('history-clear')}
              onBlur={() => setFocusedKey((prev) => (prev === 'history-clear' ? null : prev))}
              style={({ pressed }) => [
                {
                  minHeight: 40 * k,
                  paddingHorizontal: 10 * k,
                  borderRadius: 10 * k,
                  justifyContent: 'center',
                  backgroundColor: focusedKey === 'history-clear' ? 'rgba(255,255,255,0.12)' : 'transparent',
                  borderWidth: focusedKey === 'history-clear' ? 1 : 0,
                  borderColor: 'rgba(255,255,255,0.45)',
                },
                pressed && { opacity: 0.7 },
              ]}
            >
              <Text style={{ fontFamily: FONT_MED, fontSize: 13 * k, color: '#8E8E93' }}>Clear all</Text>
            </Pressable>
          </View>

          <View style={{ gap: 4 * k }}>
            {visibleHistory.map((item, idx) => {
              const itemKey = `history-item-${idx}`;
              const removeKey = `history-remove-${idx}`;
              const itemFocused = focusedKey === itemKey;
              const removeFocused = focusedKey === removeKey;
              return (
                <View
                  key={item.query.toLowerCase()}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 8 * k,
                    borderRadius: 12 * k,
                  }}
                >
                  <Pressable
                    testID={`search-history-item-${idx}`}
                    accessibilityRole="button"
                    accessibilityLabel={`Search ${item.query}`}
                    onPress={() => triggerImmediateSearch(item.query)}
                    onFocus={() => setFocusedKey(itemKey)}
                    onBlur={() => setFocusedKey((prev) => (prev === itemKey ? null : prev))}
                    style={({ pressed }) => [
                      {
                        flex: 1,
                        minHeight: 44 * k,
                        flexDirection: 'row',
                        alignItems: 'center',
                        gap: 12 * k,
                        paddingHorizontal: 10 * k,
                        paddingVertical: 8 * k,
                        borderRadius: 12 * k,
                        backgroundColor: itemFocused ? 'rgba(255,255,255,0.10)' : 'transparent',
                        borderWidth: itemFocused ? 1 : 0,
                        borderColor: 'rgba(255,255,255,0.45)',
                      },
                      pressed && { opacity: 0.75 },
                    ]}
                  >
                    <Svg width={16 * k} height={16 * k} viewBox="0 0 24 24">
                      <Circle cx="12" cy="12" r="9" stroke="#8E8E93" strokeWidth={1.9} fill="none" />
                      <Path d="M12 7v5l3 2" stroke="#8E8E93" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" fill="none" />
                    </Svg>
                    <Text numberOfLines={1} style={{ flex: 1, fontFamily: FONT_MED, fontSize: 15 * k, color: '#FFFFFF' }}>
                      {item.query}
                    </Text>
                  </Pressable>

                  <Pressable
                    testID={`search-history-remove-${idx}`}
                    hitSlop={10}
                    accessibilityRole="button"
                    accessibilityLabel={`Remove ${item.query} from search history`}
                    onPress={(e) => {
                      e.stopPropagation?.();
                      removeQuery(item.query);
                    }}
                    onFocus={() => setFocusedKey(removeKey)}
                    onBlur={() => setFocusedKey((prev) => (prev === removeKey ? null : prev))}
                    style={({ pressed }) => [
                      {
                        minWidth: 40 * k,
                        minHeight: 40 * k,
                        borderRadius: 10 * k,
                        alignItems: 'center',
                        justifyContent: 'center',
                        backgroundColor: removeFocused ? 'rgba(255,255,255,0.12)' : 'transparent',
                        borderWidth: removeFocused ? 1 : 0,
                        borderColor: 'rgba(255,255,255,0.45)',
                      },
                      pressed && { opacity: 0.65 },
                    ]}
                  >
                    <Svg width={14 * k} height={14 * k} viewBox="0 0 24 24">
                      <Path d="M6 6l12 12M18 6L6 18" stroke="#8E8E93" strokeWidth={2.1} strokeLinecap="round" />
                    </Svg>
                  </Pressable>
                </View>
              );
            })}
          </View>
        </View>
      )}

      {hasQuery && error && !loading && (
        <View style={{ marginTop: 24 * k, gap: 10 * k, alignItems: 'flex-start' }}>
          <Text style={{ fontFamily: FONT_MED, fontSize: 14 * k, color: '#FF6961' }}>{error}</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Retry search"
            onPress={() => run(query, true)}
            onFocus={() => setFocusedKey('retry')}
            onBlur={() => setFocusedKey((prev) => (prev === 'retry' ? null : prev))}
            style={({ pressed }) => [
              {
                minHeight: 40 * k,
                justifyContent: 'center',
                borderRadius: 999,
                backgroundColor: focusedKey === 'retry' ? 'rgba(255,255,255,0.16)' : 'rgba(255,255,255,0.08)',
                borderWidth: 1,
                borderColor: focusedKey === 'retry' ? '#FFFFFF' : 'rgba(255,255,255,0.14)',
                paddingHorizontal: 16 * k,
                paddingVertical: 8 * k,
              },
              pressed && { opacity: 0.75 },
            ]}
          >
            <Text style={{ fontFamily: FONT_SEMI, fontSize: 13 * k, color: '#FFFFFF' }}>Retry</Text>
          </Pressable>
        </View>
      )}

      {hasQuery && !error && searched && !loading && results.length === 0 && (
        <Text style={{ fontFamily: FONT_MED, fontSize: 14 * k, color: '#8E8E93', marginTop: 24 * k }}>
          No results for "{searched}". Try another search.
        </Text>
      )}
          </>
        }
        renderItem={({ item: song }) => (
          <SongListRow
            song={song}
            queue={results}
            from="Search"
            onPressTrack={recordActiveSearch}
            onOptions={(songItem) => {
              recordActiveSearch();
              setSelected(songItem);
            }}
          />
        )}
      />

      <OptionsSheet song={selected} onClose={() => setSelected(null)} />
    </View>
  );
}

const SCOPE_OPTIONS: { id: SearchScope; label: string }[] = [
  { id: 'youtube', label: 'YouTube' },
  { id: 'library', label: 'Library' },
  { id: 'addons', label: 'Addons' },
];

function SearchScopePill({
  scope,
  onChange,
  k,
}: {
  scope: SearchScope;
  onChange: (next: SearchScope) => void;
  k: number;
}) {
  const reducedMotion = useReducedMotion();
  const [trackW, setTrackW] = useState(0);
  const idx = Math.max(0, SCOPE_OPTIONS.findIndex((o) => o.id === scope));
  const x = useRef(new Animated.Value(0)).current;
  const pad = 4 * k;
  const pillW = trackW > pad * 2 ? (trackW - pad * 2) / SCOPE_OPTIONS.length : 0;

  useEffect(() => {
    if (pillW <= 0) return;
    x.stopAnimation();
    if (reducedMotion) {
      x.setValue(idx * pillW);
      return;
    }
    Animated.spring(x, {
      toValue: idx * pillW,
      ...SPRING_SMALL,
      useNativeDriver: Platform.OS !== 'web',
    }).start();
  }, [idx, pillW, reducedMotion, x]);

  return (
    <View
      onLayout={(e) => setTrackW(e.nativeEvent.layout.width)}
      style={{
        flexDirection: 'row',
        backgroundColor: '#1C1C1E',
        borderRadius: 999,
        padding: pad,
        marginBottom: 8 * k,
        borderWidth: 1,
        borderColor: 'rgba(255,255,255,0.08)',
        position: 'relative',
      }}
    >
      {pillW > 0 && (
        <Animated.View
          pointerEvents="none"
          style={{
            position: 'absolute',
            top: pad,
            bottom: pad,
            left: pad,
            width: pillW,
            borderRadius: 999,
            backgroundColor: 'rgba(255,255,255,0.22)',
            transform: [{ translateX: x }],
          }}
        />
      )}
      {SCOPE_OPTIONS.map((opt) => {
        const active = scope === opt.id;
        return (
          <Pressable
            key={opt.id}
            testID={`search-scope-${opt.id}`}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            onPress={() => onChange(opt.id)}
            style={{
              flex: 1,
              minHeight: 38 * k,
              paddingVertical: 8 * k,
              borderRadius: 999,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Text style={{ fontFamily: FONT_SEMI, fontSize: 13.5 * k, color: active ? '#FFFFFF' : '#A1A1AA' }}>
              {opt.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const s = StyleSheet.create({
  scroll: { flex: 1, backgroundColor: '#000000' },
});
