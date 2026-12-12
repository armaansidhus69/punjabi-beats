import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { C, F } from '../src/theme/tokens';
import { BitPanel, Tag } from '../src/components/BitPanel';
import { useLibrary } from '../src/store/library';
import { usePlayer } from '../src/store/player';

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

  return (
    <ScrollView style={s.scroll} contentContainerStyle={s.content}>
      <Tag text="[CONFIG // SYSTEM]" color={C.green} />

      <BitPanel>
        <Tag text="[SYSTEM_TELEMETRY]" />
        <View style={{ marginTop: 8, gap: 4 }}>
          {STATS.map(([k, v]) => (
            <Text key={k} style={s.line}>{k}: <Text style={{ color: C.amber }}>{v}</Text></Text>
          ))}
        </View>
      </BitPanel>

      <BitPanel>
        <Tag text="[LIBRARY_STATS]" />
        <View style={{ marginTop: 8, gap: 4 }}>
          <Text style={s.line}>LIKED_TRACKS: <Text style={{ color: C.amber }}>{likes.length}</Text></Text>
          <Text style={s.line}>PLAYLISTS: <Text style={{ color: C.amber }}>{playlists.length}</Text></Text>
          <Text style={s.line}>NOW_LOADED: <Text style={{ color: C.amber }}>{current ? current.title : 'SYSTEM_IDLE'}</Text></Text>
        </View>
      </BitPanel>

      <BitPanel>
        <Tag text="[ABOUT]" />
        <Text style={s.about}>
          {'PUNJABI_BEATS_REACT — cross-platform port of the Punjabi Beats Android app.\nReact Native + Expo, BitChord terminal UI.\nMusic: JioSaavn (saavn.dev) / Audius. Lyrics: LRCLIB.'}
        </Text>
      </BitPanel>
    </ScrollView>
  );
}

const s = StyleSheet.create({
  scroll: { flex: 1, backgroundColor: C.bg },
  content: { padding: 14, paddingBottom: 130, gap: 14 },
  line: { fontFamily: F.mono, fontSize: 12, color: C.green },
  about: { fontFamily: F.mono, fontSize: 11, color: C.muted, marginTop: 8, lineHeight: 18 },
});
