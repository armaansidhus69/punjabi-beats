import { useEffect, useState } from 'react';
import { Image } from 'expo-image';
import { FlatList, Modal, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { router } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Path } from 'react-native-svg';
import { MOODS, searchSongs, type Song } from '../src/api/saavn';
import { episodeToSong, fetchPodcastShow, PODCAST_FEEDS, type PodcastFeedSeed, type PodcastShow } from '../src/api/podcasts';
import { searchSongsWithFallback } from '../src/api/engineFallback';
import { OptionsSheet } from '../src/components/OptionsSheet';
import { SongListRow } from '../src/components/SongListRow';
import { usePlayer } from '../src/store/player';
import { useBottomInsetPadding, useScale } from '../src/theme/layout';
import { FONT_BOLD, FONT_MED, FONT_SEMI } from '../src/theme/fonts';

/** Explore — artwork-backed mood grid: art + colour wash + label. */
export default function Explore() {
  const [art, setArt] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState<string | null>(null);
  const [detailMood, setDetailMood] = useState<{ label: string; color: string; songs: Song[] } | null>(null);
  const [detailPodcast, setDetailPodcast] = useState<PodcastShow | null>(null);
  const [podcastError, setPodcastError] = useState<string | null>(null);
  const [selectedSong, setSelectedSong] = useState<Song | null>(null);
  const playSong = usePlayer((s) => s.playSong);
  const k = useScale();
  const bottomPad = useBottomInsetPadding();
  const { width } = useWindowDimensions();

  const pad = 20 * k;
  const gap = 13 * k;
  const cols = width >= 900 ? 4 : width >= 620 ? 3 : 2;
  const tileSize = Math.floor((width - pad * 2 - gap * (cols - 1)) / cols);

  useEffect(() => {
    let alive = true;
    (async () => {
      const results = await Promise.allSettled(MOODS.map((m) => searchSongs(m.query, 2)));
      if (!alive) return;
      const map: Record<string, string> = {};
      results.forEach((r, i) => {
        if (r.status === 'fulfilled' && r.value[0]?.artwork) map[MOODS[i].label] = r.value[0].artwork;
      });
      setArt(map);
    })();
    return () => { alive = false; };
  }, []);

  const openMood = async (mood: (typeof MOODS)[number]) => {
    setLoading(mood.label);
    try {
      const songs = await searchSongsWithFallback(mood.query, 20);
      if (songs.length) {
        setDetailMood({ label: mood.label, color: mood.color, songs });
      }
    } finally {
      setLoading(null);
    }
  };

  const openPodcast = async (seed: PodcastFeedSeed) => {
    setLoading(seed.id);
    setPodcastError(null);
    try {
      const show = await fetchPodcastShow(seed);
      setDetailPodcast(show);
    } catch {
      setPodcastError(`Could not load ${seed.title}. Check your internet connection.`);
    } finally {
      setLoading(null);
    }
  };

  return (
    <ScrollView style={s.scroll} contentContainerStyle={{ padding: pad, paddingTop: 16 * k, paddingBottom: bottomPad }} showsVerticalScrollIndicator={false}>
      <Text style={{ fontFamily: FONT_BOLD, fontSize: 36 * k, color: '#FFFFFF', marginBottom: 18 * k }}>Explore</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap }}>
        {MOODS.map((m) => (
          <Pressable
            key={m.label}
            testID={`explore-mood-${m.label.toLowerCase()}`}
            onPress={() =>
              router.push({
                pathname: '/mood',
                params: { label: m.label, query: m.query, color: m.color },
              })
            }
            style={({ pressed }) => [
              { width: tileSize, height: tileSize, borderRadius: 13 * k, overflow: 'hidden', backgroundColor: 'rgba(255,255,255,0.05)', padding: 12 * k, justifyContent: 'space-between' },
              pressed && { opacity: 0.85 },
            ]}
          >
            {art[m.label] ? <Image source={{ uri: art[m.label] }} style={StyleSheet.absoluteFill} contentFit="cover" transition={200} /> : null}
            <LinearGradient
              colors={[`${m.color}F2`, `${m.color}B3`, `${m.color}33`]}
              locations={[0, 0.45, 1]}
              start={{ x: 0, y: 0.5 }}
              end={{ x: 1, y: 0.5 }}
              style={StyleSheet.absoluteFill}
            />
            <Text style={{ fontFamily: FONT_BOLD, fontSize: 17 * k, color: '#FFFFFF' }}>{m.label}</Text>
            <Text style={{ fontFamily: FONT_MED, fontSize: 11 * k, color: 'rgba(255,255,255,0.85)' }}>
              {loading === m.label ? 'Loading…' : m.query.split(' ').slice(0, 3).join(' ')}
            </Text>
          </Pressable>
        ))}
      </View>

      <Text style={{ fontFamily: FONT_BOLD, fontSize: 22 * k, color: '#FFFFFF', marginTop: 28 * k, marginBottom: 14 * k }}>
        Podcasts
      </Text>
      {podcastError && (
        <Text style={{ fontFamily: FONT_MED, fontSize: 13 * k, color: '#FF6961', marginBottom: 10 * k }}>
          {podcastError}
        </Text>
      )}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap }}>
        {PODCAST_FEEDS.map((pod) => (
          <Pressable
            key={pod.id}
            testID={`explore-podcast-${pod.id}`}
            onPress={() => openPodcast(pod)}
            style={({ pressed }) => [
              { width: tileSize, height: tileSize, borderRadius: 13 * k, overflow: 'hidden', backgroundColor: pod.color, padding: 12 * k, justifyContent: 'space-between' },
              pressed && { opacity: 0.85 },
            ]}
          >
            <Image source={{ uri: pod.artwork }} style={StyleSheet.absoluteFill} contentFit="cover" transition={200} />
            <LinearGradient
              colors={[`${pod.color}E6`, `${pod.color}99`, 'rgba(0,0,0,0.75)']}
              locations={[0, 0.5, 1]}
              style={StyleSheet.absoluteFill}
            />
            <Text numberOfLines={2} style={{ fontFamily: FONT_BOLD, fontSize: 16 * k, color: '#FFFFFF' }}>{pod.title}</Text>
            <Text numberOfLines={1} style={{ fontFamily: FONT_MED, fontSize: 11 * k, color: 'rgba(255,255,255,0.85)' }}>
              {loading === pod.id ? 'Loading RSS…' : pod.author}
            </Text>
          </Pressable>
        ))}
      </View>
      <Modal
        visible={Boolean(detailMood)}
        animationType="slide"
        onRequestClose={() => setDetailMood(null)}
      >
        {detailMood && (
          <View style={{ flex: 1, backgroundColor: '#0B0B0D' }}>
            <FlatList
              data={detailMood.songs}
              keyExtractor={(item, idx) => `${item.id}-${idx}`}
              showsVerticalScrollIndicator={false}
              contentContainerStyle={{ padding: pad, paddingTop: 18 * k, paddingBottom: bottomPad }}
              ListHeaderComponent={
                <View style={{ marginBottom: 18 * k }}>
                  <Pressable
                    onPress={() => setDetailMood(null)}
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
                    <View style={{ width: 170 * k, height: 170 * k, borderRadius: 18 * k, overflow: 'hidden', backgroundColor: detailMood.color, marginBottom: 14 * k }}>
                      {detailMood.songs[0]?.artwork ? (
                        <Image source={{ uri: detailMood.songs[0].artwork }} style={StyleSheet.absoluteFill} contentFit="cover" />
                      ) : null}
                    </View>
                    <Text style={{ fontFamily: FONT_BOLD, fontSize: 22 * k, color: '#FFFFFF', textAlign: 'center' }}>
                      {detailMood.label}
                    </Text>
                    <Text style={{ fontFamily: FONT_MED, fontSize: 13 * k, color: '#8E8E93', textAlign: 'center', marginTop: 4 * k }}>
                      {`${detailMood.songs.length} tracks`}
                    </Text>
                  </View>
                  <View style={{ flexDirection: 'row', gap: 10 * k, justifyContent: 'center' }}>
                    <Pressable
                      onPress={() => playSong(detailMood.songs[0], detailMood.songs, detailMood.label)}
                      style={({ pressed }) => [
                        { paddingHorizontal: 22 * k, paddingVertical: 10 * k, borderRadius: 999, backgroundColor: '#FFFFFF' },
                        pressed && { opacity: 0.85 },
                      ]}
                    >
                      <Text style={{ fontFamily: FONT_SEMI, fontSize: 14 * k, color: '#111111' }}>Play</Text>
                    </Pressable>
                    <Pressable
                      onPress={() => {
                        const list = [...detailMood.songs].sort(() => Math.random() - 0.5);
                        playSong(list[0], list, detailMood.label);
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
                  queue={detailMood.songs}
                  from={detailMood.label}
                  onOptions={setSelectedSong}
                />
              )}
            />
          </View>
        )}
      </Modal>
      <OptionsSheet song={selectedSong} onClose={() => setSelectedSong(null)} />
      <Modal
        visible={Boolean(detailPodcast)}
        animationType="slide"
        onRequestClose={() => setDetailPodcast(null)}
      >
        {detailPodcast && (
          <View style={{ flex: 1, backgroundColor: '#0B0B0D' }}>
            <FlatList
              data={detailPodcast.episodes}
              keyExtractor={(item) => item.id}
              showsVerticalScrollIndicator={false}
              contentContainerStyle={{ padding: pad, paddingTop: 18 * k, paddingBottom: bottomPad }}
              ListHeaderComponent={
                <View style={{ marginBottom: 18 * k }}>
                  <Pressable
                    onPress={() => setDetailPodcast(null)}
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
                  <View style={{ alignItems: 'center', marginBottom: 14 * k }}>
                    <View style={{ width: 156 * k, height: 156 * k, borderRadius: 18 * k, overflow: 'hidden', backgroundColor: 'rgba(255,255,255,0.08)', marginBottom: 12 * k }}>
                      {detailPodcast.artwork ? (
                        <Image source={{ uri: detailPodcast.artwork }} style={StyleSheet.absoluteFill} contentFit="cover" />
                      ) : null}
                    </View>
                    <Text style={{ fontFamily: FONT_BOLD, fontSize: 21 * k, color: '#FFFFFF', textAlign: 'center' }}>
                      {detailPodcast.title}
                    </Text>
                    <Text style={{ fontFamily: FONT_MED, fontSize: 13 * k, color: '#8E8E93', textAlign: 'center', marginTop: 4 * k }}>
                      {`${detailPodcast.author} · ${detailPodcast.episodes.length} episodes`}
                    </Text>
                    {detailPodcast.description ? (
                      <Text numberOfLines={3} style={{ fontFamily: FONT_MED, fontSize: 12.5 * k, color: 'rgba(255,255,255,0.72)', textAlign: 'center', marginTop: 8 * k }}>
                        {detailPodcast.description}
                      </Text>
                    ) : null}
                  </View>
                </View>
              }
              renderItem={({ item }) => {
                const asSong = episodeToSong(item, detailPodcast);
                const queue = detailPodcast.episodes.map((ep) => episodeToSong(ep, detailPodcast));
                return (
                  <Pressable
                    onPress={() => playSong(asSong, queue, detailPodcast.title)}
                    style={({ pressed }) => [
                      {
                        paddingVertical: 12 * k,
                        borderBottomWidth: 1,
                        borderBottomColor: 'rgba(255,255,255,0.07)',
                      },
                      pressed && { opacity: 0.75 },
                    ]}
                  >
                    <Text numberOfLines={2} style={{ fontFamily: FONT_SEMI, fontSize: 14.5 * k, color: '#FFFFFF' }}>
                      {item.title}
                    </Text>
                    <Text numberOfLines={1} style={{ fontFamily: FONT_MED, fontSize: 11.5 * k, color: '#8E8E93', marginTop: 3 * k }}>
                      {`${item.pubDate ? item.pubDate.slice(0, 16) : 'Episode'}${item.durationSec ? ` · ${Math.round(item.durationSec / 60)} min` : ''}`}
                    </Text>
                    {item.description ? (
                      <Text numberOfLines={2} style={{ fontFamily: FONT_MED, fontSize: 12 * k, color: 'rgba(255,255,255,0.65)', marginTop: 4 * k }}>
                        {item.description}
                      </Text>
                    ) : null}
                  </Pressable>
                );
              }}
            />
          </View>
        )}
      </Modal>
    </ScrollView>
  );
}

const s = StyleSheet.create({
  scroll: { flex: 1, backgroundColor: '#000000' },
});
