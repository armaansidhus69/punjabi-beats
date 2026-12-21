/**
 * Jam client — "Listen Together" over WebSocket, compatible with the
 * LastWave-Jam protocol (github.com/Clash-Projects/LastWave-Jam).
 *
 * JSON envelopes: { type, payload }. The client is transport-dumb: every
 * inbound message is handed to listeners; outbound commands are helpers.
 * The server URL is configurable so a self-hosted Jam server works
 * without code changes. No LastWave code is copied.
 */

export const DEFAULT_JAM_URL = 'wss://zlokwrnztnxwxkwdyeak.supabase.co/functions/v1/jam';

export function withJamAuthToken(rawUrl: string, accessToken?: string | null): string {
  const base = rawUrl.trim() || DEFAULT_JAM_URL;
  const token = accessToken?.trim();
  if (!token) return base;
  try {
    const parsed = new URL(base);
    if (!parsed.hostname.endsWith('.supabase.co')) return base;
    parsed.searchParams.set('token', token);
    return parsed.toString();
  } catch {
    return base;
  }
}

export interface JamTrack {
  id: string;
  title: string;
  artist: string;
  duration_ms: number;
  artwork?: string | null;
  stream_url?: string | null;
}

export interface JamParticipant {
  user_id: string;
  name: string;
  is_host: boolean;
  is_cohost?: boolean;
}

export interface JamChatMessage {
  id: string;
  user_id: string;
  user_name: string;
  is_host: boolean;
  text: string;
  timestamp: number;
  reply_to?: { id: string; user_name: string; text: string } | null;
}

export interface JamPlayback {
  current_track: JamTrack | null;
  position_ms: number;
  server_time_ms: number;
  is_playing: boolean;
  queue: JamTrack[];
  revision: number;
}

export interface JamSyncState {
  room_code: string;
  user_id: string;
  name: string;
  is_host: boolean;
  room_mode: 'host_only' | 'collaborative';
  room_name?: string;
  playback: JamPlayback;
  participants: JamParticipant[];
  chat_history: JamChatMessage[];
}

export interface JamError {
  code: string;
  message?: string;
  retry_after_ms?: number;
  retry_at_ms?: number;
}

export type JamInbound =
  | { type: 'sync_state'; payload: JamSyncState }
  | { type: 'sync_playback'; payload: JamPlayback & { action?: string } }
  | { type: 'chat_message'; payload: JamChatMessage }
  | { type: 'participant_joined'; payload: JamParticipant }
  | { type: 'participant_left'; payload: { user_id: string } }
  | { type: 'cohost_changed'; payload: { host_id: string; cohost_id: string | null } }
  | { type: 'host_changed'; payload: { host_id: string; cohost_id?: string | null } }
  | { type: 'queue_updated'; payload: { queue: JamTrack[] } }
  | { type: 'cooldown'; payload: { retry_after_ms?: number; retry_at_ms?: number } }
  | { type: 'error'; payload: JamError }
  | { type: 'pong'; payload: { client_time_ms: number; server_time_ms: number } }
  | { type: string; payload?: unknown };

export type JamListener = (message: JamInbound) => void;

export type JamSend = (type: string, payload?: unknown) => void;

export interface JamSocket {
  send: JamSend;
  close: () => void;
}

/** Connect and normalize both raw WebSocket and mock transports. */
export function connectJam(
  url: string,
  onMessage: JamListener,
  onStatus: (status: 'connecting' | 'open' | 'closed' | 'error') => void,
  socketFactory?: (url: string, onOpen: () => void, onMessage: (data: string) => void, onClose: () => void, onError: () => void) => JamSocket,
): JamSocket {
  let socket: JamSocket | null = null;
  const emit = (data: string) => {
    try {
      onMessage(JSON.parse(data) as JamInbound);
    } catch {
      // ignore malformed frames
    }
  };
  const raw = socketFactory ?? defaultSocketFactory;
  socket = raw(
    url,
    () => onStatus('open'),
    emit,
    () => onStatus('closed'),
    () => onStatus('error'),
  );
  onStatus('connecting');
  return socket;
}

function defaultSocketFactory(
  url: string,
  onOpen: () => void,
  onMessage: (data: string) => void,
  onClose: () => void,
  onError: () => void,
): JamSocket {
  // React Native / web both provide global WebSocket.
  const ws = new WebSocket(url);
  ws.onopen = onOpen;
  ws.onmessage = (event) => onMessage(typeof event.data === 'string' ? event.data : '');
  ws.onclose = onClose;
  ws.onerror = onError;
  return {
    send: (type, payload) => {
      if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ type, payload }));
    },
    close: () => ws.close(),
  };
}

/** Estimated playback position, per the LastWave client clock formula. */
export function estimatePositionMs(playback: { position_ms: number; server_time_ms: number; is_playing: boolean }, nowMs = Date.now()): number {
  if (!playback.is_playing) return playback.position_ms;
  const drift = playback.server_time_ms - nowMs;
  // Clamp wild clock skew to ±60s so a broken clock can't fling the seek bar.
  const elapsed = Math.max(-60_000, Math.min(60_000, -drift));
  return Math.max(0, playback.position_ms + elapsed);
}

export const jamCommands = {
  createRoom: (name: string, roomMode: 'host_only' | 'collaborative') => ({ type: 'create_room', payload: { name, room_mode: roomMode } }),
  joinRoom: (roomCode: string, name: string) => ({ type: 'join_room', payload: { room_code: roomCode.toUpperCase(), name } }),
  sendChat: (text: string, replyToId?: string | null) => ({
    type: 'send_chat',
    payload: replyToId ? { text, reply_to_id: replyToId } : { text },
  }),
  playbackAction: (action: 'play' | 'pause' | 'seek' | 'change_track' | 'skip_next' | 'skip_prev', extra: Record<string, unknown> = {}) => ({
    type: 'playback_action',
    payload: { action, position_ms: 0, client_time_ms: Date.now(), ...extra },
  }),
  suggestTrack: (track: JamTrack) => ({ type: 'suggest_track', payload: { track } }),
  queueUpdate: (tracks: JamTrack[]) => ({ type: 'queue_update', payload: { tracks } }),
  grantHost: (userId: string) => ({ type: 'grant_host', payload: { user_id: userId } }),
  revokeHost: (userId: string) => ({ type: 'revoke_host', payload: { user_id: userId } }),
  ping: () => ({ type: 'ping', payload: Date.now() }),
};
