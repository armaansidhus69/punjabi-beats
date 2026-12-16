import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, KeyboardAvoidingView, Platform, Pressable, StyleSheet, TextInput, Text, View } from 'react-native';
import { router } from 'expo-router';
import Svg, { Path, Polygon, Rect } from 'react-native-svg';
import {
  DEFAULT_JAM_URL,
  connectJam,
  estimatePositionMs,
  jamCommands,
  type JamChatMessage,
  type JamError,
  type JamInbound,
  type JamPlayback,
  type JamParticipant,
  type JamSocket,
  type JamSyncState,
} from '../src/api/jamClient';
import { usePlayer } from '../src/store/player';
import { searchSongsWithFallback } from '../src/api/engineFallback';
import { fmtTime } from '../src/theme/tokens';
import { FONT_BOLD, FONT_MED, FONT_SEMI } from '../src/theme/fonts';
import { UI } from '../src/theme/glass';
import { useBottomInsetPadding, useScale } from '../src/theme/layout';

/**
 * Jam — Listen Together. Join a room by code (or create one), follow or drive
 * playback together, and chat. Works with any LastWave-Jam compatible server;
 * the URL can be overridden per connection.
 */

type Phase = 'menu' | 'connecting' | 'room';

export default function Jam() {
  const k = useScale();
  const bottomPad = useBottomInsetPadding();

  const [phase, setPhase] = useState<Phase>('menu');
  const [name, setName] = useState('');
  const [roomCode, setRoomCode] = useState('');
  const [status, setStatus] = useState<'connecting' | 'open' | 'closed' | 'error'>('closed');
  const [errorText, setErrorText] = useState<string | null>(null);
  const [state, setState] = useState<JamSyncState | null>(null);
  const [playback, setPlayback] = useState<JamPlayback | null>(null);
  const [chat, setChat] = useState<JamChatMessage[]>([]);
  const [chatDraft, setChatDraft] = useState('');
  const [serverUrl, setServerUrl] = useState(DEFAULT_JAM_URL);

  const socketRef = useRef<JamSocket | null>(null);
  const phaseRef = useRef<Phase>('menu');
  useEffect(() => {
    phaseRef.current = phase;
  }, [phase]);
  const myIdRef = useRef<string | null>(null);
  const isHostRef = useRef(false);
  const lastSyncTrackRef = useRef<string | null>(null);
  const resolvedRef = useRef<Map<string, string>>(new Map()); // "title|artist" -> song id
  const chatListRef = useRef<FlatList<JamChatMessage> | null>(null);

  const playSong = usePlayer((s) => s.playSong);
  const toggle = usePlayer((s) => s.toggle);
  const seek = usePlayer((s) => s.seek);
  const next = usePlayer((s) => s.next);
  const position = usePlayer((s) => s.position);
  const playing = usePlayer((s) => s.playing);
  const showToast = useCallback((m: string) => useUiToast(m), []);

  const send = useCallback((type: string, payload?: unknown) => {
    socketRef.current?.send(type, payload);
  }, []);

  /** Find a locally playable song for a remote track and start it. */
  const resolveAndPlay = useCallback(
    async (track: { title: string; artist: string }, queueFrom: string) => {
      const key = `${track.title}|${track.artist}`;
      const cachedId = resolvedRef.current.get(key);
      if (cachedId) {
        const { useLibrary } = await import('../src/store/library');
        const lib = useLibrary.getState();
        const cached = [...lib.likes, ...lib.recent].find((s) => s.id === cachedId);
        if (cached) {
          playSong(cached, [cached], queueFrom);
          return;
        }
      }
      const res = await searchSongsWithFallback(`${track.title} ${track.artist}`, 10).catch(() => []);
      const match =
        res.find((s) => s.title.toLowerCase() === track.title.toLowerCase()) ??
        res.find((s) => s.title.toLowerCase().includes(track.title.toLowerCase().slice(0, 12))) ??
        res[0];
      if (match) {
        resolvedRef.current.set(key, match.id);
        playSong(match, [match], queueFrom);
      } else {
        showToast(`Couldn't find "${track.title}" to play locally`);
      }
    },
    [playSong, showToast],
  );

  const handleMessage = useCallback(
    (msg: JamInbound) => {
      switch (msg.type) {
        case 'sync_state': {
          const st = msg.payload as JamSyncState;
          setState(st);
          setPlayback(st.playback);
          setChat(st.chat_history ?? []);
          myIdRef.current = st.user_id;
          isHostRef.current = st.is_host;
          setPhase('room');
          break;
        }
        case 'sync_playback': {
          const pb = msg.payload as JamPlayback & { action?: string };
          setPlayback(pb);
          const track = pb.current_track;
          const key = track ? `${track.id}:${pb.revision}` : null;
          if (track && key !== lastSyncTrackRef.current) {
            lastSyncTrackRef.current = key;
            resolveAndPlay(track, 'Jam');
          }
          break;
        }
        case 'chat_message':
          setChat((prev) => [...prev.slice(-99), msg.payload as JamChatMessage]);
          break;
        case 'participant_joined':
          const joined = msg.payload as JamParticipant;
          setState((prev) => (prev && !prev.participants.some((p) => p.user_id === joined.user_id)
            ? { ...prev, participants: [...prev.participants, joined] }
            : prev));
          break;
        case 'participant_left':
          const left = msg.payload as { user_id: string };
          setState((prev) => (prev ? { ...prev, participants: prev.participants.filter((p) => p.user_id !== left.user_id) } : prev));
          break;
        case 'cohost_changed':
          const co = msg.payload as { cohost_id: string | null };
          setState((prev) => (prev ? { ...prev, participants: prev.participants.map((p) => ({ ...p, is_cohost: p.user_id === co.cohost_id })) } : prev));
          break;
        case 'error':
          const err = msg.payload as JamError;
          setErrorText(err.code === 'rate_limited' ? 'Slow down — try again in a minute' : err.message || err.code);
          break;
        default:
          break;
      }
    },
    [resolveAndPlay],
  );

  const connect = useCallback(
    (mode: 'join' | 'create', roomMode: 'host_only' | 'collaborative' = 'host_only') => {
      const trimmedName = name.trim();
      if (!trimmedName) {
        setErrorText('Enter your display name first');
        return;
      }
      if (mode === 'join' && roomCode.trim().length < 4) {
        setErrorText('Enter the 6-character room code');
        return;
      }
      setErrorText(null);
      setStatus('connecting');
      setPhase('connecting');
      socketRef.current?.close();
      socketRef.current = connectJam(
        serverUrl.trim() || DEFAULT_JAM_URL,
        handleMessage,
        (s) => {
          setStatus(s);
          if (s === 'open') {
            if (mode === 'create') send('create_room', { name: trimmedName, room_mode: roomMode });
            else send('join_room', { room_code: roomCode.trim().toUpperCase(), name: trimmedName });
          }
          if (s === 'closed' || s === 'error') {
            if (phaseRef.current === 'room') showToast('Jam room disconnected');
            setPhase('menu');
            setStatus('error');
            setErrorText((prev) => prev ?? 'Could not reach the Jam server. Retry or change the server URL.');
          }
        },
      );
    },
    [name, roomCode, serverUrl, handleMessage, send, showToast],
  );

  // Poll the player position to keep the room bar honest between syncs (host only).
  useEffect(() => {
    if (phase !== 'room' || !isHostRef.current || !playing) return;
    const t = setInterval(() => {
      send('playback_action', { action: 'sync_position', position_ms: Math.round(position * 1000), client_time_ms: Date.now() });
    }, 5000);
    return () => clearInterval(t);
  }, [phase, playing, position, send]);

  useEffect(() => () => socketRef.current?.close(), []);

  const amHost = !!state?.is_host;
  const roomPos = playback ? estimatePositionMs({ position_ms: playback.position_ms, server_time_ms: playback.server_time_ms, is_playing: playback.is_playing }) : 0;
  const durationS = playback?.current_track ? playback.current_track.duration_ms / 1000 : 0;

  const fmtPos = (ms: number) => fmtTime(Math.floor(ms / 1000));

  const sendChat = () => {
    const text = chatDraft.trim();
    if (!text) return;
    send('send_chat', { text });
    setChatDraft('');
  };

  const hostAction = (action: 'play' | 'pause' | 'skip_next' | 'skip_prev') => {
    if (!amHost) {
      showToast('Only the host controls playback');
      return;
    }
    send('playback_action', { action, position_ms: Math.round(position * 1000), client_time_ms: Date.now() });
    if (action === 'play' && !playing) toggle();
    if (action === 'pause' && playing) toggle();
    if (action === 'skip_next') next();
  };

  const menu = useMemo(
    () => (
      <View style={{ padding: 20 * k, gap: 12 * k }}>
        <Text style={{ fontFamily: FONT_BOLD, fontSize: 30 * k, color: UI.text }}>Jam</Text>
        <Text style={{ fontFamily: FONT_MED, fontSize: 13 * k, color: UI.muted, lineHeight: 19 * k }}>
          Listen together — same song, same moment, with live chat. Join a friend's room code or create your own.
        </Text>

        <Text style={{ fontFamily: FONT_SEMI, fontSize: 13 * k, color: UI.text, marginTop: 6 * k }}>Your name</Text>
        <TextInput
          testID="jam-name-input"
          value={name}
          onChangeText={setName}
          placeholder="e.g. Simran"
          placeholderTextColor="rgba(255,255,255,0.35)"
          maxLength={32}
          style={s.input}
        />

        <Text style={{ fontFamily: FONT_SEMI, fontSize: 13 * k, color: UI.text }}>Room code</Text>
        <TextInput
          testID="jam-code-input"
          value={roomCode}
          onChangeText={(t) => setRoomCode(t.toUpperCase())}
          placeholder="e.g. WAVE88 — or leave empty to create a room"
          placeholderTextColor="rgba(255,255,255,0.35)"
          autoCapitalize="characters"
          maxLength={6}
          style={s.input}
        />

        <View style={{ flexDirection: 'row', gap: 10 * k, marginTop: 6 * k }}>
          <Pressable
            testID="jam-join"
            onPress={() => connect('join')}
            style={({ pressed }) => [s.primaryPill, { paddingHorizontal: 20 * k, paddingVertical: 11 * k, flex: 1, alignItems: 'center' }, pressed && { opacity: 0.85 }, (!name.trim() || !roomCode.trim()) && { opacity: 0.4 }]}
          >
            <Text style={{ fontFamily: FONT_SEMI, fontSize: 14 * k, color: UI.primaryText }}>Join room</Text>
          </Pressable>
          <Pressable
            testID="jam-create"
            onPress={() => connect('create', 'host_only')}
            style={({ pressed }) => [s.secondaryPill, { paddingHorizontal: 20 * k, paddingVertical: 11 * k, flex: 1, alignItems: 'center' }, pressed && { opacity: 0.75 }]}
          >
            <Text style={{ fontFamily: FONT_SEMI, fontSize: 14 * k, color: UI.text }}>Create room</Text>
          </Pressable>
        </View>

        <TextInput
          testID="jam-server-input"
          value={serverUrl}
          onChangeText={setServerUrl}
          placeholder="Jam server URL"
          placeholderTextColor="rgba(255,255,255,0.3)"
          autoCapitalize="none"
          style={[s.input, { fontSize: 11 * k, marginTop: 8 * k }]}
        />

        {phase === 'connecting' && <ActivityIndicator color="#FFFFFF" style={{ marginTop: 10 * k }} />}
        {errorText && <Text testID="jam-error" style={{ fontFamily: FONT_MED, fontSize: 13 * k, color: UI.danger }}>{errorText}</Text>}
      </View>
    ),
    [k, name, roomCode, serverUrl, phase, errorText, connect],
  );

  if (phase !== 'room') {
    return (
      <View style={s.root}>
        <BackHeader k={k} />
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
          <FlatList
            data={[] as number[]}
            keyExtractor={(i) => String(i)}
            renderItem={() => null}
            ListHeaderComponent={menu}
            contentContainerStyle={{ paddingBottom: bottomPad }}
          />
        </KeyboardAvoidingView>
      </View>
    );
  }

  return (
    <View style={s.root}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        <FlatList
          data={chat}
          keyExtractor={(m) => m.id}
          ref={chatListRef}
          onContentSizeChange={() => chatListRef.current?.scrollToEnd({ animated: true })}
          contentContainerStyle={{ padding: 20 * k, paddingTop: 14 * k, paddingBottom: bottomPad }}
          ListHeaderComponent={
            <View style={{ marginBottom: 16 * k }}>
              <BackHeader
                k={k}
                onLeave={() => {
                  socketRef.current?.close();
                  socketRef.current = null;
                  setPhase('menu');
                  setState(null);
                  setPlayback(null);
                  setChat([]);
                }}
              />
              <Text testID="jam-room-code" style={{ fontFamily: FONT_BOLD, fontSize: 26 * k, color: UI.text, letterSpacing: 2 * k }}>
                {state?.room_code ?? roomCode}
              </Text>
              <Text style={{ fontFamily: FONT_MED, fontSize: 12 * k, color: UI.muted, marginTop: 2 * k }}>
                {state?.participants.length ?? 1} listening · {amHost ? 'you are the host' : `host: ${state?.participants.find((p) => p.is_host)?.name ?? '—'}`}
              </Text>

              <View style={[s.trackCard, { marginTop: 14 * k }]}>
                <Text numberOfLines={1} style={{ fontFamily: FONT_SEMI, fontSize: 16 * k, color: UI.text }}>
                  {playback?.current_track?.title ?? 'Nothing playing'}
                </Text>
                <Text numberOfLines={1} style={{ fontFamily: FONT_MED, fontSize: 13 * k, color: UI.muted, marginTop: 2 * k }}>
                  {playback?.current_track?.artist ?? 'The host can start a song from their player'}
                </Text>
                {durationS > 0 && (
                  <View style={{ marginTop: 10 * k }}>
                    <View style={s.barTrack}>
                      <View style={[s.barFill, { width: `${Math.min(100, (roomPos / (durationS * 1000)) * 100)}%` }]} />
                    </View>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 4 * k }}>
                      <Text style={{ fontFamily: FONT_MED, fontSize: 11 * k, color: UI.muted }}>{fmtPos(roomPos)}</Text>
                      <Text style={{ fontFamily: FONT_MED, fontSize: 11 * k, color: UI.muted }}>{fmtPos(durationS * 1000)}</Text>
                    </View>
                  </View>
                )}
                {amHost && (
                  <View style={{ flexDirection: 'row', gap: 18 * k, alignItems: 'center', marginTop: 14 * k }}>
                    <Pressable testID="jam-skip-prev" onPress={() => hostAction('skip_prev')} hitSlop={8}>
                      <Svg width={20 * k} height={20 * k} viewBox="0 0 24 24">
                        <Polygon points="19,20 9,12 19,4" fill="#FFFFFF" />
                        <Rect x={5 * (k || 1)} y={4} width={3} height={16} fill="#FFFFFF" />
                      </Svg>
                    </Pressable>
                    <Pressable testID="jam-play-pause" onPress={() => hostAction(playing ? 'pause' : 'play')} hitSlop={8} style={[s.primaryPill, { paddingHorizontal: 22 * k, paddingVertical: 10 * k }]}>
                      <Text style={{ fontFamily: FONT_SEMI, fontSize: 14 * k, color: UI.primaryText }}>{playing ? 'Pause' : 'Play'}</Text>
                    </Pressable>
                    <Pressable testID="jam-skip-next" onPress={() => hostAction('skip_next')} hitSlop={8}>
                      <Svg width={20 * k} height={20 * k} viewBox="0 0 24 24">
                        <Polygon points="5,4 15,12 5,20" fill="#FFFFFF" />
                        <Rect x={16} y={4} width={3} height={16} fill="#FFFFFF" />
                      </Svg>
                    </Pressable>
                  </View>
                )}
              </View>

              <Text style={{ fontFamily: FONT_SEMI, fontSize: 13 * k, color: UI.text, marginTop: 18 * k, marginBottom: 8 * k }}>Chat</Text>
            </View>
          }
          renderItem={({ item }) => (
            <View style={{ marginBottom: 10 * k }}>
              <Text style={{ fontFamily: FONT_SEMI, fontSize: 12 * k, color: item.is_host ? '#FFD9A8' : 'rgba(255,255,255,0.7)' }}>
                {item.user_name}{item.is_host ? ' · host' : ''}
              </Text>
              <Text style={{ fontFamily: FONT_MED, fontSize: 14 * k, color: UI.text, marginTop: 1 * k }}>{item.text}</Text>
            </View>
          )}
          ListFooterComponent={
            <View style={{ flexDirection: 'row', gap: 8 * k, marginTop: 6 * k }}>
              <TextInput
                testID="jam-chat-input"
                value={chatDraft}
                onChangeText={setChatDraft}
                placeholder="Say something…"
                placeholderTextColor="rgba(255,255,255,0.35)"
                onSubmitEditing={sendChat}
                style={[s.input, { flex: 1, marginBottom: 0 }]}
              />
              <Pressable testID="jam-chat-send" onPress={sendChat} style={({ pressed }) => [s.primaryPill, { paddingHorizontal: 16 * k, justifyContent: 'center' }, pressed && { opacity: 0.85 }]}>
                <Text style={{ fontFamily: FONT_SEMI, fontSize: 13 * k, color: UI.primaryText }}>Send</Text>
              </Pressable>
            </View>
          }
        />
      </KeyboardAvoidingView>
    </View>
  );
}

