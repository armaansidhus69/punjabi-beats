import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, TextInput, Text, View } from 'react-native';
import { Image as ExpoImage } from 'expo-image';
import { router } from 'expo-router';
import Svg, { Circle, Path, Polygon, Rect } from 'react-native-svg';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  DEFAULT_JAM_URL,
  connectJam,
  estimatePositionMs,
  jamCommands,
  withJamAuthToken,
  type JamInbound,
  type JamParticipant,
  type JamPlayback,
  type JamSocket,
  type JamSyncState,
  type JamTrack,
} from '../src/api/jamClient';
import { usePlayer } from '../src/store/player';
import { useLibrary } from '../src/store/library';
import { useUi } from '../src/store/ui';
import { supabase } from '../src/api/supabase';
import { searchSongsWithFallback } from '../src/api/engineFallback';
import type { Song } from '../src/api/saavn';
import { fmtTime } from '../src/theme/tokens';
import { FONT_BOLD, FONT_MED, FONT_SEMI } from '../src/theme/fonts';
import { UI } from '../src/theme/glass';
import { useBottomInsetPadding, useScale } from '../src/theme/layout';

/**
 * Jam — Listen Together, same layout as the original app's Jam screen:
 * lobby ("Jam together", Host a room / Join with a code, Recent rooms),
 * room (Room CODE header, participants row, now-playing card with host
 * controls, Shared Queue with search-to-add). No chat — matching the
 * original UI. Works with any LastWave-Jam compatible server.
 */

type Phase = 'menu' | 'connecting' | 'room';
const RECENT_KEY = 'pb-jam-recent';

