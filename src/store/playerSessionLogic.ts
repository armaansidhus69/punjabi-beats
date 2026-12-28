/**
 * Pure helpers for persisting the playback session and restoring it when the
 * app reopens. Kept free of React Native / store runtime imports (type-only
 * imports are erased) so they can be unit-tested with node:test.
 */
import type { Song } from '../api/saavn';
import type { AudioQuality } from './audioQualityLogic';

export type RepeatMode = 'off' | 'all' | 'one';

export const PLAYER_STORAGE_KEY = 'pb-player';
export const PLAYER_SESSION_KEY = 'pb-session';
export const PLAYER_POSITION_KEY = 'pb-player-pos';
/** Written by Android's AudioControlsService in onTaskRemoved/onDestroy. */
export const NATIVE_RESUME_FILENAME = 'pb-native-resume.json';
export const RESUME_TAIL_SECONDS = 5;
/** Upper bound for the persisted queue (AutoDJ can grow the live queue without limit). */
export const MAX_PERSISTED_QUEUE = 2000;

const REPEAT_MODES: RepeatMode[] = ['off', 'all', 'one'];
const AUDIO_QUALITIES: AudioQuality[] = ['auto', 'high', 'low'];

export interface SavedPosition {
  songId: string;
  position: number;
  savedAt?: number;
}

/** Snapshot saved by the Android playback service when the app is swiped away. */
export interface NativeResumeSnapshot {
  songId: string;
  position: number;
  savedAt: number;
  /** `taskRemoved` = swipe-away from recents; `destroy` = service torn down by the OS. */
  reason: 'taskRemoved' | 'destroy';
}

export interface PersistedPlayerSettings {
  shuffle: boolean;
  repeat: RepeatMode;
  autoplay: boolean;
  volume: number;
  crossfadeSeconds: number;
  audioQuality: AudioQuality;
  normalizeVolume: boolean;
  resumeOnOpen: boolean;
}

export interface SessionFields {
  current: Song | null;
  queue: Song[];
  index: number;
  duration: number;
  from: string;
  /** Original queue order saved while shuffle is on, so shuffle can be undone after reopen. */
  preShuffle: Song[];
}

/** Legacy combined pb-player payload (v2 stored settings + session together). */
export interface PersistedPlayerData extends PersistedPlayerSettings, SessionFields {}

export interface RestoredSession {
  current: Song;
  queue: Song[];
  index: number;
  duration: number;
  from: string;
  preShuffle: Song[];
}

