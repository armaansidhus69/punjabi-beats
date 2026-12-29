import { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { BlurView } from 'expo-blur';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import type { Song } from '../../api/saavn';
import { usePlayer } from '../../store/player';
import { useLibrary } from '../../store/library';
import { useUi } from '../../store/ui';
import { UI } from '../../theme/glass';
import { FONT_BOLD, FONT_MED, FONT_SEMI } from '../../theme/fonts';
import { useScale } from '../../theme/layout';
import { RowIcon, type IconName } from '../options/OptionsIcons';
import { TrackCreditsSheet } from '../TrackCreditsSheet';

interface MenuRow {
  id: string;
  icon: IconName;
  label: string;
  sub?: string;
  testID: string;
  onPress: () => void;
}

/**
 * Compact track menu opened from the top-right ⋮ button of the full player:
 * Add to playlist, View album, View artist, Report / Credits, plus More options
 * (which opens the full OptionsSheet with queue/radio/download/equalizer tools).
 */
export function PlayerMenuSheet({
  song,
  visible,
  onClose,
  onMore,
}: {
  song: Song | null;
  visible: boolean;
  onClose: () => void;
  onMore: () => void;
}) {
  const k = useScale();
  const playlists = useLibrary((s) => s.playlists);
  const addToPlaylist = useLibrary((s) => s.addToPlaylist);
  const showToast = useUi((s) => s.showToast);
  const [showPlaylists, setShowPlaylists] = useState(false);
  const [creditsSong, setCreditsSong] = useState<Song | null>(null);

  const close = () => {
    setShowPlaylists(false);
    onClose();
  };

  if (!song) {
    return (
      <TrackCreditsSheet
        song={creditsSong}
        visible={Boolean(creditsSong)}
        onClose={() => setCreditsSong(null)}
      />
    );
  }

  const leavePlayer = () => usePlayer.getState().setExpanded(false);

  const openAlbum = (album: string) => {
    close();
    leavePlayer();
    router.push({ pathname: '/album', params: { name: album } });
  };

  const openArtist = (artist: string) => {
    close();
    leavePlayer();
    router.push({ pathname: '/artist', params: { name: artist } });
  };

  const album = song.album?.trim() ?? '';
  const artist = song.artist?.trim() ?? '';

  const rows: MenuRow[] = [
    {
      id: 'playlist',
      icon: 'playlist',
      label: 'Add to playlist',
      sub: playlists.length
        ? `${playlists.length} playlist${playlists.length === 1 ? '' : 's'}`
        : 'Create one in Library',
      testID: 'player-menu-add-playlist',
      onPress: () => setShowPlaylists((v) => !v),
    },
    ...(album
      ? [
          {
            id: 'album',
            icon: 'album' as IconName,
            label: 'View album',
            sub: album,
            testID: 'player-menu-view-album',
            onPress: () => openAlbum(album),
          },
        ]
      : []),
    ...(artist
      ? [
          {
            id: 'artist',
            icon: 'artist' as IconName,
            label: 'View artist',
            sub: artist,
            testID: 'player-menu-view-artist',
            onPress: () => openArtist(artist),
          },
        ]
      : []),
    {
      id: 'credits',
      icon: 'info',
      label: 'Report / Credits',
      sub: 'Track info, credits & report',
      testID: 'player-menu-credits',
      onPress: () => {
        setCreditsSong(song);
        close();
      },
    },
  ];

  return (
    <>
      <Modal visible={visible} transparent animationType="fade" onRequestClose={close}>
        <Pressable style={s.backdrop} onPress={close} testID="player-menu-backdrop">
          <Pressable
            style={[s.sheet, { paddingHorizontal: 12 * k, paddingBottom: 22 * k }]}
            onPress={() => {}}
            testID="player-menu-sheet"
          >
            <BlurView intensity={55} tint="dark" style={StyleSheet.absoluteFill} />
            <View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(18,18,22,0.95)' }]} />
            <View style={s.handle} />

            {/* Track header */}
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 * k, paddingHorizontal: 10 * k, paddingBottom: 12 * k }}>
              <View style={{ width: 42 * k, height: 42 * k, borderRadius: 9 * k, overflow: 'hidden', backgroundColor: 'rgba(255,255,255,0.08)' }}>
                {song.artwork ? (
                  <Image source={{ uri: song.artwork }} style={StyleSheet.absoluteFill} contentFit="cover" />
                ) : null}
              </View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text numberOfLines={1} style={[s.trackTitle, { fontSize: 15 * k }]}>
                  {song.title}
                </Text>
                <Text numberOfLines={1} style={[s.trackArtist, { fontSize: 12.5 * k }]}>
                  {song.artist}
                </Text>
              </View>
            </View>
            <View style={s.divider} />

            <ScrollView style={{ maxHeight: 430 * k }} showsVerticalScrollIndicator={false} bounces={false}>
              {rows.map((r) => (
                <View key={r.id}>
                  <Pressable
                    testID={r.testID}
                    onPress={r.onPress}
                    style={({ pressed }) => [
                      s.row,
                      { minHeight: (r.sub ? 50 : 44) * k, paddingHorizontal: 10 * k, paddingVertical: 6 * k, gap: 14 * k },
                      pressed && s.rowPressed,
                    ]}
                  >
                    <RowIcon name={r.icon} size={21 * k} color="#FFFFFF" />
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text numberOfLines={1} style={[s.rowLabel, { fontSize: 15.5 * k }]}>
                        {r.label}
                      </Text>
                      {r.sub ? (
                        <Text numberOfLines={1} style={[s.rowSub, { fontSize: 12 * k }]}>
                          {r.sub}
                        </Text>
                      ) : null}
                    </View>
                    {r.id === 'playlist' ? (
                      <Text style={{ fontFamily: FONT_MED, fontSize: 15 * k, color: 'rgba(255,255,255,0.5)' }}>
                        {showPlaylists ? '⌃' : '›'}
                      </Text>
                    ) : null}
                  </Pressable>

                  {r.id === 'playlist' && showPlaylists ? (
                    <View
                      testID="player-menu-playlist-picker"
                      style={[s.picker, { marginHorizontal: 10 * k, marginBottom: 8 * k, padding: 8 * k, borderRadius: 14 * k, gap: 4 * k }]}
                    >
                      {playlists.length === 0 ? (
                        <>
                          <Text style={[s.pickerEmpty, { fontSize: 12.5 * k, paddingHorizontal: 4 * k, paddingVertical: 4 * k }]}>
                            No playlists yet. Create one in Library first.
                          </Text>
                          <Pressable
                            testID="player-menu-open-library"
                            onPress={() => {
                              close();
                              leavePlayer();
                              router.push('/library');
                            }}
                            style={({ pressed }) => [s.pickerRow, { paddingHorizontal: 10 * k, paddingVertical: 10 * k, borderRadius: 10 * k }, pressed && { opacity: 0.75 }]}
                          >
                            <Text style={[s.pickerName, { fontSize: 13.5 * k }]}>Open Library</Text>
                            <Text style={[s.pickerCount, { fontSize: 12 * k }]}>›</Text>
                          </Pressable>
                        </>
                      ) : (
                        playlists.map((pl) => {
                          const alreadyIn = pl.songs.some((x) => x.id === song.id);
                          return (
                            <Pressable
                              key={pl.id}
                              testID={`player-menu-add-to-${pl.id}`}
                              onPress={() => {
                                addToPlaylist(pl.id, song);
                                showToast(alreadyIn ? `Already in ${pl.name}` : `Added to ${pl.name}`);
                                close();
                              }}
                              style={({ pressed }) => [s.pickerRow, { paddingHorizontal: 10 * k, paddingVertical: 10 * k, borderRadius: 10 * k }, pressed && { opacity: 0.75 }]}
                            >
                              <Text numberOfLines={1} style={[s.pickerName, { fontSize: 13.5 * k }]}>
                                {pl.name}
                              </Text>
                              <Text style={[s.pickerCount, { fontSize: 12 * k }]}>
                                {alreadyIn ? 'Added' : `+ ${pl.songs.length}`}
                              </Text>
                            </Pressable>
                          );
                        })
                      )}
                    </View>
                  ) : null}
                </View>
              ))}

              <View style={[s.divider, { marginVertical: 4 * k }]} />

              <Pressable
                testID="player-menu-more"
                onPress={() => {
                  close();
                  onMore();
                }}
                style={({ pressed }) => [
                  s.row,
                  { minHeight: 50 * k, paddingHorizontal: 10 * k, paddingVertical: 6 * k, gap: 14 * k },
                  pressed && s.rowPressed,
                ]}
              >
                <RowIcon name="offset" size={21 * k} color="rgba(255,255,255,0.85)" />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text numberOfLines={1} style={[s.rowLabel, { fontSize: 15.5 * k }]}>
                    More options
                  </Text>
                  <Text numberOfLines={1} style={[s.rowSub, { fontSize: 12 * k }]}>
                    Queue, radio, download & more
                  </Text>
                </View>
              </Pressable>
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>

      <TrackCreditsSheet
        song={creditsSong}
        visible={Boolean(creditsSong)}
        onClose={() => setCreditsSong(null)}
      />
    </>
  );
}

