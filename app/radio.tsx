import { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { MOODS, type Song } from '../src/api/saavn';
import { searchSongsWithFallback } from '../src/api/engineFallback';
import { usePlayer } from '../src/store/player';
import { useLibrary } from '../src/store/library';
import { SongListRow } from '../src/components/SongListRow';
import { OptionsSheet } from '../src/components/OptionsSheet';
import { useBottomInsetPadding, useScale } from '../src/theme/layout';
import { FONT_BOLD, FONT_MED, FONT_SEMI } from '../src/theme/fonts';

/** Radio — start an endless AutoDJ radio from a recent song or a mood. */
export default function Radio() {
  const playSong = usePlayer((s) => s.playSong);
  const autoplay = usePlayer((s) => s.autoplay);
  const setAutoplay = usePlayer((s) => s.setAutoplay);
  const recent = useLibrary((s) => s.recent);
  const k = useScale();
  const bottomPad = useBottomInsetPadding();

  const [loadingMood, setLoadingMood] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<Song | null>(null);

  const startRadio = async (query: string, from: string) => {
    if (loadingMood) return;
    setLoadingMood(from);
    setError(null);
    try {
      const songs = await searchSongsWithFallback(query, 15);
      if (songs.length) playSong(songs[0], songs, `Radio · ${from}`);
      else setError(`No tracks found for ${from}. Try another mood.`);
    } catch {
      setError(`Could not start ${from} radio. Check your connection and try again.`);
    } finally {
      setLoadingMood(null);
    }
  };

  return (
    <ScrollView style={s.scroll} contentContainerStyle={{ padding: 20 * k, paddingTop: 16 * k, paddingBottom: bottomPad }} showsVerticalScrollIndicator={false}>
      <Text style={{ fontFamily: FONT_BOLD, fontSize: 36 * k, color: '#FFFFFF', marginBottom: 18 * k }}>Radio</Text>

      <View style={{ borderRadius: 16 * k, backgroundColor: 'rgba(255,255,255,0.05)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.08)', padding: 18 * k, marginBottom: 26 * k }}>
        <Text style={{ fontFamily: FONT_SEMI, fontSize: 19 * k, color: '#FFFFFF' }}>AutoPlay</Text>
        <Text style={{ fontFamily: FONT_MED, fontSize: 13 * k, color: '#8E8E93', marginTop: 4 * k }}>Endless queue of similar music, picked to play next.</Text>
        <Pressable
          onPress={() => setAutoplay(!autoplay)}
          style={({ pressed }) => [{ alignSelf: 'flex-start', borderRadius: 999, backgroundColor: autoplay ? '#FFFFFF' : 'rgba(255,255,255,0.10)', paddingHorizontal: 16 * k, paddingVertical: 9 * k, marginTop: 14 * k }, pressed && { opacity: 0.8 }]}
        >
          <Text style={{ fontFamily: FONT_SEMI, fontSize: 14 * k, color: autoplay ? '#111111' : '#FFFFFF' }}>{autoplay ? 'On' : 'Off'}</Text>
        </Pressable>
      </View>

      {recent.length > 0 && (
        <View style={{ marginBottom: 26 * k }}>
          <Text style={{ fontFamily: FONT_SEMI, fontSize: 20 * k, color: '#FFFFFF', marginBottom: 8 * k }}>Start from recent</Text>
          {recent.slice(0, 5).map((song) => (
            <SongListRow key={song.id} song={song} queue={recent} from="Radio" onOptions={setSelected} />
          ))}
        </View>
      )}

      <Text style={{ fontFamily: FONT_SEMI, fontSize: 20 * k, color: '#FFFFFF', marginBottom: 12 * k }}>Start from mood</Text>
      {error && (
        <Text style={{ fontFamily: FONT_MED, fontSize: 13 * k, color: '#FF6961', marginBottom: 10 * k }}>{error}</Text>
      )}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 * k }}>
        {MOODS.slice(0, 6).map((m) => {
          const busy = loadingMood === m.label;
          return (
            <Pressable
              key={m.label}
              disabled={Boolean(loadingMood)}
              onPress={() => startRadio(m.query, m.label)}
              style={({ pressed }) => [
                {
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 9 * k,
                  borderRadius: 13 * k,
                  backgroundColor: 'rgba(255,255,255,0.06)',
                  borderWidth: 1,
                  borderColor: 'rgba(255,255,255,0.08)',
                  paddingHorizontal: 14 * k,
                  paddingVertical: 11 * k,
                },
                Boolean(loadingMood) && !busy && { opacity: 0.55 },
                pressed && { opacity: 0.8 },
              ]}
            >
              {busy ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <View style={{ width: 8 * k, height: 8 * k, borderRadius: 4 * k, backgroundColor: m.color }} />
              )}
              <Text style={{ fontFamily: FONT_MED, fontSize: 14 * k, color: '#FFFFFF' }}>
                {busy ? 'Loading…' : m.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <OptionsSheet song={selected} onClose={() => setSelected(null)} />
    </ScrollView>
  );
}

const s = StyleSheet.create({
  scroll: { flex: 1, backgroundColor: '#000000' },
});
