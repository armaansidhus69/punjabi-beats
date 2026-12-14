import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useLibrary } from '../src/store/library';
import { usePlayer } from '../src/store/player';
import { SongListRow } from '../src/components/SongListRow';
import { SpotifyImportModal } from '../src/components/SpotifyImportModal';
import { CsvImportModal } from '../src/components/CsvImportModal';
import { useCsvImport } from '../src/store/csvImport';
import { useScale } from '../src/theme/layout';
import { FONT_BOLD, FONT_MED, FONT_SEMI } from '../src/theme/fonts';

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
  const deletePlaylist = useLibrary((s) => s.deletePlaylist);
  const playSong = usePlayer((s) => s.playSong);
  const k = useScale();

  const [importOpen, setImportOpen] = useState(false);
  const [csvOpen, setCsvOpen] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const csvRows = useCsvImport((s) => s.rows);
  const csvResults = useCsvImport((s) => s.results);
  const csvStatus = useCsvImport((s) => s.status);
  const csvDone = csvResults.filter(Boolean).length;

  return (
    <ScrollView style={s.scroll} contentContainerStyle={{ padding: 20 * k, paddingTop: 16 * k, paddingBottom: 224 * k }} showsVerticalScrollIndicator={false}>
      <View style={[s.titleRow, { marginBottom: 18 * k }]}>
        <Text style={{ fontFamily: FONT_BOLD, fontSize: 36 * k, color: '#FFFFFF' }}>Library</Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 * k }}>
          <Pressable
            testID="library-import-spotify"
            onPress={() => setImportOpen(true)}
            style={({ pressed }) => [
              s.importBtn,
              { paddingHorizontal: 12 * k, height: 36 * k, borderRadius: 999 },
              pressed && { opacity: 0.8 },
            ]}
          >
            <Text style={{ fontFamily: FONT_SEMI, fontSize: 13 * k, color: '#FFFFFF' }}>+ Link</Text>
          </Pressable>
          <Pressable
            testID="library-import-csv"
            onPress={() => setCsvOpen(true)}
            style={({ pressed }) => [
              s.csvBtn,
              { paddingHorizontal: 12 * k, height: 36 * k, borderRadius: 999 },
              pressed && { opacity: 0.8 },
            ]}
          >
            <Text style={{ fontFamily: FONT_SEMI, fontSize: 13 * k, color: '#FFFFFF' }}>+ CSV</Text>
          </Pressable>
        </View>
      </View>

      {csvRows.length > 0 && csvStatus !== 'idle' && (
        <Pressable
          testID="library-resume-csv"
          onPress={() => setCsvOpen(true)}
          style={[s.resumeBanner, { borderRadius: 12 * k, padding: 12 * k, marginBottom: 14 * k }]}
        >
          <Text style={{ fontFamily: FONT_SEMI, fontSize: 13 * k, color: '#0A84FF' }}>
            {`CSV import ${csvStatus === 'completed' ? 'ready to save' : 'paused'}: ${csvDone} / ${csvRows.length} songs · Tap to open`}
          </Text>
        </Pressable>
      )}

      {notice && (
        <View style={[s.notice, { borderRadius: 12 * k, padding: 12 * k, marginBottom: 18 * k }]}>
          <Text style={{ fontFamily: FONT_MED, fontSize: 13 * k, color: '#30D158' }}>{notice}</Text>
        </View>
      )}

      {playlists.length > 0 && (
        <Section title={`Playlists (${playlists.length})`} k={k}>
          <View style={{ gap: 10 * k }}>
            {playlists.map((p) => {
              const open = expandedId === p.id;
              return (
                <View key={p.id} style={[s.plCard, { borderRadius: 14 * k }]}>
                  <Pressable
                    onPress={() => setExpandedId(open ? null : p.id)}
                    style={[s.plHeader, { paddingHorizontal: 14 * k, paddingVertical: 12 * k }]}
                  >
                    <View style={{ flex: 1 }}>
                      <Text numberOfLines={1} style={{ fontFamily: FONT_SEMI, fontSize: 15.5 * k, color: '#FFFFFF' }}>
                        {p.name}
                      </Text>
                      <Text style={{ fontFamily: FONT_MED, fontSize: 12.5 * k, color: '#8E8E93', marginTop: 2 }}>
                        {`${p.songs.length} ${p.songs.length === 1 ? 'song' : 'songs'}`}
                      </Text>
                    </View>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 * k }}>
                      {p.songs.length > 0 && (
                        <Pressable
                          hitSlop={8}
                          onPress={(e) => {
                            e.stopPropagation();
                            playSong(p.songs[0], p.songs, p.name);
                          }}
                          style={[s.plPlayBtn, { paddingHorizontal: 12 * k, height: 30 * k, borderRadius: 999 }]}
                        >
                          <Text style={{ fontFamily: FONT_SEMI, fontSize: 12 * k, color: '#FFFFFF' }}>Play</Text>
                        </Pressable>
                      )}
                      <Pressable
                        hitSlop={8}
                        onPress={(e) => {
                          e.stopPropagation();
                          deletePlaylist(p.id);
                          if (open) setExpandedId(null);
                        }}
                        style={[s.plDelBtn, { paddingHorizontal: 10 * k, height: 30 * k, borderRadius: 999 }]}
                      >
                        <Text style={{ fontFamily: FONT_MED, fontSize: 12 * k, color: '#FF6961' }}>Delete</Text>
                      </Pressable>
                    </View>
                  </Pressable>
                  {open && (
                    <View style={{ paddingHorizontal: 12 * k, paddingBottom: 10 * k, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: 'rgba(255,255,255,0.08)' }}>
                      {p.songs.length === 0 ? (
                        <Text style={{ fontFamily: FONT_MED, fontSize: 13 * k, color: '#8E8E93', paddingVertical: 10 * k }}>
                          Empty playlist.
                        </Text>
                      ) : (
                        p.songs.map((song) => (
                          <SongListRow key={song.id} song={song} queue={p.songs} from={p.name} />
                        ))
                      )}
                    </View>
                  )}
                </View>
              );
            })}
          </View>
        </Section>
      )}

      <Section title={`Liked songs (${likes.length})`} k={k}>
        {likes.length === 0 ? (
          <Text style={{ fontFamily: FONT_MED, fontSize: 14 * k, color: '#8E8E93' }}>No liked songs yet. Tap ♡ on any track to save it.</Text>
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

      <SpotifyImportModal
        visible={importOpen}
        onClose={() => setImportOpen(false)}
        onSaved={(name, count) => {
          setNotice(`Saved "${name}" with ${count} ${count === 1 ? 'song' : 'songs'}.`);
        }}
      />
      <CsvImportModal
        visible={csvOpen}
        onClose={() => setCsvOpen(false)}
        onSaved={(name, count) => {
          setNotice(`Saved "${name}" with ${count} ${count === 1 ? 'song' : 'songs'}.`);
        }}
      />
    </ScrollView>
  );
}

const s = StyleSheet.create({
  scroll: { flex: 1, backgroundColor: '#000000' },
  titleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  importBtn: {
    backgroundColor: '#1C1C1E',
    borderWidth: 1,
    borderColor: 'rgba(29,185,84,0.5)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  csvBtn: {
    backgroundColor: '#1C1C1E',
    borderWidth: 1,
    borderColor: 'rgba(10,132,255,0.5)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  resumeBanner: {
    backgroundColor: 'rgba(10,132,255,0.14)',
    borderWidth: 1,
    borderColor: 'rgba(10,132,255,0.35)',
  },
  notice: {
    backgroundColor: 'rgba(48,209,88,0.14)',
    borderWidth: 1,
    borderColor: 'rgba(48,209,88,0.35)',
  },
  plCard: {
    backgroundColor: '#1C1C1E',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
    overflow: 'hidden',
  },
  plHeader: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  plPlayBtn: { backgroundColor: '#0A84FF', alignItems: 'center', justifyContent: 'center' },
  plDelBtn: { backgroundColor: 'rgba(255,69,58,0.14)', alignItems: 'center', justifyContent: 'center' },
});
