import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { C, F } from '../src/theme/tokens';
import { useLibrary } from '../src/store/library';
import { usePlayer } from '../src/store/player';
import { useUi } from '../src/store/ui';

const STATS = [
  ['ENGINE', 'EXPO_AUDIO'],
  ['SOURCE', 'SAAVN_DEV + AUDIUS'],
  ['UI', 'BITCHORD_V2'],
  ['PLATFORM', typeof navigator !== 'undefined' ? 'WEB/NATIVE' : 'NATIVE'],
];

export default function Settings() {
  const likes = useLibrary((s) => s.likes);
  const playlists = useLibrary((s) => s.playlists);
  const current = usePlayer((s) => s.current);
  const autoplay = usePlayer((s) => s.autoplay);
  const setAutoplay = usePlayer((s) => s.setAutoplay);
  const mode = useUi((s) => s.mode);
  const setMode = useUi((s) => s.setMode);

  return (
    <ScrollView style={s.scroll} contentContainerStyle={s.content}>
      <Text style={s.eyebrow}>PUNJABI BEATS  /  LISTEN YOUR WAY</Text>
      <Text style={s.title}>Settings</Text>
      <Text style={s.subtitle}>Playback and appearance preferences</Text>

      <Text style={s.sectionTitle}>Appearance</Text>
      <View style={s.card}>
        <Text style={s.cardLabel}>Player style</Text>
        <View style={s.segmentRow}>
          {(['glass', 'bitchord'] as const).map((value) => {
            const selected = mode === value;
            return (
              <Pressable
                key={value}
                testID={`settings-style-${value}`}
                onPress={() => setMode(value)}
                style={[s.segment, selected && s.segmentSelected]}
              >
                <Text style={[s.segmentIcon]}>{value === 'glass' ? '◇' : '▦'}</Text>
                <Text style={[s.segmentText, selected && s.segmentTextSelected]}>
                  {value === 'glass' ? 'Glass' : 'BitChord'}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>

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
          {'Punjabi Beats React — cross-platform port of the Punjabi Beats Android app.\nReact Native + Expo.\nMusic: JioSaavn / Audius. Lyrics: LRCLIB.'}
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
  segmentRow: { flexDirection: 'row', gap: 8, marginTop: 10 },
  segment: { flex: 1, height: 70, borderRadius: 12, borderWidth: 1, borderColor: 'rgba(255,255,255,0.10)', backgroundColor: '#101510', alignItems: 'center', justifyContent: 'center', gap: 4 },
  segmentSelected: { borderColor: C.green, backgroundColor: 'rgba(0,255,102,0.10)' },
  segmentIcon: { fontFamily: F.mono, fontSize: 20, color: C.green },
  segmentText: { fontFamily: F.mono, fontSize: 12, color: C.muted },
  segmentTextSelected: { color: C.green, fontWeight: '700' },
  toggleRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  toggleCopy: { flex: 1 },
  switch: { width: 48, height: 28, borderRadius: 14, backgroundColor: '#30363A', padding: 3, justifyContent: 'center' },
  switchOn: { backgroundColor: C.green },
  switchThumb: { width: 22, height: 22, borderRadius: 11, backgroundColor: '#FFFFFF' },
  switchThumbOn: { alignSelf: 'flex-end' },
  lineRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', minHeight: 28, gap: 12 },
  lineKey: { fontFamily: F.mono, fontSize: 11, color: C.muted },
  lineValue: { flexShrink: 1, textAlign: 'right', fontFamily: F.mono, fontSize: 11, color: C.amber },
  about: { fontFamily: F.mono, fontSize: 11, color: C.muted, lineHeight: 18 },
});
