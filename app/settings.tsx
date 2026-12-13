import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { C, F } from '../src/theme/tokens';
import { usePlayer } from '../src/store/player';
import { useLibrary } from '../src/store/library';
import { useUi, LYRICS_TEXT_SIZE, LYRICS_LINE_SPACING } from '../src/store/ui';
import Constants from 'expo-constants';

const STATS = [
  ['ENGINE', 'EXPO_AUDIO'],
  ['SOURCE', 'SAAVN_DEV + AUDIUS'],
  ['UI', 'LIQUID_GLASS'],
  ['PLATFORM', typeof navigator !== 'undefined' ? 'WEB/NATIVE' : 'NATIVE'],
];

export default function Settings() {
  const likes = useLibrary((s) => s.likes);
  const playlists = useLibrary((s) => s.playlists);
  const current = usePlayer((s) => s.current);
  const autoplay = usePlayer((s) => s.autoplay);
  const setAutoplay = usePlayer((s) => s.setAutoplay);
  const clearRecent = useLibrary((s) => s.clearRecent);
  const recentCount = useLibrary((s) => s.recent.length);
  const haptics = useUi((s) => s.haptics);
  const setHaptics = useUi((s) => s.setHaptics);
  const lyricsTextSize = useUi((s) => s.lyricsTextSize);
  const setLyricsTextSize = useUi((s) => s.setLyricsTextSize);
  const lyricsLineSpacing = useUi((s) => s.lyricsLineSpacing);
  const setLyricsLineSpacing = useUi((s) => s.setLyricsLineSpacing);
  return (
    <ScrollView style={s.scroll} contentContainerStyle={s.content}>
      <Text style={s.eyebrow}>PUNJABI BEATS  /  LISTEN YOUR WAY</Text>
      <Text style={s.title}>Settings</Text>
      <Text style={s.subtitle}>Playback and appearance preferences</Text>

      <Text style={s.sectionTitle}>Playback</Text>
      <View style={s.card}>
        <View style={s.toggleRow}>
          <View style={s.toggleCopy}>
            <Text style={s.cardLabel}>AutoDJ</Text>
            <Text style={s.cardDescription}>Keep adding similar tracks after the queue ends</Text>
          </View>
          <Pressable
            testID="settings-autodj-toggle"
            accessibilityRole="switch"
            accessibilityState={{ checked: autoplay }}
            onPress={() => setAutoplay(!autoplay)}
            style={[s.switch, autoplay && s.switchOn]}
          >
            <View style={[s.switchThumb, autoplay && s.switchThumbOn]} />
          </Pressable>
        </View>
        <View style={[s.toggleRow, { marginTop: 14 }]}>
          <View style={s.toggleCopy}>
            <Text style={s.cardLabel}>Haptics</Text>
            <Text style={s.cardDescription}>Vibrate feedback when playback controls are used</Text>
          </View>
          <Pressable
            testID="settings-haptics-toggle"
            accessibilityRole="switch"
            accessibilityState={{ checked: haptics }}
            onPress={() => setHaptics(!haptics)}
            style={[s.switch, haptics && s.switchOn]}
          >
            <View style={[s.switchThumb, haptics && s.switchThumbOn]} />
          </Pressable>
        </View>
      </View>

      <Text style={s.sectionTitle}>Lyrics</Text>
      <View style={s.card}>
        <View style={s.toggleRow}>
          <View style={s.toggleCopy}>
            <Text style={s.cardLabel}>Text size</Text>
            <Text style={s.cardDescription}>{lyricsTextSize} sp</Text>
          </View>
          <View style={s.stepperRow}>
            <Pressable testID="lyrics-size-minus" style={s.stepBtn} onPress={() => setLyricsTextSize(lyricsTextSize - LYRICS_TEXT_SIZE.step)}>
              <Text style={s.stepBtnText}>{'−'}</Text>
            </Pressable>
            <Pressable testID="lyrics-size-plus" style={s.stepBtn} onPress={() => setLyricsTextSize(lyricsTextSize + LYRICS_TEXT_SIZE.step)}>
              <Text style={s.stepBtnText}>{'+'}</Text>
            </Pressable>
          </View>
        </View>
        <View style={[s.toggleRow, { marginTop: 14 }]}>
          <View style={s.toggleCopy}>
            <Text style={s.cardLabel}>Line spacing</Text>
            <Text style={s.cardDescription}>{lyricsLineSpacing} dp</Text>
          </View>
          <View style={s.stepperRow}>
            <Pressable testID="lyrics-spacing-minus" style={s.stepBtn} onPress={() => setLyricsLineSpacing(lyricsLineSpacing - LYRICS_LINE_SPACING.step)}>
              <Text style={s.stepBtnText}>{'−'}</Text>
            </Pressable>
            <Pressable testID="lyrics-spacing-plus" style={s.stepBtn} onPress={() => setLyricsLineSpacing(lyricsLineSpacing + LYRICS_LINE_SPACING.step)}>
              <Text style={s.stepBtnText}>{'+'}</Text>
            </Pressable>
          </View>
        </View>
      </View>

      <Text style={s.sectionTitle}>Storage</Text>
      <View style={s.card}>
        <View style={s.toggleRow}>
          <View style={s.toggleCopy}>
            <Text style={s.cardLabel}>Recently played</Text>
            <Text style={s.cardDescription}>{recentCount} {recentCount === 1 ? 'entry' : 'entries'} kept on this device</Text>
          </View>
          <Pressable testID="settings-clear-history" style={s.clearBtn} onPress={clearRecent}>
            <Text style={s.clearBtnText}>Clear</Text>
          </Pressable>
        </View>
      </View>

      <Text style={s.sectionTitle}>System</Text>
      <View style={s.card}>
        {STATS.map(([k, v]) => (
          <View key={k} style={s.lineRow}>
            <Text style={s.lineKey}>{k}</Text>
            <Text style={s.lineValue}>{v}</Text>
          </View>
        ))}
      </View>

      <Text style={s.sectionTitle}>Library</Text>
      <View style={s.card}>
        <View style={s.lineRow}><Text style={s.lineKey}>Liked tracks</Text><Text style={s.lineValue}>{likes.length}</Text></View>
        <View style={s.lineRow}><Text style={s.lineKey}>Playlists</Text><Text style={s.lineValue}>{playlists.length}</Text></View>
        <View style={s.lineRow}><Text style={s.lineKey}>Now loaded</Text><Text style={s.lineValue}>{current ? current.title : 'Idle'}</Text></View>
      </View>

      <Text style={s.sectionTitle}>About</Text>
      <View style={s.card}>
        <Text style={s.about}>
          {`Punjabi Beats React ${Constants.expoConfig?.version ?? '1.0.0'} — cross-platform port of the Punjabi Beats Android app.\nReact Native + Expo.\nMusic: JioSaavn / Audius. Lyrics: LRCLIB.`}
        </Text>
      </View>
    </ScrollView>
  );
}

