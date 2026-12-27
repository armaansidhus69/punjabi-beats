import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Svg, { Path, Polygon } from 'react-native-svg';
import { ReplayStoryModal } from '../src/components/ReplayStoryModal';
import { useListeningHistory } from '../src/store/listeningHistory';
import { computeReplayHubStats, type ReplayPeriod } from '../src/store/listeningStatsLogic';
import { usePlayer } from '../src/store/player';
import { FONT, FONT_BOLD, FONT_MED, FONT_SEMI } from '../src/theme/fonts';
import { useBottomInsetPadding, useScale } from '../src/theme/layout';

const PERIODS: { id: ReplayPeriod; label: string }[] = [
  { id: 'weekly', label: 'Weekly' },
  { id: 'monthly', label: 'Monthly' },
  { id: 'yearly', label: 'Yearly' },
  { id: 'lifetime', label: 'Lifetime' },
];

export default function ReplayScreen() {
  const events = useListeningHistory((s) => s.events);
  const playSong = usePlayer((s) => s.playSong);
  const [period, setPeriod] = useState<ReplayPeriod>('lifetime');
  const [storyOpen, setStoryOpen] = useState(false);
  const k = useScale();
  const bottomPad = useBottomInsetPadding();

  const stats = useMemo(() => computeReplayHubStats(events, period), [events, period]);

  const highlightCards = useMemo(() => {
    const topArtist = stats.topArtists[0];
    const topSong = stats.topSongs[0];
    const topAlbum = stats.topAlbums[0];
    return [
      {
        id: 'artist',
        headline: topArtist ? topArtist.name : 'No artist yet',
        subLabel: 'TOP ARTIST',
        footer: topArtist ? `${Math.round(topArtist.totalSec / 60)} min · ${topArtist.plays} plays` : 'Play 30s+ to unlock',
        colors: ['#2C2F3A', '#1B1C22'] as const,
      },
      {
        id: 'song',
        headline: topSong ? topSong.title : 'No song yet',
        subLabel: 'TOP SONG',
        footer: topSong ? `${topSong.artist} · ${topSong.plays} plays` : 'Play 30s+ to unlock',
        colors: ['#A6450D', '#5E1138'] as const,
      },
      {
        id: 'minutes',
        headline: `${stats.totalMinutes}`,
        subLabel: 'MINUTES LISTENED',
        footer: `${stats.totalPlays} plays · ${stats.periodLabel}`,
        colors: ['#7A5A18', '#521132'] as const,
      },
      {
        id: 'album',
        headline: topAlbum ? topAlbum.album : 'Single',
        subLabel: 'TOP ALBUM',
        footer: topAlbum ? `${topAlbum.artist} · ${Math.round(topAlbum.totalSec / 60)} min` : `${stats.totalPlays} plays`,
        colors: ['#9B781E', '#571235'] as const,
      },
    ];
  }, [stats]);

  return (
    <LinearGradient colors={['#3A140B', '#180B10', '#060608']} style={s.root}>
      <ScrollView
        contentContainerStyle={{ paddingTop: 14 * k, paddingBottom: bottomPad }}
        showsVerticalScrollIndicator={false}
      >
        <View style={{ paddingHorizontal: 20 * k, marginBottom: 10 * k }}>
          <Pressable
            hitSlop={10}
            accessibilityLabel="Back"
            onPress={() => (router.canGoBack() ? router.back() : router.replace('/stats'))}
            style={({ pressed }) => [
              s.backBtn,
              { width: 38 * k, height: 38 * k, borderRadius: 19 * k },
              pressed && { opacity: 0.75 },
            ]}
          >
            <Svg width={18 * k} height={18 * k} viewBox="0 0 24 24">
              <Path d="M15 18l-6-6 6-6" stroke="#FFFFFF" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" fill="none" />
            </Svg>
          </Pressable>
        </View>

        <View style={{ paddingHorizontal: 20 * k, marginBottom: 14 * k }}>
          <Text style={{ fontFamily: FONT_BOLD, fontSize: 36 * k, color: '#FFFFFF' }}>Replay</Text>
          <Text style={{ fontFamily: FONT_MED, fontSize: 15 * k, color: 'rgba(255,255,255,0.68)', marginTop: 2 * k }}>
            {stats.periodLabel}
          </Text>
        </View>

        {/* Weekly | Monthly | Yearly | Lifetime */}
        <View style={[s.segmentWrap, { marginHorizontal: 20 * k, borderRadius: 999, padding: 4 * k, marginBottom: 18 * k }]}>
          {PERIODS.map((p) => {
            const active = period === p.id;
            return (
              <Pressable
                key={p.id}
                testID={`replay-period-${p.id}`}
                onPress={() => setPeriod(p.id)}
                style={[
                  s.segmentBtn,
                  { paddingVertical: 8 * k, borderRadius: 999 },
                  active && s.segmentBtnActive,
                ]}
              >
                <Text style={{ fontFamily: FONT_SEMI, fontSize: 13 * k, color: active ? '#111111' : 'rgba(255,255,255,0.86)' }}>
                  {p.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {stats.totalPlays === 0 ? (
          <View testID="replay-empty-state" style={[s.emptyCard, { marginHorizontal: 20 * k, borderRadius: 20 * k, padding: 24 * k }]}>
            <Text style={{ fontFamily: FONT_SEMI, fontSize: 16 * k, color: '#FFFFFF', textAlign: 'center' }}>
              {`No ${stats.periodLabel.toLowerCase()} plays yet`}
            </Text>
            <Text style={{ fontFamily: FONT, fontSize: 13.5 * k, color: 'rgba(255,255,255,0.68)', textAlign: 'center', marginTop: 6 * k }}>
              Play any song for 30+ seconds to build your Replay cards and story.
            </Text>
          </View>
        ) : (
          <>
            {/* Horizontal Highlight Cards */}
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ paddingHorizontal: 20 * k, gap: 12 * k, marginBottom: 16 * k }}
            >
              {highlightCards.map((c) => (
                <LinearGradient
                  key={c.id}
                  colors={c.colors}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={[s.highlightCard, { width: 312 * k, borderRadius: 22 * k, padding: 20 * k }]}
                >
                  <Text style={{ fontFamily: FONT_SEMI, fontSize: 10.5 * k, color: 'rgba(255,255,255,0.72)', letterSpacing: 1.5 }}>
                    YOUR LISTENING EXPERIENCE
                  </Text>
                  <View style={{ marginVertical: 20 * k }}>
                    <Text numberOfLines={1} style={{ fontFamily: FONT_BOLD, fontSize: 30 * k, color: '#FFFFFF' }}>
                      {c.headline}
                    </Text>
                    <Text style={{ fontFamily: FONT_SEMI, fontSize: 11 * k, color: 'rgba(255,255,255,0.72)', letterSpacing: 1.2, marginTop: 2 * k }}>
                      {c.subLabel}
                    </Text>
                  </View>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end' }}>
                    <View>
                      <Text style={{ fontFamily: FONT_BOLD, fontSize: 11.5 * k, color: '#FFFFFF', letterSpacing: 1.4 }}>
                        PUNJABI BEATS LISTENER
                      </Text>
                      <Text style={{ fontFamily: FONT_MED, fontSize: 12 * k, color: 'rgba(255,255,255,0.72)', marginTop: 2 * k }}>
                        {c.footer}
                      </Text>
                    </View>
                    <View style={{ alignItems: 'flex-end' }}>
                      <Text style={{ fontFamily: FONT_MED, fontSize: 9.5 * k, color: 'rgba(255,255,255,0.62)', letterSpacing: 0.8 }}>
                        MEMBER SINCE
                      </Text>
                      <Text style={{ fontFamily: FONT_BOLD, fontSize: 14 * k, color: '#FFFFFF' }}>
                        {stats.memberSinceLabel}
                      </Text>
                    </View>
                  </View>
                </LinearGradient>
              ))}
            </ScrollView>

            {/* Play your Replay pill */}
            <Pressable
              testID="replay-play-story"
              onPress={() => setStoryOpen(true)}
              style={({ pressed }) => [
                s.playReplayBtn,
                { marginHorizontal: 20 * k, borderRadius: 16 * k, paddingHorizontal: 18 * k, height: 50 * k, marginBottom: 24 * k },
                pressed && { opacity: 0.8 },
              ]}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 * k }}>
                <Svg width={14 * k} height={14 * k} viewBox="0 0 24 24">
                  <Polygon points="4,2 22,12 4,22" fill="#FFFFFF" />
                </Svg>
                <Text style={{ fontFamily: FONT_SEMI, fontSize: 15.5 * k, color: '#FFFFFF' }}>
                  Play your Replay
                </Text>
              </View>
              <Svg width={16 * k} height={16 * k} viewBox="0 0 24 24">
                <Path d="M9 6l6 6-6 6" stroke="rgba(255,255,255,0.7)" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" fill="none" />
              </Svg>
            </Pressable>

            {/* Top songs list */}
            <View style={{ paddingHorizontal: 20 * k }}>
              <Text style={{ fontFamily: FONT_BOLD, fontSize: 22 * k, color: '#FFFFFF', marginBottom: 12 * k }}>
                Top songs
              </Text>
              <View style={{ gap: 12 * k }}>
                {stats.topSongs.map((item, idx) => (
                  <Pressable
                    key={item.songId}
                    onPress={() =>
                      playSong(
                        {
                          id: item.songId,
                          title: item.title,
                          artist: item.artist,
                          album: 'Replay',
                          duration: Math.round(item.totalSec / Math.max(1, item.plays)),
                          artwork: item.artwork || '',
                          streamUrl: '',
                        },
                        undefined,
                        'Replay',
                      )
                    }
                    style={({ pressed }) => [
                      { flexDirection: 'row', alignItems: 'center', gap: 12 * k },
                      pressed && { opacity: 0.75 },
                    ]}
                  >
                    <Text style={{ fontFamily: FONT_BOLD, fontSize: 15 * k, color: '#FA243C', width: 20 * k }}>
                      {idx + 1}
                    </Text>
                    <View style={{ width: 52 * k, height: 52 * k, borderRadius: 10 * k, overflow: 'hidden', backgroundColor: 'rgba(255,255,255,0.08)' }}>
                      {item.artwork ? <Image source={{ uri: item.artwork }} style={StyleSheet.absoluteFill} contentFit="cover" /> : null}
                    </View>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text numberOfLines={1} style={{ fontFamily: FONT_SEMI, fontSize: 15 * k, color: '#FFFFFF' }}>
                        {item.title}
                      </Text>
                      <Text numberOfLines={1} style={{ fontFamily: FONT_MED, fontSize: 13 * k, color: 'rgba(255,255,255,0.65)', marginTop: 2 * k }}>
                        {`${item.artist} · ${Math.round(item.totalSec / 60)} min`}
                      </Text>
                    </View>
                    <Text style={{ fontFamily: FONT_MED, fontSize: 13.5 * k, color: 'rgba(255,255,255,0.55)' }}>
                      {item.plays}
                    </Text>
                  </Pressable>
                ))}
              </View>
            </View>
          </>
        )}
      </ScrollView>

      <ReplayStoryModal visible={storyOpen} stats={stats} onClose={() => setStoryOpen(false)} />
    </LinearGradient>
  );
}

const s = StyleSheet.create({
  root: { flex: 1 },
  backBtn: {
    backgroundColor: 'rgba(255,255,255,0.1)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  segmentWrap: {
    flexDirection: 'row',
    backgroundColor: 'rgba(255,255,255,0.10)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
  },
  segmentBtn: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  segmentBtnActive: { backgroundColor: '#FFFFFF' },
  emptyCard: {
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
  },
  highlightCard: {
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.14)',
  },
  playReplayBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: 'rgba(255,255,255,0.10)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.14)',
  },
});
