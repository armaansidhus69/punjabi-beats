import { useEffect, useRef, useState } from 'react';
import { Image } from 'expo-image';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View, useWindowDimensions, type ScrollViewInstance } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Circle, Path, Polygon, Rect } from 'react-native-svg';
import { router } from 'expo-router';
import { fetchHome, searchSongs, type SearchSection, type Song } from '../src/api/saavn';
import { OptionsSheet } from '../src/components/OptionsSheet';
import { usePlayer } from '../src/store/player';
import { useUi } from '../src/store/ui';
import { useBottomInsetPadding, useScale } from '../src/theme/layout';
import { FONT_BOLD, FONT_MED, FONT_SEMI } from '../src/theme/fonts';

/** "[PUNJABI_HITS]" → "Punjabi Hits" */
function prettyLabel(l: string): string {
  return l.replace(/[[\]]/g, '').replace(/_/g, ' ').toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase()).trim();
}

/** Curated artists — same fallback list as the original app. */
const CURATED_ARTISTS = [
  { name: 'Sidhu Moose Wala', emoji: '👳', url: 'https://c.saavncdn.com/artists/Sidhu_Moose_Wala_004_20230610084042_500x500.jpg' },
  { name: 'Karan Aujla', emoji: '🕶️', url: 'https://c.saavncdn.com/artists/Karan_Aujla_002_20230818105742_500x500.jpg' },
  { name: 'Diljit Dosanjh', emoji: '🎤', url: 'https://c.saavncdn.com/artists/Diljit_Dosanjh_004_20221007180447_500x500.jpg' },
  { name: 'AP Dhillon', emoji: '🎧', url: 'https://c.saavncdn.com/artists/AP_Dhillon_000_20220914104245_500x500.jpg' },
  { name: 'Shubh', emoji: '👑', url: 'https://c.saavncdn.com/artists/Shubh_000_20230519124446_500x500.jpg' },
  { name: 'Guru Randhawa', emoji: '🎸', url: 'https://c.saavncdn.com/artists/Guru_Randhawa_002_20230913135857_500x500.jpg' },
];

/** Neon mood tiles — same items/colors as the original app. */
const MOODS = [
  { id: 'bhangra', title: 'Bhangra', emoji: '💃', border: '#FF9E0B', bg: ['#2E1705', '#130E1B'], query: 'punjabi bhangra hits' },
  { id: 'chill', title: 'Chill', emoji: '🌙', border: '#00E5FF', bg: ['#051B2E', '#130E1B'], query: 'punjabi melodic songs' },
  { id: 'drive', title: 'Drive', emoji: '🏎️', border: '#8B5CF6', bg: ['#1D0933', '#130E1B'], query: 'punjabi bass boosted songs' },
  { id: 'heartbreak', title: 'Heartbreak', emoji: '💔', border: '#EF4444', bg: ['#330914', '#130E1B'], query: 'punjabi sad songs' },
];

const CATEGORIES = ['🎛️ All', '🎵 Songs', '👤 Artists', '💿 Albums'];

