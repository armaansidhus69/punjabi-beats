import { ActivityIndicator, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';
import { usePlayer } from '../store/player';
import { useSpotifyImport } from '../store/spotifyImport';
import { FONT_MED, FONT_SEMI } from '../theme/fonts';
import { CHROME } from '../theme/chrome';
import { useScale } from '../theme/layout';
import { SpecRim } from './GlassBackdrop';

/** Floating glass progress bar shown across tabs when Spotify import runs in background. */
export function BackgroundImportBar() {
  const k = useScale();
  const hasMiniPlayer = usePlayer((st) => Boolean(st.current));

  const modalOpen = useSpotifyImport((st) => st.modalOpen);
  const fetchingLink = useSpotifyImport((st) => st.fetchingLink);
  const playlistName = useSpotifyImport((st) => st.playlistName);
  const total = useSpotifyImport((st) => st.total);
  const tracks = useSpotifyImport((st) => st.tracks);
  const nextIndex = useSpotifyImport((st) => st.nextIndex);
  const buckets = useSpotifyImport((st) => st.buckets);
  const status = useSpotifyImport((st) => st.status);
  const savedSummary = useSpotifyImport((st) => st.savedSummary);
  const openModal = useSpotifyImport((st) => st.openModal);
  const pause = useSpotifyImport((st) => st.pause);
  const runMatching = useSpotifyImport((st) => st.runMatching);

  const hasActiveRun = fetchingLink || (tracks.length > 0 && status !== 'idle' && !savedSummary);
  if (modalOpen || !hasActiveRun) return null;

  const totalCount = total || tracks.length;
  const doneCount = Math.min(nextIndex, totalCount);
  const pct = totalCount > 0 ? Math.round((doneCount / totalCount) * 100) : 0;
  const bottomOffset = (hasMiniPlayer
    ? CHROME.navBottom + CHROME.navHeight + CHROME.miniGap + CHROME.miniHeight + CHROME.bgBarGap
    : CHROME.navBottom + CHROME.navHeight + CHROME.miniGap) * k;

  const title = fetchingLink
    ? 'Reading Spotify playlist...'
    : status === 'completed'
      ? `${playlistName || 'Playlist'} ready to save`
      : status === 'running'
        ? `Importing ${playlistName || 'playlist'}`
        : `Import paused · ${playlistName || 'playlist'}`;

  const subtitle = fetchingLink
    ? 'Fetching track list in background'
    : status === 'completed'
      ? `${buckets.matched.length} matched · ${buckets.needsReview.length} review · Tap to save`
      : `${doneCount.toLocaleString()} / ${totalCount.toLocaleString()} (${pct}%) · ${buckets.matched.length} matched`;

  return (
    <View
      style={[s.wrap, { bottom: bottomOffset, left: CHROME.side * k, right: CHROME.side * k }]}
      pointerEvents="box-none"
      testID="background-import-bar"
    >
      <View
        style={[
          s.bar,
          { width: '100%', maxWidth: 560 * k, height: CHROME.bgBarHeight * k, borderRadius: 18 * k },
        ]}
      >
        <BlurView intensity={44} tint="dark" style={StyleSheet.absoluteFill} />
        <LinearGradient
          colors={['rgba(28,32,38,0.88)', 'rgba(14,15,18,0.92)']}
          style={StyleSheet.absoluteFill}
          pointerEvents="none"
        />
        <SpecRim radius={15 * k} />

        <Pressable
          onPress={openModal}
          style={({ pressed }) => [
            { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10 * k, height: '100%' },
            pressed && { opacity: 0.85 },
          ]}
        >
          {fetchingLink || status === 'running' ? (
            <ActivityIndicator size="small" color="#FFFFFF" />
          ) : (
            <View
              style={{
                width: 8 * k,
                height: 8 * k,
                borderRadius: 4 * k,
                backgroundColor: status === 'completed' ? '#FFFFFF' : '#FFD60A',
              }}
            />
          )}

          <View style={{ flex: 1, minWidth: 0 }}>
            <Text numberOfLines={1} style={{ fontFamily: FONT_SEMI, fontSize: 12.5 * k, color: '#FFFFFF' }}>
              {title}
            </Text>
            <Text numberOfLines={1} style={{ fontFamily: FONT_MED, fontSize: 11 * k, color: 'rgba(255,255,255,0.68)' }}>
              {subtitle}
            </Text>
          </View>
        </Pressable>

        {!fetchingLink && status === 'running' && (
          <Pressable
            hitSlop={8}
            onPress={pause}
            style={[s.actionPill, { paddingHorizontal: 10 * k, height: 26 * k, borderRadius: 999 }]}
          >
            <Text style={{ fontFamily: FONT_SEMI, fontSize: 11 * k, color: '#FFFFFF' }}>Pause</Text>
          </Pressable>
        )}
        {!fetchingLink && status === 'paused' && (
          <Pressable
            hitSlop={8}
            onPress={() => void runMatching()}
            style={[s.actionPill, { paddingHorizontal: 10 * k, height: 26 * k, borderRadius: 999, backgroundColor: '#FFFFFF' }]}
          >
            <Text style={{ fontFamily: FONT_SEMI, fontSize: 11 * k, color: '#111111' }}>Resume</Text>
          </Pressable>
        )}
        {status === 'completed' && (
          <Pressable
            hitSlop={8}
            onPress={openModal}
            style={[s.actionPill, { paddingHorizontal: 12 * k, height: 26 * k, borderRadius: 999, backgroundColor: '#FFFFFF' }]}
          >
            <Text style={{ fontFamily: FONT_SEMI, fontSize: 11 * k, color: '#111111' }}>Open</Text>
          </Pressable>
        )}

        {!fetchingLink && totalCount > 0 && (
          <View style={s.progressTrack}>
            <View style={[s.progressFill, { width: `${pct}%`, backgroundColor: '#FFFFFF' }]} />
          </View>
        )}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { position: 'absolute', left: 0, right: 0, alignItems: 'center' },
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: 'rgba(20,20,24,0.9)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.16)',
    paddingHorizontal: 12,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOpacity: 0.45,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 6 },
    elevation: 9,
  },
  actionPill: {
    backgroundColor: 'rgba(255,255,255,0.10)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  progressTrack: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: 2,
    backgroundColor: 'rgba(255,255,255,0.10)',
  },
  progressFill: { height: 2 },
});
