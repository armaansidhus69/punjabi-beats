import { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Path } from 'react-native-svg';
import { parseExportifyCsv } from '../api/csv';
import type { IndexedMatchResult } from '../api/resumableMatcher';
import { useCsvImport } from '../store/csvImport';
import { useLibrary } from '../store/library';
import { UI } from '../theme/glass';
import { FONT, FONT_BOLD, FONT_MED, FONT_SEMI } from '../theme/fonts';
import { useScale } from '../theme/layout';

type FilterTab = 'matched' | 'needs_review' | 'not_found';

interface Props {
  visible: boolean;
  onClose: () => void;
  onSaved?: (name: string, count: number) => void;
}

export function CsvImportModal({ visible, onClose, onSaved }: Props) {
  const k = useScale();
  const createPlaylist = useLibrary((s) => s.createPlaylist);

  const playlistName = useCsvImport((s) => s.playlistName);
  const fileName = useCsvImport((s) => s.fileName);
  const rows = useCsvImport((s) => s.rows);
  const results = useCsvImport((s) => s.results);
  const status = useCsvImport((s) => s.status);
  const error = useCsvImport((s) => s.error);
  const excludedMatched = useCsvImport((s) => s.excludedMatched);
  const pickedReview = useCsvImport((s) => s.pickedReview);

  const startNew = useCsvImport((s) => s.startNew);
  const runMatching = useCsvImport((s) => s.runMatching);
  const pause = useCsvImport((s) => s.pause);
  const setPlaylistName = useCsvImport((s) => s.setPlaylistName);
  const toggleMatched = useCsvImport((s) => s.toggleMatched);
  const toggleReviewCandidate = useCsvImport((s) => s.toggleReviewCandidate);
  const clearSession = useCsvImport((s) => s.clearSession);
  const getSongsToSave = useCsvImport((s) => s.getSongsToSave);

  const [tab, setTab] = useState<FilterTab>('matched');
  const [parseError, setParseError] = useState<string | null>(null);
  const [pasteMode, setPasteMode] = useState(false);
  const [pasteText, setPasteText] = useState('');

  const stats = useMemo(() => {
    const matched: IndexedMatchResult[] = [];
    const needsReview: IndexedMatchResult[] = [];
    const notFound: IndexedMatchResult[] = [];
    let done = 0;

    for (const r of results) {
      if (!r) continue;
      done++;
      if (r.result.status === 'matched') matched.push(r);
      else if (r.result.status === 'needs_review') needsReview.push(r);
      else notFound.push(r);
    }
    return { matched, needsReview, notFound, done };
  }, [results]);

  const songsToSave = useMemo(
    () => getSongsToSave(),
    [results, excludedMatched, pickedReview, getSongsToSave],
  );

  const loadCsvText = (rawText: string, sourceName: string) => {
    setParseError(null);
    try {
      const parsed = parseExportifyCsv(rawText);
      const baseName = sourceName.replace(/\.csv$/i, '').trim() || 'CSV Import';
      startNew(baseName, sourceName, parsed);
      setPasteMode(false);
      setPasteText('');
      setTab('matched');
      void runMatching();
    } catch (e) {
      setParseError(e instanceof Error ? e.message : 'Could not parse CSV.');
    }
  };

  const handlePickFile = async () => {
    setParseError(null);
    try {
      const res = await DocumentPicker.getDocumentAsync({
        type: Platform.OS === 'web' ? '.csv,text/csv,text/plain' : '*/*',
        copyToCacheDirectory: true,
        multiple: false,
      });
      if (res.canceled || !res.assets?.length) return;
      const asset = res.assets[0];
      let text: string;
      if (asset.file) {
        text = await asset.file.text();
      } else {
        const fetched = await fetch(asset.uri);
        text = await fetched.text();
      }
      loadCsvText(text, asset.name || 'Exportify.csv');
    } catch (e) {
      setParseError(e instanceof Error ? e.message : 'Failed to read CSV file.');
    }
  };

  const handleClose = () => {
    // Keep background progress or pause cleanly — modal closing never discards progress
    onClose();
  };

  const handleSave = () => {
    if (!songsToSave.length) return;
    const finalName = playlistName.trim() || 'CSV Import';
    createPlaylist(finalName, songsToSave);
    onSaved?.(finalName, songsToSave.length);
    clearSession();
    onClose();
  };

  const activeData =
    tab === 'matched' ? stats.matched : tab === 'needs_review' ? stats.needsReview : stats.notFound;
  const hasSession = rows.length > 0 && status !== 'idle';
  const pct = rows.length > 0 ? Math.round((stats.done / rows.length) * 100) : 0;

  return (
    <Modal visible={visible} animationType="fade" transparent onRequestClose={handleClose}>
      <View style={s.backdrop}>
        <View
          style={[
            s.sheet,
            { width: '100%', maxWidth: 520, alignSelf: 'center', overflow: 'hidden' },
            hasSession ? { height: '90%' } : { maxHeight: '88%' },
            { borderTopLeftRadius: 28 * k, borderTopRightRadius: 28 * k },
          ]}
        >
          <BlurView intensity={50} tint="dark" style={StyleSheet.absoluteFill} />
          <LinearGradient
            pointerEvents="none"
            colors={['rgba(255,255,255,0.06)', 'rgba(255,255,255,0.01)', 'rgba(0,0,0,0.25)']}
            style={StyleSheet.absoluteFill}
          />
          <View style={[s.header, { paddingHorizontal: 20 * k, paddingTop: 18 * k, paddingBottom: 14 * k }]}>
            <Text style={{ fontFamily: FONT_BOLD, fontSize: 18.5 * k, color: '#FFFFFF' }}>Import Exportify CSV</Text>
            <Pressable hitSlop={10} onPress={handleClose} style={s.closeBtn} testID="csv-import-close">
              <Svg width={18 * k} height={18 * k} viewBox="0 0 24 24">
                <Path d="M6 6l12 12M18 6L6 18" stroke="#FFFFFF" strokeWidth={2.2} strokeLinecap="round" />
              </Svg>
            </Pressable>
          </View>

          {!hasSession ? (
            <View style={{ padding: 20 * k, gap: 14 * k }}>
              <Text style={{ fontFamily: FONT_MED, fontSize: 13.5 * k, color: '#8E8E93', lineHeight: 19 * k }}>
                Choose an Exportify `.csv` file with Track Name and Artist Name(s) columns. Works on phone, desktop, and web, and keeps progress if the app closes.
              </Text>

              <View style={{ flexDirection: 'row', gap: 10 * k }}>
                <Pressable
                  testID="csv-pick-file"
                  onPress={handlePickFile}
                    style={({ pressed }) => [
                    s.primaryBtn,
                    { flex: 1, height: 46 * k, borderRadius: 999 },
                    pressed && { opacity: 0.85 },
                  ]}
                >
                  <Text style={{ fontFamily: FONT_SEMI, fontSize: 14.5 * k, color: UI.primaryText }}>Choose .csv file</Text>
                </Pressable>
                <Pressable
                  testID="csv-toggle-paste"
                  onPress={() => setPasteMode(!pasteMode)}
                  style={({ pressed }) => [
                    s.secondaryBtn,
                    { paddingHorizontal: 14 * k, height: 46 * k, borderRadius: 999 },
                    pressed && { opacity: 0.8 },
                  ]}
                >
                  <Text style={{ fontFamily: FONT_SEMI, fontSize: 13.5 * k, color: '#FFFFFF' }}>
                    {pasteMode ? 'Hide paste' : 'Paste CSV'}
                  </Text>
                </Pressable>
              </View>

              {pasteMode && (
                <View style={{ gap: 10 * k }}>
                  <TextInput
                    testID="csv-paste-input"
                    multiline
                    value={pasteText}
                    onChangeText={setPasteText}
                    placeholder={'Track Name,Artist Name(s)\nKaali Hoodie,"Sidhu Moose Wala, Bohemia"'}
                    placeholderTextColor="#636366"
                    style={[
                      s.input,
                      { height: 140 * k, borderRadius: 12 * k, padding: 12 * k, fontSize: 13 * k, textAlignVertical: 'top' },
                    ]}
                  />
                  <Pressable
                    testID="csv-paste-submit"
                    disabled={!pasteText.trim()}
                    onPress={() => loadCsvText(pasteText, 'Pasted Playlist.csv')}
                    style={({ pressed }) => [
                      s.primaryBtn,
                      { height: 44 * k, borderRadius: 999 },
                      !pasteText.trim() && { opacity: 0.45 },
                      pressed && { opacity: 0.85 },
                    ]}
                  >
                    <Text style={{ fontFamily: FONT_SEMI, fontSize: 14 * k, color: UI.primaryText }}>Load CSV</Text>
                  </Pressable>
                </View>
              )}

              {parseError && (
                <View style={[s.errBox, { borderRadius: 12 * k, padding: 14 * k }]} testID="csv-parse-error">
                  <Text style={{ fontFamily: FONT_MED, fontSize: 13 * k, color: '#FF6961' }}>{parseError}</Text>
                </View>
              )}
            </View>
          ) : (
            <>
              <View style={{ paddingHorizontal: 20 * k, paddingTop: 12 * k, gap: 10 * k }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 * k }}>
                  <TextInput
                    testID="csv-playlist-name"
                    value={playlistName}
                    onChangeText={setPlaylistName}
                    placeholder="Playlist name"
                    placeholderTextColor="#636366"
                    style={[s.input, { flex: 1, minWidth: 0, height: 40 * k, borderRadius: 10 * k, paddingHorizontal: 12 * k, fontSize: 14 * k }]}
                  />
                  <Pressable
                    testID="csv-clear-session"
                    onPress={clearSession}
                    style={({ pressed }) => [
                      s.secondaryBtn,
                      { height: 40 * k, paddingHorizontal: 12 * k, borderRadius: 10 * k },
                      pressed && { opacity: 0.8 },
                    ]}
                  >
                    <Text style={{ fontFamily: FONT_MED, fontSize: 12.5 * k, color: '#FF6961' }}>Reset</Text>
                  </Pressable>
                </View>

                <View style={[s.progressCard, { borderRadius: 14 * k, padding: 12 * k, gap: 8 * k }]}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 * k }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 * k, flex: 1, minWidth: 0 }}>
                      {status === 'running' && <ActivityIndicator color="#FFFFFF" size="small" />}
                      <Text numberOfLines={1} style={{ fontFamily: FONT_SEMI, fontSize: 13 * k, color: '#FFFFFF', flex: 1, minWidth: 0 }} testID="csv-progress-text">
                        {`${stats.done} / ${rows.length} (${pct}%) · ${fileName || 'CSV'}`}
                      </Text>
                    </View>
                    {status === 'running' ? (
                      <Pressable
                        testID="csv-pause-btn"
                        onPress={pause}
                        style={[s.smallActionBtn, { backgroundColor: UI.pillBg, paddingHorizontal: 12 * k, height: 28 * k, borderRadius: 999 }]}
                      >
                        <Text style={{ fontFamily: FONT_SEMI, fontSize: 11.5 * k, color: '#FFFFFF' }}>Pause</Text>
                      </Pressable>
                    ) : stats.done < rows.length ? (
                      <Pressable
                        testID="csv-resume-btn"
                        onPress={() => void runMatching()}
                        style={[s.smallActionBtn, { backgroundColor: UI.primaryBg, paddingHorizontal: 12 * k, height: 28 * k, borderRadius: 999 }]}
                      >
                        <Text style={{ fontFamily: FONT_SEMI, fontSize: 11.5 * k, color: UI.primaryText }}>Resume</Text>
                      </Pressable>
                    ) : null}
                  </View>
                  <View style={s.progressTrack}>
                    <View style={[s.progressFill, { width: `${pct}%` }]} />
                  </View>
                </View>

                {error && (
                  <View style={[s.errBox, { borderRadius: 10 * k, padding: 10 * k }]} testID="csv-runtime-error">
                    <Text style={{ fontFamily: FONT_MED, fontSize: 12.5 * k, color: '#FF6961' }}>{error}</Text>
                  </View>
                )}

                <View style={[s.segmentedBar, { borderRadius: 12 * k, padding: 3 * k, gap: 4 * k }]}>
                  <Pressable
                    testID="csv-tab-matched"
                    onPress={() => setTab('matched')}
                    style={[s.tabPill, { borderRadius: 9 * k, paddingVertical: 7 * k }, tab === 'matched' && s.tabActive]}
                  >
                    <Text style={{ fontFamily: FONT_BOLD, fontSize: 13 * k, color: tab === 'matched' ? UI.pillActiveText : '#FFFFFF' }}>{stats.matched.length}</Text>
                    <Text style={{ fontFamily: FONT_MED, fontSize: 10.5 * k, color: tab === 'matched' ? UI.pillActiveText : UI.muted }}>Matched</Text>
                  </Pressable>
                  <Pressable
                    testID="csv-tab-review"
                    onPress={() => setTab('needs_review')}
                    style={[s.tabPill, { borderRadius: 9 * k, paddingVertical: 7 * k }, tab === 'needs_review' && s.tabActive]}
                  >
                    <Text style={{ fontFamily: FONT_BOLD, fontSize: 13 * k, color: tab === 'needs_review' ? UI.pillActiveText : '#FFFFFF' }}>{stats.needsReview.length}</Text>
                    <Text style={{ fontFamily: FONT_MED, fontSize: 10.5 * k, color: tab === 'needs_review' ? UI.pillActiveText : UI.muted }}>Review</Text>
                  </Pressable>
                  <Pressable
                    testID="csv-tab-not-found"
                    onPress={() => setTab('not_found')}
                    style={[s.tabPill, { borderRadius: 9 * k, paddingVertical: 7 * k }, tab === 'not_found' && s.tabActive]}
                  >
                    <Text style={{ fontFamily: FONT_BOLD, fontSize: 13 * k, color: tab === 'not_found' ? UI.pillActiveText : '#FFFFFF' }}>{stats.notFound.length}</Text>
                    <Text style={{ fontFamily: FONT_MED, fontSize: 10.5 * k, color: tab === 'not_found' ? UI.pillActiveText : UI.muted }}>Not found</Text>
                  </Pressable>
                </View>
              </View>

              <FlatList
                testID="csv-results-list"
                style={{ flex: 1, marginTop: 10 * k }}
                contentContainerStyle={{ paddingHorizontal: 20 * k, paddingBottom: 16 * k, gap: 8 * k }}
                data={activeData}
                keyExtractor={(item) => String(item.index)}
                initialNumToRender={16}
                maxToRenderPerBatch={20}
                windowSize={7}
                removeClippedSubviews={Platform.OS !== 'web'}
                showsVerticalScrollIndicator={false}
                ListEmptyComponent={
                  <Text style={{ fontFamily: FONT_MED, fontSize: 13 * k, color: '#8E8E93', textAlign: 'center', marginTop: 24 * k }}>
                    {status === 'running' ? 'Matching songs…' : 'No songs in this section yet.'}
                  </Text>
                }
                renderItem={({ item }) => {
                  const rowNum = `#${item.index + 1}`;
                  if (tab === 'matched') {
                    const included = !excludedMatched[item.index];
                    return (
                      <Pressable
                        onPress={() => toggleMatched(item.index)}
                        style={[s.rowCard, { borderRadius: 12 * k, paddingHorizontal: 14 * k, paddingVertical: 10 * k }]}
                      >
                        <View style={{ flex: 1 }}>
                          <Text numberOfLines={1} style={{ fontFamily: FONT_SEMI, fontSize: 13.5 * k, color: '#FFFFFF' }}>
                            {`${rowNum} · ${item.result.song?.title ?? item.result.spotify.title}`}
                          </Text>
                          <Text numberOfLines={1} style={{ fontFamily: FONT, fontSize: 12 * k, color: '#8E8E93', marginTop: 2 }}>
                            {item.result.song?.artist ?? item.result.spotify.artist}
                          </Text>
                        </View>
                        <Text style={{ fontFamily: FONT_SEMI, fontSize: 12 * k, color: included ? '#FFFFFF' : '#636366' }}>
                          {included ? '✓ Added' : 'Skipped'}
                        </Text>
                      </Pressable>
                    );
                  }

                  if (tab === 'needs_review') {
                    const picked = pickedReview[item.index];
                    return (
                      <View style={[s.reviewCard, { borderRadius: 12 * k, padding: 12 * k, gap: 8 * k }]}>
                        <View>
                          <Text numberOfLines={1} style={{ fontFamily: FONT_SEMI, fontSize: 13.5 * k, color: '#FFFFFF' }}>
                            {`${rowNum} · ${item.result.spotify.title}`}
                          </Text>
                          <Text numberOfLines={1} style={{ fontFamily: FONT, fontSize: 12 * k, color: '#8E8E93', marginTop: 1 }}>
                            {`CSV: ${item.result.spotify.artist || 'Unknown artist'}`}
                          </Text>
                        </View>
                        <View style={{ gap: 6 * k }}>
                          {item.result.candidates.map((cand) => {
                            const selected = picked?.id === cand.id;
                            return (
                              <Pressable
                                key={cand.id}
                                onPress={() => toggleReviewCandidate(item.index, cand)}
                                style={[
                                  s.candBtn,
                                  { borderRadius: 9 * k, paddingHorizontal: 10 * k, paddingVertical: 8 * k },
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
                                <View style={{ backgroundColor: selected ? UI.pillActiveBg : UI.pillBg, paddingHorizontal: 10 * k, height: 24 * k, borderRadius: 999, justifyContent: 'center' }}>
                                  <Text style={{ fontFamily: FONT_SEMI, fontSize: 11.5 * k, color: selected ? UI.pillActiveText : '#FFFFFF' }}>
                                    {selected ? '✓ Used' : 'Use'}
                                  </Text>
                                </View>
                              </Pressable>
                            );
                          })}
                        </View>
                      </View>
                    );
                  }

                  return (
                    <View style={[s.rowCard, { borderRadius: 12 * k, paddingHorizontal: 14 * k, paddingVertical: 10 * k }]}>
                      <View style={{ flex: 1 }}>
                        <Text numberOfLines={1} style={{ fontFamily: FONT_MED, fontSize: 13 * k, color: 'rgba(255,255,255,0.78)' }}>
                          {`${rowNum} · ${item.result.spotify.title || '(Empty title)'}`}
                        </Text>
                        <Text numberOfLines={1} style={{ fontFamily: FONT, fontSize: 12 * k, color: '#8E8E93', marginTop: 2 }}>
                          {item.issue ? item.issue : item.result.spotify.artist || 'Unknown artist'}
                        </Text>
                      </View>
                    </View>
                  );
                }}
              />

              <View style={[s.footer, { paddingHorizontal: 20 * k, paddingVertical: 14 * k }]}>
                <Pressable
                  testID="csv-save-playlist"
                  disabled={!songsToSave.length}
                  onPress={handleSave}
                  style={({ pressed }) => [
                    s.saveBtn,
                    { height: 46 * k, borderRadius: 999 },
                    !songsToSave.length && { opacity: 0.45 },
                    pressed && { opacity: 0.85 },
                  ]}
                >
                  <Text style={{ fontFamily: FONT_SEMI, fontSize: 15 * k, color: UI.primaryText }}>
                    {`Save Playlist (${songsToSave.length} ${songsToSave.length === 1 ? 'song' : 'songs'})`}
                  </Text>
                </Pressable>
              </View>
            </>
          )}
        </View>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: UI.backdrop, justifyContent: 'flex-end' },
  sheet: { backgroundColor: UI.sheetBg, borderTopWidth: 1, borderColor: UI.border },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: UI.hairline },
  closeBtn: { width: 34, height: 34, borderRadius: 17, backgroundColor: UI.pillBg, alignItems: 'center', justifyContent: 'center' },
  primaryBtn: { backgroundColor: UI.primaryBg, alignItems: 'center', justifyContent: 'center' },
  secondaryBtn: { backgroundColor: UI.cardBg, borderWidth: 1, borderColor: UI.hairline, alignItems: 'center', justifyContent: 'center' },
  input: { backgroundColor: UI.cardBg, borderWidth: 1, borderColor: UI.hairline, color: UI.text, fontFamily: FONT_MED },
  errBox: { backgroundColor: 'rgba(255,69,58,0.14)', borderWidth: 1, borderColor: 'rgba(255,69,58,0.35)' },
  progressCard: { backgroundColor: UI.cardBg, borderWidth: 1, borderColor: UI.cardBorder },
  smallActionBtn: { alignItems: 'center', justifyContent: 'center' },
  progressTrack: { height: 4, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.12)', overflow: 'hidden' },
  progressFill: { height: 4, backgroundColor: '#FFFFFF' },
  segmentedBar: { flexDirection: 'row', backgroundColor: UI.cardBg, borderWidth: 1, borderColor: UI.cardBorder },
  tabPill: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  tabActive: { backgroundColor: UI.pillActiveBg },
  rowCard: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: UI.cardBg, borderWidth: 1, borderColor: UI.cardBorder },
  reviewCard: { backgroundColor: UI.cardBg, borderWidth: 1, borderColor: UI.cardBorder },
  candBtn: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: UI.cardBg, borderWidth: 1, borderColor: UI.cardBorder },
  candBtnActive: { backgroundColor: 'rgba(255,255,255,0.12)', borderColor: 'rgba(255,255,255,0.35)' },
  footer: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: UI.hairline, backgroundColor: UI.footerBg },
  saveBtn: { backgroundColor: UI.primaryBg, alignItems: 'center', justifyContent: 'center' },
});
