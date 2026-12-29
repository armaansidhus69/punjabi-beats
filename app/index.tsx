import { useEffect, useMemo, useState } from 'react';
import { Image } from 'expo-image';
import { ActivityIndicator, FlatList, Modal, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Circle, Path, Polygon } from 'react-native-svg';
import { router } from 'expo-router';
import { fetchHome, searchSongs, type SearchSection, type Song } from '../src/api/saavn';
import { OptionsSheet } from '../src/components/OptionsSheet';
import { SongListRow } from '../src/components/SongListRow';
import { NowPlayingBars } from '../src/components/NowPlayingBars';
import { usePlayer } from '../src/store/player';
import { useLibrary } from '../src/store/library';
import { useListeningHistory } from '../src/store/listeningHistory';
import { buildDailyMixes, type DailyMixDefinition } from '../src/store/dailyMixLogic';
import { hydrateDailyMixSongs } from '../src/store/dailyMix';
import { useUi, type MusicLanguage } from '../src/store/ui';
import { useBottomInsetPadding, useScale } from '../src/theme/layout';
import { FONT_BOLD, FONT_MED, FONT_SEMI } from '../src/theme/fonts';

const RELAX_BY_LANG: Record<MusicLanguage, string[]> = {
  global: ['lofi chill beats', 'soft chill pop', 'acoustic chill'],
  punjabi: ['punjabi lofi chill', 'soft punjabi songs', 'acoustic punjabi'],
  hindi: ['hindi lofi chill', 'soft hindi romantic', 'acoustic bollywood'],
  english: ['english chill pop', 'lofi beats', 'acoustic pop'],
};

const MOOD_FILTERS = [
  { id: 'all', label: 'All', query: '' },
  { id: 'relax', label: 'Relax', query: 'punjabi lofi chill' },
  { id: 'workout', label: 'Workout', query: 'punjabi gym workout' },
  { id: 'party', label: 'Party', query: 'punjabi party dance' },
  { id: 'chill', label: 'Chill', query: 'soft punjabi acoustic' },
  { id: 'focus', label: 'Focus', query: 'instrumental chill beats' },
] as const;

const NOSTALGIA = [
  { label: '00s Bollywood Romance', query: '2000s bollywood romance' },
  { label: '90s Bollywood Dance', query: '90s bollywood dance' },
  { label: 'Retro Disco', query: 'retro disco hits' },
];

/** "[PUNJABI_HITS]" → "Punjabi Hits" */
function prettyLabel(l: string): string {
  return l.replace(/[[\]]/g, '').replace(/_/g, ' ').toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase()).trim();
}

