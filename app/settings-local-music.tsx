import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system/legacy';
import { router } from 'expo-router';
import Svg, { Path } from 'react-native-svg';
import { useUi } from '../src/store/ui';
import type { Song } from '../src/api/saavn';
import { formatFolderName, isMusicAudioFile } from '../src/utils/localMusicFilter';
import { useBottomInsetPadding, useScale } from '../src/theme/layout';
import { FONT, FONT_BOLD, FONT_MED, FONT_SEMI } from '../src/theme/fonts';

export default function LocalMusicSettings() {
  const localMusicFolder = useUi((s) => s.localMusicFolder);
  const setLocalMusicFolder = useUi((s) => s.setLocalMusicFolder);
  const filterNonMusicAudio = useUi((s) => s.filterNonMusicAudio);
  const setFilterNonMusicAudio = useUi((s) => s.setFilterNonMusicAudio);
  const setLocalTracks = useUi((s) => s.setLocalTracks);
  const k = useScale();
  const bottomPad = useBottomInsetPadding();

  const [scanning, setScanning] = useState(false);
  const [trackCount, setTrackCount] = useState<number | null>(null);
  const [scanError, setScanError] = useState<string | null>(null);
  const [rescanNotice, setRescanNotice] = useState<string | null>(null);
  const noticeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current);
    };
  }, []);

  const showTransientNotice = useCallback((msg: string) => {
    if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current);
    setRescanNotice(msg);
    noticeTimerRef.current = setTimeout(() => {
      setRescanNotice(null);
      noticeTimerRef.current = null;
    }, 2000);
  }, []);

  const scanFolder = useCallback(
    async (folderUri: string, applyFilter: boolean, announce = false) => {
      setScanning(true);
      setScanError(null);
      try {
        if (Platform.OS === 'android' && FileSystem.StorageAccessFramework?.readDirectoryAsync) {
          const entries = await FileSystem.StorageAccessFramework.readDirectoryAsync(folderUri);
          const matched = entries.filter((entryUri) => {
            const name = decodeURIComponent(entryUri).split('/').pop() ?? entryUri;
            return isMusicAudioFile({ uri: entryUri, name }, applyFilter);
          });
          const songs: Song[] = matched.map((entryUri, idx) => {
            const rawName = decodeURIComponent(entryUri).split('/').pop() ?? `Track ${idx + 1}`;
            const title = rawName.replace(/\.[^.]+$/, '').replace(/[_]+/g, ' ').trim() || rawName;
            return {
              id: `local:${entryUri}`,
              title,
              artist: 'Local file',
              album: formatFolderName(folderUri) || 'On this device',
              duration: 0,
              artwork: '',
              streamUrl: entryUri,
            };
          });
          setLocalTracks(songs);
          setTrackCount(songs.length);
          if (announce) {
            showTransientNotice(`Found ${songs.length} ${songs.length === 1 ? 'track' : 'tracks'}`);
          }
        } else {
          setTrackCount(0);
          if (announce) showTransientNotice('Found 0 tracks');
        }
      } catch (err) {
        // Keep localMusicFolder intact so the user can decide to pick a new folder or remove it.
        setScanError(err instanceof Error ? err.message : 'Unable to scan folder');
        setTrackCount(null);
      } finally {
        setScanning(false);
      }
    },
    [showTransientNotice],
  );

  useEffect(() => {
    if (localMusicFolder && Platform.OS === 'android') {
      void scanFolder(localMusicFolder, filterNonMusicAudio, false);
    } else if (!localMusicFolder) {
      setTrackCount(null);
      setScanError(null);
    }
  }, [localMusicFolder, filterNonMusicAudio, scanFolder]);

  const handlePickFolder = useCallback(async () => {
    try {
      if (Platform.OS === 'android' && FileSystem.StorageAccessFramework?.requestDirectoryPermissionsAsync) {
        const perm = await FileSystem.StorageAccessFramework.requestDirectoryPermissionsAsync();
        if (perm.granted && perm.directoryUri) {
          setLocalMusicFolder(perm.directoryUri);
          await scanFolder(perm.directoryUri, filterNonMusicAudio, true);
        }
        return;
      }
      const res = await DocumentPicker.getDocumentAsync({
        type: 'audio/*',
        multiple: true,
        copyToCacheDirectory: false,
      });
      if (!res.canceled && res.assets?.length) {
        const first = res.assets[0];
        setLocalMusicFolder(first.uri);
        const filtered = res.assets.filter((a) =>
          isMusicAudioFile(
            { uri: a.uri, name: a.name ?? '', mimeType: a.mimeType ?? undefined },
            filterNonMusicAudio,
          ),
        );
        const songs: Song[] = filtered.map((a, idx) => {
          const rawName = a.name || `Track ${idx + 1}`;
          const title = rawName.replace(/\.[^.]+$/, '').replace(/[_]+/g, ' ').trim() || rawName;
          return {
            id: `local:${a.uri}`,
            title,
            artist: 'Local file',
            album: 'On this device',
            duration: 0,
            artwork: '',
            streamUrl: a.uri,
          };
        });
        setLocalTracks(songs);
        setTrackCount(songs.length);
        setScanError(null);
        showTransientNotice(`Found ${songs.length} ${songs.length === 1 ? 'track' : 'tracks'}`);
      }
    } catch (err) {
      setScanError(err instanceof Error ? err.message : 'Could not open folder picker');
    }
  }, [filterNonMusicAudio, scanFolder, setLocalMusicFolder, showTransientNotice]);

  const handleRescan = useCallback(() => {
    if (!localMusicFolder || scanning) return;
    void scanFolder(localMusicFolder, filterNonMusicAudio, true);
  }, [localMusicFolder, scanning, filterNonMusicAudio, scanFolder]);

  const handleRemoveFolder = useCallback(() => {
    if (!localMusicFolder || scanning) return;
    Alert.alert(
      'Remove local music folder?',
      "This only removes the app's link to the folder. Your audio files are not deleted.",
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Remove',
          style: 'destructive',
          onPress: () => {
            if (noticeTimerRef.current) {
              clearTimeout(noticeTimerRef.current);
              noticeTimerRef.current = null;
            }
            setLocalMusicFolder(null);
            setLocalTracks([]);
            setTrackCount(null);
            setScanError(null);
            setRescanNotice(null);
          },
        },
      ],
    );
  }, [localMusicFolder, scanning, setLocalMusicFolder]);

  const canManageFolder = Boolean(localMusicFolder) && !scanning;

  return (
    <ScrollView
      style={s.scroll}
      contentContainerStyle={{ paddingHorizontal: 18 * k, paddingTop: 18 * k, paddingBottom: bottomPad }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 14 * k }}>
        <Pressable
          hitSlop={10}
          accessibilityLabel="Back"
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/settings'))}
          style={({ pressed }) => [s.backBtn, { width: 40 * k, height: 40 * k, borderRadius: 20 * k }, pressed && { opacity: 0.72 }]}
        >
          <Svg width={20 * k} height={20 * k} viewBox="0 0 24 24">
            <Path d="M15 18l-6-6 6-6" stroke="#FFFFFF" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" fill="none" />
          </Svg>
        </Pressable>
      </View>

      <Text style={{ fontFamily: FONT_BOLD, fontSize: 34 * k, letterSpacing: -0.5, color: '#FFFFFF', marginBottom: 20 * k }}>
        Local music
      </Text>

      <View style={[s.card, { borderRadius: 20 * k, marginBottom: 16 * k }]}>
        <Pressable
          onPress={() => void handlePickFolder()}
          style={({ pressed }) => [s.row, { padding: 16 * k, gap: 12 * k }, pressed && { opacity: 0.75 }]}
        >
          <View style={s.rowCopy}>
            <Text style={{ fontFamily: FONT_SEMI, fontSize: 15.5 * k, color: '#FFFFFF' }}>Local music folder</Text>
            <Text numberOfLines={1} style={{ fontFamily: FONT_MED, fontSize: 13 * k, color: '#8E8E93', marginTop: 3 * k }}>
              {formatFolderName(localMusicFolder)}
            </Text>
          </View>
          <Text style={{ fontFamily: FONT_SEMI, fontSize: 18 * k, color: '#8E8E93' }}>›</Text>
        </Pressable>

        <View style={s.divider} />

        <Pressable
          disabled={!canManageFolder}
          accessibilityState={{ disabled: !canManageFolder }}
          onPress={handleRescan}
          style={({ pressed }) => [
            s.row,
            { padding: 16 * k, gap: 12 * k, opacity: canManageFolder ? 1 : 0.4 },
            pressed && canManageFolder && { opacity: 0.75 },
          ]}
        >
          <View style={s.rowCopy}>
            <Text style={{ fontFamily: FONT_SEMI, fontSize: 15.5 * k, color: '#FFFFFF' }}>Rescan</Text>
            <Text numberOfLines={1} style={{ fontFamily: FONT_MED, fontSize: 13 * k, color: '#8E8E93', marginTop: 3 * k }}>
              {scanning ? 'Scanning…' : rescanNotice ?? 'Re-scan the selected folder'}
            </Text>
          </View>
        </Pressable>

        <View style={s.divider} />

        <Pressable
          disabled={!canManageFolder}
          accessibilityState={{ disabled: !canManageFolder }}
          onPress={handleRemoveFolder}
          style={({ pressed }) => [
            s.row,
            { padding: 16 * k, gap: 12 * k, opacity: canManageFolder ? 1 : 0.4 },
            pressed && canManageFolder && { opacity: 0.75 },
          ]}
        >
          <View style={s.rowCopy}>
            <Text style={{ fontFamily: FONT_SEMI, fontSize: 15.5 * k, color: '#FF453A' }}>Remove folder</Text>
            <Text numberOfLines={1} style={{ fontFamily: FONT_MED, fontSize: 13 * k, color: '#8E8E93', marginTop: 3 * k }}>
              Forget the selected folder and its index
            </Text>
          </View>
        </Pressable>

        <View style={s.divider} />

        <Pressable
          onPress={() => setFilterNonMusicAudio(!filterNonMusicAudio)}
          style={({ pressed }) => [s.row, { padding: 16 * k, gap: 12 * k }, pressed && { opacity: 0.85 }]}
        >
          <View style={s.rowCopy}>
            <Text style={{ fontFamily: FONT_SEMI, fontSize: 15.5 * k, color: '#FFFFFF' }}>Filter non-music audio</Text>
            <Text style={{ fontFamily: FONT, fontSize: 12.5 * k, color: '#8E8E93', marginTop: 3 * k, lineHeight: 17 * k }}>
              Hides clips under 30 seconds, WAV files, voice notes, recordings and system sounds
            </Text>
          </View>
          <View style={[s.switch, filterNonMusicAudio && s.switchOn]}>
            <View style={[s.switchThumb, filterNonMusicAudio && s.switchThumbOn]} />
          </View>
        </Pressable>
      </View>

      <View style={[s.card, { borderRadius: 20 * k, padding: 16 * k }]}>
        {!localMusicFolder ? (
          <Text style={{ fontFamily: FONT_MED, fontSize: 13.5 * k, color: '#8E8E93' }}>
            No folder selected. Choose a folder above to scan your device audio files.
          </Text>
        ) : scanning ? (
          <Text style={{ fontFamily: FONT_MED, fontSize: 13.5 * k, color: '#FFFFFF' }}>Scanning…</Text>
        ) : scanError ? (
          <View style={{ gap: 10 * k }}>
            <Text style={{ fontFamily: FONT_MED, fontSize: 13.5 * k, color: '#FF453A' }}>{scanError}</Text>
            <Pressable
              onPress={() => void handlePickFolder()}
              style={({ pressed }) => [
                {
                  alignSelf: 'flex-start',
                  paddingHorizontal: 14 * k,
                  paddingVertical: 8 * k,
                  borderRadius: 999,
                  backgroundColor: 'rgba(255,255,255,0.12)',
                },
                pressed && { opacity: 0.75 },
              ]}
            >
              <Text style={{ fontFamily: FONT_SEMI, fontSize: 13 * k, color: '#FFFFFF' }}>Pick a new folder</Text>
            </Pressable>
          </View>
        ) : (
          <Text style={{ fontFamily: FONT_MED, fontSize: 13.5 * k, color: '#FFFFFF' }}>
            {trackCount ?? 0} {trackCount === 1 ? 'track' : 'tracks'} found
            {filterNonMusicAudio ? ' (filtered)' : ''}
          </Text>
        )}
      </View>
    </ScrollView>
  );
}

const s = StyleSheet.create({
  scroll: { flex: 1, backgroundColor: '#000000' },
  backBtn: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#1C1C1E',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.10)',
  },
  card: {
    backgroundColor: '#1C1C1E',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.07)',
    overflow: 'hidden',
  },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: 'rgba(255,255,255,0.08)', marginLeft: 16 },
  row: { flexDirection: 'row', alignItems: 'center' },
  rowCopy: { flex: 1 },
  switch: { width: 50, height: 30, borderRadius: 15, backgroundColor: 'rgba(255,255,255,0.16)', padding: 3, justifyContent: 'center' },
  switchOn: { backgroundColor: '#30D158' },
  switchThumb: { width: 24, height: 24, borderRadius: 12, backgroundColor: '#FFFFFF' },
  switchThumbOn: { alignSelf: 'flex-end', backgroundColor: '#FFFFFF' },
});
