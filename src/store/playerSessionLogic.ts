/**
 * Pure helpers for persisting the playback session and restoring it when the
 * app reopens. Kept free of React Native / store runtime imports (type-only
 * imports are erased) so they can be unit-tested with node:test.
 */
import type { Song } from '../api/saavn';
import type { AudioQuality } from './audioQualityLogic';

export type RepeatMode = 'off' | 'all' | 'one';

export const PLAYER_STORAGE_KEY = 'pb-player';
export const PLAYER_POSITION_KEY = 'pb-player-pos';
export const RESUME_TAIL_SECONDS = 5;

const REPEAT_MODES: RepeatMode[] = ['off', 'all', 'one'];
const AUDIO_QUALITIES: AudioQuality[] = ['auto', 'high', 'low'];

export interface SavedPosition {
  songId: string;
  position: number;
}

export interface PersistedPlayerData {
  shuffle: boolean;
  repeat: RepeatMode;
  autoplay: boolean;
  volume: number;
  crossfadeSeconds: number;
  audioQuality: AudioQuality;
  normalizeVolume: boolean;
  resumeOnOpen: boolean;
  current: Song | null;
  queue: Song[];
  index: number;
  duration: number;
  from: string;
}

export interface RestoredSession {
  current: Song;
  queue: Song[];
  index: number;
  duration: number;
  from: string;
}

export function emptySession() {
  return {
    current: null as Song | null,
    queue: [] as Song[],
    index: -1,
    duration: 0,
    from: 'Home',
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

  return { current: queue[index], queue, index, duration, from };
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

export function serializeSavedPosition(songId: string, position: number): string {
  const safePosition =
    typeof position === 'number' && Number.isFinite(position) && position > 0
      ? Math.round(position * 1000) / 1000
      : 0;
  return JSON.stringify({ songId, position: safePosition });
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
    return { songId, position };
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
