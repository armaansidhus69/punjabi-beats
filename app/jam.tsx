import { useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, KeyboardAvoidingView, Platform, Pressable, ScrollView, Share, StyleSheet, TextInput, Text, View } from 'react-native';
import { Image as ExpoImage } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import Svg, { Circle, Path, Polygon, Rect } from 'react-native-svg';
import { estimatePositionMs } from '../src/api/jamClient';
import { jamShareUrl } from '../src/api/deepLinks';
import { usePlayer } from '../src/store/player';
import { useLibrary } from '../src/store/library';
import { useUi } from '../src/store/ui';
import { songToJamTrack, useJam } from '../src/store/jam';
import { NowPlayingBars } from '../src/components/NowPlayingBars';
import { searchSongsWithFallback } from '../src/api/engineFallback';
import type { Song } from '../src/api/saavn';
import { fmtTime } from '../src/theme/tokens';
import { FONT_BOLD, FONT_MED, FONT_SEMI } from '../src/theme/fonts';
import { UI } from '../src/theme/glass';
import { useBottomInsetPadding, useScale } from '../src/theme/layout';

/**
 * Jam — Spotify-style Listen Together room backed by persistent useJam store
 * so the room stays connected when browsing other screens.
 */
export default function Jam() {
  const params = useLocalSearchParams<{ code?: string }>();
  const k = useScale();
  const bottomPad = useBottomInsetPadding();

  const phase = useJam((st) => st.phase);
  const reconnecting = useJam((st) => st.reconnecting);
  const errorText = useJam((st) => st.errorText);
  const state = useJam((st) => st.state);
  const playback = useJam((st) => st.playback);
  const chat = useJam((st) => st.chat);
  const recent = useJam((st) => st.recent);
  const serverUrl = useJam((st) => st.serverUrl);
  const setServerUrl = useJam((st) => st.setServerUrl);
  const loadRecent = useJam((st) => st.loadRecent);
  const connectRoom = useJam((st) => st.connectRoom);
  const leaveRoom = useJam((st) => st.leaveRoom);
  const sendChat = useJam((st) => st.sendChat);
  const hostAction = useJam((st) => st.hostAction);
  const playTrackInRoom = useJam((st) => st.playTrackInRoom);
  const suggestTrackInRoom = useJam((st) => st.suggestTrackInRoom);
  const publishQueue = useJam((st) => st.publishQueue);

  const playlists = useLibrary((st) => st.playlists);
  const playing = usePlayer((st) => st.playing);

  const [name, setName] = useState('');
  const [roomCode, setRoomCode] = useState('');
  const [roomMode, setRoomMode] = useState<'collaborative' | 'host_only'>('collaborative');
  const [queueQuery, setQueueQuery] = useState('');
  const [queueResults, setQueueResults] = useState<Song[]>([]);
  const [queueSearching, setQueueSearching] = useState(false);
  const [roomTab, setRoomTab] = useState<'queue' | 'chat'>('queue');
  const [chatInput, setChatInput] = useState('');

  useEffect(() => {
    loadRecent();
  }, [loadRecent]);

  useEffect(() => {
    const incoming = typeof params.code === 'string' ? params.code.trim().toUpperCase() : '';
    if (incoming.length >= 4) {
      setRoomCode(incoming);
    }
  }, [params.code]);

  // Queue search — debounced.
  useEffect(() => {
    const q = queueQuery.trim();
    if (!q) {
      setQueueResults([]);
      return;
    }
    setQueueSearching(true);
    const t = setTimeout(() => {
      searchSongsWithFallback(q, 12)
        .then(setQueueResults)
        .catch(() => setQueueResults([]))
        .finally(() => setQueueSearching(false));
    }, 400);
    return () => clearTimeout(t);
  }, [queueQuery]);

  const amHost = !!state?.is_host;
  const canControl = amHost || state?.room_mode === 'collaborative';
  const roomPos = playback
    ? estimatePositionMs({
        position_ms: playback.position_ms,
        server_time_ms: playback.server_time_ms,
        is_playing: playback.is_playing,
      })
    : 0;
  const durationS = playback?.current_track ? playback.current_track.duration_ms / 1000 : 0;
  const fmtPos = (ms: number) => fmtTime(Math.floor(ms / 1000));

  const addToQueue = (song: Song) => {
    const track = songToJamTrack(song);
    if (canControl) {
      const nextQueue = [...(playback?.queue ?? []), track];
      publishQueue(nextQueue);
      useUi.getState().showToast('Added to the shared queue');
    } else {
      suggestTrackInRoom(song);
    }
  };

  const addPlaylistToQueue = (songs: Song[], playlistName: string) => {
    if (!songs.length) {
      useUi.getState().showToast(`"${playlistName}" is empty`);
      return;
    }
    const tracks = songs.map(songToJamTrack);
    if (canControl) {
      publishQueue([...(playback?.queue ?? []), ...tracks]);
      useUi.getState().showToast(`Shared "${playlistName}" (${tracks.length} songs)`);
    } else {
      songs.forEach((song) => suggestTrackInRoom(song));
    }
  };

  const lobby = (
    <View style={{ padding: 20 * k, gap: 12 * k }}>
      <Text style={{ fontFamily: FONT_MED, fontSize: 12 * k, color: UI.muted, letterSpacing: 2 * k }}>LISTENING, TOGETHER</Text>
      <Text style={{ fontFamily: FONT_BOLD, fontSize: 30 * k, color: UI.text, marginTop: -4 * k }}>Jam together</Text>
      <Text style={{ fontFamily: FONT_MED, fontSize: 13 * k, color: UI.muted, lineHeight: 19 * k }}>
        Share the same beat, wherever your friends are.
      </Text>

      {/* Host a room */}
      <View style={[s.card, { marginTop: 10 * k }]}>
        <Text style={{ fontFamily: FONT_SEMI, fontSize: 16 * k, color: UI.text }}>Host a room</Text>
        <Text style={{ fontFamily: FONT_MED, fontSize: 12 * k, color: UI.muted, marginTop: 2 * k, marginBottom: 12 * k }}>
          Start a room and share the code or invite link with friends.
        </Text>
        <TextInput
          testID="jam-name-input"
          value={name}
          onChangeText={setName}
          placeholder="Your display name"
          placeholderTextColor="rgba(255,255,255,0.35)"
          maxLength={32}
          style={[s.input, { marginBottom: 10 * k }]}
        />
        <View style={{ flexDirection: 'row', gap: 8 * k, marginBottom: 10 * k }}>
          {(['collaborative', 'host_only'] as const).map((m) => {
            const active = roomMode === m;
            return (
              <Pressable
                key={m}
                onPress={() => setRoomMode(m)}
                style={[
                  { flex: 1, paddingVertical: 8 * k, borderRadius: 999, alignItems: 'center' },
                  active ? { backgroundColor: UI.primaryBg } : s.secondaryPill,
                ]}
              >
                <Text style={{ fontFamily: FONT_SEMI, fontSize: 12 * k, color: active ? UI.primaryText : UI.text }}>
                  {m === 'collaborative' ? 'Everyone controls' : 'Host only'}
                </Text>
              </Pressable>
            );
          })}
        </View>
        <Pressable
          testID="jam-create"
          onPress={() => void connectRoom({ mode: 'create', name, roomMode })}
          style={({ pressed }) => [s.primaryPill, { paddingHorizontal: 20 * k, paddingVertical: 11 * k, alignItems: 'center' }, pressed && { opacity: 0.85 }]}
        >
          <Text style={{ fontFamily: FONT_SEMI, fontSize: 14 * k, color: UI.primaryText }}>Create Room</Text>
        </Pressable>
      </View>

      {/* Join with a code */}
      <View style={s.card}>
        <Text style={{ fontFamily: FONT_SEMI, fontSize: 16 * k, color: UI.text }}>Join with a code</Text>
        <Text style={{ fontFamily: FONT_MED, fontSize: 12 * k, color: UI.muted, marginTop: 2 * k, marginBottom: 12 * k }}>
          Enter the room code your friend shared.
        </Text>
        <TextInput
          testID="jam-code-input"
          value={roomCode}
          onChangeText={(t) => setRoomCode(t.toUpperCase())}
          placeholder="ABC123"
          placeholderTextColor="rgba(255,255,255,0.35)"
          autoCapitalize="characters"
          maxLength={6}
          style={[s.input, { marginBottom: 10 * k, letterSpacing: 4 * k, textAlign: 'center' }]}
        />
        <Pressable
          onPress={() => void connectRoom({ mode: 'join', name, roomCode })}
          disabled={!roomCode.trim()}
          style={({ pressed }) => [s.primaryPill, { paddingHorizontal: 20 * k, paddingVertical: 11 * k, alignItems: 'center' }, pressed && { opacity: 0.85 }, !roomCode.trim() && { opacity: 0.4 }]}
        >
          <Text style={{ fontFamily: FONT_SEMI, fontSize: 14 * k, color: UI.primaryText }}>Join Room</Text>
        </Pressable>
      </View>

      {/* Recent rooms */}
      {recent.length > 0 && (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 * k }}>
          {recent.map((code) => (
            <Pressable
              key={code}
              onPress={() => {
                setRoomCode(code);
                void connectRoom({ mode: 'join', name, roomCode: code });
              }}
              style={[s.secondaryPill, { paddingHorizontal: 14 * k, paddingVertical: 7 * k }]}
            >
              <Text style={{ fontFamily: FONT_SEMI, fontSize: 12 * k, color: UI.text }}>{code}</Text>
            </Pressable>
          ))}
        </View>
      )}

      {/* Server URL */}
      <TextInput
        value={serverUrl}
        onChangeText={setServerUrl}
        placeholder="wss://..."
        placeholderTextColor="rgba(255,255,255,0.3)"
        autoCapitalize="none"
        autoCorrect={false}
        style={[s.input, { fontSize: 11 * k, opacity: 0.7 }]}
      />

      {errorText && <Text style={{ fontFamily: FONT_MED, fontSize: 13 * k, color: '#FF6B6B' }}>{errorText}</Text>}
    </View>
  );

  if (phase === 'menu') {
    return (
      <View style={s.root}>
        <ScrollView contentContainerStyle={{ paddingTop: 14 * k, paddingBottom: bottomPad }}>
          <View style={{ paddingHorizontal: 20 * k }}>
            <BackHeader k={k} />
          </View>
          {lobby}
        </ScrollView>
      </View>
    );
  }

  if (phase === 'connecting') {
    return (
      <View style={[s.root, { padding: 20 * k }]}>
        <BackHeader k={k} label="Cancel" onBack={leaveRoom} />
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 14 * k }}>
          <ActivityIndicator color="#FFFFFF" size="large" />
          <Text style={{ fontFamily: FONT_MED, fontSize: 14 * k, color: UI.muted }}>Connecting to Jam room…</Text>
        </View>
      </View>
    );
  }

  return (
    <View style={s.root}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        <FlatList
          data={roomTab === 'queue' ? queueResults : []}
          keyExtractor={(item) => item.id}
          contentContainerStyle={{ padding: 20 * k, paddingTop: 14 * k, paddingBottom: bottomPad }}
          ListHeaderComponent={
            <View style={{ marginBottom: 16 * k }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                <BackHeader k={k} label="Back" />
                <Pressable
                  onPress={leaveRoom}
                  style={({ pressed }) => [
                    s.secondaryPill,
                    { height: 36, paddingHorizontal: 14, justifyContent: 'center', marginBottom: 14 },
                    pressed && { opacity: 0.75 },
                  ]}
                >
                  <Text style={{ fontFamily: FONT_SEMI, fontSize: 13, color: '#FF6B6B' }}>Leave</Text>
                </Pressable>
              </View>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 * k }}>
                <Text testID="jam-room-code" style={{ fontFamily: FONT_BOLD, fontSize: 26 * k, color: UI.text, letterSpacing: 2 * k, flex: 1 }}>
                  Room {state?.room_code ?? roomCode}
                </Text>
                <Pressable
                  testID="jam-share-invite"
                  onPress={() => {
                    const code = state?.room_code ?? roomCode;
                    if (!code) return;
                    const url = jamShareUrl(code);
                    const msg = `Join my Punjabi Beats Jam room (${code}): ${url}`;
                    if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
                      navigator.clipboard.writeText(url).then(() => useUi.getState().showToast('Jam invite link copied')).catch(() => {});
                    } else {
                      Share.share({ title: 'Join Punjabi Beats Jam', message: msg }).catch(() => {});
                    }
                  }}
                  style={({ pressed }) => [
                    { paddingHorizontal: 14 * k, paddingVertical: 8 * k, borderRadius: 999, backgroundColor: 'rgba(255,255,255,0.12)' },
                    pressed && { opacity: 0.75 },
                  ]}
                >
                  <Text style={{ fontFamily: FONT_SEMI, fontSize: 12.5 * k, color: UI.text }}>Share Invite</Text>
                </Pressable>
              </View>
              <Text style={{ fontFamily: FONT_MED, fontSize: 13 * k, color: reconnecting ? '#FFD60A' : UI.muted, marginTop: 4 * k }}>
                {reconnecting
                  ? 'Reconnecting to Jam…'
                  : amHost
                    ? 'You are the host 👑'
                    : state?.room_mode === 'collaborative'
                      ? 'Collaborative Jam · Everyone can control'
                      : 'Guest mode'}
              </Text>

              {/* Participants row */}
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 * k, marginTop: 14 * k }}>
                {(state?.participants ?? []).map((p) => (
                  <View key={p.user_id} style={{ alignItems: 'center', width: 64 * k }}>
                    <View style={[s.avatar, (p.is_host || p.is_cohost) && { borderColor: UI.primaryBg }]}>
                      <Text style={{ fontSize: 22 * k }}>{p.name.slice(0, 1).toUpperCase()}</Text>
                    </View>
                    <Text numberOfLines={1} style={{ fontFamily: FONT_MED, fontSize: 10 * k, color: UI.muted, marginTop: 4 * k }}>
                      {(p.is_host ? '👑 ' : '') + p.name}
                    </Text>
                  </View>
                ))}
              </View>

              {/* Now playing card */}
              <View style={[s.card, { marginTop: 16 * k }]}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 * k }}>
                  <View style={{ width: 54 * k, height: 54 * k, borderRadius: 10 * k, overflow: 'hidden', backgroundColor: 'rgba(255,255,255,0.08)' }}>
                    {playback?.current_track?.artwork ? (
                      <ExpoImage source={{ uri: playback.current_track.artwork }} style={StyleSheet.absoluteFill} contentFit="cover" transition={120} />
                    ) : null}
                    {playback?.current_track && (
                      <View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(0,0,0,0.48)', alignItems: 'center', justifyContent: 'center' }]}>
                        <NowPlayingBars playing={playing} size={18 * k} />
                      </View>
                    )}
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontFamily: FONT_MED, fontSize: 11 * k, color: '#FFE08A', letterSpacing: 1 * k }}>
                      {playback?.current_track ? (playing ? 'NOW PLAYING' : 'PAUSED') : 'IDLE'}
                    </Text>
                    <Text numberOfLines={1} style={{ fontFamily: FONT_SEMI, fontSize: 16 * k, color: UI.text, marginTop: 3 * k }}>
                      {playback?.current_track?.title ?? 'Nothing playing'}
                    </Text>
                    <Text numberOfLines={1} style={{ fontFamily: FONT_MED, fontSize: 13 * k, color: UI.muted, marginTop: 2 * k }}>
                      {playback?.current_track?.artist ?? 'Search below or play any song'}
                    </Text>
                  </View>
                </View>
                {durationS > 0 && (
                  <View style={{ marginTop: 10 * k }}>
                    <View style={s.barTrack}>
                      <View style={[s.barFill, { width: `${Math.min(100, (roomPos / (durationS * 1000)) * 100)}%` }]} />
                    </View>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 4 * k }}>
                      <Text style={{ fontFamily: FONT_MED, fontSize: 11, color: UI.muted }}>{fmtPos(roomPos)}</Text>
                      <Text style={{ fontFamily: FONT_MED, fontSize: 11, color: UI.muted }}>{fmtPos(durationS * 1000)}</Text>
                    </View>
                  </View>
                )}
                {canControl && (
                  <View style={{ flexDirection: 'row', gap: 18, alignItems: 'center', marginTop: 14 }}>
                    <Pressable testID="jam-skip-prev" onPress={() => hostAction('skip_prev')} hitSlop={8}>
                      <Svg width={20} height={20} viewBox="0 0 24 24">
                        <Polygon points="19,20 9,12 19,4" fill="#FFFFFF" />
                        <Rect x="5" y="4" width="3" height="16" fill="#FFFFFF" />
                      </Svg>
                    </Pressable>
                    <Pressable testID="jam-play-pause" onPress={() => hostAction(playing ? 'pause' : 'play')} hitSlop={8} style={[s.primaryPill, { paddingHorizontal: 22, paddingVertical: 10 }]}>
                      <Text style={{ fontFamily: FONT_SEMI, fontSize: 14, color: UI.primaryText }}>{playing ? 'Pause' : 'Play'}</Text>
                    </Pressable>
                    <Pressable testID="jam-skip-next" onPress={() => hostAction('skip_next')} hitSlop={8}>
                      <Svg width={20} height={20} viewBox="0 0 24 24">
                        <Polygon points="5,4 15,12 5,20" fill="#FFFFFF" />
                        <Rect x="16" y="4" width="3" height="16" fill="#FFFFFF" />
                      </Svg>
                    </Pressable>
                    <Pressable testID="jam-open-player" onPress={() => router.back()} hitSlop={8} style={{ marginLeft: 'auto' }}>
                      <Svg width={22} height={22} viewBox="0 0 24 24">
                        <Path d="M9 18V6l10-2v12" stroke="#FFFFFF" strokeWidth={1.8} fill="none" strokeLinecap="round" strokeLinejoin="round" />
                        <Circle cx="7" cy="18" r="2.4" fill="#FFFFFF" />
                        <Circle cx="17" cy="16" r="2.4" fill="#FFFFFF" />
                      </Svg>
                    </Pressable>
                  </View>
                )}
              </View>

              {/* Room tabs: Shared Queue | Live Chat */}
              <View style={{ flexDirection: 'row', gap: 8, marginTop: 18, marginBottom: 12 }}>
                {(['queue', 'chat'] as const).map((tab) => {
                  const active = roomTab === tab;
                  return (
                    <Pressable
                      key={tab}
                      testID={`jam-tab-${tab}`}
                      onPress={() => setRoomTab(tab)}
                      style={{
                        paddingHorizontal: 16,
                        paddingVertical: 8,
                        borderRadius: 999,
                        backgroundColor: active ? UI.pillActiveBg : UI.pillBg,
                      }}
                    >
                      <Text style={{ fontFamily: FONT_SEMI, fontSize: 13, color: active ? UI.pillActiveText : UI.text }}>
                        {tab === 'queue' ? `Queue (${playback?.queue?.length ?? 0})` : `Chat (${chat.length})`}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              {roomTab === 'chat' ? (
                <View style={[s.card, { gap: 10 }]}>
                  {chat.length === 0 ? (
                    <Text style={{ fontFamily: FONT_MED, fontSize: 13, color: UI.muted, textAlign: 'center', paddingVertical: 16 }}>
                      No messages yet — say hi!
                    </Text>
                  ) : (
                    <View style={{ gap: 8 }}>
                      {chat.map((m) => (
                        <View key={m.id} style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 8 }}>
                          <Text style={{ fontFamily: FONT_SEMI, fontSize: 13, color: m.is_host ? '#FFE08A' : '#FFFFFF' }}>
                            {(m.is_host ? '👑 ' : '') + m.user_name}:
                          </Text>
                          <Text style={{ flex: 1, fontFamily: FONT_MED, fontSize: 13, color: 'rgba(255,255,255,0.85)' }}>
                            {m.text}
                          </Text>
                        </View>
                      ))}
                    </View>
                  )}
                  <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center', marginTop: 4 }}>
                    <TextInput
                      testID="jam-chat-input"
                      value={chatInput}
                      onChangeText={setChatInput}
                      placeholder="Message the room…"
                      placeholderTextColor="rgba(255,255,255,0.35)"
                      onSubmitEditing={() => {
                        if (!chatInput.trim()) return;
                        sendChat(chatInput);
                        setChatInput('');
                      }}
                      style={[s.input, { flex: 1 }]}
                    />
                    <Pressable
                      testID="jam-chat-send"
                      onPress={() => {
                        if (!chatInput.trim()) return;
                        sendChat(chatInput);
                        setChatInput('');
                      }}
                      style={[s.primaryPill, { paddingHorizontal: 16, paddingVertical: 11 }]}
                    >
                      <Text style={{ fontFamily: FONT_SEMI, fontSize: 13, color: UI.primaryText }}>Send</Text>
                    </Pressable>
                  </View>
                </View>
              ) : (
                <>
                  {playlists.length > 0 && (
                    <ScrollView
                      horizontal
                      showsHorizontalScrollIndicator={false}
                      contentContainerStyle={{ gap: 8, paddingBottom: 10 }}
                    >
                      {playlists.map((pl) => (
                        <Pressable
                          key={pl.id}
                          testID={`jam-share-playlist-${pl.id}`}
                          onPress={() => addPlaylistToQueue(pl.songs, pl.name)}
                          style={({ pressed }) => [
                            s.secondaryPill,
                            { paddingHorizontal: 12, paddingVertical: 7 },
                            pressed && { opacity: 0.75 },
                          ]}
                        >
                          <Text style={{ fontFamily: FONT_MED, fontSize: 12, color: UI.text }}>
                            + {pl.name} ({pl.songs.length})
                          </Text>
                        </Pressable>
                      ))}
                    </ScrollView>
                  )}
                  <TextInput
                    testID="jam-queue-search"
                    value={queueQuery}
                    onChangeText={setQueueQuery}
                    placeholder="Search a song to play or add…"
                    placeholderTextColor="rgba(255,255,255,0.35)"
                    style={[s.input, { marginBottom: 8 }]}
                  />
                  {queueSearching && <ActivityIndicator color="#FFFFFF" style={{ marginVertical: 10 }} />}
                  {!queueQuery.trim() && (playback?.queue?.length ?? 0) > 0 && (
                    <View style={{ gap: 6, marginTop: 4 }}>
                      {playback!.queue.map((t, idx) => {
                        const isCurr = playback?.current_track?.id === t.id;
                        return (
                          <View
                            key={`${t.id}-${idx}`}
                            style={{
                              flexDirection: 'row',
                              alignItems: 'center',
                              gap: 10,
                              paddingVertical: 6,
                              paddingHorizontal: isCurr ? 8 : 0,
                              borderRadius: 10,
                              backgroundColor: isCurr ? 'rgba(255,196,106,0.12)' : 'transparent',
                            }}
                          >
                            <View style={{ width: 40, height: 40, borderRadius: 8, overflow: 'hidden', backgroundColor: 'rgba(255,255,255,0.06)' }}>
                              {t.artwork ? <ExpoImage source={{ uri: t.artwork }} style={StyleSheet.absoluteFill} contentFit="cover" transition={120} /> : null}
                              {isCurr && (
                                <View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(0,0,0,0.52)', alignItems: 'center', justifyContent: 'center' }]}>
                                  <NowPlayingBars playing={playing} size={14} />
                                </View>
                              )}
                            </View>
                            <View style={{ flex: 1 }}>
                              <Text numberOfLines={1} style={{ fontFamily: FONT_SEMI, fontSize: 13.5, color: isCurr ? '#FFE08A' : UI.text }}>{t.title}</Text>
                              <Text numberOfLines={1} style={{ fontFamily: FONT_MED, fontSize: 12, color: isCurr ? 'rgba(255,224,138,0.78)' : UI.muted }}>{t.artist}</Text>
                            </View>
                            {canControl && (
                              <Pressable
                                onPress={() => playTrackInRoom({ id: t.id, title: t.title, artist: t.artist, album: 'Jam', duration: Math.round((t.duration_ms || 0) / 1000), artwork: t.artwork || '', streamUrl: t.stream_url || '' })}
                                style={({ pressed }) => [s.secondaryPill, { paddingHorizontal: 12, paddingVertical: 6 }, pressed && { opacity: 0.75 }]}
                              >
                                <Text style={{ fontFamily: FONT_SEMI, fontSize: 12, color: UI.text }}>Play</Text>
                              </Pressable>
                            )}
                          </View>
                        );
                      })}
                    </View>
                  )}
                </>
              )}
            </View>
          }
          renderItem={({ item }) => (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6 }}>
              <View style={{ width: 44, height: 44, borderRadius: 8, overflow: 'hidden', backgroundColor: 'rgba(255,255,255,0.06)' }}>
                {item.artwork ? <ExpoImage source={{ uri: item.artwork }} style={StyleSheet.absoluteFill} contentFit="cover" transition={120} /> : null}
              </View>
              <View style={{ flex: 1 }}>
                <Text numberOfLines={1} style={{ fontFamily: FONT_SEMI, fontSize: 14, color: UI.text }}>{item.title}</Text>
                <Text numberOfLines={1} style={{ fontFamily: FONT_MED, fontSize: 12, color: UI.muted, marginTop: 1 }}>{item.artist}</Text>
              </View>
              {canControl && (
                <Pressable
                  onPress={() => playTrackInRoom(item)}
                  style={({ pressed }) => [s.primaryPill, { paddingHorizontal: 12, paddingVertical: 6 }, pressed && { opacity: 0.75 }]}
                >
                  <Text style={{ fontFamily: FONT_SEMI, fontSize: 12, color: UI.primaryText }}>Play</Text>
                </Pressable>
              )}
              <Pressable
                testID={`jam-add-${item.id}`}
                onPress={() => addToQueue(item)}
                style={({ pressed }) => [s.secondaryPill, { paddingHorizontal: 12, paddingVertical: 6 }, pressed && { opacity: 0.75 }]}
              >
                <Text style={{ fontFamily: FONT_SEMI, fontSize: 12, color: UI.text }}>Add</Text>
              </Pressable>
            </View>
          )}
        />
      </KeyboardAvoidingView>
    </View>
  );
}

