import { useState } from 'react';
import { FlatList, Modal, Platform, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { Image } from 'expo-image';
import Svg, { Circle, Path } from 'react-native-svg';
import type { Song } from '../src/api/saavn';
import { useLibrary } from '../src/store/library';
import { usePlayer } from '../src/store/player';
import { SongListRow } from '../src/components/SongListRow';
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
  const { width } = useWindowDimensions();
  const bottomPad = useBottomInsetPadding();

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

  const openSpotifyModal = useSpotifyImport((s) => s.openModal);
  const spotifyTracks = useSpotifyImport((s) => s.tracks);
  const spotifyFetching = useSpotifyImport((s) => s.fetchingLink);
  const spotifyNext = useSpotifyImport((s) => s.nextIndex);
  const spotifyStatus = useSpotifyImport((s) => s.status);
  const spotifySavedSummary = useSpotifyImport((s) => s.savedSummary);

  const detailPlaylist = detailPlaylistId ? playlists.find((p) => p.id === detailPlaylistId) ?? null : null;
  const cols = width >= 900 ? 4 : width >= 620 ? 3 : 2;
  const tileGap = 12 * k;
  const tileWidth = Math.floor((Math.min(width, 960) - 40 * k - tileGap * (cols - 1)) / cols);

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
              <View style={[s.headerPill, { borderRadius: 999, padding: 4 * k, gap: 4 * k }]}>
                <Pressable
                  testID="library-import-spotify-pill"
                  onPress={openSpotifyModal}
                  style={({ pressed }) => [
                    s.headerPillBtn,
                    { paddingHorizontal: 11 * k, height: 30 * k, borderRadius: 999 },
                    pressed && { opacity: 0.75 },
                  ]}
                >
                  <Text style={{ fontFamily: FONT_SEMI, fontSize: 12.5 * k, color: '#FFFFFF' }}>+ Spotify</Text>
                </Pressable>
                <Pressable
                  testID="library-import-csv-pill"
                  onPress={() => setCsvOpen(true)}
                  style={({ pressed }) => [
                    s.headerPillBtn,
                    { paddingHorizontal: 11 * k, height: 30 * k, borderRadius: 999 },
                    pressed && { opacity: 0.75 },
                  ]}
                >
                  <Text style={{ fontFamily: FONT_SEMI, fontSize: 12.5 * k, color: '#FFFFFF' }}>+ CSV</Text>
                </Pressable>
              </View>
            </View>

            {(spotifyFetching || (spotifyTracks.length > 0 && spotifyStatus !== 'idle' && !spotifySavedSummary)) && (
              <Pressable
                testID="library-resume-spotify"
                onPress={openSpotifyModal}
                style={[s.spotifyResumeBanner, { borderRadius: 12 * k, padding: 12 * k, marginBottom: 12 * k }]}
              >
                <Text style={{ fontFamily: FONT_SEMI, fontSize: 13 * k, color: '#30D158' }}>
                  {spotifyFetching
                    ? 'Reading Spotify playlist in background · Tap to open'
                    : spotifyStatus === 'running'
                      ? `Importing Spotify in background: ${spotifyNext.toLocaleString()} / ${spotifyTracks.length.toLocaleString()} songs · Tap to open`
                      : `Spotify import ${spotifyStatus === 'completed' ? 'ready to save' : 'paused'}: ${spotifyNext.toLocaleString()} / ${spotifyTracks.length.toLocaleString()} songs · Tap to open`}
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

            <Section title={playlists.length > 0 ? `Playlists (${playlists.length})` : 'Playlists'} k={k}>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: tileGap }}>
                <Pressable
                  testID="library-import-spotify"
                  onPress={openSpotifyModal}
                  style={({ pressed }) => [{ width: tileWidth }, pressed && { opacity: 0.8 }]}
                >
                  <View style={[s.tileSquare, { width: tileWidth, height: tileWidth, borderRadius: 16 * k }]}>
                    <Svg width={44 * k} height={44 * k} viewBox="0 0 24 24">
                      <Circle cx={12} cy={12} r={10} fill="#FFFFFF" />
                      <Path
                        d="M7.6 9.9c3-.8 6.4-.6 9.1.7M8.2 12.7c2.4-.6 5.1-.5 7.4.6M8.8 15.3c1.9-.4 4-.3 5.8.5"
                        stroke="#161618"
                        strokeWidth={1.7}
                        strokeLinecap="round"
                        fill="none"
                      />
                    </Svg>
                  </View>
                  <Text numberOfLines={1} style={{ fontFamily: FONT_SEMI, fontSize: 14.5 * k, color: '#FFFFFF', marginTop: 8 * k }}>
                    Import Spotify
                  </Text>
                  <Text numberOfLines={1} style={{ fontFamily: FONT_MED, fontSize: 12 * k, color: '#8E8E93', marginTop: 1 }}>
                    From a playlist link
                  </Text>
                </Pressable>

                <Pressable
                  testID="library-import-csv"
                  onPress={() => setCsvOpen(true)}
                  style={({ pressed }) => [{ width: tileWidth }, pressed && { opacity: 0.8 }]}
                >
                  <View style={[s.tileSquare, { width: tileWidth, height: tileWidth, borderRadius: 16 * k }]}>
                    <Svg width={36 * k} height={36 * k} viewBox="0 0 24 24">
                      <Path d="M12 5v14M5 12h14" stroke="#FFFFFF" strokeWidth={2} strokeLinecap="round" />
                    </Svg>
                  </View>
                  <Text numberOfLines={1} style={{ fontFamily: FONT_SEMI, fontSize: 14.5 * k, color: '#FFFFFF', marginTop: 8 * k }}>
                    Import CSV
                  </Text>
                  <Text numberOfLines={1} style={{ fontFamily: FONT_MED, fontSize: 12 * k, color: '#8E8E93', marginTop: 1 }}>
                    Exportify spreadsheet
                  </Text>
                </Pressable>

                {playlists.map((p) => {
                  const cover = p.songs.find((song) => song.artwork)?.artwork;
                  const confirming = confirmDeleteId === p.id;
                  return (
                    <View key={p.id} style={{ width: tileWidth }}>
                      <View style={{ width: tileWidth, height: tileWidth }}>
                        <Pressable
                          onPress={() => {
                            setConfirmDeleteId(null);
                            setDetailPlaylistId(p.id);
                          }}
                          style={({ pressed }) => [
                            s.tileSquare,
                            { width: tileWidth, height: tileWidth, borderRadius: 16 * k },
                            pressed && { opacity: 0.85 },
                          ]}
                        >
                          {cover ? (
                            <Image source={{ uri: cover }} style={{ width: '100%', height: '100%' }} contentFit="cover" />
                          ) : (
                            <Svg width={34 * k} height={34 * k} viewBox="0 0 24 24">
                              <Path
                                d="M9 18V5l12-2v13M9 18a2.5 2.5 0 11-5 0 2.5 2.5 0 015 0zM21 16a2.5 2.5 0 11-5 0 2.5 2.5 0 015 0z"
                                stroke="#8E8E93"
                                strokeWidth={1.8}
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                fill="none"
                              />
                            </Svg>
                          )}
                        </Pressable>
                        {p.songs.length > 0 && (
                          <Pressable
                            hitSlop={8}
                            accessibilityLabel={`Play ${p.name}`}
                            onPress={() => playSong(p.songs[0], p.songs, p.name)}
                            style={[s.tilePlayFab, { width: 34 * k, height: 34 * k, borderRadius: 17 * k, right: 8 * k, bottom: 8 * k }]}
                          >
                            <Text style={{ fontFamily: FONT_SEMI, fontSize: 12 * k, color: '#111111' }}>▶</Text>
                          </Pressable>
                        )}
                      </View>
                      <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 8 * k, gap: 6 * k }}>
                        <View style={{ flex: 1, minWidth: 0 }}>
                          <Text numberOfLines={1} style={{ fontFamily: FONT_SEMI, fontSize: 14.5 * k, color: '#FFFFFF' }}>
                            {p.name}
                          </Text>
                          <Text numberOfLines={1} style={{ fontFamily: FONT_MED, fontSize: 12 * k, color: '#8E8E93', marginTop: 1 }}>
                            {`${p.songs.length.toLocaleString()} ${p.songs.length === 1 ? 'song' : 'songs'}`}
                          </Text>
                        </View>
                        {confirming ? (
                          <View style={{ flexDirection: 'row', gap: 4 * k }}>
                            <Pressable
                              hitSlop={6}
                              onPress={() => setConfirmDeleteId(null)}
                              style={[s.plCancelBtn, { paddingHorizontal: 8 * k, height: 24 * k, borderRadius: 999 }]}
                            >
                              <Text style={{ fontFamily: FONT_MED, fontSize: 11 * k, color: '#FFFFFF' }}>No</Text>
                            </Pressable>
                            <Pressable
                              hitSlop={6}
                              testID={`confirm-delete-${p.id}`}
                              onPress={() => {
                                deletePlaylist(p.id);
                                setConfirmDeleteId(null);
                                if (expandedId === p.id) setExpandedId(null);
                                if (detailPlaylistId === p.id) setDetailPlaylistId(null);
                              }}
                              style={[s.plConfirmDelBtn, { paddingHorizontal: 8 * k, height: 24 * k, borderRadius: 999 }]}
                            >
                              <Text style={{ fontFamily: FONT_SEMI, fontSize: 11 * k, color: '#FFFFFF' }}>Del</Text>
                            </Pressable>
                          </View>
                        ) : (
                          <Pressable
                            hitSlop={6}
                            testID={`delete-playlist-${p.id}`}
                            onPress={() => setConfirmDeleteId(p.id)}
                            style={[s.plDelBtn, { paddingHorizontal: 8 * k, height: 24 * k, borderRadius: 999 }]}
                          >
                            <Text style={{ fontFamily: FONT_MED, fontSize: 11 * k, color: '#FF6961' }}>✕</Text>
                          </Pressable>
                        )}
                      </View>
                    </View>
                  );
                })}
              </View>
            </Section>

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
  headerPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
  },
  headerPillBtn: { alignItems: 'center', justifyContent: 'center' },
  tileSquare: {
    backgroundColor: '#161618',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  tilePlayFab: {
    position: 'absolute',
    backgroundColor: 'rgba(255,255,255,0.92)',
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
