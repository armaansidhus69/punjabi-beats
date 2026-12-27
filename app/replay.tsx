import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import Svg, { Path } from 'react-native-svg';
import { useListeningHistory } from '../src/store/listeningHistory';
import {
  computeYearlyReplay,
  formatListeningDuration,
  getAvailableReplayYears,
} from '../src/store/listeningStatsLogic';
import { useUi } from '../src/store/ui';
import { shareOrSaveReplayRecap } from '../src/utils/recapImageExport';
import { useBottomInsetPadding, useScale } from '../src/theme/layout';
import { FONT, FONT_BOLD, FONT_MED, FONT_SEMI } from '../src/theme/fonts';

export default function ReplayScreen() {
  const events = useListeningHistory((s) => s.events);
  const years = useMemo(() => getAvailableReplayYears(events), [events]);
  const [selectedYear, setSelectedYear] = useState<number>(years[0] ?? new Date().getFullYear());
  const [exporting, setExporting] = useState(false);
  const k = useScale();
  const bottomPad = useBottomInsetPadding();

  const replay = useMemo(() => computeYearlyReplay(events, selectedYear), [events, selectedYear]);

  const handleShare = async () => {
    if (exporting) return;
    setExporting(true);
    try {
      const outcome = await shareOrSaveReplayRecap(replay);
      if (outcome === 'saved') useUi.getState().showToast('Replay recap image saved');
      else if (outcome === 'copied') useUi.getState().showToast('Replay summary copied');
    } catch {
      useUi.getState().showToast('Could not share recap');
    } finally {
      setExporting(false);
    }
  };

  return (
    <ScrollView
      style={s.scroll}
      contentContainerStyle={{ paddingHorizontal: 20 * k, paddingTop: 12 * k, paddingBottom: bottomPad }}
      showsVerticalScrollIndicator={false}
    >
      <View style={[s.topRow, { marginBottom: 12 * k }]}>
        <Pressable
          hitSlop={10}
          accessibilityLabel="Back"
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/stats'))}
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
      </View>

      <Text style={{ fontFamily: FONT_BOLD, fontSize: 34 * k, color: '#FFFFFF' }}>Replay</Text>
      <Text style={{ fontFamily: FONT_MED, fontSize: 13.5 * k, color: '#8E8E93', marginTop: 4 * k, marginBottom: 16 * k }}>
        Your yearly listening recap
      </Text>

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 * k, marginBottom: 18 * k }}>
        {years.map((y) => {
          const active = y === selectedYear;
          return (
            <Pressable
              key={y}
              onPress={() => setSelectedYear(y)}
              style={{
                paddingHorizontal: 16 * k,
                paddingVertical: 8 * k,
                borderRadius: 999,
                backgroundColor: active ? '#FFFFFF' : 'rgba(255,255,255,0.08)',
              }}
            >
              <Text style={{ fontFamily: FONT_SEMI, fontSize: 13 * k, color: active ? '#111111' : '#FFFFFF' }}>
                {y}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {replay.totalPlays === 0 ? (
        <View testID="replay-empty-state" style={[s.card, { borderRadius: 20 * k, padding: 24 * k, alignItems: 'center' }]}>
          <Text style={{ fontFamily: FONT_SEMI, fontSize: 16 * k, color: '#FFFFFF' }}>
            {`No ${selectedYear} plays yet`}
          </Text>
          <Text style={{ fontFamily: FONT, fontSize: 13.5 * k, color: '#8E8E93', textAlign: 'center', marginTop: 6 * k }}>
            Listen to tracks for 30+ seconds to generate your yearly Replay recap.
          </Text>
        </View>
      ) : (
        <>
          <View style={[s.heroCard, { borderRadius: 22 * k, padding: 20 * k, marginBottom: 18 * k }]}>
            <Text style={{ fontFamily: FONT_BOLD, fontSize: 11 * k, color: '#FA243C', letterSpacing: 1.2 }}>
              {`${replay.year} RECAP`}
            </Text>
            <Text style={{ fontFamily: FONT_BOLD, fontSize: 38 * k, color: '#FFFFFF', marginTop: 6 * k }}>
              {formatListeningDuration(replay.totalListeningSec)}
            </Text>
            <Text style={{ fontFamily: FONT_MED, fontSize: 13.5 * k, color: 'rgba(255,255,255,0.75)', marginTop: 4 * k }}>
              {`${replay.totalPlays} plays · ${replay.activeDays} active days · Peak: ${replay.topMonthLabel}`}
            </Text>
            <Pressable
              testID="replay-share-button"
              disabled={exporting}
              onPress={() => void handleShare()}
              style={({ pressed }) => [
                {
                  marginTop: 16 * k,
                  height: 42 * k,
                  borderRadius: 12 * k,
                  backgroundColor: '#FFFFFF',
                  alignItems: 'center',
                  justifyContent: 'center',
                  opacity: exporting ? 0.6 : pressed ? 0.85 : 1,
                },
              ]}
            >
              <Text style={{ fontFamily: FONT_BOLD, fontSize: 14 * k, color: '#111111' }}>
                {exporting ? 'Preparing recap…' : 'Share Recap Image'}
              </Text>
            </Pressable>
          </View>

          <Text style={[s.sectionTitle, { fontSize: 18 * k, marginBottom: 10 * k }]}>Top Artists</Text>
          <View style={[s.card, { borderRadius: 16 * k, marginBottom: 20 * k }]}>
            {replay.topArtists.map((a, idx) => (
              <View key={a.name}>
                {idx > 0 && <View style={s.divider} />}
                <View style={{ flexDirection: 'row', alignItems: 'center', padding: 14 * k, gap: 12 * k }}>
                  <Text style={{ fontFamily: FONT_BOLD, fontSize: 15 * k, color: '#FFE08A', width: 24 * k }}>
                    {`#${idx + 1}`}
                  </Text>
                  <Text numberOfLines={1} style={{ flex: 1, fontFamily: FONT_SEMI, fontSize: 14.5 * k, color: '#FFFFFF' }}>
                    {a.name}
                  </Text>
                  <Text style={{ fontFamily: FONT_MED, fontSize: 12.5 * k, color: '#8E8E93' }}>
                    {`${a.plays} plays`}
                  </Text>
                </View>
              </View>
            ))}
          </View>

          <Text style={[s.sectionTitle, { fontSize: 18 * k, marginBottom: 10 * k }]}>Top Songs</Text>
          <View style={[s.card, { borderRadius: 16 * k, marginBottom: 20 * k }]}>
            {replay.topSongs.map((item, idx) => (
              <View key={item.songId}>
                {idx > 0 && <View style={s.divider} />}
                <View style={{ flexDirection: 'row', alignItems: 'center', padding: 14 * k, gap: 12 * k }}>
                  <Text style={{ fontFamily: FONT_BOLD, fontSize: 15 * k, color: '#FFE08A', width: 24 * k }}>
                    {`#${idx + 1}`}
                  </Text>
                  <View style={{ width: 42 * k, height: 42 * k, borderRadius: 8 * k, overflow: 'hidden', backgroundColor: 'rgba(255,255,255,0.08)' }}>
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
        </>
      )}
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
  heroCard: {
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.14)',
  },
  sectionTitle: { fontFamily: FONT_SEMI, color: '#FFFFFF' },
  card: {
    backgroundColor: 'rgba(255,255,255,0.05)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
    overflow: 'hidden',
  },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: 'rgba(255,255,255,0.08)', marginLeft: 14 },
});