/* ---------- Top bar ---------- */
function TopBar({ k }: { k: number }) {
  const toast = useUi((s) => s.showToast);
  const iconBtn = (label: string, onPress: () => void, children: React.ReactNode, dot?: boolean) => (
    <Pressable
      key={label}
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [{ width: 32 * k, height: 32 * k, alignItems: 'center', justifyContent: 'center' }, pressed && { opacity: 0.7 }]}
    >
      {children}
      {dot && (
        <View style={{ position: 'absolute', top: 4 * k, right: 4 * k, width: 7 * k, height: 7 * k, borderRadius: 4 * k, backgroundColor: '#FF6EC7', borderWidth: 1, borderColor: '#000' }} />
      )}
    </Pressable>
  );
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 12 * k, paddingVertical: 7 * k }}>
      <Pressable
        onPress={() => useUi.getState().showToast('Glass is the one true theme 👑')}
        style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 8 * k }, pressed && { opacity: 0.8 }]}
      >
        <View style={{ width: 34 * k, height: 34 * k, borderRadius: 17 * k, backgroundColor: 'rgba(255,255,255,0.07)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.16)', alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ fontSize: 18 * k }}>👑</Text>
        </View>
        <View>
          <Text style={{ fontFamily: FONT_BOLD, fontSize: 17 * k, color: '#FFFFFF', letterSpacing: 0.3 }}>Punjabi Beats</Text>
          <Text style={{ fontFamily: FONT_SEMI, fontSize: 8.5 * k, color: '#8E8E93', letterSpacing: 1.8 }}>YOUR MUSIC • YOUR UNIVERSE</Text>
        </View>
      </Pressable>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 2 * k }}>
        {iconBtn('Themes', () => useUi.getState().showToast('Glass is the one true theme 👑'), (
          <Svg width={18 * k} height={18 * k} viewBox="0 0 24 24">
            <Path d="M12 3a9 9 0 100 18c1.4 0 2-.9 2-1.8 0-.6-.3-1-.6-1.4-.3-.4-.6-.8-.6-1.4 0-1 .8-1.8 1.8-1.8H17a4.9 4.9 0 004-5c-.4-4-4.4-6.6-9-6.6z" stroke="#FFFFFF" strokeWidth={1.7} fill="none" strokeLinejoin="round" />
            <Circle cx="7.5" cy="11" r="1.2" fill="#FFFFFF" />
            <Circle cx="10.5" cy="7.5" r="1.2" fill="#FFFFFF" />
            <Circle cx="15" cy="7.5" r="1.2" fill="#FFFFFF" />
          </Svg>
        ))}
        {iconBtn('Car Mode', () => useUi.getState().showToast('Car Mode is coming soon 🚗'), (
          <Svg width={18 * k} height={18 * k} viewBox="0 0 24 24">
            <Path d="M5 11l1.6-4.2A2 2 0 018.5 5.5h7a2 2 0 011.9 1.3L19 11M5 11h14a1.5 1.5 0 011.5 1.5V17a1 1 0 01-1 1h-1a1 1 0 01-1-1v-.5H6.5v.5a1 1 0 01-1 1h-1a1 1 0 01-1-1v-4.5A1.5 1.5 0 015 11z" stroke="#FFFFFF" strokeWidth={1.7} fill="none" strokeLinejoin="round" />
            <Circle cx="8" cy="14" r="1" fill="#FFFFFF" />
            <Circle cx="16" cy="14" r="1" fill="#FFFFFF" />
          </Svg>
        ))}
        {iconBtn('Settings', () => router.push('/settings'), (
          <Svg width={18 * k} height={18 * k} viewBox="0 0 24 24">
            <Circle cx="12" cy="12" r="3.2" stroke="#FFFFFF" strokeWidth={1.7} fill="none" />
            <Path d="M12 2.8v2.6M12 18.6v2.6M21.2 12h-2.6M5.4 12H2.8M18.5 5.5l-1.9 1.9M7.4 16.6l-1.9 1.9M18.5 18.5l-1.9-1.9M7.4 7.4L5.5 5.5" stroke="#FFFFFF" strokeWidth={1.7} strokeLinecap="round" />
          </Svg>
        ))}
        {iconBtn('Notifications', () => useUi.getState().showToast('🔔 No new notifications — All Punjabi hits are up to date!'), (
          <Svg width={18 * k} height={18 * k} viewBox="0 0 24 24">
            <Path d="M6 16V11a6 6 0 1112 0v5l1.5 2.5h-15L6 16z" stroke="#FFFFFF" strokeWidth={1.7} fill="none" strokeLinejoin="round" />
            <Path d="M10 20.5a2.2 2.2 0 004 0" stroke="#FFFFFF" strokeWidth={1.7} strokeLinecap="round" fill="none" />
          </Svg>
        ), true)}
      </View>
    </View>
  );
}