function MoodCard({ k, language, onOpen }: { k: number; language: MusicLanguage; onOpen: (title: string, subtitle: string, songs: Song[]) => void }) {
  const [songs, setSongs] = useState<Song[]>([]);
  useEffect(() => {
    let alive = true;
    const tries = [...(RELAX_BY_LANG[language] ?? RELAX_BY_LANG.global)];
    (async function next() {
      while (alive && tries.length) {
        const q = tries.shift()!;
        try {
          const res = await searchSongs(q, 12);
          if (alive && res.length) { setSongs(res); return; }
        } catch { /* try next seed */ }
      }
    })();
    return () => { alive = false; };
  }, [language]);
  const start = () => {
    if (songs.length) {
      onOpen(
        'Relax',
        language === 'punjabi'
          ? 'Easy, soothing Punjabi beats to slow things down.'
          : 'Easy, soothing beats from around the world.',
        songs,
      );
    }
  };
  return (
    <Pressable
      onPress={start}
      style={({ pressed }) => [
        {
          width: '100%',
          height: 196 * k,
          borderRadius: 16 * k,
          overflow: 'hidden',
          backgroundColor: 'rgba(255,255,255,0.05)',
          justifyContent: 'flex-end',
          padding: 18 * k,
          borderWidth: 1,
          borderColor: 'rgba(255,255,255,0.08)',
        },
        pressed && { opacity: 0.85 },
      ]}
    >
      {songs[0]?.artwork ? <Image source={{ uri: songs[0].artwork }} style={StyleSheet.absoluteFill} contentFit="cover" transition={200} /> : null}
      <LinearGradient
        colors={['rgba(0,0,0,0.12)', 'rgba(0,0,0,0.45)', 'rgba(0,0,0,0.88)']}
        locations={[0, 0.45, 1]}
        style={StyleSheet.absoluteFill}
      />
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: 12 * k }}>
        <View style={{ flex: 1 }}>
          <Text style={{ fontFamily: FONT_MED, fontSize: 12 * k, color: 'rgba(255,255,255,0.78)' }}>Mood for You</Text>
          <Text style={{ fontFamily: FONT_BOLD, fontSize: 28 * k, color: '#FFFFFF', marginTop: 2 * k }}>Relax</Text>
          <Text numberOfLines={2} style={{ fontFamily: FONT_MED, fontSize: 13 * k, color: 'rgba(255,255,255,0.78)', marginTop: 4 * k }}>
            {language === 'punjabi'
              ? 'Easy, soothing Punjabi beats to slow things down.'
              : 'Easy, soothing beats from around the world.'}
          </Text>
        </View>
        <View style={{ width: 42 * k, height: 42 * k, borderRadius: 21 * k, backgroundColor: 'rgba(255,255,255,0.2)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.28)', alignItems: 'center', justifyContent: 'center' }}>
          <Svg width={16 * k} height={16 * k} viewBox="0 0 24 24">
            <Polygon points="7,4 20,12 7,20" fill="#FFFFFF" stroke="#FFFFFF" strokeWidth={2} strokeLinejoin="round" />
          </Svg>
        </View>
      </View>
    </Pressable>
  );
}

function Cover({ song, k, onOptions }: { song: Song; queue: Song[]; from: string; k: number; onOptions: (s: Song) => void }) {
  const current = usePlayer((s) => s.current);
  const playing = usePlayer((s) => s.playing);
  const isCurrent = current?.id === song.id;
  return (
    <Pressable
      onPress={() => router.push({ pathname: '/album', params: { name: song.album || song.title } })}
      onLongPress={() => onOptions(song)}
      delayLongPress={280}
      style={({ pressed }) => [{ width: 163 * k }, pressed && { opacity: 0.8 }]}
    >
      <View style={{ width: 163 * k, height: 163 * k, borderRadius: 13 * k, overflow: 'hidden', backgroundColor: 'rgba(255,255,255,0.06)', borderWidth: isCurrent ? 1.5 : 0, borderColor: '#FFE08A' }}>
        {song.artwork ? <Image source={{ uri: song.artwork }} style={StyleSheet.absoluteFill} contentFit="cover" transition={150} /> : null}
        {isCurrent && (
          <View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(0,0,0,0.45)', alignItems: 'center', justifyContent: 'center' }]} pointerEvents="none">
            <NowPlayingBars playing={playing} size={24 * k} />
          </View>
        )}
        <Pressable
          hitSlop={8}
          accessibilityLabel={`Options for ${song.title}`}
          onPress={(e) => {
            e.stopPropagation();
            onOptions(song);
          }}
          style={({ pressed }) => [
            {
              position: 'absolute',
              top: 8 * k,
              right: 8 * k,
              width: 28 * k,
              height: 28 * k,
              borderRadius: 14 * k,
              backgroundColor: 'rgba(0,0,0,0.55)',
              borderWidth: 1,
              borderColor: 'rgba(255,255,255,0.18)',
              alignItems: 'center',
              justifyContent: 'center',
            },
            pressed && { opacity: 0.7 },
          ]}
        >
          <Svg width={14 * k} height={14 * k} viewBox="0 0 24 24">
            <Circle cx="5" cy="12" r="2" fill="#FFFFFF" />
            <Circle cx="12" cy="12" r="2" fill="#FFFFFF" />
            <Circle cx="19" cy="12" r="2" fill="#FFFFFF" />
          </Svg>
        </Pressable>
      </View>
      <Text numberOfLines={1} style={{ fontFamily: isCurrent ? FONT_BOLD : FONT_MED, fontSize: 14 * k, color: isCurrent ? '#FFE08A' : '#FFFFFF', marginTop: 8 * k }}>{song.title}</Text>
      <Text numberOfLines={1} style={{ fontFamily: FONT_MED, fontSize: 13 * k, color: isCurrent ? 'rgba(255,224,138,0.8)' : '#8E8E93', marginTop: 2 * k }}>{song.artist}</Text>
    </Pressable>
  );
}

