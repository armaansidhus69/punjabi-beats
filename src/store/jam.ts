import AsyncStorage from '@react-native-async-storage/async-storage';
import { AppState, Platform } from 'react-native';
import { create } from 'zustand';
import { logger } from '../utils/logger';
import {
  DEFAULT_JAM_URL,
  connectJam,
  estimatePositionMs,
  withJamAuthToken,
  type JamChatMessage,
  type JamInbound,
  type JamParticipant,
  type JamPlayback,
  type JamSocket,
  type JamSyncState,
  type JamTrack,
} from '../api/jamClient';
import { searchSongsWithFallback } from '../api/engineFallback';
import type { Song } from '../api/saavn';
import { supabase } from '../api/supabase';
import { registerJamSyncHook, usePlayer } from './player';
import { useUi } from './ui';

export type JamPhase = 'menu' | 'connecting' | 'room';

const RECENT_KEY = 'pb-jam-recent';
const DRIFT_THRESHOLD_MS = 2500;
const KEEPALIVE_MS = 10_000;
const MAX_RECONNECT_ATTEMPTS = 6;

interface SavedRoomSession {
  roomCode: string;
  name: string;
  isHost: boolean;
  roomMode: 'host_only' | 'collaborative';
  serverUrl: string;
}

let activeSocket: JamSocket | null = null;
let keepaliveTimer: ReturnType<typeof setInterval> | null = null;
let heartbeatTimer: ReturnType<typeof setInterval> | null = null;
let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
let lastSyncedTrackId: string | null = null;
let pendingSeekTimer: ReturnType<typeof setTimeout> | null = null;
let userLeft = false;
let reconnectAttempt = 0;
let savedSession: SavedRoomSession | null = null;
let appStateListenerAttached = false;

function clearTimers() {
  if (keepaliveTimer) {
    clearInterval(keepaliveTimer);
    keepaliveTimer = null;
  }
  if (heartbeatTimer) {
    clearInterval(heartbeatTimer);
    heartbeatTimer = null;
  }
  if (reconnectTimer) {
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }
  if (pendingSeekTimer) {
    clearTimeout(pendingSeekTimer);
    pendingSeekTimer = null;
  }
}

export function songToJamTrack(song: Song): JamTrack {
  return {
    id: song.id,
    title: song.title,
    artist: song.artist,
    duration_ms: Math.max(0, Math.round(song.duration * 1000)),
    artwork: song.artwork || null,
    stream_url: song.streamUrl || null,
  };
}

function jamTrackToSong(track: JamTrack): Song {
  return {
    id: track.id,
    title: track.title,
    artist: track.artist,
    album: 'Jam Room',
    duration: Math.max(0, Math.round((track.duration_ms || 0) / 1000)),
    artwork: track.artwork || '',
    streamUrl: track.stream_url || '',
  };
}

async function resolveAndPlayJamTrack(track: JamTrack, targetPosMs: number, wantPlaying: boolean) {
  const player = usePlayer.getState();
  let song: Song | null = track.stream_url ? jamTrackToSong(track) : null;

  if (!song) {
    const res = await searchSongsWithFallback(`${track.title} ${track.artist}`, 10).catch(() => []);
    song =
      res.find((s) => s.id === track.id) ??
      res.find((s) => s.title.toLowerCase() === track.title.toLowerCase()) ??
      res.find((s) => s.title.toLowerCase().includes(track.title.toLowerCase().slice(0, 12))) ??
      res[0] ??
      null;
  }

  if (!song) {
    useUi.getState().showToast(`Couldn't find "${track.title}"`);
    return;
  }

  lastSyncedTrackId = track.id;
  player.playSong(song, [song], 'Jam');

  if (pendingSeekTimer) clearTimeout(pendingSeekTimer);
  pendingSeekTimer = setTimeout(() => {
    pendingSeekTimer = null;
    const p = usePlayer.getState();
    if (targetPosMs > DRIFT_THRESHOLD_MS && p.current?.id === song?.id) {
      p.seek(targetPosMs / 1000);
    }
    if (!wantPlaying) {
      p.setPlaying(false);
    }
  }, 450);
}

