import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useLibrary } from '../src/store/library';
import { SongListRow } from '../src/components/SongListRow';
import { useScale } from '../src/theme/layout';
import { FONT_MED, FONT_SEMI, FONT_BOLD } from '../src/theme/fonts';

function Section({ title, k, children }: { title: string; k: number; children: React.ReactNode }) {
  return (
    <View style={{ marginBottom: 26 * k }}>
      <Text style={{ fontFamily: FONT_SEMI, fontSize: 20 * k, color: '#FFFFFF', marginBottom: 8 * k }}>{title}</Text>
      {children}
    </View>
  );
}

export default function Library() {
  const likes = useLibrary((s) => s.likes);
  const recent = useLibrary((s) => s.recent);
  const playlists = useLibrary((s) => s.playlists);
  const k = useScale();

  return (
    <ScrollView style={s.scroll} contentContainerStyle={{ padding: 20 * k, paddingTop: 16 * k, paddingBottom: 170 * k }}>
      <Text style={{ fontFamily: FONT_BOLD, fontSize: 36 * k, color: '#FFFFFF', marginBottom: 18 * k }}>Library</Text>

      <Section title={`Liked songs (${likes.length})`} k={k}>
        {likes.length === 0 ? (
          <Text style={{ fontFamily: FONT_MED, fontSize: 14 * k, color: '#8E8E93' }}>No liked songs yet. Tap + on any track to save it.</Text>
        ) : (
          likes.map((song) => <SongListRow key={song.id} song={song} queue={likes} from="Library" />)
        )}
      </Section>

      {recent.length > 0 && (
        <Section title={`Recently played (${recent.length})`} k={k}>
          {recent.slice(0, 20).map((song) => (
            <SongListRow key={song.id} song={song} queue={recent} from="Library" />
          ))}
        </Section>
      )}

      {playlists.length > 0 && (
        <Section title={`Playlists (${playlists.length})`} k={k}>
          {playlists.map((p) => (
            <Text key={p.id} style={{ fontFamily: FONT_MED, fontSize: 15 * k, color: '#FFFFFF', paddingVertical: 8 * k }}>
              {p.name} · {p.songs.length}
            </Text>
          ))}
        </Section>
      )}
    </ScrollView>
  );
}

const s = StyleSheet.create({
  scroll: { flex: 1, backgroundColor: '#000000' },
});