function Row({ label, songs, k, onOptions }: { label: string; songs: Song[]; k: number; onOptions: (s: Song) => void }) {
  return (
    <View style={{ marginBottom: 28 * k }}>
      <Text style={{ fontFamily: FONT_SEMI, fontSize: 20 * k, color: '#FFFFFF', paddingHorizontal: 20 * k, marginBottom: 12 * k }}>{label}</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 13 * k, paddingHorizontal: 20 * k }}>
        {songs.map((song) => (
          <Cover key={song.id} song={song} queue={songs} from={label} k={k} onOptions={onOptions} />
        ))}
      </ScrollView>
    </View>
  );
}

export default function Home() {
  const [sections, setSections] = useState<SearchSection[]>([]);
  const [nostalgia, setNostalgia] = useState<SearchSection[]>([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<Song | null>(null);
  const current = usePlayer((s) => s.current);
  const playing = usePlayer((s) => s.playing);
  const setExpanded = usePlayer((s) => s.setExpanded);
  const recent = useLibrary((s) => s.recent);
  const likes = useLibrary((s) => s.likes);
  const historyEvents = useListeningHistory((s) => s.events);
  const musicLanguage = useUi((s) => s.musicLanguage);
  const [loadingMixId, setLoadingMixId] = useState<string | null>(null);
  const [activeMoodPill, setActiveMoodPill] = useState<string>('all');
  const [detailCollection, setDetailCollection] = useState<{ title: string; subtitle: string; songs: Song[] } | null>(null);
  const dailyMixes = useMemo(
    () => buildDailyMixes(likes, historyEvents, recent, sections.flatMap((sec) => sec.songs)),
    [likes, historyEvents, recent, sections],
  );

  const openDailyMix = (mix: DailyMixDefinition) => {
    if (loadingMixId) return;
    setLoadingMixId(mix.id);
    void hydrateDailyMixSongs(mix)
      .then((songs) => {
        if (songs.length > 0) {
          setDetailCollection({ title: mix.title, subtitle: mix.subtitle, songs });
        } else {
          useUi.getState().showToast('No tracks found for this mix right now');
        }
      })
      .finally(() => setLoadingMixId(null));
  };
  const k = useScale();
  const bottomPad = useBottomInsetPadding();

  const load = () => {
    setLoading(true);
    fetchHome(undefined, musicLanguage)
      .then(setSections)
      .catch(() => setSections([]))
      .finally(() => setLoading(false));
  };
  useEffect(load, [musicLanguage]);

  useEffect(() => {
    let alive = true;
    Promise.allSettled(NOSTALGIA.map((n) => searchSongs(n.query, 14))).then((rs) => {
      if (!alive) return;
      setNostalgia(
        rs.map((r, i) => (r.status === 'fulfilled' && r.value.length ? { label: NOSTALGIA[i].label, songs: r.value } : null)).filter(Boolean) as SearchSection[],
      );
    });
    return () => { alive = false; };
  }, []);

  return (
    <ScrollView
      style={s.scroll}
      contentContainerStyle={{ paddingBottom: bottomPad, paddingTop: 12 * k }}
      showsVerticalScrollIndicator={false}
      refreshControl={<RefreshControl refreshing={loading} onRefresh={load} tintColor="#FFFFFF" />}
    >
      <View style={[s.topBar, { paddingHorizontal: 20 * k }]}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 * k }}>
          <Image source={require('../assets/icon.png')} style={{ width: 32 * k, height: 32 * k, borderRadius: 8 * k }} />
          <Text style={{ fontFamily: FONT_SEMI, fontSize: 16 * k, color: '#FFFFFF' }}>Punjabi Beats</Text>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 * k }}>
          {current && (
            <Pressable
              testID="home-open-player"
              onPress={() => setExpanded(true)}
              style={({ pressed }) => [
                {
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 6 * k,
                  paddingHorizontal: 12 * k,
                  height: 36 * k,
                  borderRadius: 999,
                  backgroundColor: 'rgba(255,196,106,0.16)',
                  borderWidth: 1,
                  borderColor: 'rgba(255,196,106,0.38)',
                  maxWidth: 165 * k,
                },
                pressed && { opacity: 0.78 },
              ]}
            >
              <NowPlayingBars playing={playing} size={13 * k} />
              <Text numberOfLines={1} style={{ fontFamily: FONT_SEMI, fontSize: 12 * k, color: '#FFE08A', flexShrink: 1 }}>
                {current.title}
              </Text>
            </Pressable>
          )}
          <Pressable
            onPress={() => router.push('/settings')}
            accessibilityLabel="Settings"
            style={({ pressed }) => [{ width: 40 * k, height: 40 * k, borderRadius: 20 * k, backgroundColor: 'rgba(255,255,255,0.08)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.12)', alignItems: 'center', justifyContent: 'center' }, pressed && { opacity: 0.8 }]}
          >
            <Svg width={20 * k} height={20 * k} viewBox="0 0 24 24">
              <Circle cx="12" cy="8" r="4" stroke="#FFFFFF" strokeWidth={1.8} fill="none" />
              <Path d="M4 21c0-4.4 3.6-7 8-7s8 2.6 8 7" stroke="#FFFFFF" strokeWidth={1.8} fill="none" strokeLinecap="round" />
            </Svg>
          </Pressable>
        </View>
      </View>

      <Text style={{ fontFamily: FONT_BOLD, fontSize: 34 * k, color: '#FFFFFF', paddingHorizontal: 20 * k, marginTop: 10 * k, marginBottom: 12 * k }}>Home</Text>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: 8 * k, paddingHorizontal: 20 * k }}
        style={{ marginBottom: 18 * k }}
      >
        {MOOD_FILTERS.map((pill) => {
          const active = activeMoodPill === pill.id;
          return (
            <Pressable
              key={pill.id}
              testID={`home-mood-pill-${pill.id}`}
              onPress={() => {
                setActiveMoodPill(pill.id);
                if (pill.id === 'all') return;
                void searchSongs(pill.query, 20).then((songs) => {
                  if (songs.length > 0) {
                    setDetailCollection({
                      title: pill.label,
                      subtitle: `${pill.label} Mix`,
                      songs,
                    });
                  } else {
                    useUi.getState().showToast(`No ${pill.label} tracks found`);
                  }
                });
              }}
              style={({ pressed }) => [
                {
                  paddingHorizontal: 16 * k,
                  paddingVertical: 8 * k,
                  borderRadius: 999,
                  backgroundColor: active ? '#FFFFFF' : 'rgba(255,255,255,0.09)',
                  borderWidth: 1,
                  borderColor: active ? '#FFFFFF' : 'rgba(255,255,255,0.14)',
                },
                pressed && { opacity: 0.8 },
              ]}
            >
              <Text style={{ fontFamily: FONT_SEMI, fontSize: 13 * k, color: active ? '#111111' : '#FFFFFF' }}>
                {pill.label}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>

      <View style={{ paddingHorizontal: 20 * k, marginBottom: 24 * k }}>
        <MoodCard
          k={k}
          language={musicLanguage}
          onOpen={(title, subtitle, songs) => setDetailCollection({ title, subtitle, songs })}
        />
      </View>

      <View style={{ marginBottom: 26 * k }}>
        <Text style={{ fontFamily: FONT_SEMI, fontSize: 20 * k, color: '#FFFFFF', paddingHorizontal: 20 * k, marginBottom: 12 * k }}>
          Daily Mixes
        </Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 12 * k, paddingHorizontal: 20 * k }}>
          {dailyMixes.map((mix) => {
            const art = mix.seedSongs.find((s) => s.artwork)?.artwork;
            const busy = loadingMixId === mix.id;
            return (
              <Pressable
                key={mix.id}
                testID={`home-${mix.id}`}
                onPress={() => openDailyMix(mix)}
                style={({ pressed }) => [
                  {
                    width: 224 * k,
                    borderRadius: 18 * k,
                    backgroundColor: 'rgba(255,255,255,0.06)',
                    borderWidth: 1,
                    borderColor: 'rgba(255,255,255,0.12)',
                    padding: 12 * k,
                    opacity: busy ? 0.65 : pressed ? 0.8 : 1,
                  },
                ]}
              >
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 * k, marginBottom: 8 * k }}>
                  <View style={{ width: 48 * k, height: 48 * k, borderRadius: 10 * k, overflow: 'hidden', backgroundColor: mix.accent }}>
                    {art ? <Image source={{ uri: art }} style={StyleSheet.absoluteFill} contentFit="cover" /> : null}
                  </View>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text numberOfLines={1} style={{ fontFamily: FONT_BOLD, fontSize: 15 * k, color: '#FFFFFF' }}>
                      {busy ? 'Loading…' : mix.title}
                    </Text>
                    <Text numberOfLines={1} style={{ fontFamily: FONT_MED, fontSize: 12 * k, color: '#FFE08A', marginTop: 2 * k }}>
                      {mix.subtitle}
                    </Text>
                  </View>
                </View>
                <Text numberOfLines={3} style={{ fontFamily: FONT_MED, fontSize: 11.5 * k, color: 'rgba(255,255,255,0.68)', lineHeight: 16 * k }}>
                  {mix.explanation}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      {recent.length > 0 && (
        <Row label="Recently Played" songs={recent.slice(0, 18)} k={k} onOptions={setSelected} />
      )}

      {nostalgia.map((sec) => (
        <Row key={sec.label} label={sec.label} songs={sec.songs} k={k} onOptions={setSelected} />
      ))}

      {loading && sections.length === 0 ? (
        <ActivityIndicator color="#FFFFFF" style={{ marginTop: 40 }} />
      ) : sections.length === 0 ? (
        <View style={{ paddingHorizontal: 20 * k, gap: 10 * k, alignItems: 'flex-start' }}>
          <Text style={{ fontFamily: FONT_MED, fontSize: 14 * k, color: '#8E8E93' }}>Couldn't load music. Check your connection and retry.</Text>
          <Pressable
            onPress={load}
            style={({ pressed }) => [{ borderRadius: 999, backgroundColor: 'rgba(255,255,255,0.08)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.14)', paddingHorizontal: 16 * k, paddingVertical: 8 * k }, pressed && { opacity: 0.75 }]}
          >
            <Text style={{ fontFamily: FONT_SEMI, fontSize: 13 * k, color: '#FFFFFF' }}>Retry</Text>
          </Pressable>
        </View>
      ) : (
        sections.map((sec) => <Row key={sec.label} label={prettyLabel(sec.label)} songs={sec.songs} k={k} onOptions={setSelected} />)
      )}

      <OptionsSheet song={selected} onClose={() => setSelected(null)} />
      <Modal
        visible={Boolean(detailCollection)}
        animationType="slide"
        onRequestClose={() => setDetailCollection(null)}
      >
        {detailCollection && (
          <View style={{ flex: 1, backgroundColor: '#0B0B0D' }}>
            <FlatList
              data={detailCollection.songs}
              keyExtractor={(item, idx) => `${item.id}-${idx}`}
              showsVerticalScrollIndicator={false}
              contentContainerStyle={{ padding: 20 * k, paddingTop: 18 * k, paddingBottom: bottomPad }}
              ListHeaderComponent={
                <View style={{ marginBottom: 18 * k }}>
                  <Pressable
                    onPress={() => setDetailCollection(null)}
                    style={({ pressed }) => [
                      {
                        width: 38 * k,
                        height: 38 * k,
                        borderRadius: 19 * k,
                        backgroundColor: 'rgba(255,255,255,0.10)',
                        alignItems: 'center',
                        justifyContent: 'center',
                        marginBottom: 16 * k,
                      },
                      pressed && { opacity: 0.7 },
                    ]}
                  >
                    <Svg width={18 * k} height={18 * k} viewBox="0 0 24 24">
                      <Path d="M15 18l-6-6 6-6" stroke="#FFFFFF" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" fill="none" />
                    </Svg>
                  </Pressable>
                  <View style={{ alignItems: 'center', marginBottom: 16 * k }}>
                    <View style={{ width: 170 * k, height: 170 * k, borderRadius: 18 * k, overflow: 'hidden', backgroundColor: 'rgba(255,255,255,0.08)', marginBottom: 14 * k }}>
                      {detailCollection.songs[0]?.artwork ? (
                        <Image source={{ uri: detailCollection.songs[0].artwork }} style={StyleSheet.absoluteFill} contentFit="cover" />
                      ) : null}
                    </View>
                    <Text style={{ fontFamily: FONT_BOLD, fontSize: 22 * k, color: '#FFFFFF', textAlign: 'center' }}>
                      {detailCollection.title}
                    </Text>
                    <Text style={{ fontFamily: FONT_MED, fontSize: 13 * k, color: '#8E8E93', textAlign: 'center', marginTop: 4 * k }}>
                      {`${detailCollection.subtitle} · ${detailCollection.songs.length} tracks`}
                    </Text>
                  </View>
                  <View style={{ flexDirection: 'row', gap: 10 * k, justifyContent: 'center' }}>
                    <Pressable
                      onPress={() => usePlayer.getState().playSong(detailCollection.songs[0], detailCollection.songs, detailCollection.title)}
                      style={({ pressed }) => [
                        { paddingHorizontal: 22 * k, paddingVertical: 10 * k, borderRadius: 999, backgroundColor: '#FFFFFF' },
                        pressed && { opacity: 0.85 },
                      ]}
                    >
                      <Text style={{ fontFamily: FONT_SEMI, fontSize: 14 * k, color: '#111111' }}>Play</Text>
                    </Pressable>
                    <Pressable
                      onPress={() => {
                        const list = [...detailCollection.songs].sort(() => Math.random() - 0.5);
                        usePlayer.getState().playSong(list[0], list, detailCollection.title);
                      }}
                      style={({ pressed }) => [
                        { paddingHorizontal: 22 * k, paddingVertical: 10 * k, borderRadius: 999, backgroundColor: 'rgba(255,255,255,0.12)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.18)' },
                        pressed && { opacity: 0.85 },
                      ]}
                    >
                      <Text style={{ fontFamily: FONT_SEMI, fontSize: 14 * k, color: '#FFFFFF' }}>Shuffle</Text>
                    </Pressable>
                  </View>
                </View>
              }
              renderItem={({ item }) => (
                <SongListRow
                  song={item}
                  queue={detailCollection.songs}
                  from={detailCollection.title}
                  onOptions={setSelected}
                />
              )}
            />
          </View>
        )}
      </Modal>
    </ScrollView>
  );
}

const s = StyleSheet.create({
  scroll: { flex: 1, backgroundColor: '#000000' },
  topBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
});
