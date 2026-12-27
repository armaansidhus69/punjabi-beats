import { BlurView } from 'expo-blur';
import { Image } from 'expo-image';
import { useMemo, useState } from 'react';
import { Modal, Platform, Pressable, Share, StyleSheet, Text, View } from 'react-native';
import { useLibrary } from '../store/library';
import { computeListeningStats, formatListeningDuration } from '../store/listeningStatsLogic';
import { useUi } from '../store/ui';
import { FONT_BOLD, FONT_MED, FONT_SEMI } from '../theme/fonts';
import { UI } from '../theme/glass';

const STORY_THEMES = [
  { id: 'obsidian', bg: '#16161B', border: 'rgba(255,255,255,0.16)', swatch: '#1E1E24', accent: '#FA243C' },
  { id: 'teal', bg: '#0D4F52', border: 'rgba(130,235,235,0.28)', swatch: '#0D6E73', accent: '#7CE8E8' },
  { id: 'amber', bg: '#3B2810', border: 'rgba(255,210,125,0.28)', swatch: '#6B481B', accent: '#FFE08A' },
] as const;

export function WrappedStatsModal({
  visible,
  onClose,
}: {
  visible: boolean;
  onClose: () => void;
}) {
  const recent = useLibrary((s) => s.recent);
  const likes = useLibrary((s) => s.likes);
  const showToast = useUi((s) => s.showToast);
  const [slide, setSlide] = useState(0);
  const [themeIdx, setThemeIdx] = useState(0);

  const stats = useMemo(() => computeListeningStats(recent, likes), [recent, likes]);

  if (!visible) return null;

  const theme = STORY_THEMES[themeIdx] ?? STORY_THEMES[0];
  const totalSlides = 3;

  const shareSummary = [
    `My Punjabi Beats Wrapped`,
    `• ${stats.totalTracks} tracks played (${formatListeningDuration(stats.totalDurationSec)})`,
    `• ${stats.streakDays}-day listening streak`,
    stats.topArtists[0] ? `• Top Artist: ${stats.topArtists[0].name}` : '',
    stats.topSongs[0] ? `• Top Track: ${stats.topSongs[0].title} — ${stats.topSongs[0].artist}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  const handleShare = async () => {
    if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(shareSummary);
        showToast('Wrapped stats copied');
        return;
      } catch {
        // fallback below
      }
    }
    try {
      await Share.share({ title: 'My Punjabi Beats Wrapped', message: shareSummary });
    } catch {
      // dismissed
    }
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={s.backdrop} testID="wrapped-stats-modal">
        <BlurView intensity={45} tint="dark" style={StyleSheet.absoluteFill} />
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />

        <View style={s.sheet}>
          <View style={s.progressRow}>
            {[0, 1, 2].map((i) => (
              <Pressable key={i} onPress={() => setSlide(i)} style={s.progressTrack}>
                <View style={[s.progressFill, { opacity: i <= slide ? 1 : 0.25, backgroundColor: theme.accent }]} />
              </Pressable>
            ))}
          </View>

          <Pressable
            onPress={() => setSlide((prev) => (prev + 1) % totalSlides)}
            style={[s.card, { backgroundColor: theme.bg, borderColor: theme.border }]}
          >
            <Text style={[s.eyebrow, { color: theme.accent }]}>YOUR WRAPPED</Text>

            {slide === 0 && (
              <View style={s.slideBody}>
                <Text style={s.heroNum}>{formatListeningDuration(stats.totalDurationSec)}</Text>
                <Text style={s.heroLabel}>Total listening time</Text>
                <View style={s.statGrid}>
                  <View style={s.statBox}>
                    <Text style={s.statVal}>{stats.totalTracks}</Text>
                    <Text style={s.statKey}>Tracks</Text>
                  </View>
                  <View style={s.statBox}>
                    <Text style={s.statVal}>{`${stats.streakDays}d`}</Text>
                    <Text style={s.statKey}>Streak</Text>
                  </View>
                  <View style={s.statBox}>
                    <Text style={s.statVal}>{stats.activeDays}</Text>
                    <Text style={s.statKey}>Active days</Text>
                  </View>
                </View>
              </View>
            )}

            {slide === 1 && (
              <View style={s.slideBody}>
                <Text style={s.slideHeading}>Top Artists</Text>
                {stats.topArtists.length === 0 ? (
                  <Text style={s.emptyText}>Play a few songs to unlock your top artists.</Text>
                ) : (
                  stats.topArtists.map((a, idx) => (
                    <View key={a.name} style={s.rankRow}>
                      <Text style={[s.rankNum, { color: theme.accent }]}>{`#${idx + 1}`}</Text>
                      <Text numberOfLines={1} style={s.rankName}>{a.name}</Text>
                      <Text style={s.rankMeta}>{`${a.count} plays`}</Text>
                    </View>
                  ))
                )}
              </View>
            )}

            {slide === 2 && (
              <View style={s.slideBody}>
                <Text style={s.slideHeading}>Top Songs</Text>
                {stats.topSongs.length === 0 ? (
                  <Text style={s.emptyText}>Play a few songs to unlock your top tracks.</Text>
                ) : (
                  stats.topSongs.map((song, idx) => (
                    <View key={song.id} style={s.rankRow}>
                      {song.artwork ? (
                        <Image source={{ uri: song.artwork }} style={s.thumb} contentFit="cover" />
                      ) : (
                        <View style={[s.thumb, { backgroundColor: 'rgba(255,255,255,0.1)' }]} />
                      )}
                      <View style={{ flex: 1 }}>
                        <Text numberOfLines={1} style={s.rankName}>{`${idx + 1}. ${song.title}`}</Text>
                        <Text numberOfLines={1} style={s.rankMeta}>{song.artist}</Text>
                      </View>
                    </View>
                  ))
                )}
              </View>
            )}

            <Text style={s.tapHint}>Tap card for next story · Punjabi Beats</Text>
          </Pressable>

          <View style={s.swatches}>
            {STORY_THEMES.map((t, i) => (
              <Pressable
                key={t.id}
                onPress={() => setThemeIdx(i)}
                style={[s.swatch, { backgroundColor: t.swatch }, i === themeIdx && s.swatchActive]}
              />
            ))}
          </View>

          <View style={s.actions}>
            <Pressable onPress={onClose} style={({ pressed }) => [s.secondaryBtn, pressed && { opacity: 0.75 }]}>
              <Text style={s.secondaryText}>Close</Text>
            </Pressable>
            <Pressable onPress={() => void handleShare()} style={({ pressed }) => [s.primaryBtn, pressed && { opacity: 0.85 }]}>
              <Text style={s.primaryText}>Share Story</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: UI.backdrop, alignItems: 'center', justifyContent: 'center', padding: 20 },
  sheet: { width: '100%', maxWidth: 360, alignItems: 'center' },
  progressRow: { width: '100%', flexDirection: 'row', gap: 6, marginBottom: 10 },
  progressTrack: { flex: 1, height: 4, borderRadius: 2, overflow: 'hidden', backgroundColor: 'rgba(255,255,255,0.16)' },
  progressFill: { width: '100%', height: '100%' },
  card: { width: '100%', minHeight: 330, borderRadius: 26, borderWidth: 1, padding: 22, justifyContent: 'space-between' },
  eyebrow: { fontFamily: FONT_BOLD, fontSize: 11, letterSpacing: 1.2 },
  slideBody: { flex: 1, justifyContent: 'center', paddingVertical: 16, gap: 12 },
  heroNum: { fontFamily: FONT_BOLD, fontSize: 44, color: '#FFFFFF' },
  heroLabel: { fontFamily: FONT_MED, fontSize: 14, color: 'rgba(255,255,255,0.72)', marginTop: -8 },
  statGrid: { flexDirection: 'row', gap: 10, marginTop: 10 },
  statBox: { flex: 1, backgroundColor: 'rgba(255,255,255,0.08)', borderRadius: 14, padding: 12 },
  statVal: { fontFamily: FONT_BOLD, fontSize: 20, color: '#FFFFFF' },
  statKey: { fontFamily: FONT_MED, fontSize: 11.5, color: 'rgba(255,255,255,0.68)', marginTop: 2 },
  slideHeading: { fontFamily: FONT_BOLD, fontSize: 24, color: '#FFFFFF', marginBottom: 4 },
  emptyText: { fontFamily: FONT_MED, fontSize: 13.5, color: 'rgba(255,255,255,0.65)' },
  rankRow: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: 'rgba(255,255,255,0.07)', borderRadius: 14, padding: 10 },
  rankNum: { fontFamily: FONT_BOLD, fontSize: 16, width: 28 },
  rankName: { flex: 1, fontFamily: FONT_SEMI, fontSize: 14.5, color: '#FFFFFF' },
  rankMeta: { fontFamily: FONT_MED, fontSize: 12, color: 'rgba(255,255,255,0.68)' },
  thumb: { width: 40, height: 40, borderRadius: 8 },
  tapHint: { fontFamily: FONT_MED, fontSize: 11, color: 'rgba(255,255,255,0.52)', textAlign: 'center' },
  swatches: { flexDirection: 'row', gap: 12, marginTop: 14, marginBottom: 14 },
  swatch: { width: 28, height: 28, borderRadius: 14, borderWidth: 2, borderColor: 'transparent' },
  swatchActive: { borderColor: '#FFFFFF', transform: [{ scale: 1.1 }] },
  actions: { width: '100%', flexDirection: 'row', gap: 10 },
  secondaryBtn: { flex: 1, height: 44, borderRadius: 14, backgroundColor: 'rgba(255,255,255,0.12)', alignItems: 'center', justifyContent: 'center' },
  secondaryText: { fontFamily: FONT_SEMI, fontSize: 14, color: '#FFFFFF' },
  primaryBtn: { flex: 1.3, height: 44, borderRadius: 14, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
  primaryText: { fontFamily: FONT_BOLD, fontSize: 14, color: '#111111' },
});