/* ---------- Search pill ---------- */
function SearchPill({ k }: { k: number }) {
  return (
    <Pressable
      testID="home-search-pill"
      onPress={() => router.push('/search')}
      style={({ pressed }) => [
        {
          flexDirection: 'row', alignItems: 'center', gap: 10 * k,
          marginHorizontal: 20 * k, paddingVertical: 10 * k, paddingHorizontal: 16 * k,
          borderRadius: 24 * k, backgroundColor: 'rgba(255,255,255,0.08)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.14)',
        },
        pressed && { opacity: 0.85 },
      ]}
    >
      <Svg width={20 * k} height={20 * k} viewBox="0 0 24 24">
        <Circle cx={11} cy={11} r={6.5} stroke="#FF6EC7" strokeWidth={2} fill="none" />
        <Path d="M16 16l5 5" stroke="#FF6EC7" strokeWidth={2} strokeLinecap="round" />
      </Svg>
      <Text numberOfLines={1} style={{ flex: 1, fontFamily: FONT_MED, fontSize: 13.5 * k, color: '#8E8E93' }}>
        Search Punjabi songs, artists, albums...
      </Text>
      <Svg width={18 * k} height={18 * k} viewBox="0 0 24 24">
        <Rect x={9} y={3} width={6} height={11} rx={3} stroke="#8E8E93" strokeWidth={1.7} fill="none" />
        <Path d="M5.5 11.5a6.5 6.5 0 0013 0M12 18v3" stroke="#8E8E93" strokeWidth={1.7} strokeLinecap="round" fill="none" />
      </Svg>
    </Pressable>
  );
}

