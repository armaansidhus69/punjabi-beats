import { useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { searchSongs, type Song } from '../api/saavn';
import {
  fetchSpotifyPlaylist,
  isPlainWebEnvironment,
  type SpotifyPlaylistResult,
} from '../api/spotify';
import {
  matchSpotifyPlaylist,
  type PlaylistMatchSummary,
} from '../api/spotifyMatcher';
import { useLibrary } from '../store/library';
import { FONT, FONT_BOLD, FONT_MED, FONT_SEMI } from '../theme/fonts';
import { useScale } from '../theme/layout';

interface Props {
  visible: boolean;
  onClose: () => void;
  onSaved?: (name: string, count: number) => void;
}

export function SpotifyImportModal({ visible, onClose, onSaved }: Props) {
  const k = useScale();
  const createPlaylist = useLibrary((s) => s.createPlaylist);
  const plainWeb = isPlainWebEnvironment(Platform.OS);

  const [url, setUrl] = useState('');
  const [loading, setLoading] = useState(false);
  const [stage, setStage] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [playlist, setPlaylist] = useState<SpotifyPlaylistResult | null>(null);
  const [playlistName, setPlaylistName] = useState('');
  const [summary, setSummary] = useState<PlaylistMatchSummary | null>(null);
  const [excludedMatched, setExcludedMatched] = useState<Record<number, boolean>>({});
  const [pickedReview, setPickedReview] = useState<Record<number, Song>>({});

  const resetResults = () => {
    setError(null);
    setPlaylist(null);
    setSummary(null);
    setExcludedMatched({});
    setPickedReview({});
  };

  const handleClose = () => {
    if (loading) return;
    onClose();
  };

  const handleImport = async () => {
    resetResults();
    if (plainWeb) {
      setError('Spotify playlist or album import works only in the phone or desktop app.');
      return;
    }
    setLoading(true);
    setStage('Loading Spotify link…');
    try {
      const loaded = await fetchSpotifyPlaylist(url, { platformOS: Platform.OS });
      setPlaylist(loaded);
      setPlaylistName(loaded.name);
      if (!loaded.tracks.length) {
        setError('This Spotify link has no tracks.');
        return;
      }
      setStage(`Matching 0 / ${loaded.tracks.length} songs…`);
      const matched = await matchSpotifyPlaylist(loaded.tracks, searchSongs, (done, total) => {
        setStage(`Matching ${done} / ${total} songs…`);
      });
      setSummary(matched);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not import Spotify link.');
    } finally {
      setLoading(false);
      setStage('');
    }
  };

  const toggleMatched = (idx: number) => {
    setExcludedMatched((prev) => ({ ...prev, [idx]: !prev[idx] }));
  };

  const toggleReviewCandidate = (idx: number, candidate: Song) => {
    setPickedReview((prev) => {
      if (prev[idx]?.id === candidate.id) {
        const next = { ...prev };
        delete next[idx];
        return next;
      }
      return { ...prev, [idx]: candidate };
    });
  };

  const collectSongsToSave = (): Song[] => {
    if (!summary) return [];
    const ordered: Array<{ order: number; song: Song }> = [];
    summary.matched.forEach((m, i) => {
      if (!excludedMatched[i] && m.song) {
        ordered.push({ order: m.index ?? i, song: m.song });
      }
    });
    Object.entries(pickedReview).forEach(([idxStr, song]) => {
      const reviewIdx = Number(idxStr);
      const reviewItem = summary.needsReview[reviewIdx];
      ordered.push({ order: reviewItem?.index ?? summary.matched.length + reviewIdx, song });
    });
    ordered.sort((a, b) => a.order - b.order);

    const list: Song[] = [];
    const seen = new Set<string>();
    for (const item of ordered) {
      if (!seen.has(item.song.id)) {
        seen.add(item.song.id);
        list.push(item.song);
      }
    }
    return list;
  };

  const songsToSave = collectSongsToSave();

  const handleSave = () => {
    if (!songsToSave.length) return;
    const name = playlistName.trim() || playlist?.name || 'Spotify Import';
    createPlaylist(name, songsToSave);
    onSaved?.(name, songsToSave.length);
    setUrl('');
    resetResults();
    onClose();
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={handleClose}>
      <View style={s.backdrop}>
        <View style={[s.sheet, { borderTopLeftRadius: 24 * k, borderTopRightRadius: 24 * k }]}>
          <View style={[s.header, { paddingHorizontal: 20 * k, paddingTop: 18 * k, paddingBottom: 14 * k }]}>
            <Text style={{ fontFamily: FONT_BOLD, fontSize: 20 * k, color: '#FFFFFF' }}>Import from Spotify</Text>
            <Pressable hitSlop={10} onPress={handleClose} style={s.closeBtn} testID="spotify-import-close">
              <Svg width={18 * k} height={18 * k} viewBox="0 0 24 24">
                <Path d="M6 6l12 12M18 6L6 18" stroke="#FFFFFF" strokeWidth={2.2} strokeLinecap="round" />
              </Svg>
            </Pressable>
          </View>

          <ScrollView
            style={s.body}
            contentContainerStyle={{ paddingHorizontal: 20 * k, paddingBottom: 28 * k, gap: 14 * k }}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
          >
            {plainWeb && (
              <View style={[s.warnBox, { borderRadius: 12 * k, padding: 12 * k }]} testID="spotify-web-notice">
                <Text style={{ fontFamily: FONT_SEMI, fontSize: 13 * k, color: '#FFD60A' }}>
                  Spotify playlist or album import works only in the phone or desktop app.
                </Text>
              </View>
            )}

            <View style={{ gap: 8 * k }}>
              <Text style={{ fontFamily: FONT_MED, fontSize: 13 * k, color: '#8E8E93' }}>
                Paste a public Spotify playlist or album link (no login needed)
              </Text>
              <View style={{ flexDirection: 'row', gap: 8 * k }}>
                <TextInput
                  testID="spotify-url-input"
                  value={url}
                  onChangeText={setUrl}
                  placeholder="https://open.spotify.com/playlist/... or /album/..."
                  placeholderTextColor="#636366"
                  autoCapitalize="none"
                  autoCorrect={false}
                  editable={!loading}
                  style={[
                    s.input,
                    { flex: 1, height: 44 * k, borderRadius: 12 * k, paddingHorizontal: 14 * k, fontSize: 14 * k },
                  ]}
                />
                <Pressable
                  testID="spotify-import-submit"
                  onPress={handleImport}
                  disabled={loading || !url.trim()}
                  style={({ pressed }) => [
                    s.importBtn,
                    { height: 44 * k, paddingHorizontal: 16 * k, borderRadius: 12 * k },
                    (loading || !url.trim()) && { opacity: 0.45 },
                    pressed && { opacity: 0.8 },
                  ]}
                >
                  <Text style={{ fontFamily: FONT_SEMI, fontSize: 14 * k, color: '#FFFFFF' }}>
                    {loading ? 'Working…' : 'Import'}
                  </Text>
                </Pressable>
              </View>
            </View>

            {loading && (
              <View style={[s.infoBox, { borderRadius: 12 * k, padding: 14 * k, flexDirection: 'row', alignItems: 'center', gap: 10 * k }]}>
                <ActivityIndicator color="#FFFFFF" size="small" />
                <Text style={{ fontFamily: FONT_MED, fontSize: 13.5 * k, color: '#FFFFFF' }}>{stage}</Text>
              </View>
            )}

            {error && (
              <View style={[s.errBox, { borderRadius: 12 * k, padding: 14 * k }]} testID="spotify-import-error">
                <Text style={{ fontFamily: FONT_MED, fontSize: 13.5 * k, color: '#FF6961' }}>{error}</Text>
              </View>
            )}

            {playlist?.maybeTruncated && (
              <View style={[s.warnBox, { borderRadius: 12 * k, padding: 12 * k }]} testID="spotify-truncated-warning">
                <Text style={{ fontFamily: FONT_MED, fontSize: 12.5 * k, color: '#FFD60A', lineHeight: 18 * k }}>
                  {`Loaded ${playlist.tracks.length} songs. Public Spotify links may cut off playlists around 100 songs.`}
                </Text>
              </View>
            )}

            {summary && (
              <>
                <View style={{ gap: 6 * k }}>
                  <Text style={{ fontFamily: FONT_MED, fontSize: 12.5 * k, color: '#8E8E93' }}>Playlist name</Text>
                  <TextInput
                    testID="spotify-playlist-name"
                    value={playlistName}
                    onChangeText={setPlaylistName}
                    style={[s.input, { height: 42 * k, borderRadius: 12 * k, paddingHorizontal: 14 * k, fontSize: 14.5 * k }]}
                  />
                </View>

                <View style={[s.statsRow, { gap: 8 * k }]}>
                  <View style={[s.statPill, { borderRadius: 10 * k, paddingVertical: 8 * k }]}>
                    <Text style={{ fontFamily: FONT_BOLD, fontSize: 16 * k, color: '#30D158' }}>{summary.matched.length}</Text>
                    <Text style={{ fontFamily: FONT_MED, fontSize: 11.5 * k, color: '#8E8E93' }}>Matched</Text>
                  </View>
                  <View style={[s.statPill, { borderRadius: 10 * k, paddingVertical: 8 * k }]}>
                    <Text style={{ fontFamily: FONT_BOLD, fontSize: 16 * k, color: '#FFD60A' }}>{summary.needsReview.length}</Text>
                    <Text style={{ fontFamily: FONT_MED, fontSize: 11.5 * k, color: '#8E8E93' }}>Needs review</Text>
                  </View>
                  <View style={[s.statPill, { borderRadius: 10 * k, paddingVertical: 8 * k }]}>
                    <Text style={{ fontFamily: FONT_BOLD, fontSize: 16 * k, color: '#FF6961' }}>{summary.notFound.length}</Text>
                    <Text style={{ fontFamily: FONT_MED, fontSize: 11.5 * k, color: '#8E8E93' }}>Not found</Text>
                  </View>
                </View>

                {summary.matched.length > 0 && (
                  <View style={{ gap: 8 * k }}>
                    <Text style={{ fontFamily: FONT_SEMI, fontSize: 15 * k, color: '#FFFFFF' }}>
                      Matched ({summary.matched.length})
                    </Text>
                    <View style={[s.card, { borderRadius: 14 * k }]}>
                      {summary.matched.map((item, i) => {
                        const included = !excludedMatched[i];
                        return (
                          <Pressable
                            key={`${item.spotify.title}-${i}`}
                            onPress={() => toggleMatched(i)}
                            style={[s.itemRow, i > 0 && s.rowBorder, { paddingHorizontal: 14 * k, paddingVertical: 10 * k }]}
                          >
                            <View style={{ flex: 1 }}>
                              <Text numberOfLines={1} style={{ fontFamily: FONT_SEMI, fontSize: 13.5 * k, color: '#FFFFFF' }}>
                                {item.song?.title ?? item.spotify.title}
                              </Text>
                              <Text numberOfLines={1} style={{ fontFamily: FONT, fontSize: 12 * k, color: '#8E8E93', marginTop: 2 }}>
                                {item.song?.artist ?? item.spotify.artist}
                              </Text>
                            </View>
                            <Text style={{ fontFamily: FONT_SEMI, fontSize: 12.5 * k, color: included ? '#30D158' : '#636366' }}>
                              {included ? '✓ Added' : 'Skipped'}
                            </Text>
                          </Pressable>
                        );
                      })}
                    </View>
                  </View>
                )}

                {summary.needsReview.length > 0 && (
                  <View style={{ gap: 8 * k }}>
                    <Text style={{ fontFamily: FONT_SEMI, fontSize: 15 * k, color: '#FFD60A' }}>
                      Needs review ({summary.needsReview.length})
                    </Text>
                    <Text style={{ fontFamily: FONT, fontSize: 12 * k, color: '#8E8E93' }}>
                      Not auto-added because title or artist wasn't a clear match. Tap a candidate to include it.
                    </Text>
                    <View style={[s.card, { borderRadius: 14 * k }]}>
                      {summary.needsReview.map((item, i) => {
                        const picked = pickedReview[i];
                        return (
                          <View
                            key={`${item.spotify.title}-rev-${i}`}
                            style={[i > 0 && s.rowBorder, { padding: 14 * k, gap: 8 * k }]}
                          >
                            <View>
                              <Text numberOfLines={1} style={{ fontFamily: FONT_SEMI, fontSize: 13.5 * k, color: '#FFFFFF' }}>
                                {item.spotify.title}
                              </Text>
                              <Text numberOfLines={1} style={{ fontFamily: FONT, fontSize: 12 * k, color: '#8E8E93', marginTop: 1 }}>
                                Spotify: {item.spotify.artist}
                              </Text>
                            </View>
                            <View style={{ gap: 6 * k }}>
                              {item.candidates.map((cand) => {
                                const selected = picked?.id === cand.id;
                                return (
                                  <Pressable
                                    key={cand.id}
                                    onPress={() => toggleReviewCandidate(i, cand)}
                                    style={[
                                      s.candBtn,
                                      { borderRadius: 10 * k, paddingHorizontal: 10 * k, paddingVertical: 8 * k },
                                      selected && s.candBtnActive,
                                    ]}
                                  >
                                    <View style={{ flex: 1 }}>
                                      <Text numberOfLines={1} style={{ fontFamily: FONT_MED, fontSize: 12.5 * k, color: '#FFFFFF' }}>
                                        {cand.title}
                                      </Text>
                                      <Text numberOfLines={1} style={{ fontFamily: FONT, fontSize: 11.5 * k, color: '#8E8E93' }}>
                                        {cand.artist}
                                      </Text>
                                    </View>
                                    <Text style={{ fontFamily: FONT_SEMI, fontSize: 12 * k, color: selected ? '#30D158' : '#0A84FF' }}>
                                      {selected ? '✓ Selected' : 'Use'}
                                    </Text>
                                  </Pressable>
                                );
                              })}
                            </View>
                          </View>
                        );
                      })}
                    </View>
                  </View>
                )}

                {summary.notFound.length > 0 && (
                  <View style={{ gap: 8 * k }}>
                    <Text style={{ fontFamily: FONT_SEMI, fontSize: 15 * k, color: '#FF6961' }}>
                      Not found ({summary.notFound.length})
                    </Text>
                    <View style={[s.card, { borderRadius: 14 * k }]}>
                      {summary.notFound.map((item, i) => (
                        <View
                          key={`${item.spotify.title}-nf-${i}`}
                          style={[i > 0 && s.rowBorder, { paddingHorizontal: 14 * k, paddingVertical: 10 * k }]}
                        >
                          <Text numberOfLines={1} style={{ fontFamily: FONT_MED, fontSize: 13 * k, color: 'rgba(255,255,255,0.75)' }}>
                            {item.spotify.title}
                          </Text>
                          <Text numberOfLines={1} style={{ fontFamily: FONT, fontSize: 12 * k, color: '#8E8E93', marginTop: 1 }}>
                            {item.spotify.artist}
                          </Text>
                        </View>
                      ))}
                    </View>
                  </View>
                )}
              </>
            )}
          </ScrollView>

          {summary && (
            <View style={[s.footer, { paddingHorizontal: 20 * k, paddingVertical: 14 * k }]}>
              <Pressable
                testID="spotify-save-playlist"
                disabled={!songsToSave.length}
                onPress={handleSave}
                style={({ pressed }) => [
                  s.saveBtn,
                  { height: 46 * k, borderRadius: 14 * k },
                  !songsToSave.length && { opacity: 0.45 },
                  pressed && { opacity: 0.85 },
                ]}
              >
                <Text style={{ fontFamily: FONT_SEMI, fontSize: 15 * k, color: '#FFFFFF' }}>
                  {`Save Playlist (${songsToSave.length} ${songsToSave.length === 1 ? 'song' : 'songs'})`}
                </Text>
              </Pressable>
            </View>
          )}
        </View>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.68)', justifyContent: 'flex-end' },
  sheet: { maxHeight: '90%', backgroundColor: '#121214', borderTopWidth: 1, borderColor: 'rgba(255,255,255,0.12)' },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: 'rgba(255,255,255,0.10)' },
  closeBtn: { width: 34, height: 34, borderRadius: 17, backgroundColor: '#1C1C1E', alignItems: 'center', justifyContent: 'center' },
  body: { flexShrink: 1 },
  input: { backgroundColor: '#1C1C1E', borderWidth: 1, borderColor: 'rgba(255,255,255,0.12)', color: '#FFFFFF', fontFamily: FONT_MED },
  importBtn: { backgroundColor: '#0A84FF', alignItems: 'center', justifyContent: 'center' },
  infoBox: { backgroundColor: '#1C1C1E', borderWidth: 1, borderColor: 'rgba(255,255,255,0.10)' },
  errBox: { backgroundColor: 'rgba(255,69,58,0.14)', borderWidth: 1, borderColor: 'rgba(255,69,58,0.35)' },
  warnBox: { backgroundColor: 'rgba(255,214,10,0.12)', borderWidth: 1, borderColor: 'rgba(255,214,10,0.32)' },
  statsRow: { flexDirection: 'row' },
  statPill: { flex: 1, backgroundColor: '#1C1C1E', borderWidth: 1, borderColor: 'rgba(255,255,255,0.08)', alignItems: 'center' },
  card: { backgroundColor: '#1C1C1E', borderWidth: 1, borderColor: 'rgba(255,255,255,0.08)', overflow: 'hidden' },
  itemRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  rowBorder: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: 'rgba(255,255,255,0.08)' },
  candBtn: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: '#2C2C2E', borderWidth: 1, borderColor: 'rgba(255,255,255,0.08)' },
  candBtnActive: { backgroundColor: 'rgba(48,209,88,0.16)', borderColor: 'rgba(48,209,88,0.45)' },
  footer: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: 'rgba(255,255,255,0.10)', backgroundColor: '#121214' },
  saveBtn: { backgroundColor: '#30D158', alignItems: 'center', justifyContent: 'center' },
});