const s = StyleSheet.create({
  scroll: { flex: 1, backgroundColor: '#050805' },
  content: { padding: 14, paddingBottom: 224, gap: 10 },
  eyebrow: { fontFamily: F.mono, fontSize: 9, color: C.muted, letterSpacing: 1, marginTop: 8 },
  title: { fontFamily: F.mono, fontSize: 26, fontWeight: '700', color: C.text, marginTop: 2 },
  subtitle: { fontFamily: F.mono, fontSize: 12, color: C.muted, marginBottom: 6 },
  sectionTitle: { fontFamily: F.mono, fontSize: 15, fontWeight: '700', color: C.text, marginTop: 8 },
  card: { backgroundColor: C.bgPanel, borderWidth: 1, borderColor: 'rgba(0,255,102,0.20)', borderRadius: 16, padding: 14 },
  cardLabel: { fontFamily: F.mono, fontSize: 14, fontWeight: '700', color: C.text },
  cardDescription: { fontFamily: F.mono, fontSize: 11, color: C.muted, marginTop: 4, lineHeight: 16 },
  toggleRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  toggleCopy: { flex: 1 },
  switch: { width: 48, height: 28, borderRadius: 14, backgroundColor: '#30363A', padding: 3, justifyContent: 'center' },
  switchOn: { backgroundColor: C.green },
  switchThumb: { width: 22, height: 22, borderRadius: 11, backgroundColor: '#FFFFFF' },
  switchThumbOn: { alignSelf: 'flex-end' },
  stepperRow: { flexDirection: 'row', gap: 8 },
  stepBtn: { width: 40, height: 36, borderRadius: 10, borderWidth: 1, borderColor: 'rgba(0,255,102,0.30)', backgroundColor: '#101510', alignItems: 'center', justifyContent: 'center' },
  stepBtnText: { fontFamily: F.mono, fontSize: 18, fontWeight: '700', color: C.green },
  clearBtn: { paddingHorizontal: 14, height: 36, borderRadius: 10, borderWidth: 1, borderColor: 'rgba(255,80,80,0.45)', backgroundColor: 'rgba(255,80,80,0.10)', alignItems: 'center', justifyContent: 'center' },
  clearBtnText: { fontFamily: F.mono, fontSize: 12, fontWeight: '700', color: '#FF6B6B' },
  lineRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', minHeight: 28, gap: 12 },
  lineKey: { fontFamily: F.mono, fontSize: 11, color: C.muted },
  lineValue: { flexShrink: 1, textAlign: 'right', fontFamily: F.mono, fontSize: 11, color: C.amber },
  about: { fontFamily: F.mono, fontSize: 11, color: C.muted, lineHeight: 18 },
});
