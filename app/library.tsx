import { useState } from 'react';
import { FlatList, Modal, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import type { Song } from '../src/api/saavn';
import { useLibrary } from '../src/store/library';
import { usePlayer } from '../src/store/player';
import { SongListRow } from '../src/components/SongListRow';
import { SpotifyImportModal } from '../src/components/SpotifyImportModal';
import { CsvImportModal } from '../src/components/CsvImportModal';
import { OptionsSheet } from '../src/components/OptionsSheet';
import { useCsvImport } from '../src/store/csvImport';
import { useSpotifyImport } from '../src/store/spotifyImport';
import { useBottomInsetPadding, useScale } from '../src/theme/layout';
import { FONT_BOLD, FONT_MED, FONT_SEMI } from '../src/theme/fonts';

const INLINE_PLAYLIST_LIMIT = 25;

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
  const bottomPad = useBottomInsetPadding();

  const [importOpen, setImportOpen] = useState(false);
  const [csvOpen, setCsvOpen] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [detailPlaylistId, setDetailPlaylistId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [selectedSong, setSelectedSong] = useState<Song | null>(null);

  const csvRows = useCsvImport((s) => s.rows);
  const csvResults = useCsvImport((s) => s.results);
  const csvStatus = useCsvImport((s) => s.status);
  const csvDone = csvResults.filter(Boolean).length;

  const spotifyTracks = useSpotifyImport((s) => s.tracks);
  const spotifyNext = useSpotifyImport((s) => s.nextIndex);
  const spotifyStatus = useSpotifyImport((s) => s.status);
  const spotifySavedSummary = useSpotifyImport((s) => s.savedSummary);

  const detailPlaylist = detailPlaylistId ? playlists.find((p) => p.id === detailPlaylistId) ?? null : null;

  return (
    <View style={s.scroll}>
      <FlatList
        data={likes}
        keyExtractor={(item) => item.id}
        initialNumToRender={16}
        maxToRenderPerBatch={20}
        windowSize={7}
        removeClippedSubviews={Platform.OS !== 'web'}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ padding: 20 * k, paddingTop: 16 * k, paddingBottom: bottomPad }}
        ListHeaderComponent={
          <>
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

            {spotifyTracks.length > 0 && spotifyStatus !== 'idle' && !spotifySavedSummary && (
              <Pressable
                testID="library-resume-spotify"
                onPress={() => setImportOpen(true)}
                style={[s.spotifyResumeBanner, { borderRadius: 12 * k, padding: 12 * k, marginBottom: 12 * k }]}
              >
                <Text style={{ fontFamily: FONT_SEMI, fontSize: 13 * k, color: '#30D158' }}>
                  {`Spotify import ${spotifyStatus === 'completed' ? 'ready to save' : 'paused'}: ${spotifyNext.toLocaleString()} / ${spotifyTracks.length.toLocaleString()} songs · Tap to open`}
                </Text>
              </Pressable>
            )}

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
                    const confirming = confirmDeleteId === p.id;
                    const isLarge = p.songs.length > INLINE_PLAYLIST_LIMIT;
                    return (
                      <View key={p.id} style={[s.plCard, { borderRadius: 14 * k }]}>
                        <Pressable
                          onPress={() => {
                            setConfirmDeleteId(null);
                            if (isLarge) setDetailPlaylistId(p.id);
                            else setExpandedId(open ? null : p.id);
                          }}
                          style={[s.plHeader, { paddingHorizontal: 14 * k, paddingVertical: 12 * k }]}
                        >
                          <View style={{ flex: 1 }}>
                            <Text numberOfLines={1} style={{ fontFamily: FONT_SEMI, fontSize: 15.5 * k, color: '#FFFFFF' }}>
                              {p.name}
                            </Text>
                            <Text style={{ fontFamily: FONT_MED, fontSize: 12.5 * k, color: '#8E8E93', marginTop: 2 }}>
                              {`${p.songs.length.toLocaleString()} ${p.songs.length === 1 ? 'song' : 'songs'}${isLarge ? ' · Tap to browse' : ''}`}
                            </Text>
                          </View>
                          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 * k }}>
                            {confirming ? (
                              <>
                                <Pressable
                                  hitSlop={8}
                                  onPress={(e) => {
                                    e.stopPropagation();
                                    setConfirmDeleteId(null);
                                  }}
                                  style={[s.plCancelBtn, { paddingHorizontal: 10 * k, height: 30 * k, borderRadius: 999 }]}
                                >
                                  <Text style={{ fontFamily: FONT_MED, fontSize: 12 * k, color: '#FFFFFF' }}>Cancel</Text>
                                </Pressable>
                                <Pressable
                                  hitSlop={8}
                                  testID={`confirm-delete-${p.id}`}
                                  onPress={(e) => {
                                    e.stopPropagation();
                                    deletePlaylist(p.id);
                                    setConfirmDeleteId(null);
                                    if (open) setExpandedId(null);
                                    if (detailPlaylistId === p.id) setDetailPlaylistId(null);
                                  }}
                                  style={[s.plConfirmDelBtn, { paddingHorizontal: 10 * k, height: 30 * k, borderRadius: 999 }]}
                                >
                                  <Text style={{ fontFamily: FONT_SEMI, fontSize: 12 * k, color: '#FFFFFF' }}>Confirm</Text>
                                </Pressable>
                              </>
                            ) : (
                              <>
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
                                  testID={`delete-playlist-${p.id}`}
                                  onPress={(e) => {
                                    e.stopPropagation();
                                    setConfirmDeleteId(p.id);
                                  }}
                                  style={[s.plDelBtn, { paddingHorizontal: 10 * k, height: 30 * k, borderRadius: 999 }]}
                                >
                                  <Text style={{ fontFamily: FONT_MED, fontSize: 12 * k, color: '#FF6961' }}>Delete</Text>
                                </Pressable>
                              </>
                            )}
                          </View>
                        </Pressable>
                        {open && !isLarge && (
                          <View style={{ paddingHorizontal: 12 * k, paddingBottom: 10 * k, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: 'rgba(255,255,255,0.08)' }}>
                            {p.songs.length === 0 ? (
                              <Text style={{ fontFamily: FONT_MED, fontSize: 13 * k, color: '#8E8E93', paddingVertical: 10 * k }}>
                                Empty playlist.
                              </Text>
                            ) : (
                              p.songs.map((song) => (
                                <SongListRow key={song.id} song={song} queue={p.songs} from={p.name} onOptions={setSelectedSong} />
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

            <Text style={{ fontFamily: FONT_SEMI, fontSize: 20 * k, color: '#FFFFFF', marginBottom: 8 * k }}>
              {`Liked songs (${likes.length})`}
            </Text>
          </>
        }
        ListEmptyComponent={
          <Text style={{ fontFamily: FONT_MED, fontSize: 14 * k, color: '#8E8E93', marginBottom: 26 * k }}>
            No liked songs yet. Tap ♡ on any track to save it.
          </Text>
        }
        renderItem={({ item }) => (
          <SongListRow song={item} queue={likes} from="Library" onOptions={setSelectedSong} />
        )}
        ListFooterComponent={
          recent.length > 0 ? (
            <View style={{ marginTop: 26 * k }}>
              <Section title={`Recently played (${recent.length})`} k={k}>
                {recent.slice(0, 20).map((song) => (
                  <SongListRow key={song.id} song={song} queue={recent} from="Library" onOptions={setSelectedSong} />
                ))}
              </Section>
            </View>
          ) : undefined
        }
      />

      <Modal visible={Boolean(detailPlaylist)} animationType="slide" transparent onRequestClose={() => setDetailPlaylistId(null)}>
        <View style={s.modalBackdrop}>
          <View style={[s.modalSheet, { borderTopLeftRadius: 24 * k, borderTopRightRadius: 24 * k }]}>
            <View style={[s.modalHeader, { paddingHorizontal: 20 * k, paddingTop: 18 * k, paddingBottom: 14 * k }]}>
              <View style={{ flex: 1, marginRight: 10 * k }}>
                <Text numberOfLines={1} style={{ fontFamily: FONT_BOLD, fontSize: 19 * k, color: '#FFFFFF' }}>
                  {detailPlaylist?.name}
                </Text>
                <Text style={{ fontFamily: FONT_MED, fontSize: 12.5 * k, color: '#8E8E93', marginTop: 2 }}>
                  {`${detailPlaylist?.songs.length.toLocaleString() ?? 0} songs`}
                </Text>
              </View>
              {detailPlaylist && detailPlaylist.songs.length > 0 && (
                <Pressable
                  onPress={() => {
                    playSong(detailPlaylist.songs[0], detailPlaylist.songs, detailPlaylist.name);
                    setDetailPlaylistId(null);
                  }}
                  style={[s.plPlayBtn, { paddingHorizontal: 14 * k, height: 34 * k, borderRadius: 999, marginRight: 8 * k }]}
                >
                  <Text style={{ fontFamily: FONT_SEMI, fontSize: 13 * k, color: '#FFFFFF' }}>Play all</Text>
                </Pressable>
              )}
              <Pressable hitSlop={10} onPress={() => setDetailPlaylistId(null)} style={s.modalCloseBtn}>
                <Svg width={18 * k} height={18 * k} viewBox="0 0 24 24">
                  <Path d="M6 6l12 12M18 6L6 18" stroke="#FFFFFF" strokeWidth={2.2} strokeLinecap="round" />
                </Svg>
              </Pressable>
            </View>
            <FlatList
              data={detailPlaylist?.songs ?? []}
              keyExtractor={(item, idx) => `${item.id}-${idx}`}
              initialNumToRender={16}
              maxToRenderPerBatch={20}
              windowSize={7}
              removeClippedSubviews={Platform.OS !== 'web'}
              showsVerticalScrollIndicator={false}
              contentContainerStyle={{ paddingHorizontal: 20 * k, paddingVertical: 10 * k, paddingBottom: 28 * k }}
              renderItem={({ item }) => (
                <SongListRow
                  song={item}
                  queue={detailPlaylist?.songs ?? []}
                  from={detailPlaylist?.name ?? 'Playlist'}
                  onOptions={setSelectedSong}
                />
              )}
            />
          </View>
        </View>
      </Modal>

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
      <OptionsSheet song={selectedSong} onClose={() => setSelectedSong(null)} />
    </View>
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
  spotifyResumeBanner: {
    backgroundColor: 'rgba(48,209,88,0.12)',
    borderWidth: 1,
    borderColor: 'rgba(48,209,88,0.35)',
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
  plCancelBtn: { backgroundColor: '#2C2C2E', alignItems: 'center', justifyContent: 'center' },
  plConfirmDelBtn: { backgroundColor: '#FF453A', alignItems: 'center', justifyContent: 'center' },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.68)', justifyContent: 'flex-end' },
  modalSheet: { height: '88%', backgroundColor: '#121214', borderTopWidth: 1, borderColor: 'rgba(255,255,255,0.12)' },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 'rgba(255,255,255,0.10)',
  },
  modalCloseBtn: { width: 34, height: 34, borderRadius: 17, backgroundColor: '#1C1C1E', alignItems: 'center', justifyContent: 'center' },
});
