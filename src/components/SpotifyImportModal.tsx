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
import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Path } from 'react-native-svg';
import { buildLibraryTrackKeySet } from '../api/libraryDedupe';
import type { IndexedMatchResult } from '../api/resumableMatcher';
import { isPlainWebEnvironment } from '../api/spotify';
import { useLibrary } from '../store/library';
import { usePlayer } from '../store/player';
import { useSpotifyImport } from '../store/spotifyImport';
import { FONT, FONT_BOLD, FONT_MED, FONT_SEMI } from '../theme/fonts';
import { useScale } from '../theme/layout';

type FilterTab = 'matched' | 'needs_review' | 'not_found' | 'already_in_library';

const LANGUAGE_OPTIONS = [
  'Punjabi',
  'Hindi',
  'English',
  'Tamil',
  'Telugu',
  'Kannada',
  'Malayalam',
  'Multilingual',
  'No Preference',
] as const;

interface Props {
  visible?: boolean;
  onClose?: () => void;
  onSaved?: (name: string, count: number) => void;
}

export function SpotifyImportModal({ visible, onClose, onSaved }: Props) {
  const k = useScale();
  const createPlaylist = useLibrary((s) => s.createPlaylist);
  const playSong = usePlayer((s) => s.playSong);
  const currentPlayingId = usePlayer((s) => s.current?.id);
  const plainWeb = isPlainWebEnvironment(Platform.OS);

  const storeModalOpen = useSpotifyImport((s) => s.modalOpen);
  const closeModal = useSpotifyImport((s) => s.closeModal);
  const url = useSpotifyImport((s) => s.draftUrl);
  const setUrl = useSpotifyImport((s) => s.setDraftUrl);
  const loadingLink = useSpotifyImport((s) => s.fetchingLink);
  const linkError = useSpotifyImport((s) => s.linkError);
  const startFromLink = useSpotifyImport((s) => s.startFromLink);
  const sourceUrl = useSpotifyImport((s) => s.sourceUrl);
  const playlistName = useSpotifyImport((s) => s.playlistName);
  const total = useSpotifyImport((s) => s.total);
  const maybeTruncated = useSpotifyImport((s) => s.maybeTruncated);
  const tracks = useSpotifyImport((s) => s.tracks);
  const results = useSpotifyImport((s) => s.results);
  const nextIndex = useSpotifyImport((s) => s.nextIndex);
  const buckets = useSpotifyImport((s) => s.buckets);
  const status = useSpotifyImport((s) => s.status);
  const runtimeError = useSpotifyImport((s) => s.error);
  const excludedMatched = useSpotifyImport((s) => s.excludedMatched);
  const pickedReview = useSpotifyImport((s) => s.pickedReview);
  const savedSummary = useSpotifyImport((s) => s.savedSummary);

  const restartMatching = useSpotifyImport((s) => s.restartMatching);
  const runMatching = useSpotifyImport((s) => s.runMatching);
  const pause = useSpotifyImport((s) => s.pause);
  const retryTrack = useSpotifyImport((s) => s.retryTrack);
  const setPlaylistName = useSpotifyImport((s) => s.setPlaylistName);
  const toggleMatched = useSpotifyImport((s) => s.toggleMatched);
  const replaceMatchedSong = useSpotifyImport((s) => s.replaceMatchedSong);
  const toggleReviewCandidate = useSpotifyImport((s) => s.toggleReviewCandidate);
  const selectAllReviewTop = useSpotifyImport((s) => s.selectAllReviewTop);
  const clearReviewPicks = useSpotifyImport((s) => s.clearReviewPicks);
  const applyLibraryDedupeOnSave = useSpotifyImport((s) => s.applyLibraryDedupeOnSave);
  const markSaved = useSpotifyImport((s) => s.markSaved);
  const clearSession = useSpotifyImport((s) => s.clearSession);
  const getSongsToSave = useSpotifyImport((s) => s.getSongsToSave);

  const [tab, setTab] = useState<FilterTab>('matched');
  const [retryingIdx, setRetryingIdx] = useState<number | null>(null);
  const [languagePref, setLanguagePref] = useState<(typeof LANGUAGE_OPTIONS)[number]>('No Preference');
  const [showDetails, setShowDetails] = useState(false);

  const isVisible = visible ?? storeModalOpen;
  const dismissModal = onClose ?? closeModal;

  const hasSession = tracks.length > 0 && status !== 'idle';
  const totalCount = total || tracks.length;
  const doneCount = Math.min(nextIndex, totalCount);
  const pct = totalCount > 0 ? Math.round((doneCount / totalCount) * 100) : 0;
  const isInterrupted = hasSession && status === 'paused' && doneCount < totalCount;

  const songsToSave = useMemo(
    () => getSongsToSave(),
    [results, excludedMatched, pickedReview, getSongsToSave],
  );

  const autoMatchedCount = useMemo(
    () => buckets.matched.filter((m) => m.result.matchReason === 'duration_override').length,
    [buckets.matched],
  );
  const unpickedReviewCount = useMemo(
    () => buckets.needsReview.filter((item) => !pickedReview[item.index] && item.result.candidates.length > 0).length,
    [buckets.needsReview, pickedReview],
  );

  const activeData: IndexedMatchResult[] =
    tab === 'matched'
      ? buckets.matched
      : tab === 'needs_review'
        ? buckets.needsReview
        : tab === 'not_found'
          ? buckets.notFound
          : buckets.alreadyInLibrary;

  const [localLinkError, setLocalLinkError] = useState<string | null>(null);
  const displayLinkError = localLinkError ?? linkError;

  const handleClose = () => {
    setLocalLinkError(null);
    if (savedSummary) {
      clearSession();
    }
    // Otherwise keep active link fetch & matching running in background across tabs.
    dismissModal();
  };

  const handleImport = async () => {
    setLocalLinkError(null);
    if (plainWeb) {
      setLocalLinkError('Spotify playlist or album import works only in the phone or desktop app.');
      return;
    }
    setTab('matched');
    setShowDetails(false);
    await startFromLink(url, Platform.OS);
  };

  const handleSave = () => {
    if (savedSummary) {
      clearSession();
      dismissModal();
      return;
    }

    const lib = useLibrary.getState();
    const existingSongs = [...lib.likes, ...lib.playlists.flatMap((p) => p.songs)];
    const librarySet = buildLibraryTrackKeySet(existingSongs);
    const { toSave, skippedCount } = applyLibraryDedupeOnSave(librarySet);
    const finalName = playlistName.trim() || 'Spotify Import';

    if (toSave.length > 0) {
      createPlaylist(finalName, toSave);
      onSaved?.(finalName, toSave.length);
    }

    if (skippedCount > 0) {
      markSaved({ name: finalName, savedCount: toSave.length, skippedLibraryCount: skippedCount });
      setTab('already_in_library');
      return;
    }

    if (!toSave.length) return;
    clearSession();
    dismissModal();
  };

  const showCompactDialog = !hasSession || (status === 'running' && !showDetails);
  const runningInBackgroundCapable = loadingLink || (hasSession && status === 'running');
  const dialogSubtitle = loadingLink
    ? 'Reading the Spotify playlist...'
    : hasSession && status === 'running'
      ? `Matching songs ${doneCount} of ${totalCount}`
      : 'Paste a public playlist link. Songs are matched on YouTube Music and saved on this device.';
  const importActionDisabled = runningInBackgroundCapable || !url.trim();

  return (
    <Modal visible={isVisible} animationType="fade" transparent onRequestClose={handleClose}>
      <View style={[s.backdrop, showCompactDialog ? s.backdropCentered : s.backdropSheet]}>
        {showCompactDialog ? (
          <View style={[s.dialogCard, { maxWidth: 348 * k, borderRadius: 28 * k }]}>
            <BlurView intensity={55} tint="dark" style={StyleSheet.absoluteFill} />
            <LinearGradient
              pointerEvents="none"
              colors={['rgba(255,255,255,0.08)', 'rgba(255,255,255,0.01)', 'rgba(255,255,255,0.09)', 'rgba(255,255,255,0.02)']}
              locations={[0, 0.35, 0.72, 1]}
              style={StyleSheet.absoluteFill}
            />
            <View style={{ paddingHorizontal: 22 * k, paddingTop: 24 * k, paddingBottom: 18 * k, gap: 14 * k }}>
              <View style={{ gap: 8 * k, alignItems: 'center' }}>
                <Text style={{ fontFamily: FONT_BOLD, fontSize: 18.5 * k, color: '#FFFFFF', textAlign: 'center' }}>
                  Import Spotify playlist
                </Text>
                <Text
                  testID={hasSession && status === 'running' ? 'spotify-progress-text' : undefined}
                  style={{ fontFamily: FONT_MED, fontSize: 13 * k, color: '#B4B4BA', textAlign: 'center', lineHeight: 18 * k }}
                >
                  {dialogSubtitle}
                </Text>
              </View>

              {plainWeb && (
                <View style={[s.warnBox, { borderRadius: 12 * k, padding: 10 * k }]} testID="spotify-web-notice">
                  <Text style={{ fontFamily: FONT_SEMI, fontSize: 12 * k, color: '#FFD60A', textAlign: 'center' }}>
                    Spotify playlist or album import works only in the phone or desktop app.
                  </Text>
                </View>
              )}

              <TextInput
                testID="spotify-url-input"
                value={hasSession && status === 'running' ? (sourceUrl || playlistName) : url}
                onChangeText={setUrl}
                placeholder="https://open.spotify.com/playlist/..."
                placeholderTextColor="#6E6E73"
                autoCapitalize="none"
                autoCorrect={false}
                editable={!loadingLink && !(hasSession && status === 'running')}
                style={[
                  s.dialogInput,
                  { width: '100%', minWidth: 0, height: 46 * k, borderRadius: 14 * k, paddingHorizontal: 14 * k, fontSize: 14 * k },
                ]}
              />

              <View style={{ gap: 10 * k }}>
                <Text style={{ fontFamily: FONT_MED, fontSize: 13 * k, color: '#8E8E93' }}>
                  Language preference
                </Text>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 * k }}>
                  {LANGUAGE_OPTIONS.map((lang) => {
                    const selected = languagePref === lang;
                    const locked = loadingLink || (hasSession && status === 'running');
                    return (
                      <Pressable
                        key={lang}
                        disabled={locked}
                        onPress={() => setLanguagePref(lang)}
                        style={({ pressed }) => [
                          s.langChip,
                          { paddingHorizontal: 13 * k, paddingVertical: 8 * k, borderRadius: 999 },
                          selected ? s.langChipActive : s.langChipIdle,
                          pressed && !locked && { opacity: 0.8 },
                        ]}
                      >
                        <Text
                          style={{
                            fontFamily: selected ? FONT_SEMI : FONT_MED,
                            fontSize: 12.5 * k,
                            color: selected ? '#111111' : '#AEAEB2',
                          }}
                        >
                          {lang}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>

              {hasSession && status === 'running' && (
                <View style={{ gap: 8 * k }}>
                  <View style={s.progressTrack}>
                    <View style={[s.progressFill, { width: `${pct}%` }]} />
                  </View>
                  <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                    <Text style={{ fontFamily: FONT_MED, fontSize: 12 * k, color: '#8E8E93' }}>
                      {`${buckets.matched.length} matched · ${buckets.needsReview.length} review`}
                    </Text>
                    <Pressable hitSlop={8} onPress={() => setShowDetails(true)}>
                      <Text style={{ fontFamily: FONT_SEMI, fontSize: 12 * k, color: '#0A84FF' }}>
                        View list ›
                      </Text>
                    </Pressable>
                  </View>
                </View>
              )}

              {displayLinkError && (
                <View style={[s.errBox, { borderRadius: 12 * k, padding: 12 * k }]} testID="spotify-import-error">
                  <Text style={{ fontFamily: FONT_MED, fontSize: 12.5 * k, color: '#FF6961', textAlign: 'center' }}>{displayLinkError}</Text>
                </View>
              )}
            </View>

            <Pressable
              testID="spotify-import-submit"
              onPress={handleImport}
              disabled={importActionDisabled}
              style={({ pressed }) => [
                s.dialogActionRow,
                { height: 50 * k },
                pressed && !importActionDisabled && { backgroundColor: 'rgba(255,255,255,0.06)' },
              ]}
            >
              <Text
                style={{
                  fontFamily: FONT_SEMI,
                  fontSize: 16 * k,
                  color: importActionDisabled ? '#636366' : '#FFFFFF',
                }}
              >
                Import
              </Text>
            </Pressable>

            <Pressable
              testID="spotify-import-close"
              onPress={handleClose}
              style={({ pressed }) => [
                s.dialogActionRow,
                { height: 50 * k },
                pressed && { backgroundColor: 'rgba(255,255,255,0.06)' },
              ]}
            >
              <Text
                style={{
                  fontFamily: FONT_MED,
                  fontSize: 16 * k,
                  color: runningInBackgroundCapable ? '#0A84FF' : '#FFFFFF',
                }}
              >
                {runningInBackgroundCapable ? 'Run in background' : 'Cancel'}
              </Text>
            </Pressable>
          </View>
        ) : (
          <View
            style={[
              s.sheet,
              { width: '100%', maxWidth: 520, alignSelf: 'center', height: '90%', borderTopLeftRadius: 28 * k, borderTopRightRadius: 28 * k },
            ]}
          >
            <View style={[s.header, { paddingHorizontal: 20 * k, paddingTop: 18 * k, paddingBottom: 14 * k, gap: 10 * k }]}>
              <Text numberOfLines={1} style={{ flex: 1, minWidth: 0, fontFamily: FONT_BOLD, fontSize: 18.5 * k, color: '#FFFFFF' }}>
                Import Spotify playlist
              </Text>
              {status === 'running' && (
                <Pressable
                  hitSlop={8}
                  onPress={() => {
                    setShowDetails(false);
                    dismissModal();
                  }}
                  style={[s.smallActionBtn, { backgroundColor: 'rgba(10,132,255,0.16)', paddingHorizontal: 10 * k, height: 28 * k, borderRadius: 999 }]}
                >
                  <Text style={{ fontFamily: FONT_SEMI, fontSize: 11.5 * k, color: '#0A84FF' }}>Background</Text>
                </Pressable>
              )}
              <Pressable hitSlop={10} onPress={handleClose} style={s.closeBtn} testID="spotify-import-close">
                <Svg width={18 * k} height={18 * k} viewBox="0 0 24 24">
                  <Path d="M6 6l12 12M18 6L6 18" stroke="#FFFFFF" strokeWidth={2.2} strokeLinecap="round" />
                </Svg>
              </Pressable>
            </View>
            <>
              <View style={{ paddingHorizontal: 20 * k, paddingTop: 12 * k, gap: 10 * k }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 * k }}>
                  <TextInput
                    testID="spotify-playlist-name"
                    value={playlistName}
                    onChangeText={setPlaylistName}
                    placeholder="Playlist name"
                    placeholderTextColor="#636366"
                    editable={!savedSummary}
                    style={[s.input, { flex: 1, minWidth: 0, height: 40 * k, borderRadius: 10 * k, paddingHorizontal: 12 * k, fontSize: 14 * k }]}
                  />
                  <Pressable
                    testID="spotify-restart-btn"
                    onPress={() => {
                      setTab('matched');
                      void restartMatching();
                    }}
                    style={({ pressed }) => [
                      s.secondaryBtn,
                      { height: 40 * k, paddingHorizontal: 12 * k, borderRadius: 10 * k },
                      pressed && { opacity: 0.8 },
                    ]}
                  >
                    <Text style={{ fontFamily: FONT_MED, fontSize: 12.5 * k, color: '#FFFFFF' }}>Restart</Text>
                  </Pressable>
                  <Pressable
                    testID="spotify-discard-btn"
                    onPress={clearSession}
                    style={({ pressed }) => [
                      s.secondaryBtn,
                      { height: 40 * k, paddingHorizontal: 12 * k, borderRadius: 10 * k },
                      pressed && { opacity: 0.8 },
                    ]}
                  >
                    <Text style={{ fontFamily: FONT_MED, fontSize: 12.5 * k, color: '#FF6961' }}>Discard</Text>
                  </Pressable>
                </View>

                <View style={[s.progressCard, { borderRadius: 12 * k, padding: 12 * k, gap: 8 * k }]}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 * k }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 * k, flex: 1, minWidth: 0 }}>
                      {status === 'running' && <ActivityIndicator color="#0A84FF" size="small" />}
                      <Text numberOfLines={1} style={{ fontFamily: FONT_SEMI, fontSize: 13 * k, color: '#FFFFFF', flex: 1, minWidth: 0 }} testID="spotify-progress-text">
                        {`${doneCount.toLocaleString()} / ${totalCount.toLocaleString()} (${pct}%)`}
                      </Text>
                    </View>
                    {buckets.matched.length > 0 && (
                      <Pressable
                        testID="spotify-play-matched-btn"
                        onPress={() => {
                          const queue = buckets.matched.map((m) => m.result.song).filter((x): x is NonNullable<typeof x> => Boolean(x));
                          if (queue.length) playSong(queue[0], queue, playlistName.trim() || 'Spotify Import');
                        }}
                        style={[s.smallActionBtn, { backgroundColor: 'rgba(48,209,88,0.18)', borderWidth: 1, borderColor: 'rgba(48,209,88,0.45)', paddingHorizontal: 10 * k, height: 28 * k, borderRadius: 999 }]}
                      >
                        <Text style={{ fontFamily: FONT_SEMI, fontSize: 11.5 * k, color: '#30D158' }}>▶ Play</Text>
                      </Pressable>
                    )}
                    {status === 'running' ? (
                      <Pressable
                        testID="spotify-pause-btn"
                        onPress={pause}
                        style={[s.smallActionBtn, { backgroundColor: '#2C2C2E', paddingHorizontal: 12 * k, height: 28 * k, borderRadius: 999 }]}
                      >
                        <Text style={{ fontFamily: FONT_SEMI, fontSize: 12 * k, color: '#FFD60A' }}>Pause</Text>
                      </Pressable>
                    ) : isInterrupted ? (
                      <Pressable
                        testID="spotify-resume-btn"
                        onPress={() => void runMatching()}
                        style={[s.smallActionBtn, { backgroundColor: '#0A84FF', paddingHorizontal: 12 * k, height: 28 * k, borderRadius: 999 }]}
                      >
                        <Text style={{ fontFamily: FONT_SEMI, fontSize: 12 * k, color: '#FFFFFF' }}>Resume</Text>
                      </Pressable>
                    ) : null}
                  </View>
                  <View style={s.progressTrack}>
                    <View style={[s.progressFill, { width: `${pct}%` }]} />
                  </View>
                  <Text numberOfLines={1} style={{ fontFamily: FONT_MED, fontSize: 11.5 * k, color: '#8E8E93' }}>
                    {isInterrupted
                      ? `Paused at #${doneCount + 1} · Matched: ${buckets.matched.length}${autoMatchedCount ? ` (${autoMatchedCount} Auto)` : ''} · Review: ${buckets.needsReview.length} · Not found: ${buckets.notFound.length}`
                      : `Matched: ${buckets.matched.length}${autoMatchedCount ? ` (${autoMatchedCount} Auto-matched)` : ''} · Review: ${buckets.needsReview.length} · Not found: ${buckets.notFound.length}`}
                  </Text>
                </View>

                {maybeTruncated && (
                  <View style={[s.warnBox, { borderRadius: 10 * k, padding: 10 * k }]} testID="spotify-truncated-warning">
                    <Text style={{ fontFamily: FONT_MED, fontSize: 12 * k, color: '#FFD60A', lineHeight: 17 * k }}>
                      {`Loaded ${totalCount.toLocaleString()} songs. Spotify paging stopped early on this link.`}
                    </Text>
                  </View>
                )}

                {runtimeError && (
                  <View style={[s.errBox, { borderRadius: 10 * k, padding: 10 * k }]} testID="spotify-runtime-error">
                    <Text style={{ fontFamily: FONT_MED, fontSize: 12.5 * k, color: '#FF6961' }}>{runtimeError}</Text>
                  </View>
                )}

                {savedSummary && (
                  <View style={[s.infoBox, { borderRadius: 10 * k, padding: 10 * k }]} testID="spotify-saved-summary">
                    <Text style={{ fontFamily: FONT_MED, fontSize: 12.5 * k, color: '#30D158' }}>
                      {savedSummary.savedCount > 0
                        ? `Saved ${savedSummary.savedCount} new songs to "${savedSummary.name}". Skipped ${savedSummary.skippedLibraryCount} already in library.`
                        : `All ${savedSummary.skippedLibraryCount} selected songs are already in your library (0 duplicates added).`}
                    </Text>
                  </View>
                )}

                <View style={{ flexDirection: 'row', gap: 6 * k }}>
                  <Pressable
                    testID="spotify-tab-matched"
                    onPress={() => setTab('matched')}
                    style={[s.tabPill, { borderRadius: 10 * k, paddingVertical: 8 * k, paddingHorizontal: 2 * k }, tab === 'matched' && s.tabActive]}
                  >
                    <Text style={{ fontFamily: FONT_BOLD, fontSize: 14 * k, color: '#30D158' }}>{buckets.matched.length}</Text>
                    <Text numberOfLines={1} style={{ fontFamily: FONT_MED, fontSize: 10 * k, color: tab === 'matched' ? '#FFFFFF' : '#8E8E93' }}>Matched</Text>
                  </Pressable>
                  <Pressable
                    testID="spotify-tab-review"
                    onPress={() => setTab('needs_review')}
                    style={[s.tabPill, { borderRadius: 10 * k, paddingVertical: 8 * k, paddingHorizontal: 2 * k }, tab === 'needs_review' && s.tabActive]}
                  >
                    <Text style={{ fontFamily: FONT_BOLD, fontSize: 14 * k, color: '#FFD60A' }}>{buckets.needsReview.length}</Text>
                    <Text numberOfLines={1} style={{ fontFamily: FONT_MED, fontSize: 10 * k, color: tab === 'needs_review' ? '#FFFFFF' : '#8E8E93' }}>Review</Text>
                  </Pressable>
                  <Pressable
                    testID="spotify-tab-not-found"
                    onPress={() => setTab('not_found')}
                    style={[s.tabPill, { borderRadius: 10 * k, paddingVertical: 8 * k, paddingHorizontal: 2 * k }, tab === 'not_found' && s.tabActive]}
                  >
                    <Text style={{ fontFamily: FONT_BOLD, fontSize: 14 * k, color: '#FF6961' }}>{buckets.notFound.length}</Text>
                    <Text numberOfLines={1} style={{ fontFamily: FONT_MED, fontSize: 10 * k, color: tab === 'not_found' ? '#FFFFFF' : '#8E8E93' }}>Not found</Text>
                  </Pressable>
                  <Pressable
                    testID="spotify-tab-in-library"
                    onPress={() => setTab('already_in_library')}
                    style={[s.tabPill, { borderRadius: 10 * k, paddingVertical: 8 * k, paddingHorizontal: 2 * k }, tab === 'already_in_library' && s.tabActive]}
                  >
                    <Text style={{ fontFamily: FONT_BOLD, fontSize: 14 * k, color: '#5AC8FA' }}>{buckets.alreadyInLibrary.length}</Text>
                    <Text numberOfLines={1} style={{ fontFamily: FONT_MED, fontSize: 10 * k, color: tab === 'already_in_library' ? '#FFFFFF' : '#8E8E93' }}>In library</Text>
                  </Pressable>
                </View>
              </View>

              <FlatList
                testID="spotify-results-list"
                style={{ flex: 1, marginTop: 10 * k }}
                contentContainerStyle={{ paddingHorizontal: 20 * k, paddingBottom: 16 * k, gap: 8 * k }}
                data={activeData}
                keyExtractor={(item) => String(item.index)}
                initialNumToRender={16}
                maxToRenderPerBatch={20}
                windowSize={7}
                removeClippedSubviews={Platform.OS !== 'web'}
                showsVerticalScrollIndicator={false}
                ListHeaderComponent={
                  tab === 'needs_review' && buckets.needsReview.length > 0 && !savedSummary ? (
                    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 * k, gap: 8 * k }}>
                      <Text style={{ fontFamily: FONT_MED, fontSize: 12 * k, color: '#8E8E93', flex: 1 }}>
                        {`${Object.keys(pickedReview).length} / ${buckets.needsReview.length} selected`}
                      </Text>
                      <Pressable
                        testID="spotify-review-autopick"
                        onPress={selectAllReviewTop}
                        style={({ pressed }) => [
                          s.smallActionBtn,
                          { backgroundColor: 'rgba(10,132,255,0.18)', borderWidth: 1, borderColor: 'rgba(10,132,255,0.45)', paddingHorizontal: 10 * k, height: 28 * k, borderRadius: 999 },
                          pressed && { opacity: 0.75 },
                        ]}
                      >
                        <Text style={{ fontFamily: FONT_SEMI, fontSize: 11.5 * k, color: '#0A84FF' }}>Auto-pick top</Text>
                      </Pressable>
                      {Object.keys(pickedReview).length > 0 && (
                        <Pressable
                          testID="spotify-review-clear"
                          onPress={clearReviewPicks}
                          style={({ pressed }) => [
                            s.smallActionBtn,
                            { backgroundColor: '#2C2C2E', paddingHorizontal: 10 * k, height: 28 * k, borderRadius: 999 },
                            pressed && { opacity: 0.75 },
                          ]}
                        >
                          <Text style={{ fontFamily: FONT_MED, fontSize: 11.5 * k, color: '#FF6961' }}>Clear</Text>
                        </Pressable>
                      )}
                    </View>
                  ) : undefined
                }
                ListEmptyComponent={
                  <Text style={{ fontFamily: FONT_MED, fontSize: 13 * k, color: '#8E8E93', textAlign: 'center', marginTop: 24 * k }}>
                    {tab === 'already_in_library'
                      ? 'Duplicates already in your library appear here when you tap Save Playlist.'
                      : status === 'running'
                        ? 'Matching songs…'
                        : 'No songs in this section.'}
                  </Text>
                }
                renderItem={({ item }) => {
                  const rowNum = `#${item.index + 1}`;
                  if (tab === 'matched') {
                    const included = !excludedMatched[item.index];
                    const isAutoOverride = item.result.matchReason === 'duration_override';
                    const matchedSong = item.result.song;
                    const isPlayingRow = Boolean(matchedSong && currentPlayingId === matchedSong.id);
                    return (
                      <View style={[s.reviewCard, { borderRadius: 12 * k, paddingHorizontal: 14 * k, paddingVertical: 10 * k, gap: 6 * k }]}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 * k }}>
                          {matchedSong && (
                            <Pressable
                              accessibilityLabel={`Play ${matchedSong.title}`}
                              onPress={() => {
                                const queue = buckets.matched.map((m) => m.result.song).filter((x): x is NonNullable<typeof x> => Boolean(x));
                                playSong(matchedSong, queue.length ? queue : [matchedSong], playlistName.trim() || 'Spotify Import');
                              }}
                              style={[s.playMiniBtn, { width: 28 * k, height: 28 * k, borderRadius: 14 * k }, isPlayingRow && s.playMiniBtnActive]}
                            >
                              <Text style={{ fontFamily: FONT_SEMI, fontSize: 11 * k, color: isPlayingRow ? '#30D158' : '#FFFFFF' }}>
                                {isPlayingRow ? '♪' : '▶'}
                              </Text>
                            </Pressable>
                          )}
                          <Pressable
                            onPress={() => !savedSummary && toggleMatched(item.index)}
                            style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10 * k }}
                          >
                            <View style={{ flex: 1 }}>
                              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 * k }}>
                                <Text numberOfLines={1} style={{ fontFamily: FONT_SEMI, fontSize: 13.5 * k, color: '#FFFFFF', flexShrink: 1 }}>
                                  {`${rowNum} · ${matchedSong?.title ?? item.result.spotify.title}`}
                                </Text>
                                {isAutoOverride && (
                                  <View style={{ backgroundColor: 'rgba(255,214,10,0.16)', borderWidth: 1, borderColor: 'rgba(255,214,10,0.45)', borderRadius: 999, paddingHorizontal: 7 * k, paddingVertical: 1.5 * k }}>
                                    <Text style={{ fontFamily: FONT_SEMI, fontSize: 10 * k, color: '#FFD60A' }}>Auto-matched</Text>
                                  </View>
                                )}
                              </View>
                              <Text numberOfLines={1} style={{ fontFamily: FONT, fontSize: 12 * k, color: '#8E8E93', marginTop: 2 }}>
                                {isAutoOverride
                                  ? `${matchedSong?.artist ?? ''} · Spotify: ${item.result.spotify.artist}`
                                  : matchedSong?.artist ?? item.result.spotify.artist}
                              </Text>
                            </View>
                            <Text style={{ fontFamily: FONT_SEMI, fontSize: 12 * k, color: included ? '#30D158' : '#636366' }}>
                              {included ? '✓ Added' : 'Skipped'}
                            </Text>
                          </Pressable>
                        </View>
                        {isAutoOverride && item.result.candidates.length > 1 && !savedSummary && (
                          <View style={{ gap: 4 * k, marginTop: 2 * k }}>
                            {item.result.candidates.map((cand) => {
                              const active = item.result.song?.id === cand.id && included;
                              return (
                                <Pressable
                                  key={cand.id}
                                  onPress={() => replaceMatchedSong(item.index, cand)}
                                  style={[
                                    s.candBtn,
                                    { borderRadius: 8 * k, paddingHorizontal: 9 * k, paddingVertical: 6 * k },
                                    active && s.candBtnActive,
                                  ]}
                                >
                                  <Text numberOfLines={1} style={{ flex: 1, fontFamily: FONT_MED, fontSize: 11.5 * k, color: '#FFFFFF' }}>
                                    {`${cand.title} — ${cand.artist}`}
                                  </Text>
                                  <Text style={{ fontFamily: FONT_SEMI, fontSize: 11 * k, color: active ? '#30D158' : '#0A84FF' }}>
                                    {active ? '✓ Active' : 'Use'}
                                  </Text>
                                </Pressable>
                              );
                            })}
                          </View>
                        )}
                      </View>
                    );
                  }

                  if (tab === 'needs_review') {
                    const picked = pickedReview[item.index];
                    const isRetrying = retryingIdx === item.index;
                    return (
                      <View style={[s.reviewCard, { borderRadius: 12 * k, padding: 12 * k, gap: 8 * k }]}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 * k }}>
                          <View style={{ flex: 1 }}>
                            <Text numberOfLines={1} style={{ fontFamily: FONT_SEMI, fontSize: 13.5 * k, color: '#FFFFFF' }}>
                              {`${rowNum} · ${item.result.spotify.title}`}
                            </Text>
                            <Text numberOfLines={1} style={{ fontFamily: FONT, fontSize: 12 * k, color: '#8E8E93', marginTop: 1 }}>
                              {`Spotify: ${item.result.spotify.artist || 'Unknown artist'}`}
                            </Text>
                          </View>
                          {!savedSummary && (
                            <Pressable
                              disabled={isRetrying}
                              onPress={() => {
                                setRetryingIdx(item.index);
                                void retryTrack(item.index).finally(() => setRetryingIdx((cur) => (cur === item.index ? null : cur)));
                              }}
                              style={[s.smallActionBtn, { backgroundColor: '#2C2C2E', paddingHorizontal: 10 * k, height: 26 * k, borderRadius: 999 }]}
                            >
                              <Text style={{ fontFamily: FONT_SEMI, fontSize: 11 * k, color: '#0A84FF' }}>
                                {isRetrying ? '…' : 'Retry'}
                              </Text>
                            </Pressable>
                          )}
                        </View>
                        <View style={{ gap: 6 * k }}>
                          {item.result.candidates.map((cand) => {
                            const selected = picked?.id === cand.id;
                            const isPlayingCand = currentPlayingId === cand.id;
                            return (
                              <View key={cand.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 * k }}>
                                <Pressable
                                  accessibilityLabel={`Preview ${cand.title}`}
                                  onPress={() => playSong(cand, [cand], item.result.spotify.title)}
                                  style={[s.playMiniBtn, { width: 30 * k, height: 30 * k, borderRadius: 15 * k }, isPlayingCand && s.playMiniBtnActive]}
                                >
                                  <Text style={{ fontFamily: FONT_SEMI, fontSize: 11 * k, color: isPlayingCand ? '#30D158' : '#FFFFFF' }}>
                                    {isPlayingCand ? '♪' : '▶'}
                                  </Text>
                                </Pressable>
                                <Pressable
                                  onPress={() => !savedSummary && toggleReviewCandidate(item.index, cand)}
                                  style={[
                                    s.candBtn,
                                    { flex: 1, borderRadius: 9 * k, paddingHorizontal: 10 * k, paddingVertical: 8 * k },
                                    selected && s.candBtnActive,
                                  ]}
                                >
                                  <View style={{ flex: 1 }}>
                                    <Text numberOfLines={1} style={{ fontFamily: FONT_MED, fontSize: 12.5 * k, color: '#FFFFFF' }}>
                                      {cand.title}
                                    </Text>
                                    <Text numberOfLines={1} style={{ fontFamily: FONT, fontSize: 11.5 * k, color: '#8E8E93' }}>
                                      {`${cand.artist}${cand.duration > 0 ? ` · ${Math.floor(cand.duration / 60)}:${String(cand.duration % 60).padStart(2, '0')}` : ''}`}
                                    </Text>
                                  </View>
                                  <Text style={{ fontFamily: FONT_SEMI, fontSize: 12 * k, color: selected ? '#30D158' : '#0A84FF' }}>
                                    {selected ? '✓ Selected' : 'Use'}
                                  </Text>
                                </Pressable>
                              </View>
                            );
                          })}
                        </View>
                      </View>
                    );
                  }

                  if (tab === 'already_in_library') {
                    return (
                      <View style={[s.rowCard, { borderRadius: 12 * k, paddingHorizontal: 14 * k, paddingVertical: 10 * k }]}>
                        <View style={{ flex: 1 }}>
                          <Text numberOfLines={1} style={{ fontFamily: FONT_SEMI, fontSize: 13.5 * k, color: '#FFFFFF' }}>
                            {`${rowNum} · ${item.result.song?.title ?? item.result.spotify.title}`}
                          </Text>
                          <Text numberOfLines={1} style={{ fontFamily: FONT, fontSize: 12 * k, color: '#8E8E93', marginTop: 2 }}>
                            {item.result.song?.artist ?? item.result.spotify.artist}
                          </Text>
                        </View>
                        <Text style={{ fontFamily: FONT_SEMI, fontSize: 11.5 * k, color: '#5AC8FA' }}>Already in library</Text>
                      </View>
                    );
                  }

                  const isRetrying = retryingIdx === item.index;
                  return (
                    <View style={[s.rowCard, { borderRadius: 12 * k, paddingHorizontal: 14 * k, paddingVertical: 10 * k }]}>
                      <View style={{ flex: 1 }}>
                        <Text numberOfLines={1} style={{ fontFamily: FONT_MED, fontSize: 13 * k, color: 'rgba(255,255,255,0.78)' }}>
                          {`${rowNum} · ${item.result.spotify.title}`}
                        </Text>
                        <Text numberOfLines={1} style={{ fontFamily: FONT, fontSize: 12 * k, color: '#8E8E93', marginTop: 2 }}>
                          {item.result.spotify.artist || 'Unknown artist'}
                        </Text>
                      </View>
                      {!savedSummary && (
                        <Pressable
                          disabled={isRetrying}
                          onPress={() => {
                            setRetryingIdx(item.index);
                            void retryTrack(item.index).finally(() => setRetryingIdx((cur) => (cur === item.index ? null : cur)));
                          }}
                          style={[s.smallActionBtn, { backgroundColor: '#2C2C2E', paddingHorizontal: 10 * k, height: 26 * k, borderRadius: 999 }]}
                        >
                          <Text style={{ fontFamily: FONT_SEMI, fontSize: 11 * k, color: '#0A84FF' }}>
                            {isRetrying ? '…' : 'Retry'}
                          </Text>
                        </Pressable>
                      )}
                    </View>
                  );
                }}
              />

              <View style={[s.footer, { paddingHorizontal: 20 * k, paddingVertical: 14 * k, gap: 8 * k }]}>
                {!savedSummary && unpickedReviewCount > 0 && (
                  <Pressable
                    testID="spotify-fill-top-hits"
                    onPress={() => {
                      selectAllReviewTop();
                      setTab('needs_review');
                    }}
                    style={({ pressed }) => [
                      s.secondaryBtn,
                      { width: '100%', height: 38 * k, paddingHorizontal: 14 * k, borderRadius: 12 * k },
                      pressed && { opacity: 0.8 },
                    ]}
                  >
                    <Text numberOfLines={1} style={{ fontFamily: FONT_SEMI, fontSize: 13 * k, color: '#0A84FF' }}>
                      {`Include ${unpickedReviewCount} unreviewed top ${unpickedReviewCount === 1 ? 'hit' : 'hits'}`}
                    </Text>
                  </Pressable>
                )}
                <Pressable
                  testID="spotify-save-playlist"
                  disabled={!savedSummary && !songsToSave.length}
                  onPress={handleSave}
                  style={({ pressed }) => [
                    s.saveBtn,
                    { width: '100%', height: 46 * k, borderRadius: 14 * k },
                    !savedSummary && !songsToSave.length && { opacity: 0.45 },
                    pressed && { opacity: 0.85 },
                  ]}
                >
                  <Text numberOfLines={1} style={{ fontFamily: FONT_SEMI, fontSize: 15 * k, color: '#FFFFFF' }}>
                    {savedSummary
                      ? 'Done'
                      : `Save Playlist (${songsToSave.length.toLocaleString()} ${songsToSave.length === 1 ? 'song' : 'songs'})`}
                  </Text>
                </Pressable>
              </View>
            </>
          </View>
        )}
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.68)' },
  backdropCentered: { justifyContent: 'center', alignItems: 'center', paddingHorizontal: 22 },
  backdropSheet: { justifyContent: 'flex-end' },
  dialogCard: { width: '100%', backgroundColor: 'rgba(24,24,28,0.88)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.16)', overflow: 'hidden' },
  dialogInput: { backgroundColor: '#242427', borderWidth: 1, borderColor: 'rgba(255,255,255,0.08)', color: '#FFFFFF', fontFamily: FONT_MED },
  langChip: { alignItems: 'center', justifyContent: 'center' },
  langChipIdle: { backgroundColor: 'rgba(255,255,255,0.06)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.08)' },
  langChipActive: { backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#FFFFFF' },
  dialogActionRow: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: 'rgba(255,255,255,0.12)', alignItems: 'center', justifyContent: 'center' },
  sheet: { backgroundColor: '#161618', borderTopWidth: 1, borderColor: 'rgba(255,255,255,0.14)' },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: 'rgba(255,255,255,0.10)' },
  closeBtn: { width: 34, height: 34, borderRadius: 17, backgroundColor: '#1C1C1E', alignItems: 'center', justifyContent: 'center' },
  input: { backgroundColor: '#1C1C1E', borderWidth: 1, borderColor: 'rgba(255,255,255,0.12)', color: '#FFFFFF', fontFamily: FONT_MED },
  importBtn: { backgroundColor: '#0A84FF', alignItems: 'center', justifyContent: 'center' },
  secondaryBtn: { backgroundColor: '#1C1C1E', borderWidth: 1, borderColor: 'rgba(255,255,255,0.12)', alignItems: 'center', justifyContent: 'center' },
  infoBox: { backgroundColor: '#1C1C1E', borderWidth: 1, borderColor: 'rgba(255,255,255,0.10)' },
  errBox: { backgroundColor: 'rgba(255,69,58,0.14)', borderWidth: 1, borderColor: 'rgba(255,69,58,0.35)' },
  warnBox: { backgroundColor: 'rgba(255,214,10,0.12)', borderWidth: 1, borderColor: 'rgba(255,214,10,0.32)' },
  progressCard: { backgroundColor: '#1C1C1E', borderWidth: 1, borderColor: 'rgba(255,255,255,0.08)' },
  smallActionBtn: { alignItems: 'center', justifyContent: 'center' },
  progressTrack: { height: 4, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.12)', overflow: 'hidden' },
  progressFill: { height: 4, backgroundColor: '#0A84FF' },
  tabPill: { flex: 1, backgroundColor: '#1C1C1E', borderWidth: 1, borderColor: 'rgba(255,255,255,0.08)', alignItems: 'center' },
  tabActive: { borderColor: 'rgba(255,255,255,0.35)', backgroundColor: '#252528' },
  rowCard: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: '#1C1C1E', borderWidth: 1, borderColor: 'rgba(255,255,255,0.08)' },
  reviewCard: { backgroundColor: '#1C1C1E', borderWidth: 1, borderColor: 'rgba(255,255,255,0.08)' },
  playMiniBtn: { backgroundColor: '#2C2C2E', borderWidth: 1, borderColor: 'rgba(255,255,255,0.12)', alignItems: 'center', justifyContent: 'center' },
  playMiniBtnActive: { backgroundColor: 'rgba(48,209,88,0.16)', borderColor: 'rgba(48,209,88,0.5)' },
  candBtn: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: '#2C2C2E', borderWidth: 1, borderColor: 'rgba(255,255,255,0.08)' },
  candBtnActive: { backgroundColor: 'rgba(48,209,88,0.16)', borderColor: 'rgba(48,209,88,0.45)' },
  footer: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: 'rgba(255,255,255,0.10)', backgroundColor: '#121214' },
  saveBtn: { backgroundColor: '#30D158', alignItems: 'center', justifyContent: 'center' },
});