const s = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: UI.backdrop, justifyContent: 'flex-end' },
  sheet: {
    overflow: 'hidden',
    paddingTop: 10,
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    borderTopWidth: 1,
    borderColor: UI.border,
  },
  handle: {
    alignSelf: 'center',
    width: 38,
    height: 4,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.45)',
    marginBottom: 12,
  },
  trackTitle: { fontFamily: FONT_BOLD, color: '#FFFFFF' },
  trackArtist: { fontFamily: FONT_MED, color: UI.muted, marginTop: 2 },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: 'rgba(255,255,255,0.12)', marginHorizontal: 10 },
  row: { flexDirection: 'row', alignItems: 'center', borderRadius: 12 },
  rowPressed: { backgroundColor: 'rgba(255,255,255,0.08)' },
  rowLabel: { fontFamily: FONT_MED, color: '#FFFFFF' },
  rowSub: { fontFamily: FONT_MED, color: UI.muted, marginTop: 1 },
  picker: {
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
  },
  pickerEmpty: { fontFamily: FONT_MED, color: UI.muted },
  pickerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    backgroundColor: 'rgba(255,255,255,0.07)',
  },
  pickerName: { fontFamily: FONT_SEMI, color: '#FFFFFF', flex: 1 },
  pickerCount: { fontFamily: FONT_MED, color: 'rgba(255,255,255,0.62)' },
});