export function emptySession() {
  return {
    current: null as Song | null,
    queue: [] as Song[],
    index: -1,
    duration: 0,
    from: 'Home',
    preShuffle: [] as Song[],
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Returns a clean Song copy, or null when the object is not usable. */
export function sanitizeSong(raw: unknown): Song | null {
  if (!isRecord(raw)) return null;
  const id = typeof raw.id === 'string' && raw.id.trim() ? raw.id : '';
  const title = typeof raw.title === 'string' && raw.title.trim() ? raw.title : '';
  if (!id || !title) return null;
  const duration =
    typeof raw.duration === 'number' && Number.isFinite(raw.duration) && raw.duration > 0
      ? raw.duration
      : 0;
  return {
    id,
    title,
    artist: typeof raw.artist === 'string' ? raw.artist : '',
    album: typeof raw.album === 'string' ? raw.album : '',
    duration,
    artwork: typeof raw.artwork === 'string' ? raw.artwork : '',
    streamUrl: typeof raw.streamUrl === 'string' ? raw.streamUrl : '',
  };
}

/**
 * Validates a persisted session. Corrupt/outdated data returns null so the
 * app starts with an empty player instead of crashing.
 */
export function validatePlayerSession(raw: unknown): RestoredSession | null {
  if (!isRecord(raw)) return null;

  const queue: Song[] = [];
  if (Array.isArray(raw.queue)) {
    for (const entry of raw.queue) {
      const song = sanitizeSong(entry);
      if (song) queue.push(song);
    }
  }
  if (queue.length === 0) return null;

  const rawCurrent = sanitizeSong(raw.current);
  if (!rawCurrent) return null;

  let index = -1;
  if (
    typeof raw.index === 'number' &&
    Number.isInteger(raw.index) &&
    raw.index >= 0 &&
    raw.index < queue.length &&
    queue[raw.index].id === rawCurrent.id
  ) {
    index = raw.index;
  } else {
    index = queue.findIndex((song) => song.id === rawCurrent.id);
  }
  if (index < 0) return null;

  const duration =
    typeof raw.duration === 'number' && Number.isFinite(raw.duration) && raw.duration > 0
      ? raw.duration
      : 0;
  const from = typeof raw.from === 'string' && raw.from.trim() ? raw.from : 'Home';

  // preShuffle is optional (older sessions lack it); keep only unique songs
  // that still exist in the restored queue so undoing shuffle stays consistent.
  const queueIds = new Set(queue.map((song) => song.id));
  const preShuffle: Song[] = [];
  if (Array.isArray(raw.preShuffle)) {
    const seen = new Set<string>();
    for (const entry of raw.preShuffle) {
      const song = sanitizeSong(entry);
      if (!song || !queueIds.has(song.id) || seen.has(song.id)) continue;
      seen.add(song.id);
      preShuffle.push(song);
    }
  }

  return { current: queue[index], queue, index, duration, from, preShuffle };
}

/**
 * Merges persisted player data into the live store state, validating every
 * field. Invalid or missing fields fall back to defaults; an invalid session
 * resets to an empty player instead of keeping a half-restored queue.
 */
export function mergePersistedPlayerState<T extends PersistedPlayerData>(
  persisted: unknown,
  currentState: T,
): T {
  const empty = emptySession();
  if (!isRecord(persisted)) {
    return { ...currentState, ...empty };
  }

  const session = validatePlayerSession(persisted);
  const volume =
    typeof persisted.volume === 'number' && Number.isFinite(persisted.volume)
      ? Math.max(0, Math.min(1, persisted.volume))
      : currentState.volume;
  const crossfadeSeconds =
    typeof persisted.crossfadeSeconds === 'number' && Number.isFinite(persisted.crossfadeSeconds)
      ? Math.max(0, Math.min(12, persisted.crossfadeSeconds))
      : currentState.crossfadeSeconds;
  const repeat = REPEAT_MODES.includes(persisted.repeat as RepeatMode)
    ? (persisted.repeat as RepeatMode)
    : currentState.repeat;
  const audioQuality = AUDIO_QUALITIES.includes(persisted.audioQuality as AudioQuality)
    ? (persisted.audioQuality as AudioQuality)
    : currentState.audioQuality;

  return {
    ...currentState,
    shuffle: typeof persisted.shuffle === 'boolean' ? persisted.shuffle : currentState.shuffle,
    repeat,
    autoplay: typeof persisted.autoplay === 'boolean' ? persisted.autoplay : currentState.autoplay,
    volume,
    crossfadeSeconds,
    audioQuality,
    normalizeVolume:
      typeof persisted.normalizeVolume === 'boolean'
        ? persisted.normalizeVolume
        : currentState.normalizeVolume,
    resumeOnOpen:
      typeof persisted.resumeOnOpen === 'boolean' ? persisted.resumeOnOpen : currentState.resumeOnOpen,
    ...(session ?? empty),
  };
}

/**
 * Position target for a restored track. Applies only when duration is known,
 * and starts from 0 if the saved position is within the last 5 seconds (or
 * beyond the end) so the track doesn't reopen at its outro.
 */
export function resolveResumePosition(savedPosition: number, duration: number): number {
  if (!Number.isFinite(savedPosition) || savedPosition <= 0) return 0;
  if (!Number.isFinite(duration) || duration <= 0) return 0;
  if (savedPosition >= duration - RESUME_TAIL_SECONDS) return 0;
  return savedPosition;
}

export function serializeSavedPosition(
  songId: string,
  position: number,
  savedAt: number = Date.now(),
): string {
  const safePosition =
    typeof position === 'number' && Number.isFinite(position) && position > 0
      ? Math.round(position * 1000) / 1000
      : 0;
  const safeSavedAt =
    typeof savedAt === 'number' && Number.isFinite(savedAt) && savedAt > 0
      ? Math.round(savedAt)
      : Date.now();
  return JSON.stringify({ songId, position: safePosition, savedAt: safeSavedAt });
}

export function parseSavedPosition(raw: string | null | undefined): SavedPosition | null {
  if (typeof raw !== 'string' || !raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed)) return null;
    const songId = typeof parsed.songId === 'string' ? parsed.songId : '';
    const position = parsed.position;
    if (!songId || typeof position !== 'number' || !Number.isFinite(position) || position < 0) {
      return null;
    }
    const savedAt = parsed.savedAt;
    if (typeof savedAt === 'number' && Number.isFinite(savedAt) && savedAt > 0) {
      return { songId, position, savedAt };
    }
    return { songId, position };
  } catch {
    return null;
  }
}

export function parseNativeResumeSnapshot(raw: string | null | undefined): NativeResumeSnapshot | null {
  if (typeof raw !== 'string' || !raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed) || parsed.v !== 1) return null;
    const songId = typeof parsed.songId === 'string' ? parsed.songId.trim() : '';
    const position = parsed.position;
    const savedAt = parsed.savedAt;
    if (!songId || typeof position !== 'number' || !Number.isFinite(position) || position < 0) {
      return null;
    }
    if (typeof savedAt !== 'number' || !Number.isFinite(savedAt) || savedAt <= 0) {
      return null;
    }
    const reason = parsed.reason;
    if (reason !== 'taskRemoved' && reason !== 'destroy') return null;
    return { songId, position, savedAt, reason };
  } catch {
    return null;
  }
}

