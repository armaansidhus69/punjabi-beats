import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import Svg, { Path } from 'react-native-svg';
import { ShareCardModal } from '../src/components/ShareCardModal';
import { useListeningHistory } from '../src/store/listeningHistory';
import {
  computeRangeListeningStats,
  formatListeningDuration,
  type StatsRange,
} from '../src/store/listeningStatsLogic';
import { useBottomInsetPadding, useScale } from '../src/theme/layout';
import { FONT, FONT_BOLD, FONT_MED, FONT_SEMI } from '../src/theme/fonts';

const RANGES: { id: StatsRange; label: string }[] = [
  { id: 'week', label: 'This Week' },
  { id: 'month', label: 'This Month' },
  { id: 'all', label: 'All Time' },
];

export default function ListeningStatsScreen() {
  const events = useListeningHistory((s) => s.events);
  const [range, setRange] = useState<StatsRange>('week');
  const [shareOpen, setShareOpen] = useState(false);
  const k = useScale();
  const bottomPad = useBottomInsetPadding();

  const stats = useMemo(() => computeRangeListeningStats(events, range), [events, range]);

  return (
    <ScrollView
      style={s.scroll}
      contentContainerStyle={{ paddingHorizontal: 20 * k, paddingTop: 12 * k, paddingBottom: bottomPad }}
      showsVerticalScrollIndicator={false}
    >
      <View style={[s.topRow, { marginBottom: 12 * k, justifyContent: 'space-between' }]}>
        <Pressable
          hitSlop={10}
          accessibilityLabel="Back"
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/library'))}
          style={({ pressed }) => [
            s.backBtn,
            { height: 36 * k, paddingHorizontal: 12 * k, borderRadius: 999, gap: 4 * k },
            pressed && { opacity: 0.75 },
          ]}
        >
          <Svg width={16 * k} height={16 * k} viewBox="0 0 24 24">
            <Path d="M15 18l-6-6 6-6" stroke="#FFFFFF" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" fill="none" />
          </Svg>
          <Text style={{ fontFamily: FONT_MED, fontSize: 14 * k, color: '#FFFFFF' }}>Back</Text>
        </Pressable>
        <View style={{ flexDirection: 'row', gap: 8 * k }}>
          <Pressable
            testID="stats-share-button"
            onPress={() => setShareOpen(true)}
            style={({ pressed }) => [
              s.backBtn,
              { height: 36 * k, paddingHorizontal: 14 * k, borderRadius: 999 },
              pressed && { opacity: 0.75 },
            ]}
          >
            <Text style={{ fontFamily: FONT_SEMI, fontSize: 13 * k, color: '#FFFFFF' }}>Share</Text>
          </Pressable>
          <Pressable
            testID="stats-open-replay"
            onPress={() => router.push('/replay')}
            style={({ pressed }) => [
              s.backBtn,
              { height: 36 * k, paddingHorizontal: 14 * k, borderRadius: 999 },
              pressed && { opacity: 0.75 },
            ]}
          >
            <Text style={{ fontFamily: FONT_SEMI, fontSize: 13 * k, color: '#FFE08A' }}>Yearly Replay →</Text>
          </Pressable>
        </View>
      </View>

      <Text style={{ fontFamily: FONT_BOLD, fontSize: 34 * k, color: '#FFFFFF' }}>Listening Stats</Text>
      <Text style={{ fontFamily: FONT_MED, fontSize: 13.5 * k, color: '#8E8E93', marginTop: 4 * k, marginBottom: 16 * k }}>
        Built from your on-device plays (30s+)
      </Text>

      <View style={[s.segmentRow, { gap: 8 * k, marginBottom: 20 * k }]}>
        {RANGES.map((r) => {
          const active = range === r.id;
          return (
            <Pressable
              key={r.id}
              testID={`stats-range-${r.id}`}
              onPress={() => setRange(r.id)}
              style={[
                s.segmentBtn,
                { paddingVertical: 9 * k, borderRadius: 999 },
                active && s.segmentBtnActive,
              ]}
            >
              <Text style={{ fontFamily: FONT_SEMI, fontSize: 13 * k, color: active ? '#111111' : '#FFFFFF' }}>
                {r.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {stats.totalPlays === 0 ? (
        <View testID="stats-empty-state" style={[s.card, { borderRadius: 18 * k, padding: 22 * k, alignItems: 'center' }]}>
          <Text style={{ fontFamily: FONT_SEMI, fontSize: 16 * k, color: '#FFFFFF', textAlign: 'center' }}>
            No listening data yet
          </Text>
          <Text style={{ fontFamily: FONT, fontSize: 13.5 * k, color: '#8E8E93', textAlign: 'center', marginTop: 6 * k, lineHeight: 19 * k }}>
            Play any song for at least 30 seconds to build your weekly, monthly, and all-time stats.
          </Text>
        </View>
      ) : (
        <>
          <View style={{ flexDirection: 'row', gap: 10 * k, marginBottom: 22 * k }}>
            <View style={[s.card, { flex: 1, borderRadius: 16 * k, padding: 16 * k }]}>
              <Text style={{ fontFamily: FONT_MED, fontSize: 12.5 * k, color: '#8E8E93' }}>Listening time</Text>
              <Text style={{ fontFamily: FONT_BOLD, fontSize: 26 * k, color: '#FFFFFF', marginTop: 4 * k }}>
                {formatListeningDuration(stats.totalListeningSec)}
              </Text>
            </View>
            <View style={[s.card, { flex: 1, borderRadius: 16 * k, padding: 16 * k }]}>
              <Text style={{ fontFamily: FONT_MED, fontSize: 12.5 * k, color: '#8E8E93' }}>Plays counted</Text>
              <Text style={{ fontFamily: FONT_BOLD, fontSize: 26 * k, color: '#FFFFFF', marginTop: 4 * k }}>
                {stats.totalPlays}
              </Text>
            </View>
          </View>

          <Text style={[s.sectionTitle, { fontSize: 18 * k, marginBottom: 10 * k }]}>Top Songs</Text>
          <View style={[s.card, { borderRadius: 16 * k, marginBottom: 22 * k }]}>
            {stats.topSongs.map((item, idx) => (
              <View key={item.songId}>
                {idx > 0 && <View style={s.divider} />}
                <View style={[s.itemRow, { padding: 14 * k, gap: 12 * k }]}>
                  <Text style={{ fontFamily: FONT_BOLD, fontSize: 15 * k, color: '#FFE08A', width: 22 * k }}>
                    {idx + 1}
                  </Text>
                  <View style={[s.thumb, { width: 44 * k, height: 44 * k, borderRadius: 8 * k }]}>
                    {item.artwork ? <Image source={{ uri: item.artwork }} style={StyleSheet.absoluteFill} contentFit="cover" /> : null}
                  </View>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text numberOfLines={1} style={{ fontFamily: FONT_SEMI, fontSize: 14.5 * k, color: '#FFFFFF' }}>
                      {item.title}
                    </Text>
                    <Text numberOfLines={1} style={{ fontFamily: FONT_MED, fontSize: 12.5 * k, color: '#8E8E93', marginTop: 2 * k }}>
                      {item.artist}
                    </Text>
                  </View>
                  <Text style={{ fontFamily: FONT_MED, fontSize: 12.5 * k, color: '#8E8E93' }}>
                    {`${item.plays}×`}
                  </Text>
                </View>
              </View>
            ))}
          </View>

          <Text style={[s.sectionTitle, { fontSize: 18 * k, marginBottom: 10 * k }]}>Top Artists</Text>
          <View style={[s.card, { borderRadius: 16 * k, marginBottom: 22 * k }]}>
            {stats.topArtists.map((a, idx) => (
              <View key={a.name}>
                {idx > 0 && <View style={s.divider} />}
                <Pressable
                  onPress={() => router.push({ pathname: '/artist', params: { name: a.name } })}
                  style={({ pressed }) => [s.itemRow, { padding: 14 * k, gap: 12 * k }, pressed && { opacity: 0.75 }]}
                >
                  <Text style={{ fontFamily: FONT_BOLD, fontSize: 15 * k, color: '#FFE08A', width: 22 * k }}>
                    {idx + 1}
                  </Text>
                  <Text numberOfLines={1} style={{ flex: 1, fontFamily: FONT_SEMI, fontSize: 14.5 * k, color: '#FFFFFF' }}>
                    {a.name}
                  </Text>
                  <Text style={{ fontFamily: FONT_MED, fontSize: 12.5 * k, color: '#8E8E93' }}>
                    {`${a.plays} plays · ${formatListeningDuration(a.totalSec)}`}
                  </Text>
                </Pressable>
              </View>
            ))}
          </View>
        </>
      )}
      <ShareCardModal
        visible={shareOpen}
        onClose={() => setShareOpen(false)}
        payload={{
          kind: 'stats',
          title: `${formatListeningDuration(stats.totalListeningSec)} · ${stats.totalPlays} plays`,
          subtitle: stats.topArtists[0]
            ? `Top Artist: ${stats.topArtists[0].name}`
            : 'My Punjabi Beats Stats',
          artwork: stats.topSongs[0]?.artwork,
        }}
      />
    </ScrollView>
  );
}

const s = StyleSheet.create({
  scroll: { flex: 1, backgroundColor: '#000000' },
  topRow: { flexDirection: 'row', alignItems: 'center' },
  backBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.10)',
  },
  segmentRow: { flexDirection: 'row' },
  segmentBtn: {
    flex: 1,
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.08)',
  },
  segmentBtnActive: {
    backgroundColor: '#FFFFFF',
  },
  sectionTitle: { fontFamily: FONT_SEMI, color: '#FFFFFF' },
  card: {
    backgroundColor: 'rgba(255,255,255,0.05)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
    overflow: 'hidden',
  },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: 'rgba(255,255,255,0.08)', marginLeft: 14 },
  itemRow: { flexDirection: 'row', alignItems: 'center' },
  thumb: { backgroundColor: 'rgba(255,255,255,0.08)', overflow: 'hidden' },
});
