import { useEffect, useMemo, useState } from 'react';
import { BackHandler, FlatList, Modal, Platform, Pressable, type PressableProps, ScrollView, Share, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Circle, Path, Polygon } from 'react-native-svg';
import type { Song } from '../src/api/saavn';
import { useLibrary } from '../src/store/library';
import { useDownloads } from '../src/store/downloads';
import { PLAYLIST_SORT_OPTIONS, sortPlaylistSongs, type PlaylistSortMode } from '../src/store/playlistSort';
import { blendPlaylists } from '../src/store/playlistBlend';
import { groupRecentByDay } from '../src/store/recentGrouping';
import { useSharedBlend } from '../src/store/sharedBlend';
import { getInviteEmptyState, useCollaborationInvite } from '../src/store/collaborationInvite';
import { isFeatureEnabled, useFeatureFlags } from '../src/store/featureFlags';
import { pickCustomPlaylistCover } from '../src/store/playlistCoverPicker';
import { searchSongsWithFallback } from '../src/api/engineFallback';
import { usePlayer } from '../src/store/player';
import { useUi } from '../src/store/ui';
import { SongListRow } from '../src/components/SongListRow';
import { CsvImportModal } from '../src/components/CsvImportModal';
import { InviteStoryModal } from '../src/components/InviteStoryModal';
import { OptionsSheet } from '../src/components/OptionsSheet';
import { ShareCardModal } from '../src/components/ShareCardModal';
import { ReplayStoryModal } from '../src/components/ReplayStoryModal';
import { WrappedStatsModal } from '../src/components/WrappedStatsModal';
import { useListeningHistory } from '../src/store/listeningHistory';
import { computeRangeListeningStats, computeReplayHubStats } from '../src/store/listeningStatsLogic';
import { useCsvImport } from '../src/store/csvImport';
import { useSpotifyImport } from '../src/store/spotifyImport';
import { useBottomInsetPadding, useScale } from '../src/theme/layout';
import { FONT_BOLD, FONT_MED, FONT_SEMI } from '../src/theme/fonts';
import { IS_TV } from '../src/theme/tokens';

const INLINE_PLAYLIST_LIMIT = 25;