/**
 * Choose the resume position for `songId` from the JS-throttled position and
 * the native snapshot. A `taskRemoved` (swipe-away) snapshot always wins when
 * it matches the song: it is captured natively as playback stops, whereas a
 * JS flush racing with task removal can carry a newer timestamp but a staler
 * position. A `destroy` snapshot only wins when it is at least as new as the
 * JS position (e.g. an older service teardown shouldn't override a later pause).
 */
export function pickResumePosition(
  saved: SavedPosition | null,
  nativeSnapshot: NativeResumeSnapshot | null,
  songId: string,
): number {
  const savedForSong = saved && saved.songId === songId ? saved : null;
  const nativeForSong = nativeSnapshot && nativeSnapshot.songId === songId ? nativeSnapshot : null;
  if (nativeForSong) {
    if (nativeForSong.reason === 'taskRemoved') return nativeForSong.position;
    if (
      !savedForSong ||
      savedForSong.savedAt === undefined ||
      nativeForSong.savedAt >= savedForSong.savedAt
    ) {
      return nativeForSong.position;
    }
  }
  return savedForSong ? savedForSong.position : 0;
}

/**
 * Bounds the persisted queue around the current song while keeping the live
 * queue untouched. Queues up to MAX_PERSISTED_QUEUE (e.g. 1600 songs) are kept
 * in full; larger AutoDJ queues keep a centered window around the active song.
 */
export function pickPersistedSession(state: SessionFields): SessionFields {
  const length = state.queue.length;
  const preShuffle = Array.isArray(state.preShuffle) ? state.preShuffle : [];
  if (length <= MAX_PERSISTED_QUEUE) {
    return { ...state, queue: state.queue, preShuffle };
  }
  const validIndex = state.index >= 0 && state.index < length;
  const anchor = validIndex ? state.index : 0;
  const half = Math.floor((MAX_PERSISTED_QUEUE - 1) / 2);
  const start = Math.max(0, Math.min(anchor - half, length - MAX_PERSISTED_QUEUE));
  const queue = state.queue.slice(start, start + MAX_PERSISTED_QUEUE);
  const windowIds = new Set(queue.map((song) => song.id));
  return {
    ...state,
    queue,
    index: validIndex ? anchor - start : state.index,
    preShuffle: preShuffle.filter((song) => windowIds.has(song.id)),
  };
}

// Queue arrays and their Song entries are treated as immutable by the store
// (changes replace the array/object), so the JSON text for a given array
// reference can be cached. Track changes only swap `current`/`index` while
// reusing the same 1600-song queue, which avoids re-stringifying the whole
// queue on every save.
const queueJsonCache = new WeakMap<Song[], string>();
const preShuffleJsonCache = new WeakMap<Song[], string>();

function cachedArrayJson(cache: WeakMap<Song[], string>, list: Song[]): string {
  const cached = cache.get(list);
  if (cached !== undefined) return cached;
  const json = JSON.stringify(list);
  cache.set(list, json);
  return json;
}

export function serializePersistedSession(state: SessionFields): string {
  if (state.queue.length > MAX_PERSISTED_QUEUE) {
    return JSON.stringify(pickPersistedSession(state));
  }
  const preShuffle = Array.isArray(state.preShuffle) ? state.preShuffle : [];
  const queueJson = cachedArrayJson(queueJsonCache, state.queue);
  const preShuffleJson = cachedArrayJson(preShuffleJsonCache, preShuffle);
  // Compose the same object shape/order as JSON.stringify(pickPersistedSession).
  return (
    `{"current":${JSON.stringify(state.current)}` +
    `,"queue":${queueJson}` +
    `,"index":${JSON.stringify(state.index)}` +
    `,"duration":${JSON.stringify(state.duration)}` +
    `,"from":${JSON.stringify(state.from)}` +
    `,"preShuffle":${preShuffleJson}}`
  );
}

/**
 * Parses the dedicated pb-session payload. Corrupt/outdated data returns null
 * so the app can start with an empty session.
 */
export function parsePersistedSession(raw: string | null | undefined): RestoredSession | null {
  if (typeof raw !== 'string' || !raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    return validatePlayerSession(parsed);
  } catch {
    return null;
  }
}

/**
 * Shallow reference/value comparison used to skip redundant persist writes
 * (e.g. status ticks that only change position/buffering).
 */
export function arePersistSnapshotsEqual(
  a: Record<string, unknown> | null | undefined,
  b: Record<string, unknown> | null | undefined,
): boolean {
  if (a === b) return true;
  if (!isRecord(a) || !isRecord(b)) return false;
  const keysA = Object.keys(a);
  const keysB = Object.keys(b);
  if (keysA.length !== keysB.length) return false;
  for (const key of keysA) {
    if (!Object.prototype.hasOwnProperty.call(b, key) || !Object.is(a[key], b[key])) {
      return false;
    }
  }
  return true;
}