function BackHeader({ k, label = 'Back', onBack }: { k: number; label?: string; onBack?: () => void }) {
  return (
    <Pressable
      hitSlop={10}
      accessibilityLabel={label}
      onPress={() => (onBack ? onBack() : router.canGoBack() ? router.back() : router.replace('/'))}
      style={({ pressed }) => [
        {
          alignSelf: 'flex-start',
          flexDirection: 'row',
          alignItems: 'center',
          backgroundColor: UI.pillBg,
          borderWidth: 1,
          borderColor: UI.cardBorder,
          height: 36,
          paddingHorizontal: 12,
          borderRadius: 999,
          gap: 4,
          marginBottom: 14,
        },
        pressed && { opacity: 0.75 },
      ]}
    >
      <Svg width={16} height={16} viewBox="0 0 24 24">
        <Path d="M15 18l-6-6 6-6" stroke="#FFFFFF" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" fill="none" />
      </Svg>
      <Text style={{ fontFamily: FONT_MED, fontSize: 14, color: UI.text }}>{label}</Text>
    </Pressable>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#000000' },
  card: { borderRadius: 16, borderWidth: 1, borderColor: UI.cardBorder, backgroundColor: UI.pillBg, padding: 14 },
  input: {
    borderRadius: 12,
    borderWidth: 1,
    borderColor: UI.border,
    backgroundColor: UI.pillBg,
    paddingHorizontal: 14,
    paddingVertical: 10,
    color: '#FFFFFF',
    fontFamily: FONT_MED,
    fontSize: 14,
  },
  primaryPill: { borderRadius: 999, backgroundColor: UI.primaryBg },
  secondaryPill: { borderRadius: 999, backgroundColor: UI.pillBg, borderWidth: 1, borderColor: UI.border },
  avatar: {
    width: 48,
    height: 48,
    borderRadius: 24,
    borderWidth: 1.5,
    borderColor: UI.border,
    backgroundColor: UI.cardBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  barTrack: { height: 6, borderRadius: 3, backgroundColor: 'rgba(255,255,255,0.14)', overflow: 'hidden' },
  barFill: { height: 6, borderRadius: 3, backgroundColor: '#FFFFFF' },
});