const tvPreferredFocus = (v: boolean) =>
  IS_TV && v ? ({ hasTVPreferredFocus: true } as Partial<PressableProps>) : {};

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
  const recentSort = useLibrary((s) => s.recentSort);
  const setRecentSort = useLibrary((s) => s.setRecentSort);
  const playlists = useLibrary((s) => s.playlists);
  const createPlaylist = useLibrary((s) => s.createPlaylist);
  const deletePlaylist = useLibrary((s) => s.deletePlaylist);
  const setPlaylistSortMode = useLibrary((s) => s.setPlaylistSortMode);
  const playSong = usePlayer((s) => s.playSong);
  const dlJob = useDownloads((st) => st.job);
  const downloadedMap = useDownloads((st) => st.songs);
  const downloadedSongs = useMemo(
    () =>
      Object.values(downloadedMap)
        .sort((a, b) => b.downloadedAt - a.downloadedAt)
        .map((d) => d.song),
    [downloadedMap],
  );
  const k = useScale();
  const { width } = useWindowDimensions();
  const bottomPad = useBottomInsetPadding();

  const [csvOpen, setCsvOpen] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [detailPlaylistId, setDetailPlaylistId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [newPlaylistName, setNewPlaylistName] = useState('');
  const [blendOpen, setBlendOpen] = useState(false);
  const [blendTab, setBlendTab] = useState<'shared' | 'join' | 'local'>('shared');
  const [blendIdA, setBlendIdA] = useState('__likes__');
  const [blendIdB, setBlendIdB] = useState('__recent__');
  const [blendName, setBlendName] = useState('Friends Blend');
  const [blendMyName, setBlendMyName] = useState('');
  const [blendJoinCode, setBlendJoinCode] = useState('');
  const [blendBusy, setBlendBusy] = useState(false);
  const [blendSearchQ, setBlendSearchQ] = useState('');
  const [blendSearchRes, setBlendSearchRes] = useState<Song[]>([]);
  const [inviteStoryOpen, setInviteStoryOpen] = useState(false);
  const [wrappedOpen, setWrappedOpen] = useState(false);
  const [playlistShareOpen, setPlaylistShareOpen] = useState(false);

  const sharedBlends = useSharedBlend((s) => s.blends);
  const storedBlendName = useSharedBlend((s) => s.myName);
  const createSharedBlend = useSharedBlend((s) => s.createSharedBlend);
  const openBlendClaim = useSharedBlend((s) => s.openBlendClaim);
  const refreshSharedBlend = useSharedBlend((s) => s.refreshSharedBlend);
  const addSongToSharedBlend = useSharedBlend((s) => s.addSongToSharedBlend);
  const removeSongFromSharedBlend = useSharedBlend((s) => s.removeSongFromSharedBlend);
  const leaveSharedBlend = useSharedBlend((s) => s.leaveSharedBlend);
  const flags = useFeatureFlags((s) => s.flags);
  const collabInviteEnabled = isFeatureEnabled(flags, 'playlist_collaboration_invite_enabled');
  const customCoverEnabled = isFeatureEnabled(flags, 'custom_playlist_cover_enabled');
  const wrappedEnabled = isFeatureEnabled(flags, 'listening_stats_wrapped_enabled');
  const collabRecords = useCollaborationInvite((s) => s.records);
  const [notice, setNotice] = useState<string | null>(null);
  const [selectedSong, setSelectedSong] = useState<Song | null>(null);

  const csvRows = useCsvImport((s) => s.rows);
  const csvResults = useCsvImport((s) => s.results);
  const csvStatus = useCsvImport((s) => s.status);
  const csvDone = csvResults.filter(Boolean).length;

  const openSpotifyModal = useSpotifyImport((s) => s.openModal);
  const historyEvents = useListeningHistory((s) => s.events);
  const [subView, setSubView] = useState<'main' | 'local' | 'downloads'>('main');
  const [replayOpen, setReplayOpen] = useState(false);

  const allTimeStats = useMemo(() => computeRangeListeningStats(historyEvents, 'all'), [historyEvents]);
  const replayStats = useMemo(() => computeReplayHubStats(historyEvents, 'lifetime'), [historyEvents]);
  const totalMinutesListened = Math.round(allTimeStats.totalListeningSec / 60);
  const memberSince = useMemo(() => {
    if (historyEvents.length === 0) {
      const now = new Date();
      return `${String(now.getMonth() + 1).padStart(2, '0')}/${String(now.getFullYear()).slice(-2)}`;
    }
    const minTs = historyEvents.reduce((acc, e) => (e.playedAt < acc ? e.playedAt : acc), historyEvents[0].playedAt);
    const d = new Date(minTs);
    return `${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getFullYear()).slice(-2)}`;
  }, [historyEvents]);

  const detailPlaylist = detailPlaylistId ? playlists.find((p) => p.id === detailPlaylistId) ?? null : null;
  const detailSongs = detailPlaylist?.songs ?? [];
  const totalMin = Math.round(detailSongs.reduce((a, s2) => a + (s2.duration || 0), 0) / 60);
  const totalLabel =
    totalMin >= 60
      ? `${Math.floor(totalMin / 60)}h ${String(totalMin % 60).padStart(2, '0')}m`
      : `${totalMin}m`;
  const [menuOpen, setMenuOpen] = useState(false);
  const [sortOpen, setSortOpen] = useState(false);
  const [focusedSortMode, setFocusedSortMode] = useState<PlaylistSortMode | null>(null);
  const [sortToggleFocused, setSortToggleFocused] = useState(false);
  const [listSearchOpen, setListSearchOpen] = useState(false);
  const [listSearch, setListSearch] = useState('');
  const [renameOpen, setRenameOpen] = useState(false);
  const [renameText, setRenameText] = useState('');
  const [confirmDetailDelete, setConfirmDetailDelete] = useState(false);
  useEffect(() => {
    setSortOpen(false);
    setFocusedSortMode(null);
    if (detailPlaylistId) {
      setMenuOpen(false);
      setListSearchOpen(false);
      setListSearch('');
      setRenameOpen(false);
      setConfirmDetailDelete(false);
    }
  }, [detailPlaylistId]);
  useEffect(() => {
    if (!detailPlaylist || (!sortOpen && !menuOpen)) return;
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      const onKeyDown = (e: KeyboardEvent) => {
        if (e.key === 'Escape') {
          setSortOpen(false);
          setMenuOpen(false);
        }
      };
      window.addEventListener('keydown', onKeyDown);
      return () => window.removeEventListener('keydown', onKeyDown);
    }
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      setSortOpen(false);
      setMenuOpen(false);
      return true;
    });
    return () => sub.remove();
  }, [detailPlaylist, sortOpen, menuOpen]);
  const sortMode: PlaylistSortMode = detailPlaylist?.sortMode ?? 'default';
  const sortedDetailSongs = useMemo(() => sortPlaylistSongs(detailSongs, sortMode), [detailSongs, sortMode]);
  const orderedPlaylists = useMemo(
    () => [...playlists].sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0)),
    [playlists],
  );
  const onDevicePlaylists = useMemo(
    () => orderedPlaylists.filter((p) => p.songs.some((song) => Boolean(downloadedMap[song.id]))),
    [orderedPlaylists, downloadedMap],
  );
  useEffect(() => {
    if (subView === 'main' || detailPlaylist) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      setSubView('main');
      return true;
    });
    return () => sub.remove();
  }, [subView, detailPlaylist]);
  const listSearchQuery = listSearch.trim().toLowerCase();
  const filteredSongs = listSearchQuery
    ? sortedDetailSongs.filter((s2) => `${s2.title} ${s2.artist}`.toLowerCase().includes(listSearchQuery))
    : sortedDetailSongs;

  const playDetail = (startSong: Song | undefined, queue: Song[]) => {
    if (!startSong || queue.length === 0) return;
    playSong(startSong, queue, detailPlaylist?.name ?? 'Playlist');
  };
  const shuffleDetail = () => {
    if (sortedDetailSongs.length === 0) return;
    const q = [...sortedDetailSongs];
    for (let i = q.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [q[i], q[j]] = [q[j], q[i]];
    }
    playSong(q[0], q, detailPlaylist?.name ?? 'Playlist');
  };
  const menuAction = (action: 'playnext' | 'queue' | 'download' | 'pin' | 'invite' | 'cover' | 'reset_cover' | 'share' | 'rename' | 'delete') => {
    setMenuOpen(false);
    const toast = useUi.getState().showToast;
    if (action === 'share' && detailPlaylist) {
      setPlaylistShareOpen(true);
      return;
    }
    if (action === 'cover' && detailPlaylist) {
      void pickCustomPlaylistCover(detailPlaylist.id)
        .then((uri) => {
          if (uri) {
            useLibrary.getState().setPlaylistCover(detailPlaylist.id, uri);
            toast('Playlist cover updated');
          }
        })
        .catch(() => toast('Could not pick cover image'));
      return;
    }
    if (action === 'reset_cover' && detailPlaylist) {
      useLibrary.getState().setPlaylistCover(detailPlaylist.id, null);
      toast('Playlist cover reset');
      return;
    }
    if (action === 'invite') {
      if (detailPlaylist && collabInviteEnabled) {
        router.push({ pathname: '/collaboration-story', params: { playlistId: detailPlaylist.id } });
      }
      return;
    }
    if (action === 'playnext') {
      if (!usePlayer.getState().current) playDetail(sortedDetailSongs[0], sortedDetailSongs);
      else for (let i = sortedDetailSongs.length - 1; i >= 0; i--) usePlayer.getState().insertNext(sortedDetailSongs[i]);
      toast(`Playing ${sortedDetailSongs.length} songs next`);
    } else if (action === 'queue') {
      sortedDetailSongs.forEach((s2) => usePlayer.getState().appendQueue(s2));
      toast(`Added ${sortedDetailSongs.length} songs to the queue`);
    } else if (action === 'download') {
      const activeBlendCode = detailPlaylistId?.startsWith('blend:') ? detailPlaylistId.slice(6) : null;
  const activeBlend = activeBlendCode ? sharedBlends.find((b) => b.code === activeBlendCode) ?? null : null;

  useEffect(() => {
    if (!activeBlendCode) return;
    void refreshSharedBlend(activeBlendCode);
    const id = setInterval(() => {
      void refreshSharedBlend(activeBlendCode);
    }, 4000);
    return () => clearInterval(id);
  }, [activeBlendCode, refreshSharedBlend]);

  useEffect(() => {
    if (!activeBlendCode || !blendSearchQ.trim()) {
      setBlendSearchRes([]);
      return;
    }
    const ac = new AbortController();
    const t = setTimeout(() => {
      void searchSongsWithFallback(blendSearchQ.trim(), 12, ac.signal)
        .then((res) => { if (!ac.signal.aborted) setBlendSearchRes(res); })
        .catch(() => {});
    }, 350);
    return () => {
      clearTimeout(t);
      ac.abort();
    };
  }, [activeBlendCode, blendSearchQ]);

  if (activeBlend) {
    const blendCover = activeBlend.songs.find((song) => song.artwork)?.artwork;
    const shareBlendInvite = () => {
      const msg = `Join my Punjabi Beats Shared Blend "${activeBlend.name}"!\nCode: ${activeBlend.code}`;
      if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        navigator.clipboard.writeText(activeBlend.code).then(() => useUi.getState().showToast(`Copied Blend code: ${activeBlend.code}`)).catch(() => {});
      } else {
        Share.share({ title: activeBlend.name, message: msg }).catch(() => {});
      }
    };
    return (
      <View style={s.scroll} testID="shared-blend-detail-view">
        {blendCover ? (
          <View style={{ position: 'absolute', left: 0, right: 0, top: 0, height: 320 * k, overflow: 'hidden' }} pointerEvents="none">
            <Image source={{ uri: blendCover }} style={StyleSheet.absoluteFill} contentFit="cover" />
            <BlurView intensity={60} tint="dark" style={StyleSheet.absoluteFill} />
            <LinearGradient
              colors={['rgba(24,18,14,0.35)', 'rgba(14,10,8,0.78)', '#000000']}
              locations={[0, 0.55, 1]}
              style={StyleSheet.absoluteFill}
            />
          </View>
        ) : null}

        <ScrollView contentContainerStyle={{ padding: 20 * k, paddingTop: 14 * k, paddingBottom: bottomPad }} showsVerticalScrollIndicator={false}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 * k }}>
            <Pressable
              hitSlop={10}
              onPress={() => { setBlendSearchQ(''); setDetailPlaylistId(null); }}
              style={({ pressed }) => [
                s.detailBackBtn,
                { width: 42 * k, height: 42 * k, borderRadius: 21 * k },
                pressed && { opacity: 0.8 },
              ]}
            >
              <Svg width={20 * k} height={20 * k} viewBox="0 0 24 24">
                <Path d="M15 5l-7 7 7 7" stroke="#FFFFFF" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" fill="none" />
              </Svg>
            </Pressable>
            <View style={{ flexDirection: 'row', gap: 8 * k }}>
              <Pressable
                onPress={() => void refreshSharedBlend(activeBlend.code).then(() => useUi.getState().showToast('Synced'))}
                style={({ pressed }) => [
                  { paddingHorizontal: 14 * k, height: 38 * k, borderRadius: 999, backgroundColor: 'rgba(255,255,255,0.10)', justifyContent: 'center' },
                  pressed && { opacity: 0.75 },
                ]}
              >
                <Text style={{ fontFamily: FONT_SEMI, fontSize: 12.5 * k, color: '#FFFFFF' }}>Sync</Text>
              </Pressable>
              <Pressable
                onPress={() => setInviteStoryOpen(true)}
                style={({ pressed }) => [
                  { paddingHorizontal: 14 * k, height: 38 * k, borderRadius: 999, backgroundColor: 'rgba(250,36,60,0.22)', borderWidth: 1, borderColor: 'rgba(250,36,60,0.45)', justifyContent: 'center' },
                  pressed && { opacity: 0.75 },
                ]}
              >
                <Text style={{ fontFamily: FONT_SEMI, fontSize: 12.5 * k, color: '#FFFFFF' }}>Invite</Text>
              </Pressable>
              <Pressable
                onPress={shareBlendInvite}
                style={({ pressed }) => [
                  { paddingHorizontal: 14 * k, height: 38 * k, borderRadius: 999, backgroundColor: 'rgba(255,196,106,0.2)', borderWidth: 1, borderColor: 'rgba(255,196,106,0.4)', justifyContent: 'center' },
                  pressed && { opacity: 0.75 },
                ]}
              >
                <Text style={{ fontFamily: FONT_SEMI, fontSize: 12.5 * k, color: '#FFE08A' }}>{`Code: ${activeBlend.code}`}</Text>
              </Pressable>
              <InviteStoryModal
                visible={inviteStoryOpen}
                blend={activeBlend}
                onClose={() => setInviteStoryOpen(false)}
              />
            </View>
          </View>

          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 * k, marginBottom: 14 * k }}>
            <View style={{ flex: 1 }}>
              <Text style={{ fontFamily: FONT_BOLD, fontSize: 28 * k, color: '#FFFFFF' }}>{activeBlend.name}</Text>
              <Text style={{ fontFamily: FONT_MED, fontSize: 13 * k, color: '#FFE08A', marginTop: 2 * k }}>
                {`Shared with ${activeBlend.members.join(', ')} · ${activeBlend.songs.length} songs`}
              </Text>
            </View>
            {activeBlend.songs.length > 0 && (
              <Pressable
                onPress={() => playSong(activeBlend.songs[0], activeBlend.songs, activeBlend.name)}
                style={({ pressed }) => [
                  { backgroundColor: '#FFFFFF', borderRadius: 999, paddingHorizontal: 18 * k, height: 40 * k, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 6 * k },
                  pressed && { opacity: 0.85 },
                ]}
              >
                <Svg width={12 * k} height={12 * k} viewBox="0 0 24 24">
                  <Polygon points="2,2 22,12 2,22" fill="#111111" />
                </Svg>
                <Text style={{ fontFamily: FONT_SEMI, fontSize: 13.5 * k, color: '#111111' }}>Play</Text>
              </Pressable>
            )}
          </View>

          {/* Add song directly to shared blend */}
          <TextInput
            value={blendSearchQ}
            onChangeText={setBlendSearchQ}
            placeholder="Search a song to add for both of you…"
            placeholderTextColor="rgba(255,255,255,0.4)"
            style={{
              fontFamily: FONT_MED,
              fontSize: 14 * k,
              color: '#FFFFFF',
              paddingHorizontal: 14 * k,
              height: 42 * k,
              borderRadius: 12 * k,
              backgroundColor: 'rgba(255,255,255,0.08)',
              borderWidth: 1,
              borderColor: 'rgba(255,255,255,0.14)',
              marginBottom: 12 * k,
            }}
          />

          {blendSearchRes.length > 0 && (
            <View style={{ marginBottom: 16 * k, gap: 6 * k, backgroundColor: 'rgba(255,255,255,0.04)', borderRadius: 14 * k, padding: 10 * k }}>
              {blendSearchRes.map((item) => (
                <View key={`bs-${item.id}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 * k, paddingVertical: 4 * k }}>
                  <Image source={item.artwork ? { uri: item.artwork } : undefined} style={{ width: 38 * k, height: 38 * k, borderRadius: 8 * k }} contentFit="cover" />
                  <View style={{ flex: 1 }}>
                    <Text numberOfLines={1} style={{ fontFamily: FONT_SEMI, fontSize: 13.5 * k, color: '#FFFFFF' }}>{item.title}</Text>
                    <Text numberOfLines={1} style={{ fontFamily: FONT_MED, fontSize: 12 * k, color: '#8E8E93' }}>{item.artist}</Text>
                  </View>
                  <Pressable
                    onPress={() => {
                      void addSongToSharedBlend(activeBlend.code, item).then(
                        () => { setBlendSearchQ(''); useUi.getState().showToast(`Added "${item.title}" for both!`); },
                        () => useUi.getState().showToast('Could not add song'),
                      );
                    }}
                    style={{ backgroundColor: '#FFFFFF', paddingHorizontal: 12 * k, paddingVertical: 6 * k, borderRadius: 999 }}
                  >
                    <Text style={{ fontFamily: FONT_SEMI, fontSize: 12 * k, color: '#111111' }}>Add</Text>
                  </Pressable>
                </View>
              ))}
            </View>
          )}

          {activeBlend.songs.length === 0 ? (
            <Text style={{ fontFamily: FONT_MED, fontSize: 14 * k, color: '#8E8E93', textAlign: 'center', marginTop: 28 * k }}>
              No songs yet — search above or use ⋯ → Add to playlist from anywhere!
            </Text>
          ) : (
            activeBlend.songs.map((song) => (
              <View key={`sb-${song.id}`} style={{ marginBottom: 4 * k }}>
                <SongListRow song={song} queue={activeBlend.songs} from={activeBlend.name} onOptions={setSelectedSong} />
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 64 * k, marginTop: -4 * k, marginBottom: 6 * k }}>
                  <Text style={{ fontFamily: FONT_MED, fontSize: 11 * k, color: 'rgba(255,224,138,0.72)' }}>
                    {song.addedBy ? `Added by ${song.addedBy}` : 'Shared track'}
                  </Text>
                  <Pressable onPress={() => void removeSongFromSharedBlend(activeBlend.code, song.id)}>
                    <Text style={{ fontFamily: FONT_MED, fontSize: 11 * k, color: '#FF6961' }}>Remove</Text>
                  </Pressable>
                </View>
              </View>
            ))
          )}

          <Pressable
            onPress={() => {
              leaveSharedBlend(activeBlend.code);
              setDetailPlaylistId(null);
              useUi.getState().showToast('Removed shared blend from device');
            }}
            style={{ marginTop: 24 * k, alignSelf: 'center', paddingHorizontal: 16 * k, paddingVertical: 8 * k, borderRadius: 999, backgroundColor: 'rgba(255,69,58,0.14)' }}
          >
            <Text style={{ fontFamily: FONT_SEMI, fontSize: 12.5 * k, color: '#FF6961' }}>Leave Shared Blend</Text>
          </Pressable>
        </ScrollView>
        <OptionsSheet song={selectedSong} onClose={() => setSelectedSong(null)} />
        {detailPlaylist && (
          <ShareCardModal
            visible={playlistShareOpen}
            onClose={() => setPlaylistShareOpen(false)}
            payload={{
              kind: 'playlist',
              title: detailPlaylist.name,
              subtitle: `${detailSongs.length} songs`,
              artwork: detailArtwork,
              url: `https://armaansidhus69.github.io/punjabi-beats/app/playlist/${encodeURIComponent(detailPlaylist.id)}`,
            }}
          />
        )}
      </View>
    );
  }

  if (detailPlaylistId === '__recent__') {
    const recentGroups = groupRecentByDay(recent, recentSort);
    const flatRecent = recentGroups.flatMap((g) => g.songs);
    const recentCover = flatRecent.find((song) => song.artwork)?.artwork;
    return (
      <View style={s.scroll} testID="recent-detail-view">
        {recentCover ? (
          <View style={{ position: 'absolute', left: 0, right: 0, top: 0, height: 340 * k, overflow: 'hidden' }} pointerEvents="none">
            <Image source={{ uri: recentCover }} style={StyleSheet.absoluteFill} contentFit="cover" />
            <BlurView intensity={60} tint="dark" style={StyleSheet.absoluteFill} />
            <LinearGradient
              colors={['rgba(24,18,14,0.35)', 'rgba(14,10,8,0.78)', '#000000']}
              locations={[0, 0.55, 1]}
              style={StyleSheet.absoluteFill}
            />
          </View>
        ) : null}

        <ScrollView contentContainerStyle={{ padding: 20 * k, paddingTop: 14 * k, paddingBottom: bottomPad }} showsVerticalScrollIndicator={false}>
          <Pressable
            hitSlop={10}
            testID="recent-detail-back"
            onPress={() => setDetailPlaylistId(null)}
            style={({ pressed }) => [
              s.detailBackBtn,
              { width: 42 * k, height: 42 * k, borderRadius: 21 * k, marginBottom: 16 * k },
              pressed && { opacity: 0.8 },
            ]}
          >
            <Svg width={20 * k} height={20 * k} viewBox="0 0 24 24">
              <Path d="M15 5l-7 7 7 7" stroke="#FFFFFF" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" fill="none" />
            </Svg>
          </Pressable>

          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 * k, marginBottom: 14 * k }}>
            <View style={{ flex: 1 }}>
              <Text style={{ fontFamily: FONT_BOLD, fontSize: 28 * k, color: '#FFFFFF' }}>Recently Played</Text>
              <Text style={{ fontFamily: FONT_MED, fontSize: 13 * k, color: '#8E8E93', marginTop: 2 * k }}>
                {`${flatRecent.length} ${flatRecent.length === 1 ? 'song' : 'songs'} · Day-wise history`}
              </Text>
            </View>
            {flatRecent.length > 0 && (
              <Pressable
                onPress={() => playSong(flatRecent[0], flatRecent, 'Recently Played')}
                style={({ pressed }) => [
                  { backgroundColor: '#FFFFFF', borderRadius: 999, paddingHorizontal: 18 * k, height: 40 * k, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 6 * k },
                  pressed && { opacity: 0.85 },
                ]}
              >
                <Svg width={12 * k} height={12 * k} viewBox="0 0 24 24">
                  <Polygon points="2,2 22,12 2,22" fill="#111111" />
                </Svg>
                <Text style={{ fontFamily: FONT_SEMI, fontSize: 13.5 * k, color: '#111111' }}>Play</Text>
              </Pressable>
            )}
          </View>

          {/* First played / Last played sort pills */}
          <View style={{ flexDirection: 'row', gap: 8 * k, marginBottom: 20 * k }}>
            {(
              [
                ['last_played', 'Last played'],
                ['first_played', 'First played'],
              ] as const
            ).map(([mode, label]) => {
              const active = recentSort === mode;
              return (
                <Pressable
                  key={mode}
                  testID={`recent-sort-${mode}`}
                  onPress={() => setRecentSort(mode)}
                  style={{
                    paddingHorizontal: 14 * k,
                    paddingVertical: 8 * k,
                    borderRadius: 999,
                    backgroundColor: active ? '#FFFFFF' : 'rgba(255,255,255,0.08)',
                  }}
                >
                  <Text style={{ fontFamily: FONT_SEMI, fontSize: 13 * k, color: active ? '#111111' : '#FFFFFF' }}>{label}</Text>
                </Pressable>
              );
            })}
          </View>

          {recentGroups.length === 0 ? (
            <Text style={{ fontFamily: FONT_MED, fontSize: 14 * k, color: '#8E8E93', textAlign: 'center', marginTop: 32 * k }}>
              Play any song to build your listening history.
            </Text>
          ) : (
            recentGroups.map((group) => (
              <View key={group.key} style={{ marginBottom: 22 * k }}>
                <Text style={{ fontFamily: FONT_SEMI, fontSize: 16 * k, color: '#FFE08A', marginBottom: 8 * k }}>
                  {group.label} ({group.songs.length})
                </Text>
                {group.songs.map((song) => (
                  <SongListRow key={`${group.key}-${song.id}`} song={song} queue={flatRecent} from="Recently Played" onOptions={setSelectedSong} />
                ))}
              </View>
            ))
          )}
        </ScrollView>
        <OptionsSheet song={selectedSong} onClose={() => setSelectedSong(null)} />
        {detailPlaylist && (
          <ShareCardModal
            visible={playlistShareOpen}
            onClose={() => setPlaylistShareOpen(false)}
            payload={{
              kind: 'playlist',
              title: detailPlaylist.name,
              subtitle: `${detailSongs.length} songs`,
              artwork: detailArtwork,
              url: `https://armaansidhus69.github.io/punjabi-beats/app/playlist/${encodeURIComponent(detailPlaylist.id)}`,
            }}
          />
        )}
      </View>
    );
  }

  if (detailPlaylist) {
        useDownloads
          .getState()
          .startPlaylistDownload(detailPlaylist.id, detailPlaylist.name, sortedDetailSongs);
      }
    } else if (action === 'pin') {
      const activeBlendCode = detailPlaylistId?.startsWith('blend:') ? detailPlaylistId.slice(6) : null;
  const activeBlend = activeBlendCode ? sharedBlends.find((b) => b.code === activeBlendCode) ?? null : null;

  useEffect(() => {
    if (!activeBlendCode) return;
    void refreshSharedBlend(activeBlendCode);
    const id = setInterval(() => {
      void refreshSharedBlend(activeBlendCode);
    }, 4000);
    return () => clearInterval(id);
  }, [activeBlendCode, refreshSharedBlend]);

  useEffect(() => {
    if (!activeBlendCode || !blendSearchQ.trim()) {
      setBlendSearchRes([]);
      return;
    }
    const ac = new AbortController();
    const t = setTimeout(() => {
      void searchSongsWithFallback(blendSearchQ.trim(), 12, ac.signal)
        .then((res) => { if (!ac.signal.aborted) setBlendSearchRes(res); })
        .catch(() => {});
    }, 350);
    return () => {
      clearTimeout(t);
      ac.abort();
    };
  }, [activeBlendCode, blendSearchQ]);

  if (activeBlend) {
    const blendCover = activeBlend.songs.find((song) => song.artwork)?.artwork;
    const shareBlendInvite = () => {
      const msg = `Join my Punjabi Beats Shared Blend "${activeBlend.name}"!\nCode: ${activeBlend.code}`;
      if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        navigator.clipboard.writeText(activeBlend.code).then(() => useUi.getState().showToast(`Copied Blend code: ${activeBlend.code}`)).catch(() => {});
      } else {
        Share.share({ title: activeBlend.name, message: msg }).catch(() => {});
      }
    };
    return (
      <View style={s.scroll} testID="shared-blend-detail-view">
        {blendCover ? (
          <View style={{ position: 'absolute', left: 0, right: 0, top: 0, height: 320 * k, overflow: 'hidden' }} pointerEvents="none">
            <Image source={{ uri: blendCover }} style={StyleSheet.absoluteFill} contentFit="cover" />
            <BlurView intensity={60} tint="dark" style={StyleSheet.absoluteFill} />
            <LinearGradient
              colors={['rgba(24,18,14,0.35)', 'rgba(14,10,8,0.78)', '#000000']}
              locations={[0, 0.55, 1]}
              style={StyleSheet.absoluteFill}
            />
          </View>
        ) : null}

        <ScrollView contentContainerStyle={{ padding: 20 * k, paddingTop: 14 * k, paddingBottom: bottomPad }} showsVerticalScrollIndicator={false}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 * k }}>
            <Pressable
              hitSlop={10}
              onPress={() => { setBlendSearchQ(''); setDetailPlaylistId(null); }}
              style={({ pressed }) => [
                s.detailBackBtn,
                { width: 42 * k, height: 42 * k, borderRadius: 21 * k },
                pressed && { opacity: 0.8 },
              ]}
            >
              <Svg width={20 * k} height={20 * k} viewBox="0 0 24 24">
                <Path d="M15 5l-7 7 7 7" stroke="#FFFFFF" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" fill="none" />
              </Svg>
            </Pressable>
            <View style={{ flexDirection: 'row', gap: 8 * k }}>
              <Pressable
                onPress={() => void refreshSharedBlend(activeBlend.code).then(() => useUi.getState().showToast('Synced'))}
                style={({ pressed }) => [
                  { paddingHorizontal: 14 * k, height: 38 * k, borderRadius: 999, backgroundColor: 'rgba(255,255,255,0.10)', justifyContent: 'center' },
                  pressed && { opacity: 0.75 },
                ]}
              >
                <Text style={{ fontFamily: FONT_SEMI, fontSize: 12.5 * k, color: '#FFFFFF' }}>Sync</Text>
              </Pressable>
              <Pressable
                onPress={() => setInviteStoryOpen(true)}
                style={({ pressed }) => [
                  { paddingHorizontal: 14 * k, height: 38 * k, borderRadius: 999, backgroundColor: 'rgba(250,36,60,0.22)', borderWidth: 1, borderColor: 'rgba(250,36,60,0.45)', justifyContent: 'center' },
                  pressed && { opacity: 0.75 },
                ]}
              >
                <Text style={{ fontFamily: FONT_SEMI, fontSize: 12.5 * k, color: '#FFFFFF' }}>Invite</Text>
              </Pressable>
              <Pressable
                onPress={shareBlendInvite}
                style={({ pressed }) => [
                  { paddingHorizontal: 14 * k, height: 38 * k, borderRadius: 999, backgroundColor: 'rgba(255,196,106,0.2)', borderWidth: 1, borderColor: 'rgba(255,196,106,0.4)', justifyContent: 'center' },
                  pressed && { opacity: 0.75 },
                ]}
              >
                <Text style={{ fontFamily: FONT_SEMI, fontSize: 12.5 * k, color: '#FFE08A' }}>{`Code: ${activeBlend.code}`}</Text>
              </Pressable>
              <InviteStoryModal
                visible={inviteStoryOpen}
                blend={activeBlend}
                onClose={() => setInviteStoryOpen(false)}
              />
            </View>
          </View>

          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 * k, marginBottom: 14 * k }}>
            <View style={{ flex: 1 }}>
              <Text style={{ fontFamily: FONT_BOLD, fontSize: 28 * k, color: '#FFFFFF' }}>{activeBlend.name}</Text>
              <Text style={{ fontFamily: FONT_MED, fontSize: 13 * k, color: '#FFE08A', marginTop: 2 * k }}>
                {`Shared with ${activeBlend.members.join(', ')} · ${activeBlend.songs.length} songs`}
              </Text>
            </View>
            {activeBlend.songs.length > 0 && (
              <Pressable
                onPress={() => playSong(activeBlend.songs[0], activeBlend.songs, activeBlend.name)}
                style={({ pressed }) => [
                  { backgroundColor: '#FFFFFF', borderRadius: 999, paddingHorizontal: 18 * k, height: 40 * k, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 6 * k },
                  pressed && { opacity: 0.85 },
                ]}
              >
                <Svg width={12 * k} height={12 * k} viewBox="0 0 24 24">
                  <Polygon points="2,2 22,12 2,22" fill="#111111" />
                </Svg>
                <Text style={{ fontFamily: FONT_SEMI, fontSize: 13.5 * k, color: '#111111' }}>Play</Text>
              </Pressable>
            )}
          </View>

          {/* Add song directly to shared blend */}
          <TextInput
            value={blendSearchQ}
            onChangeText={setBlendSearchQ}
            placeholder="Search a song to add for both of you…"
            placeholderTextColor="rgba(255,255,255,0.4)"
            style={{
              fontFamily: FONT_MED,
              fontSize: 14 * k,
              color: '#FFFFFF',
              paddingHorizontal: 14 * k,
              height: 42 * k,
              borderRadius: 12 * k,
              backgroundColor: 'rgba(255,255,255,0.08)',
              borderWidth: 1,
              borderColor: 'rgba(255,255,255,0.14)',
              marginBottom: 12 * k,
            }}
          />

          {blendSearchRes.length > 0 && (
            <View style={{ marginBottom: 16 * k, gap: 6 * k, backgroundColor: 'rgba(255,255,255,0.04)', borderRadius: 14 * k, padding: 10 * k }}>
              {blendSearchRes.map((item) => (
                <View key={`bs-${item.id}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 * k, paddingVertical: 4 * k }}>
                  <Image source={item.artwork ? { uri: item.artwork } : undefined} style={{ width: 38 * k, height: 38 * k, borderRadius: 8 * k }} contentFit="cover" />
                  <View style={{ flex: 1 }}>
                    <Text numberOfLines={1} style={{ fontFamily: FONT_SEMI, fontSize: 13.5 * k, color: '#FFFFFF' }}>{item.title}</Text>
                    <Text numberOfLines={1} style={{ fontFamily: FONT_MED, fontSize: 12 * k, color: '#8E8E93' }}>{item.artist}</Text>
                  </View>
                  <Pressable
                    onPress={() => {
                      void addSongToSharedBlend(activeBlend.code, item).then(
                        () => { setBlendSearchQ(''); useUi.getState().showToast(`Added "${item.title}" for both!`); },
                        () => useUi.getState().showToast('Could not add song'),
                      );
                    }}
                    style={{ backgroundColor: '#FFFFFF', paddingHorizontal: 12 * k, paddingVertical: 6 * k, borderRadius: 999 }}
                  >
                    <Text style={{ fontFamily: FONT_SEMI, fontSize: 12 * k, color: '#111111' }}>Add</Text>
                  </Pressable>
                </View>
              ))}
            </View>
          )}

          {activeBlend.songs.length === 0 ? (
            <Text style={{ fontFamily: FONT_MED, fontSize: 14 * k, color: '#8E8E93', textAlign: 'center', marginTop: 28 * k }}>
              No songs yet — search above or use ⋯ → Add to playlist from anywhere!
            </Text>
          ) : (
            activeBlend.songs.map((song) => (
              <View key={`sb-${song.id}`} style={{ marginBottom: 4 * k }}>
                <SongListRow song={song} queue={activeBlend.songs} from={activeBlend.name} onOptions={setSelectedSong} />
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 64 * k, marginTop: -4 * k, marginBottom: 6 * k }}>
                  <Text style={{ fontFamily: FONT_MED, fontSize: 11 * k, color: 'rgba(255,224,138,0.72)' }}>
                    {song.addedBy ? `Added by ${song.addedBy}` : 'Shared track'}
                  </Text>
                  <Pressable onPress={() => void removeSongFromSharedBlend(activeBlend.code, song.id)}>
                    <Text style={{ fontFamily: FONT_MED, fontSize: 11 * k, color: '#FF6961' }}>Remove</Text>
                  </Pressable>
                </View>
              </View>
            ))
          )}

          <Pressable
            onPress={() => {
              leaveSharedBlend(activeBlend.code);
              setDetailPlaylistId(null);
              useUi.getState().showToast('Removed shared blend from device');
            }}
            style={{ marginTop: 24 * k, alignSelf: 'center', paddingHorizontal: 16 * k, paddingVertical: 8 * k, borderRadius: 999, backgroundColor: 'rgba(255,69,58,0.14)' }}
          >
            <Text style={{ fontFamily: FONT_SEMI, fontSize: 12.5 * k, color: '#FF6961' }}>Leave Shared Blend</Text>
          </Pressable>
        </ScrollView>
        <OptionsSheet song={selectedSong} onClose={() => setSelectedSong(null)} />
        {detailPlaylist && (
          <ShareCardModal
            visible={playlistShareOpen}
            onClose={() => setPlaylistShareOpen(false)}
            payload={{
              kind: 'playlist',
              title: detailPlaylist.name,
              subtitle: `${detailSongs.length} songs`,
              artwork: detailArtwork,
              url: `https://armaansidhus69.github.io/punjabi-beats/app/playlist/${encodeURIComponent(detailPlaylist.id)}`,
            }}
          />
        )}
      </View>
    );
  }

  if (detailPlaylistId === '__recent__') {
    const recentGroups = groupRecentByDay(recent, recentSort);
    const flatRecent = recentGroups.flatMap((g) => g.songs);
    const recentCover = flatRecent.find((song) => song.artwork)?.artwork;
    return (
      <View style={s.scroll} testID="recent-detail-view">
        {recentCover ? (
          <View style={{ position: 'absolute', left: 0, right: 0, top: 0, height: 340 * k, overflow: 'hidden' }} pointerEvents="none">
            <Image source={{ uri: recentCover }} style={StyleSheet.absoluteFill} contentFit="cover" />
            <BlurView intensity={60} tint="dark" style={StyleSheet.absoluteFill} />
            <LinearGradient
              colors={['rgba(24,18,14,0.35)', 'rgba(14,10,8,0.78)', '#000000']}
              locations={[0, 0.55, 1]}
              style={StyleSheet.absoluteFill}
            />
          </View>
        ) : null}

        <ScrollView contentContainerStyle={{ padding: 20 * k, paddingTop: 14 * k, paddingBottom: bottomPad }} showsVerticalScrollIndicator={false}>
          <Pressable
            hitSlop={10}
            testID="recent-detail-back"
            onPress={() => setDetailPlaylistId(null)}
            style={({ pressed }) => [
              s.detailBackBtn,
              { width: 42 * k, height: 42 * k, borderRadius: 21 * k, marginBottom: 16 * k },
              pressed && { opacity: 0.8 },
            ]}
          >
            <Svg width={20 * k} height={20 * k} viewBox="0 0 24 24">
              <Path d="M15 5l-7 7 7 7" stroke="#FFFFFF" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" fill="none" />
            </Svg>
          </Pressable>

          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 * k, marginBottom: 14 * k }}>
            <View style={{ flex: 1 }}>
              <Text style={{ fontFamily: FONT_BOLD, fontSize: 28 * k, color: '#FFFFFF' }}>Recently Played</Text>
              <Text style={{ fontFamily: FONT_MED, fontSize: 13 * k, color: '#8E8E93', marginTop: 2 * k }}>
                {`${flatRecent.length} ${flatRecent.length === 1 ? 'song' : 'songs'} · Day-wise history`}
              </Text>
            </View>
            {flatRecent.length > 0 && (
              <Pressable
                onPress={() => playSong(flatRecent[0], flatRecent, 'Recently Played')}
                style={({ pressed }) => [
                  { backgroundColor: '#FFFFFF', borderRadius: 999, paddingHorizontal: 18 * k, height: 40 * k, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 6 * k },
                  pressed && { opacity: 0.85 },
                ]}
              >
                <Svg width={12 * k} height={12 * k} viewBox="0 0 24 24">
                  <Polygon points="2,2 22,12 2,22" fill="#111111" />
                </Svg>
                <Text style={{ fontFamily: FONT_SEMI, fontSize: 13.5 * k, color: '#111111' }}>Play</Text>
              </Pressable>
            )}
          </View>

          {/* First played / Last played sort pills */}
          <View style={{ flexDirection: 'row', gap: 8 * k, marginBottom: 20 * k }}>
            {(
              [
                ['last_played', 'Last played'],
                ['first_played', 'First played'],
              ] as const
            ).map(([mode, label]) => {
              const active = recentSort === mode;
              return (
                <Pressable
                  key={mode}
                  testID={`recent-sort-${mode}`}
                  onPress={() => setRecentSort(mode)}
                  style={{
                    paddingHorizontal: 14 * k,
                    paddingVertical: 8 * k,
                    borderRadius: 999,
                    backgroundColor: active ? '#FFFFFF' : 'rgba(255,255,255,0.08)',
                  }}
                >
                  <Text style={{ fontFamily: FONT_SEMI, fontSize: 13 * k, color: active ? '#111111' : '#FFFFFF' }}>{label}</Text>
                </Pressable>
              );
            })}
          </View>

          {recentGroups.length === 0 ? (
            <Text style={{ fontFamily: FONT_MED, fontSize: 14 * k, color: '#8E8E93', textAlign: 'center', marginTop: 32 * k }}>
              Play any song to build your listening history.
            </Text>
          ) : (
            recentGroups.map((group) => (
              <View key={group.key} style={{ marginBottom: 22 * k }}>
                <Text style={{ fontFamily: FONT_SEMI, fontSize: 16 * k, color: '#FFE08A', marginBottom: 8 * k }}>
                  {group.label} ({group.songs.length})
                </Text>
                {group.songs.map((song) => (
                  <SongListRow key={`${group.key}-${song.id}`} song={song} queue={flatRecent} from="Recently Played" onOptions={setSelectedSong} />
                ))}
              </View>
            ))
          )}
        </ScrollView>
        <OptionsSheet song={selectedSong} onClose={() => setSelectedSong(null)} />
        {detailPlaylist && (
          <ShareCardModal
            visible={playlistShareOpen}
            onClose={() => setPlaylistShareOpen(false)}
            payload={{
              kind: 'playlist',
              title: detailPlaylist.name,
              subtitle: `${detailSongs.length} songs`,
              artwork: detailArtwork,
              url: `https://armaansidhus69.github.io/punjabi-beats/app/playlist/${encodeURIComponent(detailPlaylist.id)}`,
            }}
          />
        )}
      </View>
    );
  }

  if (detailPlaylist) {
        const wasPinned = detailPlaylist.pinned ?? false;
        useLibrary.getState().togglePin(detailPlaylist.id);
        toast(wasPinned ? 'Removed from pinned' : 'Pinned to the top of Library');
      }
    } else if (action === 'rename') {
      setRenameText(detailPlaylist?.name ?? '');
      setRenameOpen(true);
    } else if (action === 'delete') {
      setConfirmDetailDelete(true);
    }
  };
  const cols = width >= 900 ? 4 : width >= 620 ? 3 : 2;
  const tileGap = 12 * k;
  const tileWidth = Math.floor((Math.min(width, 960) - 40 * k - tileGap * (cols - 1)) / cols);
  const detailArtwork = detailPlaylist?.customCoverUri || detailSongs.find((song) => song.artwork)?.artwork;

  const activeBlendCode = detailPlaylistId?.startsWith('blend:') ? detailPlaylistId.slice(6) : null;
  const activeBlend = activeBlendCode ? sharedBlends.find((b) => b.code === activeBlendCode) ?? null : null;

  useEffect(() => {
    if (!activeBlendCode) return;
    void refreshSharedBlend(activeBlendCode);
    const id = setInterval(() => {
      void refreshSharedBlend(activeBlendCode);
    }, 4000);
    return () => clearInterval(id);
  }, [activeBlendCode, refreshSharedBlend]);

  useEffect(() => {
    if (!activeBlendCode || !blendSearchQ.trim()) {
      setBlendSearchRes([]);
      return;
    }
    const ac = new AbortController();
    const t = setTimeout(() => {
      void searchSongsWithFallback(blendSearchQ.trim(), 12, ac.signal)
        .then((res) => { if (!ac.signal.aborted) setBlendSearchRes(res); })
        .catch(() => {});
    }, 350);
    return () => {
      clearTimeout(t);
      ac.abort();
    };
  }, [activeBlendCode, blendSearchQ]);

  if (activeBlend) {
    const blendCover = activeBlend.songs.find((song) => song.artwork)?.artwork;
    const shareBlendInvite = () => {
      const msg = `Join my Punjabi Beats Shared Blend "${activeBlend.name}"!\nCode: ${activeBlend.code}`;
      if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        navigator.clipboard.writeText(activeBlend.code).then(() => useUi.getState().showToast(`Copied Blend code: ${activeBlend.code}`)).catch(() => {});
      } else {
        Share.share({ title: activeBlend.name, message: msg }).catch(() => {});
      }
    };
    return (
      <View style={s.scroll} testID="shared-blend-detail-view">
        {blendCover ? (
          <View style={{ position: 'absolute', left: 0, right: 0, top: 0, height: 320 * k, overflow: 'hidden' }} pointerEvents="none">
            <Image source={{ uri: blendCover }} style={StyleSheet.absoluteFill} contentFit="cover" />
            <BlurView intensity={60} tint="dark" style={StyleSheet.absoluteFill} />
            <LinearGradient
              colors={['rgba(24,18,14,0.35)', 'rgba(14,10,8,0.78)', '#000000']}
              locations={[0, 0.55, 1]}
              style={StyleSheet.absoluteFill}
            />
          </View>
        ) : null}

        <ScrollView contentContainerStyle={{ padding: 20 * k, paddingTop: 14 * k, paddingBottom: bottomPad }} showsVerticalScrollIndicator={false}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 * k }}>
            <Pressable
              hitSlop={10}
              onPress={() => { setBlendSearchQ(''); setDetailPlaylistId(null); }}
              style={({ pressed }) => [
                s.detailBackBtn,
                { width: 42 * k, height: 42 * k, borderRadius: 21 * k },
                pressed && { opacity: 0.8 },
              ]}
            >
              <Svg width={20 * k} height={20 * k} viewBox="0 0 24 24">
                <Path d="M15 5l-7 7 7 7" stroke="#FFFFFF" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" fill="none" />
              </Svg>
            </Pressable>
            <View style={{ flexDirection: 'row', gap: 8 * k }}>
              <Pressable
                onPress={() => void refreshSharedBlend(activeBlend.code).then(() => useUi.getState().showToast('Synced'))}
                style={({ pressed }) => [
                  { paddingHorizontal: 14 * k, height: 38 * k, borderRadius: 999, backgroundColor: 'rgba(255,255,255,0.10)', justifyContent: 'center' },
                  pressed && { opacity: 0.75 },
                ]}
              >
                <Text style={{ fontFamily: FONT_SEMI, fontSize: 12.5 * k, color: '#FFFFFF' }}>Sync</Text>
              </Pressable>
              <Pressable
                onPress={() => setInviteStoryOpen(true)}
                style={({ pressed }) => [
                  { paddingHorizontal: 14 * k, height: 38 * k, borderRadius: 999, backgroundColor: 'rgba(250,36,60,0.22)', borderWidth: 1, borderColor: 'rgba(250,36,60,0.45)', justifyContent: 'center' },
                  pressed && { opacity: 0.75 },
                ]}
              >
                <Text style={{ fontFamily: FONT_SEMI, fontSize: 12.5 * k, color: '#FFFFFF' }}>Invite</Text>
              </Pressable>
              <Pressable
                onPress={shareBlendInvite}
                style={({ pressed }) => [
                  { paddingHorizontal: 14 * k, height: 38 * k, borderRadius: 999, backgroundColor: 'rgba(255,196,106,0.2)', borderWidth: 1, borderColor: 'rgba(255,196,106,0.4)', justifyContent: 'center' },
                  pressed && { opacity: 0.75 },
                ]}
              >
                <Text style={{ fontFamily: FONT_SEMI, fontSize: 12.5 * k, color: '#FFE08A' }}>{`Code: ${activeBlend.code}`}</Text>
              </Pressable>
              <InviteStoryModal
                visible={inviteStoryOpen}
                blend={activeBlend}
                onClose={() => setInviteStoryOpen(false)}
              />
            </View>
          </View>

          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 * k, marginBottom: 14 * k }}>
            <View style={{ flex: 1 }}>
              <Text style={{ fontFamily: FONT_BOLD, fontSize: 28 * k, color: '#FFFFFF' }}>{activeBlend.name}</Text>
              <Text style={{ fontFamily: FONT_MED, fontSize: 13 * k, color: '#FFE08A', marginTop: 2 * k }}>
                {`Shared with ${activeBlend.members.join(', ')} · ${activeBlend.songs.length} songs`}
              </Text>
            </View>
            {activeBlend.songs.length > 0 && (
              <Pressable
                onPress={() => playSong(activeBlend.songs[0], activeBlend.songs, activeBlend.name)}
                style={({ pressed }) => [
                  { backgroundColor: '#FFFFFF', borderRadius: 999, paddingHorizontal: 18 * k, height: 40 * k, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 6 * k },
                  pressed && { opacity: 0.85 },
                ]}
              >
                <Svg width={12 * k} height={12 * k} viewBox="0 0 24 24">
                  <Polygon points="2,2 22,12 2,22" fill="#111111" />
                </Svg>
                <Text style={{ fontFamily: FONT_SEMI, fontSize: 13.5 * k, color: '#111111' }}>Play</Text>
              </Pressable>
            )}
          </View>

          {/* Add song directly to shared blend */}
          <TextInput
            value={blendSearchQ}
            onChangeText={setBlendSearchQ}
            placeholder="Search a song to add for both of you…"
            placeholderTextColor="rgba(255,255,255,0.4)"
            style={{
              fontFamily: FONT_MED,
              fontSize: 14 * k,
              color: '#FFFFFF',
              paddingHorizontal: 14 * k,
              height: 42 * k,
              borderRadius: 12 * k,
              backgroundColor: 'rgba(255,255,255,0.08)',
              borderWidth: 1,
              borderColor: 'rgba(255,255,255,0.14)',
              marginBottom: 12 * k,
            }}
          />

          {blendSearchRes.length > 0 && (
            <View style={{ marginBottom: 16 * k, gap: 6 * k, backgroundColor: 'rgba(255,255,255,0.04)', borderRadius: 14 * k, padding: 10 * k }}>
              {blendSearchRes.map((item) => (
                <View key={`bs-${item.id}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 * k, paddingVertical: 4 * k }}>
                  <Image source={item.artwork ? { uri: item.artwork } : undefined} style={{ width: 38 * k, height: 38 * k, borderRadius: 8 * k }} contentFit="cover" />
                  <View style={{ flex: 1 }}>
                    <Text numberOfLines={1} style={{ fontFamily: FONT_SEMI, fontSize: 13.5 * k, color: '#FFFFFF' }}>{item.title}</Text>
                    <Text numberOfLines={1} style={{ fontFamily: FONT_MED, fontSize: 12 * k, color: '#8E8E93' }}>{item.artist}</Text>
                  </View>
                  <Pressable
                    onPress={() => {
                      void addSongToSharedBlend(activeBlend.code, item).then(
                        () => { setBlendSearchQ(''); useUi.getState().showToast(`Added "${item.title}" for both!`); },
                        () => useUi.getState().showToast('Could not add song'),
                      );
                    }}
                    style={{ backgroundColor: '#FFFFFF', paddingHorizontal: 12 * k, paddingVertical: 6 * k, borderRadius: 999 }}
                  >
                    <Text style={{ fontFamily: FONT_SEMI, fontSize: 12 * k, color: '#111111' }}>Add</Text>
                  </Pressable>
                </View>
              ))}
            </View>
          )}

          {activeBlend.songs.length === 0 ? (
            <Text style={{ fontFamily: FONT_MED, fontSize: 14 * k, color: '#8E8E93', textAlign: 'center', marginTop: 28 * k }}>
              No songs yet — search above or use ⋯ → Add to playlist from anywhere!
            </Text>
          ) : (
            activeBlend.songs.map((song) => (
              <View key={`sb-${song.id}`} style={{ marginBottom: 4 * k }}>
                <SongListRow song={song} queue={activeBlend.songs} from={activeBlend.name} onOptions={setSelectedSong} />
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 64 * k, marginTop: -4 * k, marginBottom: 6 * k }}>
                  <Text style={{ fontFamily: FONT_MED, fontSize: 11 * k, color: 'rgba(255,224,138,0.72)' }}>
                    {song.addedBy ? `Added by ${song.addedBy}` : 'Shared track'}
                  </Text>
                  <Pressable onPress={() => void removeSongFromSharedBlend(activeBlend.code, song.id)}>
                    <Text style={{ fontFamily: FONT_MED, fontSize: 11 * k, color: '#FF6961' }}>Remove</Text>
                  </Pressable>
                </View>
              </View>
            ))
          )}

          <Pressable
            onPress={() => {
              leaveSharedBlend(activeBlend.code);
              setDetailPlaylistId(null);
              useUi.getState().showToast('Removed shared blend from device');
            }}
            style={{ marginTop: 24 * k, alignSelf: 'center', paddingHorizontal: 16 * k, paddingVertical: 8 * k, borderRadius: 999, backgroundColor: 'rgba(255,69,58,0.14)' }}
          >
            <Text style={{ fontFamily: FONT_SEMI, fontSize: 12.5 * k, color: '#FF6961' }}>Leave Shared Blend</Text>
          </Pressable>
        </ScrollView>
        <OptionsSheet song={selectedSong} onClose={() => setSelectedSong(null)} />
        {detailPlaylist && (
          <ShareCardModal
            visible={playlistShareOpen}
            onClose={() => setPlaylistShareOpen(false)}
            payload={{
              kind: 'playlist',
              title: detailPlaylist.name,
              subtitle: `${detailSongs.length} songs`,
              artwork: detailArtwork,
              url: `https://armaansidhus69.github.io/punjabi-beats/app/playlist/${encodeURIComponent(detailPlaylist.id)}`,
            }}
          />
        )}
      </View>
    );
  }

  if (detailPlaylistId === '__recent__') {
    const recentGroups = groupRecentByDay(recent, recentSort);
    const flatRecent = recentGroups.flatMap((g) => g.songs);
    const recentCover = flatRecent.find((song) => song.artwork)?.artwork;
    return (
      <View style={s.scroll} testID="recent-detail-view">
        {recentCover ? (
          <View style={{ position: 'absolute', left: 0, right: 0, top: 0, height: 340 * k, overflow: 'hidden' }} pointerEvents="none">
            <Image source={{ uri: recentCover }} style={StyleSheet.absoluteFill} contentFit="cover" />
            <BlurView intensity={60} tint="dark" style={StyleSheet.absoluteFill} />
            <LinearGradient
              colors={['rgba(24,18,14,0.35)', 'rgba(14,10,8,0.78)', '#000000']}
              locations={[0, 0.55, 1]}
              style={StyleSheet.absoluteFill}
            />
          </View>
        ) : null}

        <ScrollView contentContainerStyle={{ padding: 20 * k, paddingTop: 14 * k, paddingBottom: bottomPad }} showsVerticalScrollIndicator={false}>
          <Pressable
            hitSlop={10}
            testID="recent-detail-back"
            onPress={() => setDetailPlaylistId(null)}
            style={({ pressed }) => [
              s.detailBackBtn,
              { width: 42 * k, height: 42 * k, borderRadius: 21 * k, marginBottom: 16 * k },
              pressed && { opacity: 0.8 },
            ]}
          >
            <Svg width={20 * k} height={20 * k} viewBox="0 0 24 24">
              <Path d="M15 5l-7 7 7 7" stroke="#FFFFFF" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" fill="none" />
            </Svg>
          </Pressable>

          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 * k, marginBottom: 14 * k }}>
            <View style={{ flex: 1 }}>
              <Text style={{ fontFamily: FONT_BOLD, fontSize: 28 * k, color: '#FFFFFF' }}>Recently Played</Text>
              <Text style={{ fontFamily: FONT_MED, fontSize: 13 * k, color: '#8E8E93', marginTop: 2 * k }}>
                {`${flatRecent.length} ${flatRecent.length === 1 ? 'song' : 'songs'} · Day-wise history`}
              </Text>
            </View>
            {flatRecent.length > 0 && (
              <Pressable
                onPress={() => playSong(flatRecent[0], flatRecent, 'Recently Played')}
                style={({ pressed }) => [
                  { backgroundColor: '#FFFFFF', borderRadius: 999, paddingHorizontal: 18 * k, height: 40 * k, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 6 * k },
                  pressed && { opacity: 0.85 },
                ]}
              >
                <Svg width={12 * k} height={12 * k} viewBox="0 0 24 24">
                  <Polygon points="2,2 22,12 2,22" fill="#111111" />
                </Svg>
                <Text style={{ fontFamily: FONT_SEMI, fontSize: 13.5 * k, color: '#111111' }}>Play</Text>
              </Pressable>
            )}
          </View>

          {/* First played / Last played sort pills */}
          <View style={{ flexDirection: 'row', gap: 8 * k, marginBottom: 20 * k }}>
            {(
              [
                ['last_played', 'Last played'],
                ['first_played', 'First played'],
              ] as const
            ).map(([mode, label]) => {
              const active = recentSort === mode;
              return (
                <Pressable
                  key={mode}
                  testID={`recent-sort-${mode}`}
                  onPress={() => setRecentSort(mode)}
                  style={{
                    paddingHorizontal: 14 * k,
                    paddingVertical: 8 * k,
                    borderRadius: 999,
                    backgroundColor: active ? '#FFFFFF' : 'rgba(255,255,255,0.08)',
                  }}
                >
                  <Text style={{ fontFamily: FONT_SEMI, fontSize: 13 * k, color: active ? '#111111' : '#FFFFFF' }}>{label}</Text>
                </Pressable>
              );
            })}
          </View>

          {recentGroups.length === 0 ? (
            <Text style={{ fontFamily: FONT_MED, fontSize: 14 * k, color: '#8E8E93', textAlign: 'center', marginTop: 32 * k }}>
              Play any song to build your listening history.
            </Text>
          ) : (
            recentGroups.map((group) => (
              <View key={group.key} style={{ marginBottom: 22 * k }}>
                <Text style={{ fontFamily: FONT_SEMI, fontSize: 16 * k, color: '#FFE08A', marginBottom: 8 * k }}>
                  {group.label} ({group.songs.length})
                </Text>
                {group.songs.map((song) => (
                  <SongListRow key={`${group.key}-${song.id}`} song={song} queue={flatRecent} from="Recently Played" onOptions={setSelectedSong} />
                ))}
              </View>
            ))
          )}
        </ScrollView>
        <OptionsSheet song={selectedSong} onClose={() => setSelectedSong(null)} />
        {detailPlaylist && (
          <ShareCardModal
            visible={playlistShareOpen}
            onClose={() => setPlaylistShareOpen(false)}
            payload={{
              kind: 'playlist',
              title: detailPlaylist.name,
              subtitle: `${detailSongs.length} songs`,
              artwork: detailArtwork,
              url: `https://armaansidhus69.github.io/punjabi-beats/app/playlist/${encodeURIComponent(detailPlaylist.id)}`,
            }}
          />
        )}
      </View>
    );
  }

  if (detailPlaylist) {
    return (
      <View style={s.scroll} testID="playlist-detail-view">
        {/* Blurred cover atmosphere at the top fading smoothly into black */}
        {detailArtwork ? (
          <View style={{ position: 'absolute', left: 0, right: 0, top: 0, height: 430 * k, overflow: 'hidden' }} pointerEvents="none">
            <Image source={{ uri: detailArtwork }} style={StyleSheet.absoluteFill} contentFit="cover" />
            <BlurView intensity={60} tint="dark" style={StyleSheet.absoluteFill} />
            <LinearGradient
              colors={['rgba(24,18,14,0.35)', 'rgba(14,10,8,0.78)', '#000000']}
              locations={[0, 0.55, 1]}
              style={StyleSheet.absoluteFill}
            />
          </View>
        ) : null}

        {/* Floating header row: translucent back circle + actions pill */}
        <View style={{ position: 'absolute', top: 10 * k, left: 16 * k, right: 16 * k, zIndex: 10, flexDirection: 'row', alignItems: 'center', gap: 10 * k }}>
          <Pressable
            hitSlop={10}
            testID="detail-back"
            onPress={() => setDetailPlaylistId(null)}
            style={({ pressed }) => [
              s.detailBackBtn,
              { width: 42 * k, height: 42 * k, borderRadius: 21 * k },
              pressed && { opacity: 0.8 },
            ]}
          >
            <Svg width={20 * k} height={20 * k} viewBox="0 0 24 24">
              <Path d="M15 5l-7 7 7 7" stroke="#FFFFFF" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" fill="none" />
            </Svg>
          </Pressable>
          {listSearchOpen && (
            <Pressable
              testID="detail-header-play"
              onPress={() => playDetail(filteredSongs[0], filteredSongs.length ? filteredSongs : sortedDetailSongs)}
              style={({ pressed }) => [
                { backgroundColor: '#FFFFFF', borderRadius: 999, paddingHorizontal: 16 * k, height: 42 * k, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 6 * k },
                pressed && { opacity: 0.85 },
              ]}
            >
              <Svg width={13 * k} height={13 * k} viewBox="0 0 24 24">
                <Polygon points="2,2 22,12 2,22" fill="#111111" />
              </Svg>
              <Text style={{ fontFamily: FONT_SEMI, fontSize: 15 * k, color: '#111111' }}>Play</Text>
            </Pressable>
          )}
          <View style={{ flex: 1 }} />
          <View style={[s.detailActionsPill, { height: 42 * k, borderRadius: 21 * k, paddingHorizontal: 14 * k, gap: 18 * k }]}>
            <Pressable
              hitSlop={10}
              testID="detail-search-toggle"
              onPress={() => {
                if (listSearchOpen) setListSearch('');
                setListSearchOpen(!listSearchOpen);
              }}
            >
              {listSearchOpen ? (
                <Svg width={19 * k} height={19 * k} viewBox="0 0 24 24">
                  <Path d="M6 6l12 12M18 6L6 18" stroke="#FFFFFF" strokeWidth={2.2} strokeLinecap="round" />
                </Svg>
              ) : (
                <Svg width={19 * k} height={19 * k} viewBox="0 0 24 24">
                  <Circle cx={11} cy={11} r={6.5} stroke="#FFFFFF" strokeWidth={2} fill="none" />
                  <Path d="M16 16l5 5" stroke="#FFFFFF" strokeWidth={2} strokeLinecap="round" />
                </Svg>
              )}
            </Pressable>
            <Pressable
              hitSlop={11}
              testID="detail-sort-toggle"
              accessibilityRole="button"
              accessibilityLabel="Sort playlist"
              accessibilityState={{ expanded: sortOpen }}
              onFocus={() => setSortToggleFocused(true)}
              onBlur={() => setSortToggleFocused(false)}
              onPress={() => {
                setMenuOpen(false);
                setSortOpen((v) => !v);
              }}
              style={({ pressed }) => [
                { padding: 3 * k, marginHorizontal: -3 * k, borderRadius: 999 },
                sortToggleFocused && { backgroundColor: 'rgba(255,255,255,0.18)' },
                pressed && { opacity: 0.7 },
              ]}
            >
              <Svg width={19 * k} height={19 * k} viewBox="0 0 24 24">
                <Path d="M4 6h16M4 12h10M4 18h6" stroke="#FFFFFF" strokeWidth={2} strokeLinecap="round" />
              </Svg>
            </Pressable>
            <Pressable
              hitSlop={10}
              testID="detail-menu-toggle"
              onPress={() => {
                setSortOpen(false);
                setMenuOpen((v) => !v);
              }}
            >
              <Svg width={19 * k} height={19 * k} viewBox="0 0 24 24">
                <Circle cx={5} cy={12} r={1.9} fill="#FFFFFF" />
                <Circle cx={12} cy={12} r={1.9} fill="#FFFFFF" />
                <Circle cx={19} cy={12} r={1.9} fill="#FFFFFF" />
              </Svg>
            </Pressable>
          </View>
        </View>

        <FlatList
          data={filteredSongs}
          keyExtractor={(item, idx) => `${item.id}-${idx}`}
          initialNumToRender={16}
          maxToRenderPerBatch={20}
          windowSize={7}
          removeClippedSubviews={Platform.OS !== 'web'}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ paddingHorizontal: 20 * k, paddingTop: listSearchOpen ? 64 * k : 18 * k, paddingBottom: bottomPad }}
          ListHeaderComponent={
            <View style={{ alignItems: 'center', paddingBottom: 18 * k }}>
              {dlJob && dlJob.playlistId === detailPlaylist.id && (
                <View
                  testID="download-progress-banner"
                  style={{
                    alignSelf: 'stretch',
                    borderRadius: 12 * k,
                    borderWidth: 1,
                    borderColor: 'rgba(255,255,255,0.14)',
                    backgroundColor: 'rgba(255,255,255,0.06)',
                    padding: 12 * k,
                    marginBottom: 16 * k,
                  }}
                >
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 * k }}>
                    <Text
                      numberOfLines={1}
                      style={{ flex: 1, fontFamily: FONT_SEMI, fontSize: 13 * k, color: '#FFFFFF' }}
                    >
                      {`Downloading ${dlJob.done + dlJob.failed}/${dlJob.total}${dlJob.currentTitle ? ` · ${dlJob.currentTitle}` : ''}`}
                    </Text>
                    <Pressable
                      testID="download-cancel"
                      onPress={() => useDownloads.getState().cancelDownload()}
                      style={({ pressed }) => [
                        {
                          paddingHorizontal: 12 * k,
                          height: 28 * k,
                          borderRadius: 999,
                          backgroundColor: 'rgba(255,255,255,0.10)',
                          alignItems: 'center',
                          justifyContent: 'center',
                        },
                        pressed && { opacity: 0.7 },
                      ]}
                    >
                      <Text style={{ fontFamily: FONT_SEMI, fontSize: 12 * k, color: '#FFFFFF' }}>Cancel</Text>
                    </Pressable>
                  </View>
                  <View
                    style={{
                      height: 4 * k,
                      borderRadius: 2 * k,
                      backgroundColor: 'rgba(255,255,255,0.15)',
                      marginTop: 8 * k,
                      overflow: 'hidden',
                    }}
                  >
                    <View
                      style={{
                        height: '100%',
                        width: `${Math.round(((dlJob.done + dlJob.failed) / Math.max(dlJob.total, 1)) * 100)}%`,
                        borderRadius: 2 * k,
                        backgroundColor: '#FFFFFF',
                      }}
                    />
                  </View>
                </View>
              )}
              {listSearchOpen && (
                <View style={[s.detailSearchBar, { alignSelf: 'stretch', marginBottom: 16 * k, borderRadius: 999, height: 46 * k, paddingHorizontal: 16 * k, gap: 10 * k }]}>
                  <Svg width={18 * k} height={18 * k} viewBox="0 0 24 24">
                    <Circle cx={11} cy={11} r={6.5} stroke="#8E8E93" strokeWidth={2} fill="none" />
                    <Path d="M16 16l5 5" stroke="#8E8E93" strokeWidth={2} strokeLinecap="round" />
                  </Svg>
                  <TextInput
                    testID="detail-search-input"
                    value={listSearch}
                    onChangeText={setListSearch}
                    placeholder="Search this list"
                    placeholderTextColor="#8E8E93"
                    autoFocus
                    style={{ flex: 1, fontFamily: FONT_MED, fontSize: 15 * k, color: '#FFFFFF' }}
                  />
                  {listSearch.length > 0 && (
                    <Pressable hitSlop={10} onPress={() => setListSearch('')}>
                      <Svg width={18 * k} height={18 * k} viewBox="0 0 24 24">
                        <Path d="M6 6l12 12M18 6L6 18" stroke="#8E8E93" strokeWidth={2.2} strokeLinecap="round" />
                      </Svg>
                    </Pressable>
                  )}
                </View>
              )}

              <View
                style={[
                  s.detailCover,
                  {
                    width: Math.min(width, 520) * 0.68,
                    height: Math.min(width, 520) * 0.68,
                    borderRadius: 16 * k,
                  },
                ]}
              >
                {detailArtwork ? (
                  <Image source={{ uri: detailArtwork }} style={StyleSheet.absoluteFill} contentFit="cover" />
                ) : (
                  <Svg width={44 * k} height={44 * k} viewBox="0 0 24 24">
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
              </View>
              <Text numberOfLines={2} style={{ fontFamily: FONT_BOLD, fontSize: 24 * k, color: '#FFFFFF', textAlign: 'center', marginTop: 18 * k }}>
                {detailPlaylist.name}
              </Text>
              <Text style={{ fontFamily: FONT_MED, fontSize: 15.5 * k, color: 'rgba(255,255,255,0.85)', textAlign: 'center', marginTop: 6 * k }}>
                {`${detailSongs.length.toLocaleString()} songs, On this device`}
              </Text>
              {collabInviteEnabled && (() => {
                const members = collabRecords[detailPlaylist.id]?.members ?? [];
                const emptyState = getInviteEmptyState(members);
                return (
                  <Pressable
                    testID="detail-collab-empty-state"
                    onPress={() => router.push({ pathname: '/collaboration-story', params: { playlistId: detailPlaylist.id } })}
                    style={({ pressed }) => [
                      {
                        marginTop: 10 * k,
                        paddingHorizontal: 14 * k,
                        paddingVertical: 7 * k,
                        borderRadius: 999,
                        backgroundColor: 'rgba(255,255,255,0.08)',
                        borderWidth: 1,
                        borderColor: 'rgba(255,255,255,0.14)',
                      },
                      pressed && { opacity: 0.78 },
                    ]}
                  >
                    <Text style={{ fontFamily: FONT_MED, fontSize: 12 * k, color: emptyState.isEmpty ? '#8E8E93' : '#FFE08A' }}>
                      {emptyState.isEmpty ? `${emptyState.title} · Invite collaborators` : emptyState.title}
                    </Text>
                  </Pressable>
                );
              })()}
              <Text style={{ fontFamily: FONT_MED, fontSize: 12.5 * k, color: '#8E8E93', textAlign: 'center', marginTop: 4 * k }}>
                {`Playlist · ${detailSongs.length.toLocaleString()} Tracks · ${totalLabel}`}
              </Text>
              <View style={{ flexDirection: 'row', alignSelf: 'stretch', gap: 12 * k, marginTop: 20 * k }}>
                <Pressable
                  testID="detail-play"
                  onPress={() => playDetail(filteredSongs[0], filteredSongs.length ? filteredSongs : sortedDetailSongs)}
                  style={({ pressed }) => [
                    s.detailPlayPill,
                    { flex: 1, height: 50 * k, borderRadius: 25 * k, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 * k },
                    pressed && { opacity: 0.85 },
                  ]}
                >
                  <Svg width={15 * k} height={15 * k} viewBox="0 0 24 24">
                    <Polygon points="4,2 22,12 4,22" fill="#111111" />
                  </Svg>
                  <Text style={{ fontFamily: FONT_SEMI, fontSize: 16.5 * k, color: '#111111' }}>Play</Text>
                </Pressable>
                <Pressable
                  testID="detail-shuffle"
                  onPress={shuffleDetail}
                  style={({ pressed }) => [
                    s.detailShufflePill,
                    { flex: 1, height: 50 * k, borderRadius: 25 * k, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 * k },
                    pressed && { opacity: 0.85 },
                  ]}
                >
                  <Svg width={18 * k} height={18 * k} viewBox="0 0 24 24">
                    <Path d="M16 4h4v4M20 4l-6.5 6.5M4 20L20 4" stroke="#FFFFFF" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" fill="none" />
                    <Path d="M4 4h3c2 0 3.5 1 4.5 2.5M20 20h-4M20 16v4" stroke="#FFFFFF" strokeWidth={2} strokeLinecap="round" fill="none" />
                  </Svg>
                  <Text style={{ fontFamily: FONT_SEMI, fontSize: 16.5 * k, color: '#FFFFFF' }}>Shuffle</Text>
                </Pressable>
              </View>
            </View>
          }
          ListEmptyComponent={
            <Text style={{ fontFamily: FONT_MED, fontSize: 14 * k, color: '#8E8E93', textAlign: 'center', paddingTop: 24 * k }}>
              {listSearchQuery ? 'No matches in this list' : 'No songs yet'}
            </Text>
          }
          renderItem={({ item }) => (
            <SongListRow
              song={item}
              queue={filteredSongs.length ? filteredSongs : sortedDetailSongs}
              from={detailPlaylist.name}
              onOptions={setSelectedSong}
              showDuration
            />
          )}
        />

        {/* Sort popover overlay */}
        {sortOpen && (
          <View style={[StyleSheet.absoluteFill, { zIndex: 30 }]} pointerEvents="box-none">
            <Pressable
              testID="detail-sort-backdrop"
              accessibilityRole="button"
              accessibilityLabel="Dismiss sort menu"
              onPress={() => setSortOpen(false)}
              style={StyleSheet.absoluteFill}
            />
            <View
              testID="detail-sort-menu"
              style={{
                position: 'absolute',
                top: 58 * k,
                right: 16 * k,
                width: 256 * k,
                borderRadius: 20 * k,
                overflow: 'hidden',
                backgroundColor: 'rgba(28,28,32,0.86)',
                borderWidth: 1,
                borderColor: 'rgba(255,255,255,0.14)',
              }}
            >
              <BlurView intensity={60} tint="dark" style={StyleSheet.absoluteFill} />
              {PLAYLIST_SORT_OPTIONS.map((option) => {
                const active = sortMode === option.mode;
                const focused = focusedSortMode === option.mode;
                return (
                  <Pressable
                    key={option.mode}
                    testID={`detail-sort-${option.mode}`}
                    accessibilityRole="button"
                    accessibilityLabel={option.label}
                    accessibilityState={{ selected: active }}
                    {...tvPreferredFocus(active)}
                    onFocus={() => setFocusedSortMode(option.mode)}
                    onBlur={() => setFocusedSortMode((cur) => (cur === option.mode ? null : cur))}
                    onPress={() => {
                      setPlaylistSortMode(detailPlaylist.id, option.mode);
                      setSortOpen(false);
                    }}
                    style={({ pressed }) => [
                      {
                        height: 50 * k,
                        paddingHorizontal: 20 * k,
                        flexDirection: 'row',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                      },
                      focused && { backgroundColor: 'rgba(255,255,255,0.12)' },
                      pressed && { backgroundColor: 'rgba(255,255,255,0.08)' },
                    ]}
                  >
                    <Text
                      numberOfLines={1}
                      style={{ fontFamily: FONT_MED, fontSize: 15.5 * k, color: '#FFFFFF', flexShrink: 1 }}
                    >
                      {option.label}
                    </Text>
                    {active && (
                      <Svg testID={`detail-sort-check-${option.mode}`} width={18 * k} height={18 * k} viewBox="0 0 24 24">
                        <Path
                          d="M5 12.5l4.5 4.5L19 7.5"
                          stroke="#FFFFFF"
                          strokeWidth={2.2}
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          fill="none"
                        />
                      </Svg>
                    )}
                  </Pressable>
                );
              })}
            </View>
          </View>
        )}

        {/* ⋯ menu overlay */}
        {menuOpen && (
          <Pressable accessibilityLabel="Dismiss menu" onPress={() => setMenuOpen(false)} style={[StyleSheet.absoluteFill, { zIndex: 30 }]}>
            <BlurView intensity={30} tint="dark" style={StyleSheet.absoluteFill} />
            <View
              testID="detail-menu"
              style={{
                position: 'absolute',
                top: 62 * k,
                right: 16 * k,
                width: 260 * k,
                borderRadius: 20 * k,
                overflow: 'hidden',
                backgroundColor: 'rgba(30,30,34,0.85)',
                borderWidth: 1,
                borderColor: 'rgba(255,255,255,0.14)',
              }}
            >
              <BlurView intensity={60} tint="dark" style={StyleSheet.absoluteFill} />
              {(
                [
                  ['playnext', 'Play next', (c: string) => <Svg width={19 * k} height={19 * k} viewBox="0 0 24 24"><Path d="M3 6h12M3 12h9M3 18h6" stroke={c} strokeWidth={2} strokeLinecap="round" /><Path d="M17 10v9M13.5 15.5L17 19l3.5-3.5" stroke={c} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" fill="none" /></Svg>],
                  ['queue', 'Add to queue', (c: string) => <Svg width={19 * k} height={19 * k} viewBox="0 0 24 24"><Path d="M3 6h12M3 12h9M3 18h6" stroke={c} strokeWidth={2} strokeLinecap="round" /><Path d="M18 8v8M14 12h8" stroke={c} strokeWidth={2} strokeLinecap="round" /></Svg>],
                  ['download', 'Download all', (c: string) => <Svg width={19 * k} height={19 * k} viewBox="0 0 24 24"><Circle cx={12} cy={12} r={9} stroke={c} strokeWidth={1.8} fill="none" /><Path d="M12 8v7M9 12.5l3 3 3-3" stroke={c} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" fill="none" /></Svg>],
                  ['pin', detailPlaylist.pinned ? 'Unpin' : 'Pin', (c: string) => <Svg width={19 * k} height={19 * k} viewBox="0 0 24 24"><Path d="M9 3h6l1 7 3 3H5l3-3z" stroke={c} strokeWidth={1.8} strokeLinejoin="round" fill={detailPlaylist.pinned ? c : 'none'} /><Path d="M12 13v7" stroke={c} strokeWidth={1.8} strokeLinecap="round" /></Svg>],
                  ['share', 'Share playlist', (c: string) => <Svg width={19 * k} height={19 * k} viewBox="0 0 24 24"><Path d="M4 12v7a2 2 0 002 2h12a2 2 0 002-2v-7M16 6l-4-4-4 4M12 2v13" stroke={c} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" fill="none" /></Svg>],
                  ...(collabInviteEnabled
                    ? ([['invite', 'Invite collaborators', (c: string) => <Svg width={19 * k} height={19 * k} viewBox="0 0 24 24"><Circle cx={9} cy={8} r={3.5} stroke={c} strokeWidth={1.8} fill="none" /><Path d="M3 19c0-3.3 2.7-6 6-6s6 2.7 6 6M19 8v6M16 11h6" stroke={c} strokeWidth={1.8} strokeLinecap="round" fill="none" /></Svg>]] as const)
                    : []),
                  ...(customCoverEnabled
                    ? ([['cover', 'Choose cover image', (c: string) => <Svg width={19 * k} height={19 * k} viewBox="0 0 24 24"><Path d="M4 5h16a1 1 0 011 1v12a1 1 0 01-1 1H4a1 1 0 01-1-1V6a1 1 0 011-1z" stroke={c} strokeWidth={1.8} fill="none" /><Circle cx={8.5} cy={10} r={1.5} fill={c} /><Path d="M21 15l-5-5L6 19" stroke={c} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" fill="none" /></Svg>]] as const)
                    : []),
                  ...(customCoverEnabled && detailPlaylist.customCoverUri
                    ? ([['reset_cover', 'Reset cover', (c: string) => <Svg width={19 * k} height={19 * k} viewBox="0 0 24 24"><Path d="M3 12a9 9 0 103-6.7L3 8" stroke={c} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" fill="none" /><Path d="M3 3v5h5" stroke={c} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" fill="none" /></Svg>]] as const)
                    : []),
                  ['rename', 'Rename', (c: string) => <Svg width={19 * k} height={19 * k} viewBox="0 0 24 24"><Path d="M4 20h4L20 8l-4-4L4 16v4z" stroke={c} strokeWidth={1.8} strokeLinejoin="round" fill="none" /></Svg>],
                  ['delete', 'Delete playlist', (c: string) => <Svg width={19 * k} height={19 * k} viewBox="0 0 24 24"><Path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" stroke={c} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" fill="none" /></Svg>],
                ] as const
              ).map(([action, label, icon]) => (
                <Pressable
                  key={action}
                  testID={`detail-menu-${action}`}
                  onPress={() => menuAction(action)}
                  style={({ pressed }) => [
                    { flexDirection: 'row', alignItems: 'center', gap: 14 * k, paddingHorizontal: 18 * k, height: 52 * k },
                    pressed && { opacity: 0.7 },
                  ]}
                >
                  {icon('#FFFFFF')}
                  <Text style={{ fontFamily: FONT_MED, fontSize: 15 * k, color: '#FFFFFF' }}>{label}</Text>
                </Pressable>
              ))}
            </View>
          </Pressable>
        )}

        {/* Rename dialog */}
        <Modal visible={renameOpen} transparent animationType="fade" onRequestClose={() => setRenameOpen(false)}>
          <View style={s.detailDialogBackdrop}>
            <View style={[s.detailDialogCard, { borderRadius: 20 * k, padding: 20 * k, width: Math.min(width, 520) * 0.86 }]}>
              <Text style={{ fontFamily: FONT_BOLD, fontSize: 17 * k, color: '#FFFFFF' }}>Rename playlist</Text>
              <TextInput
                testID="detail-rename-input"
                value={renameText}
                onChangeText={setRenameText}
                style={{ fontFamily: FONT_MED, fontSize: 15 * k, color: '#FFFFFF', marginTop: 14 * k, paddingHorizontal: 14 * k, height: 44 * k, borderRadius: 12 * k }}
                placeholder="Playlist name"
                placeholderTextColor="#8E8E93"
                autoFocus
              />
              <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 10 * k, marginTop: 16 * k }}>
                <Pressable onPress={() => setRenameOpen(false)} style={[s.detailDialogBtn, { paddingHorizontal: 14 * k, height: 36 * k, borderRadius: 999 }]}>
                  <Text style={{ fontFamily: FONT_SEMI, fontSize: 13.5 * k, color: '#FFFFFF' }}>Cancel</Text>
                </Pressable>
                <Pressable
                  testID="detail-rename-save"
                  onPress={() => {
                    if (detailPlaylist && renameText.trim()) {
                      useLibrary.getState().renamePlaylist(detailPlaylist.id, renameText.trim());
                    }
                    setRenameOpen(false);
                  }}
                  style={[s.detailDialogConfirm, { paddingHorizontal: 14 * k, height: 36 * k, borderRadius: 999 }]}
                >
                  <Text style={{ fontFamily: FONT_SEMI, fontSize: 13.5 * k, color: '#111111' }}>Save</Text>
                </Pressable>
              </View>
            </View>
          </View>
        </Modal>

        {/* Delete confirm dialog */}
        <Modal visible={confirmDetailDelete} transparent animationType="fade" onRequestClose={() => setConfirmDetailDelete(false)}>
          <View style={s.detailDialogBackdrop}>
            <View style={[s.detailDialogCard, { borderRadius: 20 * k, padding: 20 * k, width: Math.min(width, 520) * 0.86 }]}>
              <Text style={{ fontFamily: FONT_BOLD, fontSize: 17 * k, color: '#FFFFFF' }}>Delete playlist?</Text>
              <Text style={{ fontFamily: FONT_MED, fontSize: 13.5 * k, color: '#8E8E93', marginTop: 6 * k }}>
                {`"${detailPlaylist.name}" and its ${detailSongs.length.toLocaleString()} songs will be removed from your library.`}
              </Text>
              <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 10 * k, marginTop: 16 * k }}>
                <Pressable onPress={() => setConfirmDetailDelete(false)} style={[s.detailDialogBtn, { paddingHorizontal: 14 * k, height: 36 * k, borderRadius: 999 }]}>
                  <Text style={{ fontFamily: FONT_SEMI, fontSize: 13.5 * k, color: '#FFFFFF' }}>Cancel</Text>
                </Pressable>
                <Pressable
                  testID="detail-delete-confirm"
                  onPress={() => {
                    deletePlaylist(detailPlaylist.id);
                    setConfirmDetailDelete(false);
                    setDetailPlaylistId(null);
                  }}
                  style={[s.detailDialogDelete, { paddingHorizontal: 14 * k, height: 36 * k, borderRadius: 999 }]}
                >
                  <Text style={{ fontFamily: FONT_SEMI, fontSize: 13.5 * k, color: '#FFFFFF' }}>Delete</Text>
                </Pressable>
              </View>
            </View>
          </View>
        </Modal>

        <OptionsSheet song={selectedSong} onClose={() => setSelectedSong(null)} />

      <Modal visible={createOpen} transparent animationType="fade" onRequestClose={() => setCreateOpen(false)}>
        <View style={s.detailDialogBackdrop}>
          <View style={[s.detailDialogCard, { padding: 20 * k, borderRadius: 20 * k, width: Math.min(340 * k, width - 36 * k) }]}>
            <Text style={{ fontFamily: FONT_BOLD, fontSize: 18 * k, color: '#FFFFFF', marginBottom: 12 * k }}>
              New playlist
            </Text>
            <TextInput
              testID="create-playlist-input"
              value={newPlaylistName}
              onChangeText={setNewPlaylistName}
              placeholder="Playlist name"
              placeholderTextColor="#8E8E93"
              autoFocus
              style={{
                backgroundColor: 'rgba(255,255,255,0.08)',
                color: '#FFFFFF',
                borderRadius: 12 * k,
                paddingHorizontal: 14 * k,
                paddingVertical: 11 * k,
                fontFamily: FONT_MED,
                fontSize: 14 * k,
                marginBottom: 16 * k,
              }}
            />
            <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 10 * k }}>
              <Pressable
                onPress={() => setCreateOpen(false)}
                style={[s.detailDialogBtn, { paddingHorizontal: 14 * k, height: 36 * k, borderRadius: 999 }]}
              >
                <Text style={{ fontFamily: FONT_SEMI, fontSize: 13.5 * k, color: '#FFFFFF' }}>Cancel</Text>
              </Pressable>
              <Pressable
                testID="create-playlist-confirm"
                onPress={() => {
                  const name = newPlaylistName.trim();
                  if (!name) return;
                  createPlaylist(name, []);
                  setCreateOpen(false);
                }}
                style={{
                  backgroundColor: '#FFFFFF',
                  paddingHorizontal: 16 * k,
                  height: 36 * k,
                  borderRadius: 999,
                  justifyContent: 'center',
                }}
              >
                <Text style={{ fontFamily: FONT_SEMI, fontSize: 13.5 * k, color: '#111111' }}>Create</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
      </View>
    );
  }

  if (subView === 'downloads') {
    return (
      <View style={s.scroll}>
        <FlatList
          data={downloadedSongs}
          keyExtractor={(item) => `dl-sub-${item.id}`}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ padding: 20 * k, paddingTop: 16 * k, paddingBottom: bottomPad }}
          ListHeaderComponent={
            <View style={{ marginBottom: 18 * k }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 18 * k }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 * k }}>
                  <Pressable
                    testID="downloads-back-button"
                    onPress={() => setSubView('main')}
                    style={[s.detailBackBtn, { width: 38 * k, height: 38 * k, borderRadius: 19 * k }]}
                  >
                    <Svg width={18 * k} height={18 * k} viewBox="0 0 24 24">
                      <Path d="M15 18l-6-6 6-6" stroke="#FFFFFF" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" fill="none" />
                    </Svg>
                  </Pressable>
                  <Svg width={20 * k} height={20 * k} viewBox="0 0 24 24">
                    <Path d="M12 4v11m0 0l-4-4m4 4l4-4M5 19h14" stroke="#FFFFFF" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" fill="none" />
                  </Svg>
                  <Text style={{ fontFamily: FONT_BOLD, fontSize: 22 * k, color: '#FFFFFF' }}>Downloads</Text>
                </View>
                {downloadedSongs.length > 0 && (
                  <Pressable
                    onPress={() => playSong(downloadedSongs[0], downloadedSongs, 'Downloads')}
                    style={({ pressed }) => [
                      { paddingHorizontal: 14 * k, paddingVertical: 8 * k, borderRadius: 999, backgroundColor: '#FFFFFF' },
                      pressed && { opacity: 0.8 },
                    ]}
                  >
                    <Text style={{ fontFamily: FONT_SEMI, fontSize: 13 * k, color: '#111111' }}>Play all</Text>
                  </Pressable>
                )}
              </View>
              <Text style={{ fontFamily: FONT_MED, fontSize: 13 * k, color: '#8E8E93' }}>
                {downloadedSongs.length > 0
                  ? `${downloadedSongs.length} ${downloadedSongs.length === 1 ? 'song' : 'songs'} available offline`
                  : 'No downloaded songs yet. Tap ••• on any track to download.'}
              </Text>
            </View>
          }
          renderItem={({ item }) => (
            <SongListRow song={item} queue={downloadedSongs} from="Downloads" onOptions={setSelectedSong} />
          )}
        />
        <OptionsSheet song={selectedSong} onClose={() => setSelectedSong(null)} />
      </View>
    );
  }

  if (subView === 'local') {
    return (
      <View style={s.scroll}>
        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ padding: 20 * k, paddingTop: 16 * k, paddingBottom: bottomPad }}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 22 * k }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 * k }}>
              <Pressable
                testID="local-music-back-button"
                onPress={() => setSubView('main')}
                style={[s.detailBackBtn, { width: 38 * k, height: 38 * k, borderRadius: 19 * k }]}
              >
                <Svg width={18 * k} height={18 * k} viewBox="0 0 24 24">
                  <Path d="M15 18l-6-6 6-6" stroke="#FFFFFF" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" fill="none" />
                </Svg>
              </Pressable>
              <Svg width={20 * k} height={20 * k} viewBox="0 0 24 24">
                <Path d="M3 7a2 2 0 012-2h4l2 2h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2V7z" fill="#8E8E93" />
              </Svg>
              <Text style={{ fontFamily: FONT_BOLD, fontSize: 22 * k, color: '#FFFFFF' }}>Local music</Text>
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 * k, backgroundColor: 'rgba(255,255,255,0.08)', borderRadius: 999, paddingHorizontal: 10 * k, paddingVertical: 6 * k, borderWidth: 1, borderColor: 'rgba(255,255,255,0.12)' }}>
              <Pressable onPress={() => setDetailPlaylistId('__recent__')} hitSlop={8}>
                <Svg width={18 * k} height={18 * k} viewBox="0 0 24 24">
                  <Circle cx="12" cy="12" r="9" stroke="#FFFFFF" strokeWidth={1.8} fill="none" />
                  <Path d="M12 7v5l3 2" stroke="#FFFFFF" strokeWidth={1.8} strokeLinecap="round" fill="none" />
                </Svg>
              </Pressable>
              <Pressable onPress={() => router.push('/stats')} hitSlop={8}>
                <Svg width={18 * k} height={18 * k} viewBox="0 0 24 24">
                  <Circle cx="12" cy="8" r="3.5" stroke="#FFFFFF" strokeWidth={1.8} fill="none" />
                  <Path d="M5 19c1.5-3 4-4.5 7-4.5s5.5 1.5 7 4.5" stroke="#FFFFFF" strokeWidth={1.8} strokeLinecap="round" fill="none" />
                </Svg>
              </Pressable>
            </View>
          </View>

          <Section title="On Device" k={k}>
            {onDevicePlaylists.length === 0 && downloadedSongs.length === 0 ? (
              <Text style={{ fontFamily: FONT_MED, fontSize: 13 * k, color: '#8E8E93', marginBottom: 8 * k }}>
                No downloaded playlists or offline tracks on this device yet.
              </Text>
            ) : (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: tileGap }}>
                {downloadedSongs.length > 0 && (
                  <Pressable
                    onPress={() => setSubView('downloads')}
                    style={({ pressed }) => [{ width: tileWidth }, pressed && { opacity: 0.85 }]}
                  >
                    <View style={[s.tileSquare, { width: tileWidth, height: tileWidth, borderRadius: 16 * k }]}>
                      {downloadedSongs[0]?.artwork ? (
                        <Image source={{ uri: downloadedSongs[0].artwork }} style={{ width: '100%', height: '100%' }} contentFit="cover" />
                      ) : (
                        <Svg width={34 * k} height={34 * k} viewBox="0 0 24 24">
                          <Path d="M12 4v11m0 0l-4-4m4 4l4-4M5 19h14" stroke="#FFFFFF" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" fill="none" />
                        </Svg>
                      )}
                    </View>
                    <Text numberOfLines={1} style={{ fontFamily: FONT_SEMI, fontSize: 14.5 * k, color: '#FFFFFF', marginTop: 8 * k }}>
                      Downloaded Songs
                    </Text>
                    <Text numberOfLines={1} style={{ fontFamily: FONT_MED, fontSize: 12 * k, color: '#8E8E93', marginTop: 1 }}>
                      {`${downloadedSongs.length} ${downloadedSongs.length === 1 ? 'song' : 'songs'} · On this device`}
                    </Text>
                  </Pressable>
                )}
                {onDevicePlaylists.map((p) => {
                  const cover = p.customCoverUri || p.songs.find((song) => song.artwork)?.artwork;
                  return (
                    <Pressable
                      key={`local-pl-${p.id}`}
                      onPress={() => {
                        setSubView('main');
                        setDetailPlaylistId(p.id);
                      }}
                      style={({ pressed }) => [{ width: tileWidth }, pressed && { opacity: 0.85 }]}
                    >
                      <View style={[s.tileSquare, { width: tileWidth, height: tileWidth, borderRadius: 16 * k }]}>
                        {cover ? (
                          <Image source={{ uri: cover }} style={{ width: '100%', height: '100%' }} contentFit="cover" />
                        ) : (
                          <Svg width={34 * k} height={34 * k} viewBox="0 0 24 24">
                            <Path d="M9 18V5l12-2v13M9 18a2.5 2.5 0 11-5 0 2.5 2.5 0 015 0zM21 16a2.5 2.5 0 11-5 0 2.5 2.5 0 015 0z" stroke="#8E8E93" strokeWidth={1.8} fill="none" />
                          </Svg>
                        )}
                      </View>
                      <Text numberOfLines={1} style={{ fontFamily: FONT_SEMI, fontSize: 14.5 * k, color: '#FFFFFF', marginTop: 8 * k }}>
                        {p.name}
                      </Text>
                      <Text numberOfLines={1} style={{ fontFamily: FONT_MED, fontSize: 12 * k, color: '#8E8E93', marginTop: 1 }}>
                        {`${p.songs.length.toLocaleString()} songs · On this device`}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            )}
          </Section>

          <Section title="Playlists" k={k}>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: tileGap }}>
              <Pressable
                onPress={() => { setNewPlaylistName(''); setCreateOpen(true); }}
                style={({ pressed }) => [{ width: tileWidth }, pressed && { opacity: 0.8 }]}
              >
                <View style={[s.tileSquare, { width: tileWidth, height: tileWidth, borderRadius: 16 * k }]}>
                  <Svg width={36 * k} height={36 * k} viewBox="0 0 24 24">
                    <Path d="M12 5v14M5 12h14" stroke="#FFFFFF" strokeWidth={2} strokeLinecap="round" />
                  </Svg>
                </View>
                <Text numberOfLines={1} style={{ fontFamily: FONT_SEMI, fontSize: 14.5 * k, color: '#FFFFFF', marginTop: 8 * k }}>
                  New playlist
                </Text>
                <Text numberOfLines={1} style={{ fontFamily: FONT_MED, fontSize: 12 * k, color: '#8E8E93', marginTop: 1 }}>
                  Create from scratch
                </Text>
              </Pressable>

              <Pressable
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
            </View>
          </Section>
        </ScrollView>
        <OptionsSheet song={selectedSong} onClose={() => setSelectedSong(null)} />
      </View>
    );
  }

  return (
    <View style={s.scroll}>
      <FlatList
        data={[] as Song[]}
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
                  testID="library-stats-button"
                  onPress={() => router.push('/stats')}
                  style={({ pressed }) => [
                    {
                      paddingHorizontal: 14 * k,
                      paddingVertical: 8 * k,
                      borderRadius: 999,
                      backgroundColor: 'rgba(255,255,255,0.09)',
                      borderWidth: 1,
                      borderColor: 'rgba(255,255,255,0.16)',
                    },
                    pressed && { opacity: 0.75 },
                  ]}
                >
                  <Text style={{ fontFamily: FONT_SEMI, fontSize: 13 * k, color: '#FFFFFF' }}>Stats</Text>
                </Pressable>
                {wrappedEnabled && (
                  <Pressable
                    testID="library-wrapped-button"
                    onPress={() => setWrappedOpen(true)}
                    style={({ pressed }) => [
                      {
                        paddingHorizontal: 14 * k,
                        paddingVertical: 8 * k,
                        borderRadius: 999,
                        backgroundColor: 'rgba(250,36,60,0.18)',
                        borderWidth: 1,
                        borderColor: 'rgba(250,36,60,0.42)',
                      },
                      pressed && { opacity: 0.75 },
                    ]}
                  >
                    <Text style={{ fontFamily: FONT_SEMI, fontSize: 13 * k, color: '#FFFFFF' }}>Wrapped</Text>
                  </Pressable>
                )}
                <Pressable
                  testID="library-blend-button"
                  onPress={() => {
                    const firstPl = playlists[0]?.id ?? '__likes__';
                    const secondPl = playlists[1]?.id ?? (firstPl === '__likes__' ? '__recent__' : '__likes__');
                    setBlendIdA(firstPl);
                    setBlendIdB(secondPl);
                    setBlendName('Punjabi Beats Blend');
                    setBlendOpen(true);
                  }}
                  style={({ pressed }) => [
                    {
                      paddingHorizontal: 14 * k,
                      paddingVertical: 8 * k,
                      borderRadius: 999,
                      backgroundColor: 'rgba(255,196,106,0.16)',
                      borderWidth: 1,
                      borderColor: 'rgba(255,196,106,0.38)',
                    },
                    pressed && { opacity: 0.75 },
                  ]}
                >
                  <Text style={{ fontFamily: FONT_SEMI, fontSize: 13 * k, color: '#FFE08A' }}>✦ Blend</Text>
                </Pressable>
              </View>
              <WrappedStatsModal visible={wrappedOpen} onClose={() => setWrappedOpen(false)} />
            </View>

            {/* BitChord-style Horizontal Listening Experience Carousel */}
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ gap: 12 * k, paddingRight: 16 * k }}
              style={{ marginBottom: 18 * k }}
            >
              <Pressable
                testID="library-experience-card"
                onPress={() => setReplayOpen(true)}
                style={({ pressed }) => [
                  { width: Math.min(316 * k, width - 56 * k), borderRadius: 22 * k, overflow: 'hidden' },
                  pressed && { opacity: 0.9 },
                ]}
              >
                <LinearGradient
                  colors={['#908E1E', '#831B3A', '#3D0E26']}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={{ padding: 18 * k, minHeight: 168 * k, justifyContent: 'space-between' }}
                >
                  <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                    <Text style={{ fontFamily: FONT_SEMI, fontSize: 10.5 * k, letterSpacing: 1.4, color: 'rgba(255,255,255,0.88)' }}>
                      YOUR LISTENING EXPERIENCE
                    </Text>
                    <Svg width={22 * k} height={18 * k} viewBox="0 0 24 20">
                      <Path d="M4 5c4.5 2.4 11.5 2.4 16 0" stroke="#FFFFFF" strokeWidth={2.4} strokeLinecap="round" fill="none" />
                      <Path d="M3 10c5.2 2.6 12.8 2.6 18 0" stroke="#FFFFFF" strokeWidth={2.4} strokeLinecap="round" fill="none" />
                      <Path d="M4 15c4.5 2.2 11.5 2.2 16 0" stroke="#FFFFFF" strokeWidth={2.4} strokeLinecap="round" fill="none" />
                    </Svg>
                  </View>

                  <View style={{ marginVertical: 12 * k }}>
                    <Text style={{ fontFamily: FONT_BOLD, fontSize: 40 * k, lineHeight: 44 * k, color: '#FFFFFF' }}>
                      {totalMinutesListened}
                    </Text>
                    <Text style={{ fontFamily: FONT_SEMI, fontSize: 11.5 * k, letterSpacing: 1.4, color: 'rgba(255,255,255,0.85)', marginTop: 2 * k }}>
                      MINUTES LISTENED
                    </Text>
                  </View>

                  <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between' }}>
                    <View>
                      <Text style={{ fontFamily: FONT_BOLD, fontSize: 11.5 * k, letterSpacing: 1.4, color: '#FFFFFF' }}>
                        PUNJABI BEATS LISTENER
                      </Text>
                      <Text style={{ fontFamily: FONT_MED, fontSize: 11.5 * k, color: 'rgba(255,255,255,0.75)', marginTop: 2 * k }}>
                        {`${allTimeStats.totalPlays} ${allTimeStats.totalPlays === 1 ? 'play' : 'plays'} · All time`}
                      </Text>
                    </View>
                    <View style={{ alignItems: 'flex-end' }}>
                      <Text style={{ fontFamily: FONT_SEMI, fontSize: 9.5 * k, letterSpacing: 1.1, color: 'rgba(255,255,255,0.7)' }}>
                        MEMBER SINCE
                      </Text>
                      <Text style={{ fontFamily: FONT_BOLD, fontSize: 14 * k, color: '#FFFFFF', marginTop: 1 }}>
                        {memberSince}
                      </Text>
                    </View>
                  </View>
                </LinearGradient>
              </Pressable>

              <Pressable
                testID="library-top-artist-card"
                onPress={() => router.push('/stats')}
                style={({ pressed }) => [
                  { width: 256 * k, borderRadius: 22 * k, overflow: 'hidden' },
                  pressed && { opacity: 0.9 },
                ]}
              >
                <LinearGradient
                  colors={['#9B8A1B', '#6A233A', '#2A1024']}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={{ padding: 18 * k, minHeight: 168 * k, justifyContent: 'space-between' }}
                >
                  <Text style={{ fontFamily: FONT_SEMI, fontSize: 10.5 * k, letterSpacing: 1.4, color: 'rgba(255,255,255,0.88)' }}>
                    YOUR TOP ARTIST
                  </Text>
                  <View style={{ marginVertical: 10 * k }}>
                    <Text numberOfLines={2} style={{ fontFamily: FONT_BOLD, fontSize: 22 * k, color: '#FFFFFF' }}>
                      {allTimeStats.topArtists[0]?.name ?? 'No plays yet'}
                    </Text>
                    <Text style={{ fontFamily: FONT_MED, fontSize: 12 * k, color: 'rgba(255,255,255,0.78)', marginTop: 4 * k }}>
                      {allTimeStats.topArtists[0]
                        ? `${allTimeStats.topArtists[0].plays} plays · ${Math.round(allTimeStats.topArtists[0].totalSec / 60)} min`
                        : 'Listen 30s+ to track'}
                    </Text>
                  </View>
                  <Text style={{ fontFamily: FONT_SEMI, fontSize: 11 * k, letterSpacing: 1.2, color: 'rgba(255,255,255,0.8)' }}>
                    TAP FOR FULL STATS →
                  </Text>
                </LinearGradient>
              </Pressable>

              <Pressable
                testID="library-top-song-card"
                onPress={() => router.push('/stats')}
                style={({ pressed }) => [
                  { width: 256 * k, borderRadius: 22 * k, overflow: 'hidden' },
                  pressed && { opacity: 0.9 },
                ]}
              >
                <LinearGradient
                  colors={['#1F4F46', '#163348', '#111827']}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={{ padding: 18 * k, minHeight: 168 * k, justifyContent: 'space-between' }}
                >
                  <Text style={{ fontFamily: FONT_SEMI, fontSize: 10.5 * k, letterSpacing: 1.4, color: 'rgba(255,255,255,0.88)' }}>
                    YOUR TOP SONG
                  </Text>
                  <View style={{ marginVertical: 10 * k }}>
                    <Text numberOfLines={2} style={{ fontFamily: FONT_BOLD, fontSize: 22 * k, color: '#FFFFFF' }}>
                      {allTimeStats.topSongs[0]?.title ?? 'Play a song'}
                    </Text>
                    <Text numberOfLines={1} style={{ fontFamily: FONT_MED, fontSize: 12 * k, color: 'rgba(255,255,255,0.78)', marginTop: 4 * k }}>
                      {allTimeStats.topSongs[0]
                        ? `${allTimeStats.topSongs[0].artist} · ${allTimeStats.topSongs[0].plays} plays`
                        : 'Builds automatically'}
                    </Text>
                  </View>
                  <Text style={{ fontFamily: FONT_SEMI, fontSize: 11 * k, letterSpacing: 1.2, color: 'rgba(255,255,255,0.8)' }}>
                    ALL TIME REPLAY →
                  </Text>
                </LinearGradient>
              </Pressable>
            </ScrollView>

            {/* BitChord-style Downloads & Local music rows */}
            <View style={{ marginBottom: 22 * k }}>
              <Pressable
                testID="library-downloads-row"
                onPress={() => setSubView('downloads')}
                style={({ pressed }) => [
                  { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 13 * k },
                  pressed && { opacity: 0.7 },
                ]}
              >
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 * k }}>
                  <Svg width={20 * k} height={20 * k} viewBox="0 0 24 24">
                    <Path d="M12 4v11m0 0l-4-4m4 4l4-4M5 19h14" stroke="#FFFFFF" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" fill="none" />
                  </Svg>
                  <Text style={{ fontFamily: FONT_SEMI, fontSize: 16 * k, color: '#FFFFFF' }}>
                    Downloads
                  </Text>
                </View>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 * k }}>
                  {downloadedSongs.length > 0 && (
                    <Text style={{ fontFamily: FONT_MED, fontSize: 13 * k, color: '#8E8E93' }}>
                      {downloadedSongs.length}
                    </Text>
                  )}
                  <Svg width={16 * k} height={16 * k} viewBox="0 0 24 24">
                    <Path d="M9 6l6 6-6 6" stroke="#8E8E93" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" fill="none" />
                  </Svg>
                </View>
              </Pressable>

              <View style={{ height: 1, backgroundColor: 'rgba(255,255,255,0.08)', marginLeft: 34 * k }} />

              <Pressable
                testID="library-local-music-row"
                onPress={() => setSubView('local')}
                style={({ pressed }) => [
                  { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 13 * k },
                  pressed && { opacity: 0.7 },
                ]}
              >
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 * k }}>
                  <Svg width={20 * k} height={20 * k} viewBox="0 0 24 24">
                    <Path d="M3 7a2 2 0 012-2h4l2 2h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2V7z" fill="#FFFFFF" />
                  </Svg>
                  <Text style={{ fontFamily: FONT_SEMI, fontSize: 16 * k, color: '#FFFFFF' }}>
                    Local music
                  </Text>
                </View>
                <Svg width={16 * k} height={16 * k} viewBox="0 0 24 24">
                  <Path d="M9 6l6 6-6 6" stroke="#8E8E93" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" fill="none" />
                </Svg>
              </Pressable>
            </View>

            {(onDevicePlaylists.length > 0 || downloadedSongs.length > 0) && (
              <Section title="On Device" k={k}>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: tileGap }}>
                  {downloadedSongs.length > 0 && (
                    <Pressable
                      onPress={() => setSubView('downloads')}
                      style={({ pressed }) => [{ width: tileWidth }, pressed && { opacity: 0.85 }]}
                    >
                      <View style={[s.tileSquare, { width: tileWidth, height: tileWidth, borderRadius: 16 * k }]}>
                        {downloadedSongs[0]?.artwork ? (
                          <Image source={{ uri: downloadedSongs[0].artwork }} style={{ width: '100%', height: '100%' }} contentFit="cover" />
                        ) : (
                          <Svg width={34 * k} height={34 * k} viewBox="0 0 24 24">
                            <Path d="M12 4v11m0 0l-4-4m4 4l4-4M5 19h14" stroke="#FFFFFF" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" fill="none" />
                          </Svg>
                        )}
                      </View>
                      <Text numberOfLines={1} style={{ fontFamily: FONT_SEMI, fontSize: 14.5 * k, color: '#FFFFFF', marginTop: 8 * k }}>
                        Downloaded
                      </Text>
                      <Text numberOfLines={1} style={{ fontFamily: FONT_MED, fontSize: 12 * k, color: '#8E8E93', marginTop: 1 }}>
                        {`${downloadedSongs.length} ${downloadedSongs.length === 1 ? 'song' : 'songs'} · On this device`}
                      </Text>
                    </Pressable>
                  )}
                  {onDevicePlaylists.map((p) => {
                    const cover = p.customCoverUri || p.songs.find((song) => song.artwork)?.artwork;
                    return (
                      <Pressable
                        key={`ondev-${p.id}`}
                        onPress={() => setDetailPlaylistId(p.id)}
                        style={({ pressed }) => [{ width: tileWidth }, pressed && { opacity: 0.85 }]}
                      >
                        <View style={[s.tileSquare, { width: tileWidth, height: tileWidth, borderRadius: 16 * k }]}>
                          {cover ? (
                            <Image source={{ uri: cover }} style={{ width: '100%', height: '100%' }} contentFit="cover" />
                          ) : (
                            <Svg width={34 * k} height={34 * k} viewBox="0 0 24 24">
                              <Path d="M9 18V5l12-2v13M9 18a2.5 2.5 0 11-5 0 2.5 2.5 0 015 0zM21 16a2.5 2.5 0 11-5 0 2.5 2.5 0 015 0z" stroke="#8E8E93" strokeWidth={1.8} fill="none" />
                            </Svg>
                          )}
                        </View>
                        <Text numberOfLines={1} style={{ fontFamily: FONT_SEMI, fontSize: 14.5 * k, color: '#FFFFFF', marginTop: 8 * k }}>
                          {p.name}
                        </Text>
                        <Text numberOfLines={1} style={{ fontFamily: FONT_MED, fontSize: 12 * k, color: '#8E8E93', marginTop: 1 }}>
                          {`${p.songs.length.toLocaleString()} songs · On this device`}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </Section>
            )}

            {csvRows.length > 0 && csvStatus !== 'idle' && (
              <Pressable
                testID="library-resume-csv"
                onPress={() => setCsvOpen(true)}
                style={[s.resumeBanner, { borderRadius: 12 * k, padding: 12 * k, marginBottom: 14 * k }]}
              >
                <Text style={{ fontFamily: FONT_SEMI, fontSize: 13 * k, color: '#FFFFFF' }}>
                  {`CSV import ${csvStatus === 'completed' ? 'ready to save' : 'paused'}: ${csvDone} / ${csvRows.length} songs · Tap to open`}
                </Text>
              </Pressable>
            )}

            {notice && (
              <View style={[s.notice, { borderRadius: 12 * k, padding: 12 * k, marginBottom: 18 * k }]}>
                <Text style={{ fontFamily: FONT_MED, fontSize: 13 * k, color: '#FFFFFF' }}>{notice}</Text>
              </View>
            )}

            <Section title={playlists.length > 0 ? `Playlists (${playlists.length})` : 'Playlists'} k={k}>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: tileGap }}>
                <Pressable
                  testID="library-new-playlist-card"
                  onPress={() => { setNewPlaylistName(''); setCreateOpen(true); }}
                  style={({ pressed }) => [{ width: tileWidth }, pressed && { opacity: 0.8 }]}
                >
                  <View style={[s.tileSquare, { width: tileWidth, height: tileWidth, borderRadius: 16 * k }]}>
                    <Svg width={36 * k} height={36 * k} viewBox="0 0 24 24">
                      <Path d="M12 5v14M5 12h14" stroke="#FFFFFF" strokeWidth={2} strokeLinecap="round" />
                    </Svg>
                  </View>
                  <Text numberOfLines={1} style={{ fontFamily: FONT_SEMI, fontSize: 14.5 * k, color: '#FFFFFF', marginTop: 8 * k }}>
                    New playlist
                  </Text>
                  <Text numberOfLines={1} style={{ fontFamily: FONT_MED, fontSize: 12 * k, color: '#8E8E93', marginTop: 1 }}>
                    Create from scratch
                  </Text>
                </Pressable>

                <Pressable
                  testID="library-import-spotify-card"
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

                {recent.length > 0 && (
                  <View style={{ width: tileWidth }}>
                    <View style={{ width: tileWidth, height: tileWidth }}>
                      <Pressable
                        testID="recent-playlist-tile"
                        onPress={() => {
                          setConfirmDeleteId(null);
                          setDetailPlaylistId('__recent__');
                        }}
                        style={({ pressed }) => [
                          s.tileSquare,
                          { width: tileWidth, height: tileWidth, borderRadius: 16 * k },
                          pressed && { opacity: 0.85 },
                        ]}
                      >
                        {recent.find((x) => x.artwork)?.artwork ? (
                          <Image
                            source={{ uri: recent.find((x) => x.artwork)!.artwork }}
                            style={{ width: '100%', height: '100%' }}
                            contentFit="cover"
                          />
                        ) : (
                          <Svg width={34 * k} height={34 * k} viewBox="0 0 24 24">
                            <Circle cx="12" cy="12" r="9" stroke="#FFE08A" strokeWidth={1.8} fill="none" />
                            <Path d="M12 7v5l3 2" stroke="#FFE08A" strokeWidth={1.8} strokeLinecap="round" fill="none" />
                          </Svg>
                        )}
                      </Pressable>
                      <Pressable
                        hitSlop={8}
                        accessibilityLabel="Play Recently Played"
                        onPress={() => playSong(recent[0], recent, 'Recently Played')}
                        style={[s.tilePlayFab, { width: 34 * k, height: 34 * k, borderRadius: 17 * k, right: 8 * k, bottom: 8 * k }]}
                      >
                        <Text style={{ fontFamily: FONT_SEMI, fontSize: 12 * k, color: '#111111' }}>▶</Text>
                      </Pressable>
                    </View>
                    <View style={{ marginTop: 8 * k }}>
                      <Text numberOfLines={1} style={{ fontFamily: FONT_SEMI, fontSize: 14.5 * k, color: '#FFE08A' }}>
                        Recently Played
                      </Text>
                      <Text numberOfLines={1} style={{ fontFamily: FONT_MED, fontSize: 12 * k, color: '#8E8E93', marginTop: 1 }}>
                        {`${recent.length} ${recent.length === 1 ? 'song' : 'songs'} · By day`}
                      </Text>
                    </View>
                  </View>
                )}

                {sharedBlends.map((bl) => {
                  const cover = bl.songs.find((song) => song.artwork)?.artwork;
                  return (
                    <View key={`blend-tile-${bl.code}`} style={{ width: tileWidth }}>
                      <View style={{ width: tileWidth, height: tileWidth }}>
                        <Pressable
                          testID={`shared-blend-tile-${bl.code}`}
                          onPress={() => {
                            setConfirmDeleteId(null);
                            setDetailPlaylistId(`blend:${bl.code}`);
                          }}
                          style={({ pressed }) => [
                            s.tileSquare,
                            { width: tileWidth, height: tileWidth, borderRadius: 16 * k, borderColor: 'rgba(255,196,106,0.38)' },
                            pressed && { opacity: 0.85 },
                          ]}
                        >
                          {cover ? (
                            <Image source={{ uri: cover }} style={{ width: '100%', height: '100%' }} contentFit="cover" />
                          ) : (
                            <Text style={{ fontSize: 28 * k, color: '#FFE08A' }}>✦</Text>
                          )}
                        </Pressable>
                        {bl.songs.length > 0 && (
                          <Pressable
                            hitSlop={8}
                            accessibilityLabel={`Play ${bl.name}`}
                            onPress={() => playSong(bl.songs[0], bl.songs, bl.name)}
                            style={[s.tilePlayFab, { width: 34 * k, height: 34 * k, borderRadius: 17 * k, right: 8 * k, bottom: 8 * k }]}
                          >
                            <Text style={{ fontFamily: FONT_SEMI, fontSize: 12 * k, color: '#111111' }}>▶</Text>
                          </Pressable>
                        )}
                      </View>
                      <View style={{ marginTop: 8 * k }}>
                        <Text numberOfLines={1} style={{ fontFamily: FONT_SEMI, fontSize: 14.5 * k, color: '#FFE08A' }}>
                          {`✦ ${bl.name}`}
                        </Text>
                        <Text numberOfLines={1} style={{ fontFamily: FONT_MED, fontSize: 12 * k, color: '#8E8E93', marginTop: 1 }}>
                          {`Shared · ${bl.code} · ${bl.songs.length} songs`}
                        </Text>
                      </View>
                    </View>
                  );
                })}

                {orderedPlaylists.map((p) => {
                  const cover = p.customCoverUri || p.songs.find((song) => song.artwork)?.artwork;
                  const confirming = confirmDeleteId === p.id;
                  return (
                    <View key={p.id} style={{ width: tileWidth }}>
                      <View style={{ width: tileWidth, height: tileWidth }}>
                        <Pressable
                          testID={`playlist-tile-${p.id}`}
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
                        {p.pinned && (
                          <Svg width={11 * k} height={11 * k} viewBox="0 0 24 24">
                            <Path d="M9 3h6l1 7 3 3H5l3-3z" fill="#FFFFFF" />
                            <Path d="M12 13v7" stroke="#FFFFFF" strokeWidth={2.4} strokeLinecap="round" />
                          </Svg>
                        )}
                        <View style={{ flex: 1, minWidth: 0 }}>
                          <Text numberOfLines={1} style={{ fontFamily: FONT_SEMI, fontSize: 14.5 * k, color: '#FFFFFF' }}>
                            {p.name}
                          </Text>
                          <Text numberOfLines={1} style={{ fontFamily: FONT_MED, fontSize: 12 * k, color: '#8E8E93', marginTop: 1 }}>
                            {`${p.songs.length.toLocaleString()} ${p.songs.length === 1 ? 'song' : 'songs'}`}
                          </Text>
                        </View>
                      </View>
                    </View>
                  );
                })}
              </View>
            </Section>

          </>
        }
        renderItem={({ item }) => (
          <SongListRow song={item} queue={likes} from="Library" onOptions={setSelectedSong} />
        )}
        ListFooterComponent={
          downloadedSongs.length > 0 ? (
            <View style={{ marginTop: 26 * k, gap: 26 * k }}>
              <Section title={`Downloaded Songs (${downloadedSongs.length})`} k={k}>
                {downloadedSongs.map((song) => (
                  <SongListRow key={`dl-${song.id}`} song={song} queue={downloadedSongs} from="Downloads" onOptions={setSelectedSong} />
                ))}
              </Section>
            </View>
          ) : undefined
        }
      />

      <CsvImportModal
        visible={csvOpen}
        onClose={() => setCsvOpen(false)}
        onSaved={(name, count) => {
          setNotice(`Saved "${name}" with ${count} ${count === 1 ? 'song' : 'songs'}.`);
        }}
      />
      <OptionsSheet song={selectedSong} onClose={() => setSelectedSong(null)} />
      <ReplayStoryModal visible={replayOpen} onClose={() => setReplayOpen(false)} stats={replayStats} />

      <Modal visible={createOpen} transparent animationType="fade" onRequestClose={() => setCreateOpen(false)}>
        <View style={s.detailDialogBackdrop}>
          <View style={[s.detailDialogCard, { padding: 20 * k, borderRadius: 20 * k, width: Math.min(340 * k, width - 36 * k) }]}>
            <Text style={{ fontFamily: FONT_BOLD, fontSize: 18 * k, color: '#FFFFFF', marginBottom: 12 * k }}>
              New playlist
            </Text>
            <TextInput
              testID="create-playlist-input"
              value={newPlaylistName}
              onChangeText={setNewPlaylistName}
              placeholder="Playlist name"
              placeholderTextColor="#8E8E93"
              autoFocus
              style={{
                backgroundColor: 'rgba(255,255,255,0.08)',
                color: '#FFFFFF',
                borderRadius: 12 * k,
                paddingHorizontal: 14 * k,
                paddingVertical: 11 * k,
                fontFamily: FONT_MED,
                fontSize: 14 * k,
                marginBottom: 16 * k,
              }}
            />
            <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 10 * k }}>
              <Pressable
                onPress={() => setCreateOpen(false)}
                style={[s.detailDialogBtn, { paddingHorizontal: 14 * k, height: 36 * k, borderRadius: 999 }]}
              >
                <Text style={{ fontFamily: FONT_SEMI, fontSize: 13.5 * k, color: '#FFFFFF' }}>Cancel</Text>
              </Pressable>
              <Pressable
                testID="create-playlist-confirm"
                onPress={() => {
                  const name = newPlaylistName.trim();
                  if (!name) return;
                  createPlaylist(name, []);
                  setCreateOpen(false);
                }}
                style={{
                  backgroundColor: '#FFFFFF',
                  paddingHorizontal: 16 * k,
                  height: 36 * k,
                  borderRadius: 999,
                  justifyContent: 'center',
                }}
              >
                <Text style={{ fontFamily: FONT_SEMI, fontSize: 13.5 * k, color: '#111111' }}>Create</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      {/* Playlist Blender Modal (Shared with Friend / Join / Local Mix) */}
      <Modal visible={blendOpen} transparent animationType="fade" onRequestClose={() => setBlendOpen(false)}>
        <View style={s.detailDialogBackdrop}>
          <View style={[s.detailDialogCard, { borderRadius: 20 * k, padding: 20 * k, width: Math.min(width, 520) * 0.9, maxHeight: '85%' }]}>
            <Text style={{ fontFamily: FONT_BOLD, fontSize: 18 * k, color: '#FFFFFF' }}>Playlist Blender</Text>
            <View style={{ flexDirection: 'row', gap: 8 * k, marginTop: 12 * k, marginBottom: 14 * k }}>
              {(
                [
                  ['shared', 'Share with Friend'],
                  ['join', 'Join Code'],
                  ['local', 'Local Mix'],
                ] as const
              ).map(([tab, label]) => {
                const active = blendTab === tab;
                return (
                  <Pressable
                    key={tab}
                    onPress={() => setBlendTab(tab)}
                    style={{
                      paddingHorizontal: 12 * k,
                      paddingVertical: 7 * k,
                      borderRadius: 999,
                      backgroundColor: active ? '#FFFFFF' : 'rgba(255,255,255,0.08)',
                    }}
                  >
                    <Text style={{ fontFamily: FONT_SEMI, fontSize: 12 * k, color: active ? '#111111' : '#FFFFFF' }}>{label}</Text>
                  </Pressable>
                );
              })}
            </View>

            {blendTab === 'join' ? (
              <View style={{ gap: 10 * k }}>
                <Text style={{ fontFamily: FONT_MED, fontSize: 12.5 * k, color: '#8E8E93' }}>
                  Enter your friend's 6-character Blend code so both of you share one live playlist.
                </Text>
                <TextInput
                  value={blendMyName || storedBlendName}
                  onChangeText={setBlendMyName}
                  placeholder="Your name (e.g. Arman)"
                  placeholderTextColor="rgba(255,255,255,0.35)"
                  style={{ fontFamily: FONT_MED, fontSize: 14 * k, color: '#FFFFFF', paddingHorizontal: 14 * k, height: 42 * k, borderRadius: 12 * k, backgroundColor: 'rgba(255,255,255,0.07)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.12)' }}
                />
                <TextInput
                  value={blendJoinCode}
                  onChangeText={(v) => setBlendJoinCode(v.toUpperCase())}
                  placeholder="Blend Code (e.g. ABC123)"
                  autoCapitalize="characters"
                  placeholderTextColor="rgba(255,255,255,0.35)"
                  style={{ fontFamily: FONT_BOLD, fontSize: 16 * k, letterSpacing: 2, color: '#FFE08A', paddingHorizontal: 14 * k, height: 44 * k, borderRadius: 12 * k, backgroundColor: 'rgba(255,255,255,0.07)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.12)' }}
                />
                <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 8 * k, marginTop: 6 * k }}>
                  <Pressable onPress={() => setBlendOpen(false)} style={[s.detailDialogBtn, { paddingHorizontal: 14 * k, height: 36 * k, borderRadius: 999 }]}>
                    <Text style={{ fontFamily: FONT_SEMI, fontSize: 13.5 * k, color: '#FFFFFF' }}>Cancel</Text>
                  </Pressable>
                  <Pressable
                    disabled={blendBusy || blendJoinCode.trim().length < 4}
                    onPress={() => {
                      if (blendMyName.trim()) {
                        useSharedBlend.getState().setMyName(blendMyName.trim());
                      }
                      setBlendOpen(false);
                      void openBlendClaim(blendJoinCode);
                    }}
                    style={{ backgroundColor: '#FFFFFF', paddingHorizontal: 16 * k, height: 36 * k, borderRadius: 999, justifyContent: 'center', opacity: blendBusy ? 0.5 : 1 }}
                  >
                    <Text style={{ fontFamily: FONT_SEMI, fontSize: 13.5 * k, color: '#111111' }}>{blendBusy ? 'Joining…' : 'Join Blend'}</Text>
                  </Pressable>
                </View>
              </View>
            ) : blendTab === 'shared' ? (
              (() => {
                const sources = [
                  { id: '__likes__', name: `Liked Songs (${likes.length})`, songs: likes },
                  { id: '__recent__', name: `Recently Played (${recent.length})`, songs: recent },
                  ...playlists.map((p) => ({ id: p.id, name: `${p.name} (${p.songs.length})`, songs: p.songs })),
                ];
                const srcA = sources.find((x) => x.id === blendIdA) ?? sources[0];
                return (
                  <View style={{ gap: 10 * k }}>
                    <Text style={{ fontFamily: FONT_MED, fontSize: 12.5 * k, color: '#8E8E93' }}>
                      Create a shared playlist and send the code to your friend. Any song either of you adds syncs to both!
                    </Text>
                    <TextInput
                      value={blendMyName || storedBlendName}
                      onChangeText={setBlendMyName}
                      placeholder="Your name"
                      placeholderTextColor="rgba(255,255,255,0.35)"
                      style={{ fontFamily: FONT_MED, fontSize: 14 * k, color: '#FFFFFF', paddingHorizontal: 14 * k, height: 42 * k, borderRadius: 12 * k, backgroundColor: 'rgba(255,255,255,0.07)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.12)' }}
                    />
                    <TextInput
                      value={blendName}
                      onChangeText={setBlendName}
                      placeholder="Shared Blend Name"
                      placeholderTextColor="rgba(255,255,255,0.35)"
                      style={{ fontFamily: FONT_MED, fontSize: 14 * k, color: '#FFFFFF', paddingHorizontal: 14 * k, height: 42 * k, borderRadius: 12 * k, backgroundColor: 'rgba(255,255,255,0.07)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.12)' }}
                    />
                    <Text style={{ fontFamily: FONT_SEMI, fontSize: 12 * k, color: 'rgba(255,255,255,0.75)' }}>Start with songs from:</Text>
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                      {sources.map((src) => {
                        const active = src.id === srcA?.id;
                        return (
                          <Pressable
                            key={`sh-${src.id}`}
                            onPress={() => setBlendIdA(src.id)}
                            style={{ paddingHorizontal: 12 * k, paddingVertical: 7 * k, borderRadius: 999, backgroundColor: active ? '#FFFFFF' : 'rgba(255,255,255,0.08)' }}
                          >
                            <Text style={{ fontFamily: FONT_SEMI, fontSize: 12 * k, color: active ? '#111111' : '#FFFFFF' }}>{src.name}</Text>
                          </Pressable>
                        );
                      })}
                    </ScrollView>
                    <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 8 * k, marginTop: 6 * k }}>
                      <Pressable onPress={() => setBlendOpen(false)} style={[s.detailDialogBtn, { paddingHorizontal: 14 * k, height: 36 * k, borderRadius: 999 }]}>
                        <Text style={{ fontFamily: FONT_SEMI, fontSize: 13.5 * k, color: '#FFFFFF' }}>Cancel</Text>
                      </Pressable>
                      <Pressable
                        disabled={blendBusy}
                        onPress={() => {
                          setBlendBusy(true);
                          void createSharedBlend(blendName, blendMyName || storedBlendName, srcA?.songs ?? [])
                            .then((bl) => {
                              setBlendOpen(false);
                              setDetailPlaylistId(`blend:${bl.code}`);
                              useUi.getState().showToast(`Shared Blend created! Code: ${bl.code}`);
                            })
                            .catch((e) => useUi.getState().showToast(e instanceof Error ? e.message : 'Could not create Blend'))
                            .finally(() => setBlendBusy(false));
                        }}
                        style={{ backgroundColor: '#FFFFFF', paddingHorizontal: 16 * k, height: 36 * k, borderRadius: 999, justifyContent: 'center', opacity: blendBusy ? 0.5 : 1 }}
                      >
                        <Text style={{ fontFamily: FONT_SEMI, fontSize: 13.5 * k, color: '#111111' }}>{blendBusy ? 'Creating…' : 'Create & Get Code'}</Text>
                      </Pressable>
                    </View>
                  </View>
                );
              })()
            ) : (() => {
              const sources = [
                { id: '__likes__', name: `Liked Songs (${likes.length})`, songs: likes },
                { id: '__recent__', name: `Recently Played (${recent.length})`, songs: recent },
                ...playlists.map((p) => ({ id: p.id, name: `${p.name} (${p.songs.length})`, songs: p.songs })),
              ];
              const srcA = sources.find((x) => x.id === blendIdA) ?? sources[0];
              const srcB = sources.find((x) => x.id === blendIdB) ?? sources[1] ?? sources[0];
              const previewCount = blendPlaylists(srcA?.songs ?? [], srcB?.songs ?? []).length;

              return (
                <>
                  <Text style={{ fontFamily: FONT_SEMI, fontSize: 12.5 * k, color: 'rgba(255,255,255,0.75)', marginTop: 14 * k, marginBottom: 6 * k }}>
                    First source
                  </Text>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                    {sources.map((src) => {
                      const active = src.id === srcA?.id;
                      return (
                        <Pressable
                          key={`a-${src.id}`}
                          onPress={() => setBlendIdA(src.id)}
                          style={{
                            paddingHorizontal: 12 * k,
                            paddingVertical: 7 * k,
                            borderRadius: 999,
                            backgroundColor: active ? '#FFFFFF' : 'rgba(255,255,255,0.08)',
                          }}
                        >
                          <Text style={{ fontFamily: FONT_SEMI, fontSize: 12 * k, color: active ? '#111111' : '#FFFFFF' }}>{src.name}</Text>
                        </Pressable>
                      );
                    })}
                  </ScrollView>

                  <Text style={{ fontFamily: FONT_SEMI, fontSize: 12.5 * k, color: 'rgba(255,255,255,0.75)', marginTop: 12 * k, marginBottom: 6 * k }}>
                    Second source
                  </Text>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                    {sources.map((src) => {
                      const active = src.id === srcB?.id;
                      return (
                        <Pressable
                          key={`b-${src.id}`}
                          onPress={() => setBlendIdB(src.id)}
                          style={{
                            paddingHorizontal: 12 * k,
                            paddingVertical: 7 * k,
                            borderRadius: 999,
                            backgroundColor: active ? '#FFFFFF' : 'rgba(255,255,255,0.08)',
                          }}
                        >
                          <Text style={{ fontFamily: FONT_SEMI, fontSize: 12 * k, color: active ? '#111111' : '#FFFFFF' }}>{src.name}</Text>
                        </Pressable>
                      );
                    })}
                  </ScrollView>

                  <Text style={{ fontFamily: FONT_SEMI, fontSize: 12.5 * k, color: 'rgba(255,255,255,0.75)', marginTop: 12 * k, marginBottom: 6 * k }}>
                    Blended playlist name
                  </Text>
                  <TextInput
                    testID="blend-name-input"
                    value={blendName}
                    onChangeText={setBlendName}
                    placeholder="My Blend"
                    placeholderTextColor="rgba(255,255,255,0.35)"
                    style={{
                      fontFamily: FONT_MED,
                      fontSize: 14 * k,
                      color: '#FFFFFF',
                      paddingHorizontal: 14 * k,
                      height: 42 * k,
                      borderRadius: 12 * k,
                      backgroundColor: 'rgba(255,255,255,0.07)',
                      borderWidth: 1,
                      borderColor: 'rgba(255,255,255,0.12)',
                    }}
                  />

                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 16 * k }}>
                    <Text style={{ fontFamily: FONT_MED, fontSize: 12 * k, color: '#FFE08A' }}>
                      {previewCount} unique songs
                    </Text>
                    <View style={{ flexDirection: 'row', gap: 8 * k }}>
                      <Pressable
                        onPress={() => setBlendOpen(false)}
                        style={[s.detailDialogBtn, { paddingHorizontal: 14 * k, height: 36 * k, borderRadius: 999 }]}
                      >
                        <Text style={{ fontFamily: FONT_SEMI, fontSize: 13.5 * k, color: '#FFFFFF' }}>Cancel</Text>
                      </Pressable>
                      <Pressable
                        testID="blend-confirm"
                        disabled={previewCount === 0}
                        onPress={() => {
                          const blended = blendPlaylists(srcA?.songs ?? [], srcB?.songs ?? []);
                          if (!blended.length) return;
                          const targetName = blendName.trim() || 'Punjabi Beats Blend';
                          createPlaylist(targetName, blended);
                          setBlendOpen(false);
                          useUi.getState().showToast(`Created "${targetName}" (${blended.length} songs)`);
                        }}
                        style={{
                          backgroundColor: '#FFFFFF',
                          paddingHorizontal: 16 * k,
                          height: 36 * k,
                          borderRadius: 999,
                          justifyContent: 'center',
                          opacity: previewCount === 0 ? 0.4 : 1,
                        }}
                      >
                        <Text style={{ fontFamily: FONT_SEMI, fontSize: 13.5 * k, color: '#111111' }}>Create Blend</Text>
                      </Pressable>
                    </View>
                  </View>
                </>
              );
            })()}
          </View>
        </View>
      </Modal>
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
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.14)',
  },
  notice: {
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.14)',
  },
  plCard: {
    backgroundColor: 'rgba(255,255,255,0.05)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
    overflow: 'hidden',
  },
  plHeader: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  plPlayBtn: { backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
  plDelBtn: { backgroundColor: 'rgba(255,69,58,0.14)', alignItems: 'center', justifyContent: 'center' },
  plCancelBtn: { backgroundColor: 'rgba(255,255,255,0.08)', alignItems: 'center', justifyContent: 'center' },
  plConfirmDelBtn: { backgroundColor: '#FF453A', alignItems: 'center', justifyContent: 'center' },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.68)', justifyContent: 'flex-end' },
  detailBackBtn: {
    backgroundColor: 'rgba(255,255,255,0.10)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  detailActionsPill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.10)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.14)',
  },
  detailSearchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
  },
  detailCover: {
    backgroundColor: '#161618',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  detailPlayPill: { backgroundColor: '#FFFFFF' },
  detailShufflePill: {
    backgroundColor: 'rgba(255,255,255,0.14)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.18)',
  },
  detailDialogBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.7)', alignItems: 'center', justifyContent: 'center' },
  detailDialogCard: { backgroundColor: 'rgba(30,30,34,0.97)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.14)' },
  detailDialogBtn: { backgroundColor: 'rgba(255,255,255,0.10)', alignItems: 'center', justifyContent: 'center' },
  detailDialogConfirm: { backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
  detailDialogDelete: { backgroundColor: '#FF453A', alignItems: 'center', justifyContent: 'center' },
});
