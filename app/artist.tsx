import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Animated,
  Platform,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { router, useLocalSearchParams } from 'expo-router';
import Svg, { Circle, Path, Polygon } from 'react-native-svg';
import { type Song } from '../src/api/saavn';
import { artistShareUrl } from '../src/api/deepLinks';
import { searchSongsWithFallback } from '../src/api/engineFallback';
import { usePlayer } from '../src/store/player';
import { useUi } from '../src/store/ui';
import { SongListRow } from '../src/components/SongListRow';
import { OptionsSheet } from '../src/components/OptionsSheet';
import { useBottomInsetPadding, useScale } from '../src/theme/layout';
import { FONT_BOLD, FONT_MED, FONT_SEMI } from '../src/theme/fonts';
import { UI } from '../src/theme/glass';

interface AlbumSummary {
  name: string;
  artwork: string;
}

const artistSongsCache = new Map<string, Song[]>();

/** Artist screen — Apple Music style hero, Recent Album card, paged Top Songs, and Albums row. */
export default function Artist() {
  const params = useLocalSearchParams<{ name?: string }>();
  const rawName = typeof params.name === 'string' ? params.name.trim() : '';
  const queryName = rawName.split(',')[0]?.trim() || rawName;

  const [songs, setSongs] = useState<Song[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<Song | null>(null);
  const [starred, setStarred] = useState(false);
  const [showAllAlbums, setShowAllAlbums] = useState(false);
  const [aboutExpanded, setAboutExpanded] = useState(false);

  const playSong = usePlayer((s) => s.playSong);
  const showToast = useUi((s) => s.showToast);
  const k = useScale();
  const { width: winW } = useWindowDimensions();
  const bottomPad = useBottomInsetPadding();

  const load = useCallback(() => {
    if (!queryName) {
      setSongs([]);
      setLoading(false);
      return;
    }
    const ac = new AbortController();
    const cacheKey = queryName.toLowerCase();
    const cached = artistSongsCache.get(cacheKey);
    if (cached && cached.length > 0) {
      setSongs(cached);
      setLoading(false);
    } else {
      setLoading(true);
    }
    setError(null);
    searchSongsWithFallback(queryName, 20, ac.signal)
      .then((res) => {
        if (ac.signal.aborted) return;
        const target = queryName.toLowerCase();
        const labelRe = /\b(records|music|entertainment|productions?|films|official|punjabi|channel|studio|label|creations?|edits?)\b/i;
        const noiseRe = /\s*[\(\[](?:official\s+(?:music\s+)?(?:video|audio|song)|full\s+(?:song|video|audio)|lyric(?:s|al)?|hd|4k|audio|video)[^)\]]*[\)\]]/gi;

        const cleanForArtist = (song: Song): Song => {
          let title = song.title.split('|')[0].replace(noiseRe, '').replace(/\s+/g, ' ').trim() || song.title;
          // Strip leading "Akhil - " or "Akhil : " prefix when redundant
          const prefixRe = new RegExp(`^${queryName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*[:\\-]\\s*`, 'i');
          title = title.replace(prefixRe, '').trim() || title;
          const isLabel = labelRe.test(song.artist || '');
          const artist = isLabel && song.title.toLowerCase().includes(target) ? queryName : song.artist || queryName;
          return { ...song, title, artist };
        };

        // Prefer non-yt (JioSaavn official catalogue) tracks, and keep tracks that actually match this artist.
        const matching = res.filter((s) => {
          const a = (s.artist || '').toLowerCase();
          const t = (s.title || '').toLowerCase();
          return a.includes(target) || t.includes(target);
        });
        const base = matching.length > 0 ? matching : res;
        const sorted = [...base].sort((a, b) => {
          const aYt = a.id.startsWith('yt:') ? 1 : 0;
          const bYt = b.id.startsWith('yt:') ? 1 : 0;
          if (aYt !== bYt) return aYt - bYt;
          const aExact = (a.artist || '').toLowerCase().includes(target) ? 0 : 1;
          const bExact = (b.artist || '').toLowerCase().includes(target) ? 0 : 1;
          return aExact - bExact;
        });

        const seen = new Set<string>();
        const cleaned: Song[] = [];
        for (const s of sorted) {
          const c = cleanForArtist(s);
          const key = c.title.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
          if (!key || seen.has(key)) continue;
          seen.add(key);
          cleaned.push(c);
        }
        if (cleaned.length > 0) {
          artistSongsCache.set(cacheKey, cleaned);
        }
        setSongs(cleaned);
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

  const heroArt = songs.find((x) => x.artwork)?.artwork || '';

  const albums = useMemo<AlbumSummary[]>(() => {
    const seen = new Set<string>();
    const out: AlbumSummary[] = [];
    for (const song of songs) {
      const name = song.album?.trim();
      if (!name || name.toLowerCase() === 'single' || seen.has(name.toLowerCase())) continue;
      seen.add(name.toLowerCase());
      out.push({ name, artwork: song.artwork || heroArt });
    }
    return out;
  }, [songs, heroArt]);

  const recentAlbum = albums[0] ?? null;

  const songColumns = useMemo(() => {
    const top = songs.slice(0, 16);
    const cols: Song[][] = [];
    for (let i = 0; i < top.length; i += 4) {
      cols.push(top.slice(i, i + 4));
    }
    return cols;
  }, [songs]);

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

  const handleShare = async () => {
    const url = artistShareUrl(rawName || 'Artist');
    const text = `${rawName || 'Artist'} on Punjabi Beats\n${url}`;
    if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.clipboard) {
      await navigator.clipboard.writeText(url).catch(() => {});
      showToast('Artist link copied');
      return;
    }
    Share.share({ title: rawName || 'Artist', message: text }).catch(() => {});
  };

  const colWidth = Math.min(320 * k, winW - 56 * k);
  const albumSize = Math.min(168 * k, (winW - 52 * k) / 2);

  return (
    <View style={s.root}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: bottomPad }}
      >
        {/* Hero Banner */}
        <View style={{ height: 340 * k, width: '100%', backgroundColor: '#121215', justifyContent: 'flex-end' }}>
          {heroArt ? (
            <Image source={{ uri: heroArt }} style={StyleSheet.absoluteFill} contentFit="cover" transition={200} />
          ) : null}
          <LinearGradient
            colors={['rgba(0,0,0,0.28)', 'rgba(0,0,0,0.35)', 'rgba(0,0,0,0.88)', '#000000']}
            locations={[0, 0.45, 0.82, 1]}
            style={StyleSheet.absoluteFill}
            pointerEvents="none"
          />

          {/* Floating Top Nav */}
          <View style={[s.topBar, { paddingHorizontal: 16 * k, top: 14 * k }]}>
            <Pressable
              hitSlop={10}
              accessibilityLabel="Back"
              onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
              style={({ pressed }) => [
                s.circleGlass,
                { width: 40 * k, height: 40 * k, borderRadius: 20 * k },
                pressed && { opacity: 0.75 },
              ]}
            >
              <Svg width={18 * k} height={18 * k} viewBox="0 0 24 24">
                <Path d="M15 18l-6-6 6-6" stroke="#FFFFFF" strokeWidth={2.3} strokeLinecap="round" strokeLinejoin="round" fill="none" />
              </Svg>
            </Pressable>

            <View style={[s.topRightPill, { height: 40 * k, borderRadius: 20 * k, paddingHorizontal: 6 * k, gap: 4 * k }]}>
              <Pressable
                hitSlop={8}
                accessibilityLabel="Share Artist"
                onPress={handleShare}
                style={({ pressed }) => [
                  { width: 32 * k, height: 32 * k, alignItems: 'center', justifyContent: 'center' },
                  pressed && { opacity: 0.7 },
                ]}
              >
                <Svg width={17 * k} height={17 * k} viewBox="0 0 24 24">
                  <Path d="M4 12v7a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7" stroke="#FFFFFF" strokeWidth={1.9} strokeLinecap="round" fill="none" />
                  <Path d="M16 6l-4-4-4 4M12 2v13" stroke="#FFFFFF" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" fill="none" />
                </Svg>
              </Pressable>
              <Pressable
                hitSlop={8}
                accessibilityLabel="Account"
                onPress={() => router.push('/login')}
                style={({ pressed }) => [
                  { width: 32 * k, height: 32 * k, alignItems: 'center', justifyContent: 'center' },
                  pressed && { opacity: 0.7 },
                ]}
              >
                <Svg width={17 * k} height={17 * k} viewBox="0 0 24 24">
                  <Circle cx={12} cy={8.5} r={3.5} stroke="#FFFFFF" strokeWidth={1.8} fill="none" />
                  <Path d="M5.5 19.5c1.5-3.2 4-4.5 6.5-4.5s5 1.3 6.5 4.5" stroke="#FFFFFF" strokeWidth={1.8} strokeLinecap="round" fill="none" />
                </Svg>
              </Pressable>
            </View>
          </View>

          <View style={{ alignItems: 'center', paddingHorizontal: 20 * k, paddingBottom: 14 * k }}>
            <Text
              testID="artist-screen-title"
              numberOfLines={2}
              style={{
                fontFamily: FONT_BOLD,
                fontSize: 32 * k,
                color: '#FFFFFF',
                textAlign: 'center',
                letterSpacing: -0.5,
              }}
            >
              {rawName || 'Artist'}
            </Text>

            {/* Centered Shuffle / Play / Star controls */}
            {songs.length > 0 && (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 18 * k, marginTop: 16 * k }}>
                <Pressable
                  testID="artist-shuffle"
                  onPress={shufflePlay}
                  style={({ pressed }) => [
                    s.circleGlass,
                    { width: 46 * k, height: 46 * k, borderRadius: 23 * k },
                    pressed && { opacity: 0.75 },
                  ]}
                >
                  <Svg width={20 * k} height={20 * k} viewBox="0 0 24 24">
                    <Path
                      d="M16 3h5v5M4 20L21 3M21 16v5h-5M15 15l6 6M4 4l5 5"
                      stroke="#FFFFFF"
                      strokeWidth={2}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      fill="none"
                    />
                  </Svg>
                </Pressable>

                <Pressable
                  testID="artist-play-all"
                  onPress={playAll}
                  style={({ pressed }) => [
                    {
                      width: 64 * k,
                      height: 64 * k,
                      borderRadius: 32 * k,
                      backgroundColor: '#FFFFFF',
                      alignItems: 'center',
                      justifyContent: 'center',
                    },
                    pressed && { opacity: 0.85 },
                  ]}
                >
                  <Svg width={24 * k} height={24 * k} viewBox="0 0 24 24">
                    <Polygon points="6,4 20,12 6,20" fill="#111111" />
                  </Svg>
                </Pressable>

                <Pressable
                  testID="artist-star"
                  onPress={() => {
                    const next = !starred;
                    setStarred(next);
                    showToast(next ? `Following ${rawName || 'artist'}` : `Unfollowed ${rawName || 'artist'}`);
                  }}
                  style={({ pressed }) => [
                    s.circleGlass,
                    { width: 46 * k, height: 46 * k, borderRadius: 23 * k },
                    pressed && { opacity: 0.75 },
                  ]}
                >
                  <Svg width={20 * k} height={20 * k} viewBox="0 0 24 24">
                    <Path
                      d="M12 2l3.1 6.3 6.9 1-5 4.9 1.2 6.8L12 17.8 5.8 21l1.2-6.8-5-4.9 6.9-1z"
                      stroke="#FFFFFF"
                      strokeWidth={1.8}
                      strokeLinejoin="round"
                      fill={starred ? '#FFFFFF' : 'none'}
                    />
                  </Svg>
                </Pressable>
              </View>
            )}
          </View>
        </View>

        {/* Body */}
        <View style={{ paddingHorizontal: 18 * k, paddingTop: 14 * k, gap: 24 * k }}>
          {loading ? (
            <ArtistSkeleton k={k} />
          ) : error ? (
            <View style={{ gap: 10 * k, alignItems: 'flex-start' }}>
              <Text style={{ fontFamily: FONT_MED, fontSize: 14 * k, color: UI.danger }}>{error}</Text>
              <Pressable
                onPress={load}
                style={({ pressed }) => [s.secondaryPill, { paddingHorizontal: 16 * k, paddingVertical: 8 * k }, pressed && { opacity: 0.75 }]}
              >
                <Text style={{ fontFamily: FONT_SEMI, fontSize: 13 * k, color: UI.text }}>Retry</Text>
              </Pressable>
            </View>
          ) : songs.length === 0 ? (
            <Text style={{ fontFamily: FONT_MED, fontSize: 14 * k, color: UI.muted }}>
              {`No songs found for "${queryName}".`}
            </Text>
          ) : (
            <>
              {/* Recent Album Glass Card */}
              {recentAlbum && (
                <Pressable
                  onPress={() => router.push({ pathname: '/album', params: { name: recentAlbum.name } })}
                  style={({ pressed }) => [
                    s.recentCard,
                    { borderRadius: 18 * k, padding: 12 * k, gap: 14 * k },
                    pressed && { opacity: 0.8 },
                  ]}
                >
                  <Image
                    source={{ uri: recentAlbum.artwork }}
                    style={{ width: 68 * k, height: 68 * k, borderRadius: 10 * k }}
                    contentFit="cover"
                  />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={{ fontFamily: FONT_MED, fontSize: 12 * k, color: '#8E8E93' }}>Album</Text>
                    <Text numberOfLines={1} style={{ fontFamily: FONT_BOLD, fontSize: 17 * k, color: '#FFFFFF', marginTop: 2 * k }}>
                      {recentAlbum.name}
                    </Text>
                    <Text style={{ fontFamily: FONT_MED, fontSize: 12.5 * k, color: '#8E8E93', marginTop: 2 * k }}>
                      Recent Album
                    </Text>
                  </View>
                </Pressable>
              )}

              {/* Top songs — horizontal 4-row columns */}
              <View>
                <Text style={{ fontFamily: FONT_BOLD, fontSize: 21 * k, color: '#FFFFFF', marginBottom: 10 * k }}>
                  Top songs
                </Text>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  decelerationRate="fast"
                  snapToInterval={colWidth + 14 * k}
                  contentContainerStyle={{ gap: 14 * k }}
                >
                  {songColumns.map((col, ci) => (
                    <View key={ci} style={{ width: colWidth }}>
                      {col.map((item) => (
                        <SongListRow key={item.id} song={item} queue={songs} from={queryName} onOptions={setSelected} />
                      ))}
                    </View>
                  ))}
                </ScrollView>
              </View>

              {/* Albums */}
              {albums.length > 0 && (
                <View>
                  <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 * k }}>
                    <Text style={{ fontFamily: FONT_BOLD, fontSize: 21 * k, color: '#FFFFFF' }}>Albums</Text>
                    {albums.length > 2 && (
                      <Pressable onPress={() => setShowAllAlbums((v) => !v)} hitSlop={8}>
                        <Text style={{ fontFamily: FONT_MED, fontSize: 14 * k, color: '#A1A1AA' }}>
                          {showAllAlbums ? 'Show less' : 'Show all'}
                        </Text>
                      </Pressable>
                    )}
                  </View>

                  {showAllAlbums ? (
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 14 * k }}>
                      {albums.map((alb) => (
                        <Pressable
                          key={alb.name}
                          onPress={() => router.push({ pathname: '/album', params: { name: alb.name } })}
                          style={({ pressed }) => [{ width: albumSize }, pressed && { opacity: 0.8 }]}
                        >
                          <Image
                            source={{ uri: alb.artwork }}
                            style={{ width: albumSize, height: albumSize, borderRadius: 14 * k, backgroundColor: '#161618' }}
                            contentFit="cover"
                          />
                          <Text numberOfLines={1} style={{ fontFamily: FONT_SEMI, fontSize: 13.5 * k, color: '#FFFFFF', marginTop: 8 * k }}>
                            {alb.name}
                          </Text>
                        </Pressable>
                      ))}
                    </View>
                  ) : (
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 14 * k }}>
                      {albums.map((alb) => (
                        <Pressable
                          key={alb.name}
                          onPress={() => router.push({ pathname: '/album', params: { name: alb.name } })}
                          style={({ pressed }) => [{ width: albumSize }, pressed && { opacity: 0.8 }]}
                        >
                          <Image
                            source={{ uri: alb.artwork }}
                            style={{ width: albumSize, height: albumSize, borderRadius: 14 * k, backgroundColor: '#161618' }}
                            contentFit="cover"
                          />
                          <Text numberOfLines={1} style={{ fontFamily: FONT_SEMI, fontSize: 13.5 * k, color: '#FFFFFF', marginTop: 8 * k }}>
                            {alb.name}
                          </Text>
                        </Pressable>
                      ))}
                    </ScrollView>
                  )}
                </View>
              )}

              {/* Featured on */}
              <View>
                <Text style={{ fontFamily: FONT_BOLD, fontSize: 21 * k, color: '#FFFFFF', marginBottom: 12 * k }}>
                  Featured on
                </Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 14 * k }}>
                  {[
                    { title: `Presenting ${queryName}`, sub: 'Playlist · Punjabi Beats', q: queryName, art: heroArt },
                    { title: 'Punjabi Heartbreak', sub: 'Playlist · Punjabi Beats', q: 'Punjabi sad songs', art: songs[1]?.artwork || heroArt },
                    { title: `${queryName} Essentials`, sub: 'Playlist · Top Hits', q: `${queryName} best songs`, art: songs[2]?.artwork || heroArt },
                  ].map((item) => (
                    <Pressable
                      key={item.title}
                      onPress={() => router.push({ pathname: '/search', params: { q: item.q } })}
                      style={({ pressed }) => [{ width: albumSize }, pressed && { opacity: 0.8 }]}
                    >
                      <Image
                        source={item.art ? { uri: item.art } : undefined}
                        style={{ width: albumSize, height: albumSize, borderRadius: 14 * k, backgroundColor: '#161618' }}
                        contentFit="cover"
                      />
                      <Text numberOfLines={1} style={{ fontFamily: FONT_SEMI, fontSize: 13.5 * k, color: '#FFFFFF', marginTop: 8 * k }}>
                        {item.title}
                      </Text>
                      <Text numberOfLines={1} style={{ fontFamily: FONT_MED, fontSize: 12 * k, color: '#8E8E93', marginTop: 2 * k }}>
                        {item.sub}
                      </Text>
                    </Pressable>
                  ))}
                </ScrollView>
              </View>

              {/* Playlists by <Artist> */}
              <View>
                <Text style={{ fontFamily: FONT_BOLD, fontSize: 21 * k, color: '#FFFFFF', marginBottom: 12 * k }}>
                  {`Playlists by ${queryName}`}
                </Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 14 * k }}>
                  <Pressable
                    onPress={() => playSong(songs[0], songs, `${queryName} Live`)}
                    style={({ pressed }) => [{ width: albumSize }, pressed && { opacity: 0.8 }]}
                  >
                    <View
                      style={{
                        width: albumSize,
                        height: albumSize,
                        borderRadius: 14 * k,
                        backgroundColor: '#1C1B3A',
                        overflow: 'hidden',
                        justifyContent: 'center',
                      }}
                    >
                      {heroArt ? (
                        <Image source={{ uri: heroArt }} style={{ width: '100%', height: albumSize * 0.62 }} contentFit="cover" />
                      ) : null}
                    </View>
                    <Text numberOfLines={1} style={{ fontFamily: FONT_SEMI, fontSize: 13.5 * k, color: '#FFFFFF', marginTop: 8 * k }}>
                      {`${queryName.toUpperCase()} LIVE`}
                    </Text>
                    <Text numberOfLines={1} style={{ fontFamily: FONT_MED, fontSize: 12 * k, color: '#8E8E93', marginTop: 2 * k }}>
                      {`Playlist · ${queryName} · ${songs.length} tracks`}
                    </Text>
                  </Pressable>
                </ScrollView>
              </View>

              {/* Fans might also like */}
              <View>
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 * k }}>
                  <Text style={{ fontFamily: FONT_BOLD, fontSize: 21 * k, color: '#FFFFFF' }}>
                    Fans might also like
                  </Text>
                  <Pressable onPress={() => router.push('/search')} hitSlop={8}>
                    <Text style={{ fontFamily: FONT_MED, fontSize: 14 * k, color: '#A1A1AA' }}>Show all</Text>
                  </Pressable>
                </View>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 14 * k }}>
                  {(() => {
                    const relatedMap = new Map<string, string>();
                    const lowerTarget = queryName.toLowerCase();
                    for (const s2 of songs) {
                      for (const part of (s2.artist || '').split(/,|&|\bfeat\.?\b|\bft\.?\b/i)) {
                        const clean = part.trim();
                        if (!clean || clean.toLowerCase() === lowerTarget || clean.length < 3) continue;
                        if (!relatedMap.has(clean.toLowerCase())) relatedMap.set(clean.toLowerCase(), clean);
                      }
                    }
                    const fallbackArtists = ['Musahib', 'Rohanpreet Singh', 'Arjan Dhillon', 'Amrinder Gill', 'B Praak', 'Satinder Sartaaj'];
                    for (const fa of fallbackArtists) {
                      if (relatedMap.size >= 6) break;
                      if (fa.toLowerCase() !== lowerTarget && !relatedMap.has(fa.toLowerCase())) {
                        relatedMap.set(fa.toLowerCase(), fa);
                      }
                    }
                    return [...relatedMap.values()].slice(0, 6).map((name, idx) => (
                      <Pressable
                        key={name}
                        onPress={() => router.push({ pathname: '/artist', params: { name } })}
                        style={({ pressed }) => [{ width: albumSize }, pressed && { opacity: 0.8 }]}
                      >
                        <View
                          style={{
                            width: albumSize,
                            height: albumSize,
                            borderRadius: 14 * k,
                            backgroundColor: '#1C1C1E',
                            alignItems: 'center',
                            justifyContent: 'center',
                            overflow: 'hidden',
                          }}
                        >
                          {songs[idx]?.artwork ? (
                            <Image source={{ uri: songs[idx].artwork }} style={StyleSheet.absoluteFill} contentFit="cover" />
                          ) : (
                            <Text style={{ fontFamily: FONT_BOLD, fontSize: 28 * k, color: '#FFFFFF' }}>
                              {name.slice(0, 1).toUpperCase()}
                            </Text>
                          )}
                        </View>
                        <Text numberOfLines={1} style={{ fontFamily: FONT_SEMI, fontSize: 13.5 * k, color: '#FFFFFF', marginTop: 8 * k }}>
                          {name}
                        </Text>
                        <Text numberOfLines={1} style={{ fontFamily: FONT_MED, fontSize: 12 * k, color: '#8E8E93', marginTop: 2 * k }}>
                          Artist
                        </Text>
                      </Pressable>
                    ));
                  })()}
                </ScrollView>
              </View>

              {/* About the artist */}
              <View>
                <Text style={{ fontFamily: FONT_BOLD, fontSize: 21 * k, color: '#FFFFFF', marginBottom: 8 * k }}>
                  About the artist
                </Text>
                <Text
                  numberOfLines={aboutExpanded ? undefined : 2}
                  style={{ fontFamily: FONT_MED, fontSize: 14 * k, color: 'rgba(255,255,255,0.78)', lineHeight: 20 * k }}
                >
                  {`Listen to ${queryName}'s top tracks, albums, and curated playlists on Punjabi Beats. Synced lyrics and high-quality audio included.`}
                </Text>
                <Pressable onPress={() => setAboutExpanded((v) => !v)} hitSlop={8} style={{ marginTop: 4 * k, marginBottom: 12 * k, alignSelf: 'flex-start' }}>
                  <Text style={{ fontFamily: FONT_SEMI, fontSize: 13.5 * k, color: '#A78BFA' }}>
                    {aboutExpanded ? 'Less' : 'More'}
                  </Text>
                </Pressable>
                <View style={{ gap: 8 * k, alignItems: 'flex-start' }}>
                  <View style={{ paddingHorizontal: 14 * k, paddingVertical: 8 * k, borderRadius: 999, backgroundColor: 'rgba(255,255,255,0.10)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.14)' }}>
                    <Text style={{ fontFamily: FONT_SEMI, fontSize: 12.5 * k, color: '#FFFFFF' }}>
                      {`${songs.length} ${songs.length === 1 ? 'track' : 'tracks'} available`}
                    </Text>
                  </View>
                  <View style={{ paddingHorizontal: 14 * k, paddingVertical: 8 * k, borderRadius: 999, backgroundColor: 'rgba(255,255,255,0.10)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.14)' }}>
                    <Text style={{ fontFamily: FONT_SEMI, fontSize: 12.5 * k, color: '#FFFFFF' }}>
                      {`${albums.length} ${albums.length === 1 ? 'album' : 'albums'} · Punjabi Beats`}
                    </Text>
                  </View>
                </View>
              </View>
            </>
          )}
        </View>
      </ScrollView>

      <OptionsSheet song={selected} onClose={() => setSelected(null)} />
    </View>
  );
}