function applyJamPlayback(pb: JamPlayback, isHost: boolean) {
  const track = pb.current_track;
  if (!track) return;

  const p = usePlayer.getState();
  const targetPosMs = estimatePositionMs({
    position_ms: pb.position_ms,
    server_time_ms: pb.server_time_ms,
    is_playing: pb.is_playing,
  });

  const isSameTrack =
    p.current?.id === track.id ||
    lastSyncedTrackId === track.id;

  if (!isSameTrack) {
    void resolveAndPlayJamTrack(track, targetPosMs, pb.is_playing);
    return;
  }

  if (isHost) return;

  if (p.playing !== pb.is_playing) {
    p.setPlaying(pb.is_playing);
  }

  const localPosMs = p.position * 1000;
  if (Math.abs(localPosMs - targetPosMs) > DRIFT_THRESHOLD_MS) {
    p.seek(targetPosMs / 1000);
  }
}

interface JamStoreState {
  phase: JamPhase;
  status: 'connecting' | 'open' | 'closed' | 'error';
  reconnecting: boolean;
  errorText: string | null;
  state: JamSyncState | null;
  playback: JamPlayback | null;
  chat: JamChatMessage[];
  recent: string[];
  serverUrl: string;
  setServerUrl: (url: string) => void;
  loadRecent: () => void;
  connectRoom: (opts: {
    mode: 'create' | 'join';
    name: string;
    roomCode?: string;
    roomMode?: 'host_only' | 'collaborative';
    serverUrl?: string;
  }) => Promise<void>;
  leaveRoom: () => void;
  send: (type: string, payload?: unknown) => void;
  sendChat: (text: string) => void;
  hostAction: (action: 'play' | 'pause' | 'skip_next' | 'skip_prev') => void;
  playTrackInRoom: (song: Song) => void;
  suggestTrackInRoom: (song: Song) => void;
  publishQueue: (tracks: JamTrack[]) => void;
  /** Force a fresh authoritative room state fetch (used on connectivity return). */
  resyncRoom: () => void;
}