export default function Jam() {
  const k = useScale();
  const bottomPad = useBottomInsetPadding();

  const [phase, setPhase] = useState<Phase>('menu');
  const [name, setName] = useState('');
  const [roomCode, setRoomCode] = useState('');
  const [recent, setRecent] = useState<string[]>([]);
  const [status, setStatus] = useState<'connecting' | 'open' | 'closed' | 'error'>('closed');
  const [errorText, setErrorText] = useState<string | null>(null);
  const [state, setState] = useState<JamSyncState | null>(null);
  const [playback, setPlayback] = useState<JamPlayback | null>(null);
  const [serverUrl, setServerUrl] = useState(DEFAULT_JAM_URL);
  const [queueQuery, setQueueQuery] = useState('');
  const [queueResults, setQueueResults] = useState<Song[]>([]);
  const [queueSearching, setQueueSearching] = useState(false);

  const socketRef = useRefSocket();
  const roomQueueRef = useRef<JamTrack[]>([]);
  const myIdRef = useRef<string | null>(null);
  const phaseRef = useRef<Phase>('menu');
  useEffect(() => {
    phaseRef.current = phase;
  }, [phase]);

  useEffect(() => {
    AsyncStorage.getItem(RECENT_KEY)
      .then((v) => v && setRecent(JSON.parse(v)))
      .catch(() => {});
  }, []);

  const rememberRoom = useCallback((code: string) => {
    setRecent((prev) => {
      const next = [code, ...prev.filter((c) => c !== code)].slice(0, 5);
      AsyncStorage.setItem(RECENT_KEY, JSON.stringify(next)).catch(() => {});
      return next;
    });
  }, []);

  const playSong = usePlayer((s) => s.playSong);
  const playlists = useLibrary((s) => s.playlists);
  const toggle = usePlayer((s) => s.toggle);
  const next = usePlayer((s) => s.next);
  const position = usePlayer((s) => s.position);
  const playing = usePlayer((s) => s.playing);

  const resolveAndPlay = useCallback(
    async (track: { title: string; artist: string }, queueFrom: string) => {
      const res = await searchSongsWithFallback(`${track.title} ${track.artist}`, 10).catch(() => []);
      const match =
        res.find((s) => s.title.toLowerCase() === track.title.toLowerCase()) ??
        res.find((s) => s.title.toLowerCase().includes(track.title.toLowerCase().slice(0, 12))) ??
        res[0];
      if (match) playSong(match, [match], queueFrom);
      else useUi.getState().showToast(`Couldn't find "${track.title}" locally`);
    },
    [playSong],
  );

  const handleMessage = useCallback(
    (msg: JamInbound) => {
      switch (msg.type) {
        case 'sync_state': {
          const st = msg.payload as JamSyncState;
          setState(st);
          setPlayback(st.playback);
          myIdRef.current = st.user_id;
          rememberRoom(st.room_code);
          setPhase('room');
          break;
        }
        case 'sync_playback': {
          const pb = msg.payload as JamPlayback & { action?: string };
          setPlayback(pb);
          if (pb.queue) roomQueueRef.current = pb.queue;
          const track = pb.current_track;
          if (track) resolveAndPlay(track, 'Jam');
          break;
        }
        case 'queue_updated': {
          const { queue } = msg.payload as { queue: JamTrack[] };
          roomQueueRef.current = queue ?? [];
          setPlayback((prev) => (prev ? { ...prev, queue: queue ?? [] } : prev));
          break;
        }
        case 'participant_joined': {
          const joined = msg.payload as JamParticipant;
          setState((prev) => (prev && !prev.participants.some((p) => p.user_id === joined.user_id)
            ? { ...prev, participants: [...prev.participants, joined] }
            : prev));
          break;
        }
        case 'participant_left': {
          const left = msg.payload as { user_id: string };
          setState((prev) => (prev ? { ...prev, participants: prev.participants.filter((p) => p.user_id !== left.user_id) } : prev));
          break;
        }
        case 'error': {
          const err = msg.payload as { code: string; message?: string };
          useUi.getState().showToast(err.code === 'rate_limited' ? 'Slow down — try again in a minute' : err.message || err.code);
          break;
        }
        default:
          break;
      }
    },
    [resolveAndPlay, rememberRoom],
  );

  const send = useCallback((type: string, payload?: unknown) => {
    socketRef.current?.send(type, payload);
  }, [socketRef]);

  const connect = useCallback(
    async (mode: 'join' | 'create', roomMode: 'host_only' | 'collaborative' = 'host_only') => {
      const trimmedName = name.trim() || `Guest${Math.floor(100 + Math.random() * 900)}`;
      if (mode === 'join' && roomCode.trim().length < 4) {
        setErrorText('Enter the 6-character room code');
        return;
      }
      setErrorText(null);
      setStatus('connecting');
      setPhase('connecting');
      socketRef.current?.close();
      let accessToken: string | null = null;
      try {
        const { data } = await supabase.auth.getSession();
        accessToken = data.session?.access_token ?? null;
      } catch {
        accessToken = null;
      }
      const targetUrl = withJamAuthToken(serverUrl.trim() || DEFAULT_JAM_URL, accessToken);
      socketRef.current = connectJam(
        targetUrl,
        handleMessage,
        (s) => {
          setStatus(s);
          if (s === 'open') {
            if (mode === 'create') send('create_room', { name: trimmedName, room_mode: roomMode });
            else send('join_room', { room_code: roomCode.trim().toUpperCase(), name: trimmedName });
          }
          if (s === 'closed' || s === 'error') {
            if (phaseRef.current === 'room') useUi.getState().showToast('Jam room disconnected');
            setPhase('menu');
            setStatus('error');
            setErrorText('Could not reach the Jam server. Retry or change the server URL.');
          }
        },
      );
    },
    [name, roomCode, serverUrl, handleMessage, send, socketRef],
  );

  const leaveRoom = useCallback(() => {
    socketRef.current?.close();
    socketRef.current = null;
    setPhase('menu');
    setState(null);
    setPlayback(null);
  }, [socketRef]);

  // Keepalive ping every 20s so Supabase Edge Function WebSocket doesn't idle-timeout.
  useEffect(() => {
    if (phase !== 'room') return;
    const t = setInterval(() => {
      send('ping', Date.now());
    }, 20_000);
    return () => clearInterval(t);
  }, [phase, send]);

  // Host heartbeat: keep the room informed of the local position.
  useEffect(() => {
    if (phase !== 'room' || !state?.is_host || !playing) return;
    const t = setInterval(() => {
      send('playback_action', { action: 'sync_position', position_ms: Math.round(position * 1000), client_time_ms: Date.now() });
    }, 5000);
    return () => clearInterval(t);
  }, [phase, playing, position, send, state?.is_host]);

  useEffect(() => () => socketRef.current?.close(), [socketRef]);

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
  const roomPos = playback ? estimatePositionMs({ position_ms: playback.position_ms, server_time_ms: playback.server_time_ms, is_playing: playback.is_playing }) : 0;
  const durationS = playback?.current_track ? playback.current_track.duration_ms / 1000 : 0;
  const fmtPos = (ms: number) => fmtTime(Math.floor(ms / 1000));

  const hostAction = (action: 'play' | 'pause' | 'skip_next' | 'skip_prev') => {
    if (!amHost) {
      useUi.getState().showToast('Only the host controls playback');
      return;
    }
    send('playback_action', { action, position_ms: Math.round(position * 1000), client_time_ms: Date.now() });
    if (action === 'play' && !playing) toggle();
    if (action === 'pause' && playing) toggle();
    if (action === 'skip_next') next();
  };

  /** Publish the accumulated shared queue (host only). */
  const publishQueue = useCallback(
    (tracks: JamTrack[]) => {
      if (!amHost) return;
      setPlayback((prev) => (prev ? { ...prev, queue: tracks } : prev));
      send('queue_update', { tracks });
    },
    [amHost, send],
  );

  const toJamTrack = (song: Song): JamTrack => ({
    id: song.id,
    title: song.title,
    artist: song.artist,
    duration_ms: Math.round((song.duration || 0) * 1000),
    artwork: song.artwork ?? null,
    stream_url: song.streamUrl ?? null,
  });

  const addToQueue = (song: Song) => {
    const track = toJamTrack(song);
    if (amHost) {
      roomQueueRef.current = [...roomQueueRef.current, track];
      publishQueue(roomQueueRef.current);
      useUi.getState().showToast('Added to the shared queue');
    } else {
      send('suggest_track', { track });
      useUi.getState().showToast('Suggested to the host');
    }
  };

  const addPlaylistToQueue = (songs: Song[], playlistName: string) => {
    if (!songs.length) {
      useUi.getState().showToast(`"${playlistName}" is empty`);
      return;
    }
    const tracks = songs.map(toJamTrack);
    if (amHost) {
      roomQueueRef.current = [...roomQueueRef.current, ...tracks];
      publishQueue(roomQueueRef.current);
      useUi.getState().showToast(`Shared "${playlistName}" (${tracks.length} songs)`);
    } else {
      tracks.forEach((track) => send('suggest_track', { track }));
      useUi.getState().showToast(`Suggested "${playlistName}" to the host`);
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
          Start a room and share the code with friends.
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
        <Pressable
          testID="jam-create"
          onPress={() => connect('create', 'host_only')}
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
          testID="jam-join"
          onPress={() => connect('join')}
          style={({ pressed }) => [s.primaryPill, { paddingHorizontal: 20 * k, paddingVertical: 11 * k, alignItems: 'center' }, pressed && { opacity: 0.85 }, !roomCode.trim() && { opacity: 0.4 }]}
        >
          <Text style={{ fontFamily: FONT_SEMI, fontSize: 14 * k, color: UI.primaryText }}>Join Room</Text>
        </Pressable>
      </View>

      {/* Recent rooms */}
      {recent.length > 0 && (
        <View style={s.card}>
          <Text style={{ fontFamily: FONT_SEMI, fontSize: 14 * k, color: UI.text, marginBottom: 8 * k }}>Recent rooms</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 * k }}>
            {recent.map((code) => (
              <Pressable
                key={code}
                testID={`jam-recent-${code}`}
                onPress={() => { setRoomCode(code); connect('join'); }}
                style={({ pressed }) => [s.secondaryPill, { paddingHorizontal: 14 * k, paddingVertical: 7 * k }, pressed && { opacity: 0.75 }]}
              >
                <Text style={{ fontFamily: FONT_SEMI, fontSize: 12 * k, color: UI.text }}>{code}</Text>
              </Pressable>
            ))}
          </View>
        </View>
      )}

      <TextInput
        testID="jam-server-input"
        value={serverUrl}
        onChangeText={setServerUrl}
        placeholder="Jam server URL"
        placeholderTextColor="rgba(255,255,255,0.3)"
        autoCapitalize="none"
        style={[s.input, { fontSize: 11 }]}
      />

      {phase === 'connecting' && <ActivityIndicator color="#FFFFFF" style={{ marginTop: 10 }} />}
      {errorText && <Text testID="jam-error" style={{ fontFamily: FONT_MED, fontSize: 13, color: UI.danger }}>{errorText}</Text>}
    </View>
  );

  if (phase !== 'room') {
    return (
      <View style={s.root}>
        <BackHeader k={k} />
        <FlatList
          data={[] as number[]}
          keyExtractor={(i) => String(i)}
          renderItem={() => null}
          ListHeaderComponent={lobby}
          contentContainerStyle={{ paddingBottom: bottomPad }}
        />
      </View>
    );
  }

  return (
    <View style={s.root}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        <FlatList
          data={queueResults}
          keyExtractor={(s) => s.id}
          contentContainerStyle={{ padding: 20 * k, paddingTop: 14 * k, paddingBottom: bottomPad }}
          ListHeaderComponent={
            <View style={{ marginBottom: 16 * k }}>
              {/* Room header */}
              <BackHeader k={k} label="Leave" onBack={leaveRoom} />
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 * k }}>
                <Text testID="jam-room-code" style={{ fontFamily: FONT_BOLD, fontSize: 26 * k, color: UI.text, letterSpacing: 2 * k, flex: 1 }}>
                  Room {state?.room_code ?? roomCode}
                </Text>
              </View>
              <Text style={{ fontFamily: FONT_MED, fontSize: 13 * k, color: UI.muted, marginTop: 4 * k }}>
                {amHost ? 'You are the host 👑' : 'Guest mode'}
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
                <Text style={{ fontFamily: FONT_MED, fontSize: 11 * k, color: UI.muted, letterSpacing: 1 * k }}>NOW PLAYING</Text>
                <Text numberOfLines={1} style={{ fontFamily: FONT_SEMI, fontSize: 17 * k, color: UI.text, marginTop: 6 * k }}>
                  {playback?.current_track?.title ?? 'Nothing playing'}
                </Text>
                <Text numberOfLines={1} style={{ fontFamily: FONT_MED, fontSize: 13 * k, color: UI.muted, marginTop: 2 * k }}>
                  {playback?.current_track?.artist ?? 'Start a song from your player'}
                </Text>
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
                {amHost && (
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

              {/* Shared queue */}
              <Text style={{ fontFamily: FONT_SEMI, fontSize: 14, color: UI.text, marginTop: 18, marginBottom: 8 }}>Shared queue</Text>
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
                placeholder="Add a song to the shared queue…"
                placeholderTextColor="rgba(255,255,255,0.35)"
                style={[s.input, { marginBottom: 8 }]}
              />
              {queueSearching && <ActivityIndicator color="#FFFFFF" style={{ marginVertical: 10 }} />}
              {!queueQuery.trim() && (playback?.queue?.length ?? 0) > 0 && (
                <View style={{ gap: 6, marginTop: 4 }}>
                  {playback!.queue.map((t, idx) => (
                    <View key={`${t.id}-${idx}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6 }}>
                      <View style={{ width: 40, height: 40, borderRadius: 8, overflow: 'hidden', backgroundColor: 'rgba(255,255,255,0.06)' }}>
                        {t.artwork ? <ExpoImage source={{ uri: t.artwork }} style={StyleSheet.absoluteFill} contentFit="cover" transition={120} /> : null}
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text numberOfLines={1} style={{ fontFamily: FONT_SEMI, fontSize: 13.5, color: UI.text }}>{t.title}</Text>
                        <Text numberOfLines={1} style={{ fontFamily: FONT_MED, fontSize: 12, color: UI.muted }}>{t.artist}</Text>
                      </View>
                      {amHost && (
                        <Pressable
                          onPress={() => send('playback_action', { action: 'change_track', track: t })}
                          style={({ pressed }) => [s.secondaryPill, { paddingHorizontal: 12, paddingVertical: 6 }, pressed && { opacity: 0.75 }]}
                        >
                          <Text style={{ fontFamily: FONT_SEMI, fontSize: 12, color: UI.text }}>Play</Text>
                        </Pressable>
                      )}
                    </View>
                  ))}
                </View>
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

function useRefSocket() {
  const ref = useStableRef<JamSocket | null>(null);
  return ref;
}
function useStableRef<T>(initial: T) {
  const ref = useRef<T>(initial);
  return ref;
}
void useRefSocket;
void useStableRef;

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