/* ---------- Category chips ---------- */
function CategoryChips({ k }: { k: number }) {
  const [selected, setSelected] = useState(0);
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={{ gap: 10 * k, paddingHorizontal: 20 * k, paddingVertical: 10 * k }}
    >
      {CATEGORIES.map((cat, i) => {
        const isSel = i === selected;
        return (
          <Pressable
            key={cat}
            onPress={() => setSelected(i)}
            style={({ pressed }) => [
              {
                flexDirection: 'row', alignItems: 'center', gap: 6 * k,
                borderRadius: 20 * k, paddingHorizontal: 14 * k, paddingVertical: 7 * k,
                backgroundColor: isSel ? 'rgba(255,110,199,0.22)' : 'rgba(255,255,255,0.07)',
                borderWidth: 1, borderColor: isSel ? '#FF6EC7' : 'rgba(255,255,255,0.14)',
              },
              pressed && { opacity: 0.8 },
            ]}
          >
            <Text style={{ fontSize: 13 * k }}>{cat.split(' ')[0]}</Text>
            <Text style={{ fontFamily: isSel ? FONT_BOLD : FONT_MED, fontSize: 13 * k, color: isSel ? '#FF6EC7' : '#FFFFFF' }}>{cat.split(' ')[1]}</Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

/* ---------- Quick Access Hub ---------- */
function QuickAccessHub({ k }: { k: number }) {
  const toast = useUi((s) => s.showToast);
  const chips = [
    { emoji: '🎙️', label: 'Podcasts', onPress: () => toast('Podcasts are coming soon 🎙️') },
    { emoji: '🎚️', label: 'Equalizer', onPress: () => toast('Equalizer is coming soon 🎚️') },
    { emoji: '🚗', label: 'Car Mode', onPress: () => toast('Car Mode is coming soon 🚗') },
    { emoji: '👥', label: 'Jam', onPress: () => router.push('/jam') },
  ];
  return (
    <View style={{ flexDirection: 'row', paddingHorizontal: 20 * k, gap: 8 * k, paddingVertical: 2 * k }}>
      {chips.map((c) => (
        <Pressable
          key={c.label}
          testID={`quick-${c.label.toLowerCase().replace(' ', '-')}`}
          onPress={c.onPress}
          style={({ pressed }) => [
            {
              flex: 1, height: 40 * k, borderRadius: 14 * k, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4 * k,
              backgroundColor: 'rgba(255,255,255,0.08)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.14)', paddingHorizontal: 2 * k,
            },
            pressed && { opacity: 0.8 },
          ]}
        >
          <Text style={{ fontSize: 13 * k }}>{c.emoji}</Text>
          <Text numberOfLines={1} style={{ fontFamily: FONT_SEMI, fontSize: 11 * k, color: '#FFFFFF' }}>{c.label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

/* ---------- Hero pager ---------- */
function HeroPager({ songs, k, onOptions }: { songs: Song[]; k: number; onOptions: (s: Song) => void }) {
  const playSong = usePlayer((s) => s.playSong);
  const { width: winW } = useWindowDimensions();
  const [idx, setIdx] = useState(0);
  const listRef = useRef<ScrollViewInstance | null>(null);
  const count = Math.min(4, songs.length);
  useEffect(() => {
    if (count < 2) return;
    const t = setInterval(() => {
      setIdx((p) => {
        const next = (p + 1) % count;
        listRef.current?.scrollTo({ x: next * winW, animated: true });
        return next;
      });
    }, 5000);
    return () => clearInterval(t);
  }, [count, winW]);
  if (!songs.length) return null;
  return (
    <View>
      <ScrollView
        ref={listRef}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        onMomentumScrollEnd={(e) => setIdx(Math.round(e.nativeEvent.contentOffset.x / winW))}
      >
        {songs.slice(0, 4).map((song, i) => (
          <Pressable
            key={`${song.id}-${i}`}
            onPress={() => playSong(song, songs, 'Daily Desi Radar')}
            onLongPress={() => onOptions(song)}
            delayLongPress={280}
            style={{ width: winW }}
          >
            <View style={{ height: 180 * k, borderRadius: 20 * k, overflow: 'hidden', borderWidth: 1, borderColor: 'rgba(255,255,255,0.16)', backgroundColor: 'rgba(255,255,255,0.06)', marginHorizontal: 20 * k }}>
              {song.artwork ? <Image source={{ uri: song.artwork }} style={StyleSheet.absoluteFill} contentFit="cover" transition={200} /> : null}
              <LinearGradient colors={['rgba(8,6,13,0)', 'rgba(8,6,13,0.27)', 'rgba(8,6,13,0.93)']} locations={[0, 0.5, 1]} style={StyleSheet.absoluteFill} />
              <View style={{ position: 'absolute', left: 14 * k, bottom: 14 * k, right: 70 * k }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 * k }}>
                  <Text style={{ fontSize: 13 * k }}>👑</Text>
                  <Text style={{ fontFamily: FONT_BOLD, fontSize: 17 * k, color: '#FFFFFF', letterSpacing: 0.5 }}>DAILY DESI RADAR</Text>
                </View>
                <Text style={{ fontFamily: FONT_BOLD, fontSize: 10.5 * k, color: '#FF6EC7', letterSpacing: 1, marginTop: 2 * k }}>FEATURED PUNJABI HIT</Text>
                <Text numberOfLines={1} style={{ fontFamily: FONT_MED, fontSize: 12 * k, color: 'rgba(255,255,255,0.85)', marginTop: 2 * k }}>
                  {`${song.title} • ${song.artist}`}
                </Text>
              </View>
              <View style={{ position: 'absolute', right: 34 * k, bottom: 14 * k, width: 42 * k, height: 42 * k, borderRadius: 21 * k, backgroundColor: '#FF6EC7', borderWidth: 1, borderColor: 'rgba(255,255,255,0.5)', alignItems: 'center', justifyContent: 'center' }}>
                <Svg width={22 * k} height={22 * k} viewBox="0 0 24 24">
                  <Polygon points="8,5 19,12 8,19" fill="#FFFFFF" />
                </Svg>
              </View>
            </View>
          </Pressable>
        ))}
      </ScrollView>
      <View style={{ flexDirection: 'row', justifyContent: 'center', alignItems: 'center', marginTop: 8 * k }}>
        {Array.from({ length: count }, (_, i) => (
          <View
            key={i}
            style={{
              paddingHorizontal: 3 * k,
            }}
          >
            <View style={{ width: (i === idx ? 18 : 5) * k, height: 5 * k, borderRadius: 3 * k, backgroundColor: i === idx ? '#FF6EC7' : 'rgba(142,142,147,0.35)' }} />
          </View>
        ))}
      </View>
    </View>
  );
}

/* ---------- Trending ranked rows ---------- */
function TrendingList({ songs, k, onOptions }: { songs: Song[]; k: number; onOptions: (s: Song) => void }) {
  const playSong = usePlayer((s) => s.playSong);
  const current = usePlayer((s) => s.current?.id);
  return (
    <View style={{ paddingHorizontal: 20 * k, gap: 8 * k }}>
      {songs.slice(0, 5).map((song, i) => {
        const isThis = song.id === current;
        const rank = i + 1;
        const rankColor = rank === 1 ? '#FF6EC7' : rank === 2 ? '#8AB4FF' : '#8E8E93';
        return (
          <Pressable
            key={song.id}
            onPress={() => playSong(song, songs, 'Trending Now')}
            onLongPress={() => onOptions(song)}
            delayLongPress={280}
            style={({ pressed }) => [
              {
                flexDirection: 'row', alignItems: 'center', borderRadius: 14 * k, paddingVertical: 8 * k, paddingHorizontal: 12 * k, gap: 10 * k,
                backgroundColor: isThis ? 'rgba(255,110,199,0.14)' : 'rgba(255,255,255,0.07)',
                borderWidth: 1, borderColor: isThis ? 'rgba(255,110,199,0.5)' : 'rgba(255,255,255,0.12)',
              },
              pressed && { opacity: 0.85 },
            ]}
          >
            <View style={{ width: 28 * k, height: 28 * k, borderRadius: 14 * k, backgroundColor: rank <= 2 ? 'rgba(255,110,199,0.18)' : 'rgba(255,255,255,0.08)', alignItems: 'center', justifyContent: 'center' }}>
              <Text style={{ fontFamily: FONT_BOLD, fontSize: 12 * k, color: rankColor }}>{`#${rank}`}</Text>
            </View>
            <View style={{ width: 46 * k, height: 46 * k, borderRadius: 10 * k, overflow: 'hidden', backgroundColor: 'rgba(255,255,255,0.06)' }}>
              {song.artwork ? <Image source={{ uri: song.artwork }} style={StyleSheet.absoluteFill} contentFit="cover" /> : null}
            </View>
            <View style={{ flex: 1 }}>
              <Text numberOfLines={1} style={{ fontFamily: FONT_BOLD, fontSize: 14 * k, color: isThis ? '#FF6EC7' : '#FFFFFF' }}>{song.title}</Text>
              <Text numberOfLines={1} style={{ fontFamily: FONT_MED, fontSize: 12 * k, color: '#8E8E93' }}>{song.artist}</Text>
            </View>
            <View style={{ width: 34 * k, height: 34 * k, borderRadius: 17 * k, backgroundColor: isThis ? '#FF6EC7' : 'rgba(255,255,255,0.14)', alignItems: 'center', justifyContent: 'center' }}>
              {isThis ? (
                <Svg width={16 * k} height={16 * k} viewBox="0 0 24 24">
                  <Path d="M8 5v14M12 5v14M16 5v14" stroke="#FFFFFF" strokeWidth={2.2} strokeLinecap="round" />
                </Svg>
              ) : (
                <Svg width={16 * k} height={16 * k} viewBox="0 0 24 24">
                  <Polygon points="8,5 19,12 8,19" fill="#FFFFFF" />
                </Svg>
              )}
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

/* ---------- Curated artists ---------- */
function ArtistRing({ artist: a, k }: { artist: typeof CURATED_ARTISTS[number]; k: number }) {
  const [failed, setFailed] = useState(false);
  return (
    <Pressable
      onPress={() => router.push({ pathname: '/artist', params: { name: a.name } })}
      style={({ pressed }) => [{ width: 92 * k, alignItems: 'center' }, pressed && { opacity: 0.8 }]}
    >
      <View style={{ width: 80 * k, height: 80 * k, borderRadius: 40 * k, borderWidth: 2, borderColor: '#FF6EC7', padding: 3 * k }}>
        <View style={{ flex: 1, borderRadius: 40 * k, borderWidth: 1.5, borderColor: 'rgba(255,110,199,0.85)', overflow: 'hidden', backgroundColor: 'rgba(255,255,255,0.06)' }}>
          {a.url && !failed ? (
            <Image source={{ uri: a.url }} style={StyleSheet.absoluteFill} contentFit="cover" onError={() => setFailed(true)} />
          ) : (
            <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
              <Text style={{ fontSize: 32 * k }}>{a.emoji}</Text>
            </View>
          )}
        </View>
      </View>
      <Text numberOfLines={1} style={{ fontFamily: FONT_SEMI, fontSize: 12.5 * k, color: '#FFFFFF', marginTop: 8 * k }}>{a.name}</Text>
    </Pressable>
  );
}

function CuratedArtists({ k }: { k: number }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 14 * k, paddingHorizontal: 20 * k }}>
      {CURATED_ARTISTS.map((a) => (
        <ArtistRing key={a.name} artist={a} k={k} />
      ))}
    </ScrollView>
  );
}

/* ---------- Moods & Vibes ---------- */
function MoodRow({ k }: { k: number }) {
  const playSong = usePlayer((s) => s.playSong);
  const [busy, setBusy] = useState<string | null>(null);
  const play = async (m: typeof MOODS[number]) => {
    if (busy) return;
    setBusy(m.id);
    try {
      const songs = await searchSongs(m.query, 12);
      if (songs.length) playSong(songs[0], songs, 'Moods & Vibes');
    } finally {
      setBusy(null);
    }
  };
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 12 * k, paddingHorizontal: 20 * k }}>
      {MOODS.map((m) => (
        <Pressable
          key={m.id}
          onPress={() => play(m)}
          style={({ pressed }) => [
            {
              width: 82 * k, height: 96 * k, borderRadius: 18 * k, paddingVertical: 10 * k, alignItems: 'center', justifyContent: 'space-between',
              borderWidth: 1.5, borderColor: m.border, backgroundColor: m.bg[1],
            },
            pressed && { opacity: 0.85 },
          ]}
        >
          <LinearGradient colors={[m.bg[0], m.bg[1]]} style={StyleSheet.absoluteFill} />
          <View style={{ width: 42 * k, height: 42 * k, borderRadius: 12 * k, backgroundColor: `${m.border}26`, alignItems: 'center', justifyContent: 'center' }}>
            <Text style={{ fontSize: 24 * k }}>{m.emoji}</Text>
          </View>
          <Text style={{ fontFamily: FONT_BOLD, fontSize: 11.5 * k, color: '#FFFFFF' }}>{m.title}</Text>
        </Pressable>
      ))}
    </ScrollView>
  );
}

/* ---------- Song card (Quick Picks) ---------- */
function Cover({ song, queue, from, k, onOptions }: { song: Song; queue: Song[]; from: string; k: number; onOptions: (s: Song) => void }) {
  const playSong = usePlayer((s) => s.playSong);
  return (
    <Pressable
      onPress={() => playSong(song, queue, from)}
      onLongPress={() => onOptions(song)}
      delayLongPress={280}
      style={({ pressed }) => [{ width: 150 * k, padding: 4 * k }, pressed && { opacity: 0.8 }]}
    >
      <View style={{ width: 142 * k, height: 142 * k, borderRadius: 14 * k, overflow: 'hidden', backgroundColor: 'rgba(255,255,255,0.06)' }}>
        {song.artwork ? <Image source={{ uri: song.artwork }} style={StyleSheet.absoluteFill} contentFit="cover" transition={150} /> : null}
        <View style={{ position: 'absolute', bottom: 8 * k, right: 8 * k, width: 28 * k, height: 28 * k, borderRadius: 14 * k, backgroundColor: 'rgba(0,0,0,0.55)', alignItems: 'center', justifyContent: 'center' }}>
          <Svg width={18 * k} height={18 * k} viewBox="0 0 24 24">
            <Polygon points="8,5 19,12 8,19" fill="#FF6EC7" />
          </Svg>
        </View>
      </View>
      <Text numberOfLines={1} style={{ fontFamily: FONT_SEMI, fontSize: 14 * k, color: '#FFFFFF', marginTop: 8 * k }}>{song.title}</Text>
      <Text numberOfLines={1} style={{ fontFamily: FONT_MED, fontSize: 12 * k, color: '#8E8E93', marginTop: 2 * k }}>{song.artist}</Text>
    </Pressable>
  );
}

function Row({ label, songs, k, onOptions }: { label: string; songs: Song[]; k: number; onOptions: (s: Song) => void }) {
  return (
    <View style={{ marginBottom: 24 * k }}>
      <Text style={{ fontFamily: FONT_BOLD, fontSize: 22 * k, color: '#FFFFFF', paddingHorizontal: 20 * k, paddingVertical: 10 * k }}>{label}</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 12 * k, paddingHorizontal: 20 * k }}>
        {songs.map((song) => (
          <Cover key={song.id} song={song} queue={songs} from={label} k={k} onOptions={onOptions} />
        ))}
      </ScrollView>
    </View>
  );
}

function SectionHeader({ title, actionLabel, onAction, k }: { title: string; actionLabel?: string; onAction?: () => void; k: number }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20 * k, paddingVertical: 10 * k }}>
      <Text style={{ fontFamily: FONT_BOLD, fontSize: 22 * k, color: '#FFFFFF' }}>{title}</Text>
      {actionLabel && onAction ? (
        <Pressable hitSlop={8} onPress={onAction}>
          <Text style={{ fontFamily: FONT_SEMI, fontSize: 13 * k, color: '#FF6EC7' }}>{actionLabel}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

export default function Home() {
  const [sections, setSections] = useState<SearchSection[]>([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<Song | null>(null);
  const k = useScale();
  const bottomPad = useBottomInsetPadding();
  const playSong = usePlayer((s) => s.playSong);

  const load = () => {
    setLoading(true);
    fetchHome()
      .then(setSections)
      .catch(() => setSections([]))
      .finally(() => setLoading(false));
  };
  useEffect(load, []);

  const hero = sections[0]?.songs ?? [];
  const trending = sections[0]?.songs ?? [];
  const quickPicks = sections[1]?.songs ?? [];
  const extraSections = sections.slice(2);

  return (
    <ScrollView
      style={s.scroll}
      contentContainerStyle={{ paddingBottom: bottomPad, paddingTop: 8 * k }}
      showsVerticalScrollIndicator={false}
      refreshControl={<RefreshControl refreshing={loading} onRefresh={load} tintColor="#FFFFFF" />}
    >
      <TopBar k={k} />
      <View style={{ marginTop: 6 * k, marginBottom: 4 * k }}>
        <SearchPill k={k} />
      </View>
      <CategoryChips k={k} />
      <View style={{ marginTop: 2 * k, marginBottom: 12 * k }}>
        <QuickAccessHub k={k} />
      </View>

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
        <>
          {hero.length > 0 && (
            <View style={{ marginBottom: 14 * k }}>
              <HeroPager songs={hero} k={k} onOptions={setSelected} />
            </View>
          )}

          {trending.length > 0 && (
            <View style={{ marginBottom: 14 * k }}>
              <SectionHeader title="🔥 Trending Now" actionLabel="See All >" k={k} onAction={() => playSong(trending[0], trending, 'Trending Now')} />
              <TrendingList songs={trending} k={k} onOptions={setSelected} />
            </View>
          )}

          <SectionHeader title="👑 Curated Artists" actionLabel="See All >" k={k} onAction={() => playSong(hero[0], hero, 'Curated Artists')} />
          <CuratedArtists k={k} />

          <View style={{ marginTop: 14 * k }}>
            <SectionHeader title="🎵 Moods & Vibes" actionLabel="See All >" k={k} onAction={() => playSong(hero[0], hero, 'Moods & Vibes')} />
            <MoodRow k={k} />
          </View>

          {quickPicks.length > 0 && (
            <View style={{ marginTop: 14 * k }}>
              <SectionHeader title="🎧 Quick Picks" actionLabel="For you" k={k} />
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 12 * k, paddingHorizontal: 20 * k }}>
                {quickPicks.map((song) => (
                  <Cover key={song.id} song={song} queue={quickPicks} from="Quick Picks" k={k} onOptions={setSelected} />
                ))}
              </ScrollView>
            </View>
          )}

          {extraSections.map((sec) => (
            <Row key={sec.label} label={prettyLabel(sec.label)} songs={sec.songs} k={k} onOptions={setSelected} />
          ))}
        </>
      )}

      <OptionsSheet song={selected} onClose={() => setSelected(null)} />
    </ScrollView>
  );
}

const s = StyleSheet.create({
  scroll: { flex: 1, backgroundColor: '#000000' },
});
