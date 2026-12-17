import { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { MOODS, type Song } from '../src/api/saavn';
import { searchSongsWithFallback } from '../src/api/engineFallback';

const LIVE_PUNJABI_FM: { id: string; name: string; sub: string; streamUrl: string }[] = [
  { id: 'fm_punjabi_usa', name: 'Punjabi Radio USA', sub: '24/7 Live Punjabi Hits', streamUrl: 'https://s2.voscast.com:9488/stream' },
  { id: 'fm_dhol_radio', name: 'Dhol Radio', sub: 'Non-stop Bhangra & Beats', streamUrl: 'https://radio.dholradio.co:8000/radio.mp3' },
  { id: 'fm_humsafar', name: 'Radio Humsafar', sub: 'Punjabi & Desi Classics', streamUrl: 'https://streaming.radio.co/s8d0681f9b/listen' },
  { id: 'fm_bolly_punjabi', name: 'Punjabi Tadka FM', sub: 'Trending Punjabi & Pop', streamUrl: 'https://stream.zeno.fm/0r0xa792kwzuv' },
];

const ARTIST_MIXES: { label: string; query: string; color: string }[] = [
  { label: 'Sidhu Moose Wala', query: 'Sidhu Moose Wala', color: '#FF453A' },
  { label: 'Diljit Dosanjh', query: 'Diljit Dosanjh', color: '#FF9F0A' },
  { label: 'Karan Aujla', query: 'Karan Aujla', color: '#30D158' },
  { label: 'AP Dhillon', query: 'AP Dhillon', color: '#64D2FF' },
  { label: 'Arjan Dhillon', query: 'Arjan Dhillon', color: '#BF5AF2' },
  { label: 'Shubh', query: 'Shubh punjabi', color: '#FF375F' },
];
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

      <Text style={{ fontFamily: FONT_SEMI, fontSize: 20 * k, color: '#FFFFFF', marginBottom: 12 * k }}>Live Punjabi FM</Text>
      <View style={{ gap: 10 * k, marginBottom: 26 * k }}>
        {LIVE_PUNJABI_FM.map((st) => (
          <Pressable
            key={st.id}
            testID={`radio-fm-${st.id}`}
            onPress={() =>
              playSong(
                {
                  id: st.id,
                  title: st.name,
                  artist: st.sub,
                  album: 'Live FM',
                  duration: 0,
                  artwork: '',
                  streamUrl: st.streamUrl,
                },
                [],
                'Live FM',
              )
            }
            style={({ pressed }) => [
              {
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
                borderRadius: 14 * k,
                backgroundColor: 'rgba(255,255,255,0.06)',
                borderWidth: 1,
                borderColor: 'rgba(255,255,255,0.08)',
                paddingHorizontal: 16 * k,
                paddingVertical: 13 * k,
              },
              pressed && { opacity: 0.8 },
            ]}
          >
            <View style={{ flex: 1 }}>
              <Text style={{ fontFamily: FONT_SEMI, fontSize: 15 * k, color: '#FFFFFF' }}>{st.name}</Text>
              <Text style={{ fontFamily: FONT_MED, fontSize: 12.5 * k, color: '#8E8E93', marginTop: 2 * k }}>{st.sub}</Text>
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 * k, backgroundColor: 'rgba(255,69,58,0.18)', paddingHorizontal: 10 * k, paddingVertical: 5 * k, borderRadius: 999 }}>
              <View style={{ width: 7 * k, height: 7 * k, borderRadius: 4 * k, backgroundColor: '#FF453A' }} />
              <Text style={{ fontFamily: FONT_SEMI, fontSize: 11 * k, color: '#FF6961' }}>LIVE</Text>
            </View>
          </Pressable>
        ))}
      </View>

      <Text style={{ fontFamily: FONT_SEMI, fontSize: 20 * k, color: '#FFFFFF', marginBottom: 12 * k }}>Artist radio mixes</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 * k, marginBottom: 26 * k }}>
        {ARTIST_MIXES.map((a) => {
          const busy = loadingMood === a.label;
          return (
            <Pressable
              key={a.label}
              disabled={Boolean(loadingMood)}
              onPress={() => startRadio(a.query, a.label)}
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
                <View style={{ width: 8 * k, height: 8 * k, borderRadius: 4 * k, backgroundColor: a.color }} />
              )}
              <Text style={{ fontFamily: FONT_MED, fontSize: 14 * k, color: '#FFFFFF' }}>
                {busy ? 'Loading…' : a.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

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