export const useJam = create<JamStoreState>((set, get) => {
  const rememberRoom = (code: string) => {
    set((prev) => {
      const next = [code, ...prev.recent.filter((c) => c !== code)].slice(0, 5);
      AsyncStorage.setItem(RECENT_KEY, JSON.stringify(next)).catch(() => {});
      return { recent: next };
    });
  };

  const send = (type: string, payload?: unknown) => {
    activeSocket?.send(type, payload);
  };

  const startTimers = (isHost: boolean) => {
    if (keepaliveTimer) clearInterval(keepaliveTimer);
    if (heartbeatTimer) clearInterval(heartbeatTimer);
    keepaliveTimer = setInterval(() => {
      send('ping', Date.now());
    }, KEEPALIVE_MS);

    if (isHost) {
      heartbeatTimer = setInterval(() => {
        const p = usePlayer.getState();
        if (!p.playing || !p.current) return;
        send('playback_action', {
          action: 'sync_position',
          position_ms: Math.round(p.position * 1000),
          client_time_ms: Date.now(),
        });
      }, 5000);
    }
  };

  const handleMessage = (msg: JamInbound, isCreateMode: boolean, sessionName: string, sessionMode: 'host_only' | 'collaborative', sessionUrl: string) => {
    switch (msg.type) {
      case 'sync_state': {
        const st = msg.payload as JamSyncState;
        lastSyncedTrackId = null;
        reconnectAttempt = 0;
        savedSession = {
          roomCode: st.room_code,
          name: sessionName,
          isHost: st.is_host,
          roomMode: st.room_mode,
          serverUrl: sessionUrl,
        };
        set({
          state: st,
          playback: st.playback,
          chat: Array.isArray(st.chat_history) ? st.chat_history : [],
          phase: 'room',
          reconnecting: false,
          errorText: null,
        });
        rememberRoom(st.room_code);
        startTimers(st.is_host);

        if (isCreateMode && st.is_host && !st.playback.current_track) {
          const p = usePlayer.getState();
          if (p.current) {
            const track = songToJamTrack(p.current);
            lastSyncedTrackId = track.id;
            send('playback_action', {
              action: 'change_track',
              track,
              position_ms: Math.round(p.position * 1000),
              client_time_ms: Date.now(),
            });
            return;
          }
        }
        if (st.playback.current_track) {
          applyJamPlayback(st.playback, st.is_host);
        }
        break;
      }
      case 'sync_playback': {
        const pb = msg.payload as JamPlayback & { action?: string };
        set({ playback: pb });
        const amHost = Boolean(get().state?.is_host);
        if (pb.current_track) {
          applyJamPlayback(pb, amHost);
        }
        break;
      }
      case 'queue_updated': {
        const { queue } = msg.payload as { queue: JamTrack[] };
        set((prev) => ({
          playback: prev.playback ? { ...prev.playback, queue: queue ?? [] } : prev.playback,
        }));
        break;
      }
      case 'participant_joined': {
        const joined = msg.payload as JamParticipant;
        set((prev) => {
          if (!prev.state || prev.state.participants.some((p) => p.user_id === joined.user_id)) {
            return prev;
          }
          return {
            state: {
              ...prev.state,
              participants: [...prev.state.participants, joined],
            },
          };
        });
        break;
      }
      case 'participant_left': {
        const left = msg.payload as { user_id: string };
        set((prev) => {
          if (!prev.state) return prev;
          return {
            state: {
              ...prev.state,
              participants: prev.state.participants.filter((p) => p.user_id !== left.user_id),
            },
          };
        });
        break;
      }
      case 'chat_message': {
        const chatMsg = msg.payload as JamChatMessage;
        if (!chatMsg?.id) break;
        set((prev) => {
          if (prev.chat.some((c) => c.id === chatMsg.id)) return prev;
          return { chat: [...prev.chat, chatMsg].slice(-100) };
        });
        break;
      }
      case 'error': {
        const err = msg.payload as { code: string; message?: string };
        useUi.getState().showToast(
          err.code === 'rate_limited' ? 'Slow down — try again in a minute' : err.message || err.code,
        );
        break;
      }
      default:
        break;
    }
  };

  const openSocket = async (opts: {
    mode: 'create' | 'join';
    name: string;
    roomCode: string;
    roomMode: 'host_only' | 'collaborative';
    baseUrl: string;
    isReconnect: boolean;
  }) => {
    if (keepaliveTimer) { clearInterval(keepaliveTimer); keepaliveTimer = null; }
    if (heartbeatTimer) { clearInterval(heartbeatTimer); heartbeatTimer = null; }
    if (activeSocket) {
      const prev = activeSocket;
      activeSocket = null;
      try { prev.close(); } catch {}
    }

    let accessToken: string | null = null;
    try {
      const { data } = await supabase.auth.getSession();
      accessToken = data.session?.access_token ?? null;
    } catch {
      accessToken = null;
    }

    if (userLeft) return;
    const targetUrl = withJamAuthToken(opts.baseUrl, accessToken);
    const sock = connectJam(
      targetUrl,
      (msg) => handleMessage(msg, opts.mode === 'create' && !opts.isReconnect, opts.name, opts.roomMode, opts.baseUrl),
      (s) => {
        if (activeSocket !== sock) return;
        set({ status: s });
        if (s === 'open') {
          logger.info('jam', 'socket.open', {
            context: { mode: opts.mode, isReconnect: Boolean(opts.isReconnect), roomCode: opts.roomCode },
          });
          if (opts.mode === 'create') {
            send('create_room', {
              name: opts.name,
              room_mode: opts.roomMode,
              ...(opts.isReconnect && opts.roomCode ? { room_code: opts.roomCode, playback: get().playback } : {}),
            });
          } else {
            send('join_room', { room_code: opts.roomCode, name: opts.name });
          }
        }
        if (s === 'closed' || s === 'error') {
          if (keepaliveTimer) { clearInterval(keepaliveTimer); keepaliveTimer = null; }
          if (heartbeatTimer) { clearInterval(heartbeatTimer); heartbeatTimer = null; }
          if (userLeft) return;

          if (get().phase === 'room' && savedSession && reconnectAttempt < MAX_RECONNECT_ATTEMPTS) {
            const delay = Math.min(8000, 1000 * 2 ** reconnectAttempt);
            reconnectAttempt += 1;
            logger.warn('jam', 'socket.reconnecting', {
              context: { status: s, attempt: reconnectAttempt, delayMs: delay, roomCode: savedSession.roomCode },
            });
            set({ reconnecting: true });
            if (reconnectTimer) clearTimeout(reconnectTimer);
            reconnectTimer = setTimeout(() => {
              reconnectTimer = null;
              if (userLeft || !savedSession) return;
              void openSocket({
                mode: savedSession.isHost ? 'create' : 'join',
                name: savedSession.name,
                roomCode: savedSession.roomCode,
                roomMode: savedSession.roomMode,
                baseUrl: savedSession.serverUrl,
                isReconnect: true,
              });
            }, delay);
            return;
          }

          if (get().phase === 'room') {
            logger.error('jam', 'socket.disconnected', {
              context: { status: s, attempts: reconnectAttempt, roomCode: savedSession?.roomCode },
            });
            useUi.getState().showToast('Jam room disconnected');
          }
          savedSession = null;
          set({
            phase: 'menu',
            status: 'error',
            reconnecting: false,
            state: null,
            playback: null,
            errorText: 'Could not reach the Jam server. Retry or change the server URL.',
          });
        }
      },
    );
    activeSocket = sock;
  };

  if (Platform.OS !== 'web' && !appStateListenerAttached) {
    appStateListenerAttached = true;
    try {
      AppState.addEventListener('change', (nextState) => {
        if (nextState === 'active' && !userLeft && savedSession && get().phase === 'room' && get().status !== 'open') {
          reconnectAttempt = 0;
          void openSocket({
            mode: savedSession.isHost ? 'create' : 'join',
            name: savedSession.name,
            roomCode: savedSession.roomCode,
            roomMode: savedSession.roomMode,
            baseUrl: savedSession.serverUrl,
            isReconnect: true,
          });
        }
      });
    } catch {
      // ignore unsupported AppState runtimes
    }
  }

  return {
    phase: 'menu',
    status: 'closed',
    reconnecting: false,
    errorText: null,
    state: null,
    playback: null,
    chat: [],
    recent: [],
    serverUrl: DEFAULT_JAM_URL,

    setServerUrl: (url) => set({ serverUrl: url }),

    loadRecent: () => {
      AsyncStorage.getItem(RECENT_KEY)
        .then((v) => {
          if (v) set({ recent: JSON.parse(v) });
        })
        .catch(() => {});
    },

    connectRoom: async ({ mode, name, roomCode = '', roomMode = 'host_only', serverUrl }) => {
      const trimmedName = name.trim() || `Guest${Math.floor(100 + Math.random() * 900)}`;
      const cleanCode = roomCode.trim().toUpperCase();
      if (mode === 'join' && cleanCode.length < 4) {
        set({ errorText: 'Enter the 6-character room code' });
        return;
      }

      clearTimers();
      userLeft = false;
      reconnectAttempt = 0;
      savedSession = null;
      lastSyncedTrackId = null;

      set({ errorText: null, status: 'connecting', phase: 'connecting', reconnecting: false });

      const baseUrl = (serverUrl ?? get().serverUrl).trim() || DEFAULT_JAM_URL;
      await openSocket({
        mode,
        name: trimmedName,
        roomCode: cleanCode,
        roomMode,
        baseUrl,
        isReconnect: false,
      });
    },

    leaveRoom: () => {
      userLeft = true;
      savedSession = null;
      reconnectAttempt = 0;
      clearTimers();
      const sock = activeSocket;
      activeSocket = null;
      try { sock?.close(); } catch {}
      lastSyncedTrackId = null;
      set({ phase: 'menu', status: 'closed', reconnecting: false, state: null, playback: null, chat: [], errorText: null });
    },

    send,

    sendChat: (text) => {
      const trimmed = text.trim();
      if (!trimmed || get().phase !== 'room') return;
      send('send_chat', { text: trimmed });
    },

    hostAction: (action) => {
      const st = get().state;
      const canControl = Boolean(st?.is_host || st?.room_mode === 'collaborative');
      if (!canControl) {
        useUi.getState().showToast('Only the host controls playback');
        return;
      }
      const p = usePlayer.getState();
      if (action === 'play') p.setPlaying(true);
      if (action === 'pause') p.setPlaying(false);
      if (action === 'skip_next') p.next();
      if (action === 'skip_prev') p.prev();

      send('playback_action', {
        action,
        position_ms: Math.round(p.position * 1000),
        client_time_ms: Date.now(),
      });
    },

    playTrackInRoom: (song) => {
      const st = get().state;
      const canControl = Boolean(st?.is_host || st?.room_mode === 'collaborative');
      if (!canControl) {
        useUi.getState().showToast('Only the host can change the track');
        return;
      }
      const track = songToJamTrack(song);
      lastSyncedTrackId = track.id;
      usePlayer.getState().playSong(song, [song], 'Jam');
      send('playback_action', {
        action: 'change_track',
        track,
        position_ms: 0,
        client_time_ms: Date.now(),
      });
    },

    suggestTrackInRoom: (song) => {
      const track = songToJamTrack(song);
      send('suggest_track', { track });
      useUi.getState().showToast(`Added "${song.title}" to Jam queue`);
    },

    publishQueue: (tracks) => {
      const st = get().state;
      if (!st?.is_host && st?.room_mode !== 'collaborative') return;
      set((prev) => ({
        playback: prev.playback ? { ...prev.playback, queue: tracks } : prev.playback,
      }));
      send('queue_update', { tracks });
    },

    resyncRoom: () => {
      // Only resync when we are actually in a room we still have a session for.
      const session = savedSession;
      if (get().phase !== 'room' || !session) return;
      // Re-open through the same path the auto-reconnect uses, so the room
      // re-fetches an authoritative state instead of trusting a pre-drop copy.
      void openSocket({
        mode: session.isHost ? 'create' : 'join',
        name: session.name,
        roomCode: session.roomCode,
        roomMode: session.roomMode,
        baseUrl: session.serverUrl,
        isReconnect: true,
      });
      logger.info('jam', 'resync_room', {
        context: { roomCode: session.roomCode, phase: get().phase },
      });
    },
  };
});

registerJamSyncHook({
  onPlaySong: (song) => {
    const jam = useJam.getState();
    if (jam.phase !== 'room') return;
    const st = jam.state;
    if (!st?.is_host && st?.room_mode !== 'collaborative') return;
    const track = songToJamTrack(song);
    lastSyncedTrackId = track.id;
    useJam.setState((prev) => ({
      playback: prev.playback
        ? { ...prev.playback, current_track: track, position_ms: 0, is_playing: true, server_time_ms: Date.now() }
        : prev.playback,
    }));
    jam.send('playback_action', {
      action: 'change_track',
      track,
      position_ms: 0,
      client_time_ms: Date.now(),
    });
  },
  onAction: (action, positionSec = 0) => {
    const jam = useJam.getState();
    if (jam.phase !== 'room') return;
    const st = jam.state;
    if (!st?.is_host && st?.room_mode !== 'collaborative') return;
    jam.send('playback_action', {
      action,
      position_ms: Math.round(positionSec * 1000),
      client_time_ms: Date.now(),
    });
  },
});