function useUiToast(message: string) {
  import('../src/store/ui').then(({ useUi }) => useUi.getState().showToast(message));
}

function BackHeader({ k, onLeave }: { k: number; onLeave?: () => void }) {
  return (
    <Pressable
      hitSlop={10}
      accessibilityLabel="Back"
      onPress={() => (onLeave ? onLeave() : router.canGoBack() ? router.back() : router.replace('/'))}
      style={({ pressed }) => [
        {
          alignSelf: 'flex-start',
          flexDirection: 'row',
          alignItems: 'center',
          backgroundColor: UI.pillBg,
          borderWidth: 1,
          borderColor: UI.cardBorder,
          height: 36 * k,
          paddingHorizontal: 12 * k,
          borderRadius: 999,
          gap: 4 * k,
          marginBottom: 14 * k,
        },
        pressed && { opacity: 0.75 },
      ]}
    >
      <Svg width={16 * k} height={16 * k} viewBox="0 0 24 24">
        <Path d="M15 18l-6-6 6-6" stroke="#FFFFFF" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" fill="none" />
      </Svg>
      <Text style={{ fontFamily: FONT_MED, fontSize: 14 * k, color: UI.text }}>{onLeave ? 'Leave room' : 'Back'}</Text>
    </Pressable>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#000000' },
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
  trackCard: {
    borderRadius: 16,
    borderWidth: 1,
    borderColor: UI.cardBorder,
    backgroundColor: UI.pillBg,
    padding: 14,
  },
  barTrack: { height: 6, borderRadius: 3, backgroundColor: 'rgba(255,255,255,0.14)', overflow: 'hidden' },
  barFill: { height: 6, borderRadius: 3, backgroundColor: '#FFFFFF' },
});