function ArtistSkeleton({ k }: { k: number }) {
  const pulse = useMemo(() => new Animated.Value(0.45), []);

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, {
          toValue: 0.9,
          duration: 650,
          useNativeDriver: Platform.OS !== 'web',
        }),
        Animated.timing(pulse, {
          toValue: 0.45,
          duration: 650,
          useNativeDriver: Platform.OS !== 'web',
        }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [pulse]);

  return (
    <View style={{ marginTop: 18 * k, gap: 14 * k }}>
      {/* Recent Album card skeleton */}
      <Animated.View
        style={{
          height: 88 * k,
          borderRadius: 16 * k,
          backgroundColor: 'rgba(255,255,255,0.08)',
          opacity: pulse,
        }}
      />
      {/* Top Songs heading skeleton */}
      <Animated.View
        style={{
          width: 120 * k,
          height: 20 * k,
          borderRadius: 8 * k,
          backgroundColor: 'rgba(255,255,255,0.1)',
          opacity: pulse,
        }}
      />
      {/* 5 song row skeletons matching SongListRow height */}
      {[0, 1, 2, 3, 4].map((i) => (
        <View key={i} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 * k, paddingVertical: 4 * k }}>
          <Animated.View
            style={{
              width: 52 * k,
              height: 52 * k,
              borderRadius: 8 * k,
              backgroundColor: 'rgba(255,255,255,0.09)',
              opacity: pulse,
            }}
          />
          <View style={{ flex: 1, gap: 8 * k }}>
            <Animated.View
              style={{
                width: `${68 - i * 5}%`,
                height: 14 * k,
                borderRadius: 6 * k,
                backgroundColor: 'rgba(255,255,255,0.1)',
                opacity: pulse,
              }}
            />
            <Animated.View
              style={{
                width: '40%',
                height: 11 * k,
                borderRadius: 6 * k,
                backgroundColor: 'rgba(255,255,255,0.07)',
                opacity: pulse,
              }}
            />
          </View>
        </View>
      ))}
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#000000' },
  topBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    zIndex: 10,
  },
  circleGlass: {
    backgroundColor: 'rgba(28,28,32,0.72)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  topRightPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(28,28,32,0.72)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.14)',
  },
  recentCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
  },
  secondaryPill: {
    borderRadius: 999,
    backgroundColor: UI.pillBg,
    borderWidth: 1,
    borderColor: UI.border,
  },
});
