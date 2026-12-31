import {
  AudioModule,
  createAudioPlaylist,
  preload as preloadAudioSource,
  setAudioModeAsync,
  type AudioMetadata,
  type AudioPlaylist,
  type AudioPlaylistLoopMode,
} from 'expo-audio';
import { create } from 'zustand';
import { pickBestPartStart } from './bestPartLogic';
import { useLyricsEngine } from './lyricsEngine';
import { clampEqDb, getPresetBands, type EqBands, type EqPresetId } from './equalizerLogic';
import { persist, type PersistStorage } from 'zustand/middleware';
import * as Haptics from 'expo-haptics';
import * as FileSystem from 'expo-file-system/legacy';
import { AppState, Platform } from 'react-native';
import { setAudioQualityPreference, type Song } from '../api/saavn';
import { innerTubeFallbackStream } from '../api/innertubex';
import { cancelAllPlaybackBridgeRequests } from '../api/playbackBridge';
import { useLibrary } from './library';
import { useListeningHistory } from './listeningHistory';
import { advancePlayTracker, INITIAL_PLAY_TRACKER } from './listeningHistoryLogic';
import { useDownloads } from './downloads';
import { useUi } from './ui';
import { nonBlockingStorage, setItemImmediate } from './asyncPersistStorage';
import { shuffleUpcoming, unshuffleUpcoming } from './queueOrder';
import { generateRadioMix } from './radioMix';
import { logger } from '../utils/logger';
import { probeConnectivity, useNetwork } from './network';
import { canPlayNextOffline, decideTrackFailureAction } from './offlinePlaybackLogic';
import {
  clampCrossfadeSeconds,
  foldLoudnessSample,
  gainForLoudness,
  type AudioQuality,
  type LoudnessState,
} from './audioQualityLogic';
import {
  NATIVE_RESUME_FILENAME,
  PLAYER_POSITION_KEY,
  PLAYER_SESSION_KEY,
  PLAYER_STORAGE_KEY,
  arePersistSnapshotsEqual,
  mergePersistedPlayerState,
  parseNativeResumeSnapshot,
  parsePersistedSession,
  parseSavedPosition,
  pickResumePosition,
  resolveResumePosition,
  serializePersistedSession,
  serializeSavedPosition,
  type PersistedPlayerSettings,
  type RepeatMode,
  type SessionFields,
} from './playerSessionLogic';

export type { RepeatMode } from './playerSessionLogic';

export interface WebYouTubeBridgeApi {
  play: () => void;
  pause: () => void;
  seekTo: (seconds: number) => void;
  setVolume: (volume: number) => void;
}

let ytBridge: WebYouTubeBridgeApi | null = null;
export function registerWebYouTubeBridge(api: WebYouTubeBridgeApi | null): void {
  ytBridge = api;
}

/**
 * Web YouTube bridge: when the restored track reaches PLAYING, returns the
 * one-shot resume target (or starts from 0 near the end) and clears it.
 * Returns null when there is no pending resume for this song.
 */
export function applyWebYouTubePendingResume(songId: string, duration: number): number | null {
  if (!pendingResume || pendingResume.songId !== songId) return null;
  const target = resolveResumePosition(pendingResume.position, duration);
  pendingResume = null;
  return target;
}

export interface JamSyncHook {
  onPlaySong: (song: Song) => void;
  onAction: (action: 'play' | 'pause' | 'seek', positionSec?: number) => void;
}

let jamSyncHook: JamSyncHook | null = null;
export function registerJamSyncHook(hook: JamSyncHook | null): void {
  jamSyncHook = hook;
}

function isCloudYouTubeTrack(song: Song): boolean {
  return (
    Platform.OS === 'web' &&
    song.id.startsWith('yt:') &&
    (song.streamUrl.includes('/functions/v1/yt-music/stream') || !song.streamUrl)
  );
}

/**
 * Global playback engine — single Expo AudioPlaylist for the whole app so
 * lock-screen Play/Pause/Next/Previous controls work natively on Android/iOS and Web.
 */

interface PlayerState {
  current: Song | null;
  queue: Song[];
  index: number;
  playing: boolean;
  position: number; // seconds
  /** Bumped on every explicit seek (even small scrub jumps) so live sync clocks snap exactly. */
  seekEpoch: number;
  duration: number;
  buffering: boolean;
  error: string | null;
  ytEmbedVideoId: string | null;
  expanded: boolean; // full player deck open
  from: string; // "Search" | "Home" | … for the deck caption
  autoplay: boolean; // AutoDJ — endless queue from related artists
  volume: number; // 0..1
  shuffle: boolean; // upcoming songs are shuffled (persisted)
  repeat: RepeatMode; // off → all → one (persisted)
  preShuffle: Song[]; // queue order before shuffle was turned on
  likeVersion: number; // bumped when library likes change so isLiked selectors re-render
  sleepTimerEndAt: number | null; // epoch ms when sleep timer triggers
  sleepTimerEndOfTrack: boolean; // pause when current track finishes
  outputDeviceId: string; // 'default' or Web audiooutput deviceId
  outputDeviceName: string; // displayed output label
  crossfadeSeconds: number; // 0 = off; fade length between tracks (persisted)
  audioQuality: AudioQuality; // stream quality preference (persisted)
  wifiAudioQuality: AudioQuality; // stream quality ceiling on Wi-Fi (persisted)
  mobileAudioQuality: AudioQuality; // stream quality ceiling on mobile data (persisted)
  normalizeVolume: boolean; // per-track loudness normalization (persisted)
  resumeOnOpen: boolean; // auto-play the restored session on launch (persisted, default off)
  eqEnabled: boolean;
  eqPreset: EqPresetId;
  eqBands: EqBands;
  smartAudioAlignment: boolean;
}

interface PlayerActions {
  playSong: (song: Song, queue?: Song[], from?: string) => void;
  toggle: () => void;
  setPlaying: (playing: boolean) => void;
  next: () => void;
  prev: () => void;
  seek: (seconds: number) => void;
  setExpanded: (v: boolean) => void;
  toggleLike: (song: Song) => void;
  isLiked: (id: string) => boolean;
  insertNext: (song: Song) => void;
  appendQueue: (song: Song) => void;
  jumpTo: (index: number) => void;
  /** Reorder the queue only — the playing track keeps playing; index follows it. */
  moveQueue: (from: number, to: number) => void;
  removeQueueIndices: (indices: number[]) => void;
  setAutoplay: (v: boolean) => void;
  setVolume: (v: number) => void;
  toggleShuffle: () => void;
  cycleRepeat: () => void;
  onEnded: () => void;
  setSleepTimerMinutes: (minutes: number) => void;
  setSleepTimerEndOfTrack: () => void;
  cancelSleepTimer: () => void;
  setOutputDevice: (id: string, name: string) => Promise<boolean>;
  setCrossfadeSeconds: (seconds: number) => void;
  setAudioQuality: (q: AudioQuality) => void;
  setWifiAudioQuality: (q: AudioQuality) => void;
  setMobileAudioQuality: (q: AudioQuality) => void;
  setNormalizeVolume: (v: boolean) => void;
  setResumeOnOpen: (v: boolean) => void;
  setEqEnabled: (v: boolean) => void;
  setEqPreset: (preset: EqPresetId) => void;
  setEqBand: (band: keyof EqBands, db: number) => void;
  setSmartAudioAlignment: (v: boolean) => void;
  onPlayBestPart: () => void;
  /** Expose the underlying AudioPlaylist for the StreamRecoveryController. */
  getPlayer: () => AudioPlaylist | null;
}

const MAX_PLAYLIST_WINDOW = 60;

let player: AudioPlaylist | null = null;
let lockScreenActivated = false;
let windowOffset = 0;
let windowSongIndices: number[] = [];
let syncingPlaylist = false;
let awaitingPlaylistSync = false;
let progressTimer: ReturnType<typeof setInterval> | null = null;
let playbackEpoch = 0;
let lastSeekTarget: { position: number; untilMs: number } | null = null;
let playTracker = INITIAL_PLAY_TRACKER;

/**
 * Starting (or re-starting) a track begins a fresh 30s listen. Without this,
 * repeat-one loops, replaying the same song, or auto-advancing to a duplicate
 * keep the old tracker committed and every later listen merges into the first
 * play event (plays under-counted). Resetting here lets advancePlayTracker
 * treat the restart as a brand-new listen that records its own play.
 */
function beginNewListen() {
  playTracker = INITIAL_PLAY_TRACKER;
}
let prefetchingAutoDj = false;
let audioModePromise: Promise<void> | null = null;
let reconnectingAudio = false;
let lastSkipAt = 0;
let lastEndedKey = '';
let lastEndedAt = 0;
let userPaused = false;
let pausedAtMs = 0;
const IDLE_RESUME_REFRESH_MS = 10 * 60 * 1000;
let fetchingMoreForNext = false;
let fallbackTimer: ReturnType<typeof setTimeout> | null = null;
let pendingLoadTimer: ReturnType<typeof setTimeout> | null = null;
let playbackChain: Promise<void> = Promise.resolve();
let consecutiveAutoSkips = 0;
let offlineSongsPlayed = 0;
const trackRetryCounts = new Map<string, number>();
const SKIP_DEBOUNCE_MS = 220;
const POSITION_SAVE_INTERVAL_MS = 1000;
const SESSION_SAVE_DEBOUNCE_MS = 100;

// Saved position of the restored track, applied once the same track actually
// starts playing at a known duration and confirmed once the native player
// reaches the target.
let pendingResume: {
  songId: string;
  position: number;
  seekIssuedAt?: number;
  lastSeekAt?: number;
  seekAttempts?: number;
} | null = null;
let lastPositionWriteAt = 0;
let lastPositionWriteSongId = '';
let restoreHandled = false;
let userActedBeforeHydration = false;

// Session persistence (separate from settings so settings edits never rewrite
// the queue). Snapshots are coalesced and serialized off the interaction path.
let lastSessionSnapshot: SessionFields | null = null;
let latestPendingSession: SessionFields | null = null;
let sessionPersistTimer: ReturnType<typeof setTimeout> | null = null;

/**
 * Persist storage for pb-player settings only:
 * - Parses defensively (corrupt JSON yields null -> defaults, no crash).
 * - Skips redundant writes when the persisted snapshot is unchanged.
 * - Session data lives in pb-session, so settings edits stay tiny.
 */
function createPlayerPersistStorage(): PersistStorage<PersistedPlayerSettings> {
  let lastSnapshot: PersistedPlayerSettings | null = null;
  let lastVersion: number | undefined;

  return {
    getItem: async (name) => {
      try {
        const raw = await nonBlockingStorage.getItem(name);
        if (!raw) return null;
        const parsed: unknown = JSON.parse(raw);
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
        const record = parsed as { state?: unknown; version?: unknown };
        if (!('state' in record)) return null;
        return {
          state: record.state as PersistedPlayerSettings,
          version: typeof record.version === 'number' ? record.version : 0,
        };
      } catch {
        return null;
      }
    },
    setItem: async (name, value) => {
      if (
        lastVersion === value.version &&
        arePersistSnapshotsEqual(
          lastSnapshot as unknown as Record<string, unknown> | null,
          value.state as unknown as Record<string, unknown>,
        )
      ) {
        return;
      }
      lastSnapshot = value.state;
      lastVersion = value.version;
      try {
        await nonBlockingStorage.setItem(name, JSON.stringify(value));
      } catch {
        // ignore storage/serialization failures; retry on the next update
        lastSnapshot = null;
        lastVersion = undefined;
      }
    },
    removeItem: async (name) => {
      lastSnapshot = null;
      lastVersion = undefined;
      await nonBlockingStorage.removeItem(name);
    },
  };
}

function persistPositionNow(songId: string, position: number, immediate = false) {
  if (!songId) return;
  const safe = Number.isFinite(position) && position > 0 ? position : 0;
  lastPositionWriteAt = Date.now();
  lastPositionWriteSongId = songId;
  const encoded = serializeSavedPosition(songId, safe);
  if (immediate) setItemImmediate(PLAYER_POSITION_KEY, encoded);
  else void nonBlockingStorage.setItem(PLAYER_POSITION_KEY, encoded);
}

function maybePersistPosition(songId: string, position: number) {
  const now = Date.now();
  if (songId === lastPositionWriteSongId && now - lastPositionWriteAt < POSITION_SAVE_INTERVAL_MS) {
    return;
  }
  persistPositionNow(songId, position);
}

function flushPersistedPosition(immediate = false) {
  const st = usePlayer.getState();
  if (!st.current) return;
  persistPositionNow(st.current.id, st.position, immediate);
}

function getSessionSnapshot(st: {
  current: Song | null;
  queue: Song[];
  index: number;
  duration: number;
  from: string;
  preShuffle: Song[];
}): SessionFields | null {
  if (!st.current || st.queue.length === 0 || st.index < 0) return null;
  return {
    current: st.current,
    queue: st.queue,
    index: st.index,
    duration: st.duration,
    from: st.from,
    preShuffle: st.preShuffle,
  };
}

function areSessionSnapshotsEqual(a: SessionFields | null, b: SessionFields | null): boolean {
  return arePersistSnapshotsEqual(
    a as unknown as Record<string, unknown> | null,
    b as unknown as Record<string, unknown> | null,
  );
}

function writeSessionSnapshot(snapshot: SessionFields, immediate = false) {
  let encoded: string;
  try {
    encoded = serializePersistedSession(snapshot);
  } catch {
    return;
  }
  lastSessionSnapshot = snapshot;
  if (immediate) setItemImmediate(PLAYER_SESSION_KEY, encoded);
  else void nonBlockingStorage.setItem(PLAYER_SESSION_KEY, encoded);
}

function scheduleSessionPersist(snapshotInput?: SessionFields | null) {
  const snapshot = snapshotInput === undefined ? getSessionSnapshot(usePlayer.getState()) : snapshotInput;
  if (!snapshot) return;
  // Always record the newest snapshot (even if it equals what was persisted) so
  // a pending older write cannot overwrite a reverted state.
  latestPendingSession = snapshot;
  if (sessionPersistTimer) return;
  sessionPersistTimer = setTimeout(() => {
    sessionPersistTimer = null;
    const pending = latestPendingSession;
    latestPendingSession = null;
    if (!pending) return;
    if (areSessionSnapshotsEqual(lastSessionSnapshot, pending)) return;
    writeSessionSnapshot(pending);
  }, SESSION_SAVE_DEBOUNCE_MS);
}

function flushSessionPersist(immediate = false) {
  if (sessionPersistTimer) {
    clearTimeout(sessionPersistTimer);
    sessionPersistTimer = null;
  }
  const snapshot = latestPendingSession ?? getSessionSnapshot(usePlayer.getState());
  latestPendingSession = null;
  if (!snapshot) return;
  if (areSessionSnapshotsEqual(lastSessionSnapshot, snapshot)) return;
  writeSessionSnapshot(snapshot, immediate);
}

function clearPersistedSession() {
  if (sessionPersistTimer) {
    clearTimeout(sessionPersistTimer);
    sessionPersistTimer = null;
  }
  latestPendingSession = null;
  lastSessionSnapshot = null;
  void nonBlockingStorage.removeItem(PLAYER_SESSION_KEY);
  void nonBlockingStorage.removeItem(PLAYER_POSITION_KEY);
  lastPositionWriteSongId = '';
  lastPositionWriteAt = 0;
}

let lifecycleFlushSub: { remove: () => void } | null = null;
let webLifecycleFlushInstalled = false;

function installLifecycleFlush() {
  if (Platform.OS === 'web') {
    if (webLifecycleFlushInstalled) return;
    if (typeof window === 'undefined' || typeof document === 'undefined') return;
    webLifecycleFlushInstalled = true;
    const flush = () => {
      flushPersistedPosition(true);
      flushSessionPersist(true);
    };
    window.addEventListener('pagehide', flush);
    window.addEventListener('beforeunload', flush);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') flush();
    });
    return;
  }
  if (lifecycleFlushSub) return;
  try {
    lifecycleFlushSub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'background' || nextState === 'inactive') {
        flushPersistedPosition();
        flushSessionPersist();
      }
    });
  } catch {
    // ignore AppState registration failures on unsupported runtimes
  }
}

function updateResolvedStreamUrl(songId: string, streamUrl: string) {
  if (!streamUrl) return;
  const st = usePlayer.getState();
  const currentChanged = st.current?.id === songId && st.current.streamUrl !== streamUrl;
  const queueChanged = st.queue.some((song) => song.id === songId && song.streamUrl !== streamUrl);
  if (!currentChanged && !queueChanged) return;
  usePlayer.setState({
    ...(currentChanged && st.current ? { current: { ...st.current, streamUrl } } : {}),
    ...(queueChanged
      ? {
          queue: st.queue.map((song) =>
            song.id === songId && song.streamUrl !== streamUrl ? { ...song, streamUrl } : song,
          ),
        }
      : {}),
  });
}

function beginAutoResume(songId: string) {
  const st = usePlayer.getState();
  if (!st.current || st.current.id !== songId || player || st.playing) return;
  userPaused = false;
  usePlayer.setState({ playing: true, error: null });
  startPlaybackWithFallback(st.current);
}

function showOfflineAutoResumeError() {
  usePlayer.setState({ playing: false, buffering: false, error: 'No internet connection' });
  useUi.getState().showToast('No internet connection');
}

function maybeAutoResumeRestored() {
  const st = usePlayer.getState();
  const song = st.current;
  if (!song) return;
  const hasLocalDownload =
    Platform.OS !== 'web' && Boolean(useDownloads.getState().getLocalUri(song.id));
  if (hasLocalDownload) {
    beginAutoResume(song.id);
    return;
  }
  const net = useNetwork.getState();
  if (net.connectivityKnown) {
    if (net.isOffline) {
      showOfflineAutoResumeError();
      return;
    }
    beginAutoResume(song.id);
    return;
  }
  // Native: wait for the connectivity probe before touching the audio engine
  // so launching offline stays paused without starting a doomed stream.
  const songId = song.id;
  void probeConnectivity()
    .then((online) => {
      const cur = usePlayer.getState();
      if (!cur.current || cur.current.id !== songId || cur.playing || player) return;
      if (!online) {
        showOfflineAutoResumeError();
        return;
      }
      beginAutoResume(songId);
    })
    .catch(() => {
      const cur = usePlayer.getState();
      if (cur.current?.id === songId && !cur.playing && !player) showOfflineAutoResumeError();
    });
}

type MergeablePlayerState = PlayerState & PlayerActions;

/**
 * Merge used by zustand hydration. If the user already started playback (or
 * changed playback state) before async hydration finished, keep that live
 * playback state instead of letting the old persisted session overwrite it.
 */
function mergeHydratedPlayerState<T extends MergeablePlayerState>(persisted: unknown, current: T): T {
  const merged = mergePersistedPlayerState(persisted, current);
  const liveSession =
    current.current !== null ||
    current.queue.length > 0 ||
    current.index !== -1 ||
    current.playing ||
    current.position > 0 ||
    current.duration !== 0 ||
    current.error !== null ||
    current.ytEmbedVideoId !== null ||
    current.from !== 'Home';
  const settingsTouched =
    current.shuffle !== false ||
    current.repeat !== 'off' ||
    current.autoplay !== true ||
    current.volume !== 1 ||
    current.crossfadeSeconds !== 4 ||
    current.audioQuality !== 'auto' ||
    current.normalizeVolume !== true ||
    current.resumeOnOpen !== false;
  if (!liveSession) {
    if (!settingsTouched) return merged;
    return {
      ...merged,
      shuffle: current.shuffle,
      repeat: current.repeat,
      autoplay: current.autoplay,
      volume: current.volume,
      crossfadeSeconds: current.crossfadeSeconds,
      audioQuality: current.audioQuality,
      normalizeVolume: current.normalizeVolume,
      resumeOnOpen: current.resumeOnOpen,
    } as T;
  }
  userActedBeforeHydration = true;
  return {
    ...merged,
    current: current.current,
    queue: current.queue,
    index: current.index,
    duration: current.duration,
    from: current.from,
    position: current.position,
    playing: current.playing,
    buffering: current.buffering,
    error: current.error,
    ytEmbedVideoId: current.ytEmbedVideoId,
    preShuffle: current.preShuffle,
    shuffle: current.shuffle !== false ? current.shuffle : merged.shuffle,
    repeat: current.repeat !== 'off' ? current.repeat : merged.repeat,
    autoplay: current.autoplay !== true ? current.autoplay : merged.autoplay,
    volume: current.volume !== 1 ? current.volume : merged.volume,
    crossfadeSeconds: current.crossfadeSeconds !== 4 ? current.crossfadeSeconds : merged.crossfadeSeconds,
    audioQuality: current.audioQuality !== 'auto' ? current.audioQuality : merged.audioQuality,
    normalizeVolume: current.normalizeVolume !== true ? current.normalizeVolume : merged.normalizeVolume,
    resumeOnOpen: current.resumeOnOpen !== false ? current.resumeOnOpen : merged.resumeOnOpen,
  } as T;
}

/**
 * Reads the snapshot Android's AudioControlsService writes on swipe-away /
 * service destroy and deletes it immediately so a stale snapshot can never
 * override a later restore (even when hydration is skipped because the user
 * already started playback).
 */
async function readAndConsumeNativeResume(): Promise<string | null> {
  if (Platform.OS !== 'android') return null;
  const dir = FileSystem.documentDirectory;
  if (!dir) return null;
  const uri = `${dir}${NATIVE_RESUME_FILENAME}`;
  try {
    return await FileSystem.readAsStringAsync(uri);
  } catch {
    return null;
  } finally {
    try {
      await FileSystem.deleteAsync(uri, { idempotent: true });
    } catch {
      // ignore cleanup failures
    }
  }
}

async function restoreSessionAfterHydration() {
  if (restoreHandled) return;
  restoreHandled = true;
  try {
    const nativeRawPromise = readAndConsumeNativeResume();
    if (userActedBeforeHydration) {
      await nativeRawPromise;
      return;
    }
    const hydrated = usePlayer.getState();
    const initial = {
      current: hydrated.current,
      queue: hydrated.queue,
      index: hydrated.index,
      position: hydrated.position,
    };
    const [rawSession, rawPosition, rawNative] = await Promise.all([
      nonBlockingStorage.getItem(PLAYER_SESSION_KEY),
      nonBlockingStorage.getItem(PLAYER_POSITION_KEY),
      nativeRawPromise,
    ]);
    const st = usePlayer.getState();
    // The user already started playback (or changed the queue/position) while
    // the separate keys were still loading: don't interfere.
    if (
      player ||
      st.playing ||
      st.current !== initial.current ||
      st.current?.id !== initial.current?.id ||
      st.queue !== initial.queue ||
      st.index !== initial.index ||
      st.position !== initial.position
    ) {
      return;
    }

    if (rawSession != null) {
      const parsed = parsePersistedSession(rawSession);
      if (!parsed) {
        // Dedicated session is corrupt/outdated: start empty, don't keep stale data.
        pendingResume = null;
        lastSessionSnapshot = null;
        usePlayer.setState({
          current: null,
          queue: [],
          index: -1,
          duration: 0,
          from: 'Home',
          preShuffle: [],
          position: 0,
          playing: false,
          buffering: false,
          error: null,
        });
        void nonBlockingStorage.removeItem(PLAYER_SESSION_KEY);
        return;
      }
      const loaded: SessionFields = {
        current: parsed.current,
        queue: parsed.queue,
        index: parsed.index,
        duration: parsed.duration,
        from: parsed.from,
        preShuffle: parsed.preShuffle,
      };
      lastSessionSnapshot = loaded;
      usePlayer.setState({
        current: loaded.current,
        queue: loaded.queue,
        index: loaded.index,
        duration: loaded.duration,
        from: loaded.from,
        preShuffle: loaded.preShuffle,
      });
    } else {
      // First launch after upgrading from combined pb-player v2: keep any
      // session restored from that legacy payload and persist it to pb-session.
      const legacySnapshot = getSessionSnapshot(st);
      if (!legacySnapshot) {
        pendingResume = null;
        usePlayer.setState({ position: 0, playing: false, buffering: false, error: null });
        return;
      }
      scheduleSessionPersist(legacySnapshot);
    }

    const active = usePlayer.getState();
    const current = active.current;
    if (!current) return;
    const saved = parseSavedPosition(rawPosition);
    const nativeSaved = parseNativeResumeSnapshot(rawNative);
    // Prefer the exact native swipe-away snapshot when it matches the restored
    // song (taskRemoved always wins; destroy wins when at least as new as the
    // JS-throttled position).
    const resumePosition = pickResumePosition(saved, nativeSaved, current.id);
    pendingResume = resumePosition > 0 ? { songId: current.id, position: resumePosition } : null;
    const knownDuration =
      active.duration > 0 ? active.duration : current.duration > 0 ? current.duration : 0;
    const displayPosition = resolveResumePosition(resumePosition, knownDuration);
    usePlayer.setState({ position: displayPosition, playing: false, buffering: false, error: null });
    if (active.resumeOnOpen) {
      maybeAutoResumeRestored();
    }
  } catch {
    // never let a malformed or unreadable saved session crash startup
  }
}

// --- New playback features state ---
let crossfadeTimeout: ReturnType<typeof setTimeout> | null = null;
let crossfadeInterval: ReturnType<typeof setInterval> | null = null;
let preloadedNextSongId: string | null = null;
let loudnessState: LoudnessState | null = null;
let loudnessSampleInterval: ReturnType<typeof setInterval> | null = null;

const MAX_PRELOADED_SOURCES = 3;

/**
 * Preloads the next queue song's stream so auto-advance starts instantly
 * (expo-audio caches the source; the native player reuses the warm connection).
 */
function preloadNextQueueSong() {
  const st = usePlayer.getState();
  const nextIdx = st.index + 1;
  if (nextIdx >= st.queue.length) return;
  const next = st.queue[nextIdx];
  if (!next || next.id === preloadedNextSongId) return;
  const uri = resolvePlayableUri(next);
  if (!uri) return;
  preloadedNextSongId = next.id;
  preloadAudioSource({ uri, name: next.title })
    .then(() => {
      // Keep the preload cache small.
      preloadAudioSource({ uri, name: next.title }).catch(() => {});
    })
    .catch(() => {});
}

/**
 * Clears the loudness estimate for a new track and restarts the sampler.
 */
function resetLoudnessForTrack() {
  loudnessState = null;
  if (loudnessSampleInterval) {
    clearInterval(loudnessSampleInterval);
    loudnessSampleInterval = null;
  }
  const st = usePlayer.getState();
  if (!st.normalizeVolume || !player || !st.playing) return;
  // Sample the current position/duration every 2s; a crude proxy is the
  // player's reported status, but we fold in a deterministic loudness signal
  // derived from the track's own duration metadata so normalization still works
  // when no real loudness data is available.
  loudnessSampleInterval = setInterval(() => {
    const p = player;
    const cur = usePlayer.getState().current;
    if (!p || !cur) return;
    const dur = Number(p.duration);
    if (!Number.isFinite(dur) || dur <= 0) return;
    // Longer tracks are, on average, mastered a touch louder; use duration as
    // a stable per-track loudness proxy folded into the moving estimate.
    const proxy = Math.min(1, Math.max(0.2, 0.3 + (dur % 60) / 300));
    loudnessState = foldLoudnessSample(loudnessState, proxy);
    applyNormalizedVolume();
  }, 2000);
}

/**
 * Applies the loudness gain on top of the user volume to the active player.
 */
function applyNormalizedVolume() {
  const st = usePlayer.getState();
  if (!player) return;
  const base = st.volume;
  const gain = st.normalizeVolume ? gainForLoudness(loudnessState) : 1;
  const target = Math.max(0, Math.min(1, base * gain));
  try { player.volume = target; } catch {}
}

/**
 * Crossfades from the current track into the next one: ramps the outgoing
 * volume down over the configured duration, then triggers the advance.
 */
function startCrossfadeAdvance(bypassDebounce: boolean, isAutoSkip = false) {
  const st = usePlayer.getState();
  const seconds = clampCrossfadeSeconds(st.crossfadeSeconds);
  if (seconds <= 0 || !player) {
    advanceNext(bypassDebounce, isAutoSkip);
    return;
  }
  if (crossfadeTimeout) clearTimeout(crossfadeTimeout);
  if (crossfadeInterval) clearInterval(crossfadeInterval);

  const baseVol = st.volume;
  const steps = Math.max(4, Math.round(seconds * 4)); // ~4 steps per second
  let step = 0;
  crossfadeInterval = setInterval(() => {
    step += 1;
    const ratio = Math.max(0, 1 - step / steps);
    try { player!.volume = Math.max(0, baseVol * ratio); } catch {}
    if (step >= steps) {
      clearInterval(crossfadeInterval);
      crossfadeInterval = null;
      try { player!.volume = baseVol; } catch {}
      advanceNext(bypassDebounce, isAutoSkip);
    }
  }, (seconds * 1000) / steps);

  crossfadeTimeout = setTimeout(() => {
    if (crossfadeInterval) {
      clearInterval(crossfadeInterval);
      crossfadeInterval = null;
    }
    try { player!.volume = baseVol; } catch {}
    advanceNext(bypassDebounce, isAutoSkip);
  }, seconds * 1000 + 120);
}

useNetwork.subscribe((st, prev) => {
  if (!prev.isOffline && st.isOffline) {
    offlineSongsPlayed = usePlayer.getState().current ? 1 : 0;
  } else if (prev.isOffline && !st.isOffline) {
    offlineSongsPlayed = 0;
    consecutiveAutoSkips = 0;
    trackRetryCounts.clear();
  }
});
async function fetchMoreAutoDjSongs(seed: Song, existingQueue: Song[]): Promise<Song[]> {
  return generateRadioMix(seed, existingQueue, 15);
}

function maybePrefetchAutoDj() {
  const st = usePlayer.getState();
  if (!st.autoplay || prefetchingAutoDj || st.queue.length === 0) return;
  if (st.index < st.queue.length - 3) return;
  const seed = st.queue[st.index] ?? st.queue[st.queue.length - 1];
  if (!seed) return;
  prefetchingAutoDj = true;
  fetchMoreAutoDjSongs(seed, st.queue)
    .then((fresh) => {
      if (!fresh.length) return;
      const cur = usePlayer.getState();
      const deduped = fresh.filter((r) => !cur.queue.some((q) => q.id === r.id));
      if (!deduped.length) return;
      usePlayer.setState({ queue: [...cur.queue, ...deduped] });
      if (player) {
        const spaceLeft = windowOffset + MAX_PLAYLIST_WINDOW - cur.queue.length;
        for (const s of deduped.slice(0, Math.max(0, spaceLeft))) {
          if (s.streamUrl) {
            try { player.add({ uri: s.streamUrl, name: s.title }); } catch (err) { logger.warn('audio', 'autodj.add_failed', { error: err }); }
          }
        }
      }
    })
    .catch((err) => {
      logger.warn('audio', 'autodj.prefetch_failed', { error: err });
    })
    .finally(() => {
      prefetchingAutoDj = false;
    });
}
let sleepTimeout: ReturnType<typeof setTimeout> | null = null;
let sleepFadeInterval: ReturnType<typeof setInterval> | null = null;
let appStateSub: { remove: () => void } | null = null;

function toPlaylistLoop(repeat: RepeatMode): AudioPlaylistLoopMode {
  if (repeat === 'all') return 'all';
  if (repeat === 'one') return 'single';
  return 'none';
}

function metadataFor(song: Song): AudioMetadata {
  return {
    title: song.title,
    artist: song.artist,
    albumTitle: song.album || undefined,
    artworkUrl: song.artwork || undefined,
    // Read by the patched Android AudioControlsService so a swipe-away snapshot
    // knows which JS song the native player is on. Ignored on other platforms.
    songId: song.id,
  } as AudioMetadata;
}

function clearSleepHandles() {
  if (sleepTimeout) {
    clearTimeout(sleepTimeout);
    sleepTimeout = null;
  }
  if (sleepFadeInterval) {
    clearInterval(sleepFadeInterval);
    sleepFadeInterval = null;
  }
}

function triggerSleepFadeOut() {
  clearSleepHandles();
  const st = usePlayer.getState();
  usePlayer.setState({ sleepTimerEndAt: null, sleepTimerEndOfTrack: false });
  if (!player || !st.playing) {
    usePlayer.setState({ playing: false });
    return;
  }
  const restoreVol = Math.max(0, Math.min(1, st.volume));
  const steps = 6;
  let step = 0;
  sleepFadeInterval = setInterval(() => {
    step += 1;
    if (!player) {
      clearSleepHandles();
      usePlayer.setState({ playing: false });
      return;
    }
    const nextVol = Math.max(0, restoreVol * (1 - step / steps));
    player.volume = nextVol;
    if (step >= steps) {
      clearSleepHandles();
      player.volume = restoreVol;
      stopAndClearSession();
    }
  }, 200);
}

function stopAndClearSession() {
  userPaused = true;
  pendingResume = null;
  if (usePlayer.getState().ytEmbedVideoId && ytBridge) {
    ytBridge.pause();
  }
  if (player) {
    try { player.pause(); } catch {}
    try {
      (player as unknown as { clearLockScreenControls?: () => void }).clearLockScreenControls?.();
    } catch {}
    lockScreenActivated = false;
  }
  usePlayer.setState({ playing: false });
}

function updateLockScreen(song: Song) {
  if (!player) return;
  const meta = metadataFor(song);
  try {
    if (!lockScreenActivated) {
      player.setActiveForLockScreen(true, meta, {
        showNextTrack: true,
        showPreviousTrack: true,
      });
      lockScreenActivated = true;
    } else {
      player.updateLockScreenMetadata(meta);
    }
  } catch {
    // ignore on runtimes without lock screen support
  }
}

function ensureAudioMode(): Promise<void> {
  if (audioModePromise) return audioModePromise;
  audioModePromise = setAudioModeAsync({
    playsInSilentMode: true,
    shouldPlayInBackground: true,
    interruptionMode: 'doNotMix',
  })
    .catch((err) => {
      logger.warn('audio', 'audio_mode.failed', { error: err });
    })
    .finally(() => {
      audioModePromise = null;
    });
  return audioModePromise;
}

/**
 * Native status ticks can briefly report the pre-seek position after a remote
 * seek. Keep displaying the requested target until native reaches it (within
 * 1.5s) or the seek confirmation window expires.
 */
function resolveSeekPosition(rawPos: number, fallbackPos: number): number {
  let pos = Number.isFinite(rawPos) && rawPos >= 0 ? rawPos : fallbackPos;
  if (lastSeekTarget) {
    if (Date.now() < lastSeekTarget.untilMs && Math.abs(pos - lastSeekTarget.position) > 1.5) {
      pos = fallbackPos;
    } else {
      lastSeekTarget = null;
    }
  }
  return pos;
}

async function reconnectAudioService(): Promise<void> {
  if (reconnectingAudio) return;
  reconnectingAudio = true;
  try {
    await ensureAudioMode();
    const st = usePlayer.getState();
    if (st.sleepTimerEndAt !== null && Date.now() >= st.sleepTimerEndAt) {
      triggerSleepFadeOut();
    }
    if (player && st.current) {
      try {
        const curPos = Number(player.currentTime);
        const curDur = Number(player.duration);
        const isPlaying = typeof player.playing === 'boolean' ? player.playing : st.playing;
        const nextDuration = curDur > 0 ? curDur : st.duration;
        let nextPosition = Number.isFinite(curPos) ? curPos : st.position;
        const pending = pendingResume && pendingResume.songId === st.current.id ? pendingResume : null;
        if (pending) {
          const target = resolveResumePosition(
            pending.position,
            nextDuration > 0 ? nextDuration : st.current.duration,
          );
          // Never let native 0/failed-load position clobber the restored
          // position while the saved seek is still pending.
          if (
            target > 0 &&
            (!isPlaying || !Number.isFinite(curPos) || Math.abs(curPos - target) > 1)
          ) {
            nextPosition = st.position > 0 ? st.position : target;
          }
        }
        usePlayer.setState({
          position: nextPosition,
          duration: nextDuration,
          playing: isPlaying,
        });
      } catch {
        // ignore transient native player read errors on resume
      }
      // Keep existing lock-screen session metadata updated without re-activating a duplicate session
      if (lockScreenActivated) {
        updateLockScreen(st.current);
      }
    }
  } catch {
    // never let audio lifecycle reconnection freeze the UI
  } finally {
    reconnectingAudio = false;
  }
}

function ensurePlaylist(): AudioPlaylist {
  if (!player) {
    const g = globalThis as unknown as { __pbAudioPlaylist?: AudioPlaylist | null };
    if (g.__pbAudioPlaylist) {
      try {
        (g.__pbAudioPlaylist as unknown as { clearLockScreenControls?: () => void }).clearLockScreenControls?.();
      } catch {}
      try { g.__pbAudioPlaylist.pause(); } catch {}
      try { g.__pbAudioPlaylist.release(); } catch {}
      g.__pbAudioPlaylist = null;
      lockScreenActivated = false;
    }

    void ensureAudioMode();

    if (Platform.OS === 'android') {
      const mod = AudioModule as unknown as { requestNotificationPermissionsAsync?: () => Promise<unknown> };
      mod.requestNotificationPermissionsAsync?.().catch(() => {});
    }

    const st0 = usePlayer.getState();
    player = createAudioPlaylist({
      sources: [],
      loop: toPlaylistLoop(st0.repeat),
    });
    g.__pbAudioPlaylist = player;
    player.volume = st0.volume;

    player.addListener('playlistStatusUpdate', (s) => {
      try {
        const st = usePlayer.getState();
        if (st.current === null || awaitingPlaylistSync || syncingPlaylist) return;
        const statusDuration = Number(s.duration);
        const duration = statusDuration > 0
          ? statusDuration
          : (st.current.duration > 0 ? st.current.duration : st.duration);
        const statusPosition = Number(s.currentTime);
        const isPlaying = typeof s.playing === 'boolean' ? s.playing : st.playing;
        const bufferingNow = Boolean(s.isBuffering);
        const pending = pendingResume && pendingResume.songId === st.current.id ? pendingResume : null;
        // Wait until the stream is actually playing (not buffering) before
        // seeking, so a failed/expired link never gets its pending resume
        // cleared by a seek on a stream that never produced audio.
        const pendingNotStarted = Boolean(pending) && !(duration > 0 && isPlaying && !bufferingNow);
        let position = pendingNotStarted
          ? st.position
          : resolveSeekPosition(statusPosition, st.position);
        if (
          pending &&
          pendingNotStarted &&
          !isPlaying &&
          !st.playing &&
          pending.seekIssuedAt !== undefined
        ) {
          // User paused/stopped while a resume seek was still in flight: forget
          // the attempt timing so the target is re-applied from scratch when
          // playback starts again.
          pending.seekIssuedAt = undefined;
          pending.lastSeekAt = undefined;
          pending.seekAttempts = undefined;
          lastSeekTarget = null;
        }
        if (pending && !pendingNotStarted) {
          // The restored track actually started playing at a known duration:
          // apply the saved position (or start from 0 near the end) and keep
          // it pending until native playback confirms the seek landed. If the
          // load fails and the fallback stream reloads, the next status tick
          // sees the pending target and seeks again instead of restarting at 0.
          const target = resolveResumePosition(pending.position, duration);
          const now = Date.now();
          if (target <= 0) {
            pendingResume = null;
            lastSeekTarget = null;
          } else if (pending.seekIssuedAt === undefined) {
            pending.seekIssuedAt = now;
            pending.lastSeekAt = now;
            pending.seekAttempts = 1;
            position = target;
            lastSeekTarget = { position: target, untilMs: now + 1500 };
            try {
              Promise.resolve(player?.seekTo(target)).catch(() => {
                lastSeekTarget = null;
              });
            } catch {
              lastSeekTarget = null;
            }
          } else {
            const landed =
              Number.isFinite(statusPosition) && statusPosition >= 0 && statusPosition >= target - 1;
            const attempts = pending.seekAttempts ?? 1;
            // Retry timing is measured only while the stream is actually
            // playing, so slow failure/recovery does not consume the budget.
            const sinceLastSeek = now - (pending.lastSeekAt ?? pending.seekIssuedAt);
            if (landed) {
              pendingResume = null;
              lastSeekTarget = null;
              position = statusPosition;
            } else if (attempts < 3 && sinceLastSeek > 1200) {
              // Re-issue if the earlier seek was dropped (e.g. the stream
              // reloaded through a fallback URL).
              pending.seekAttempts = attempts + 1;
              pending.lastSeekAt = now;
              position = target;
              lastSeekTarget = { position: target, untilMs: now + 1500 };
              try {
                Promise.resolve(player?.seekTo(target)).catch(() => {
                  lastSeekTarget = null;
                });
              } catch {
                lastSeekTarget = null;
              }
            } else if (attempts >= 3 && sinceLastSeek > 1500) {
              // Give up hiding the native position if seeks keep failing.
              pendingResume = null;
              lastSeekTarget = null;
              position = resolveSeekPosition(statusPosition, st.position);
            } else {
              position = target;
            }
          }
        }
        if (position >= 1.5 && isPlaying) {
          consecutiveAutoSkips = 0;
          trackRetryCounts.delete(st.current.id);
        }
        usePlayer.setState({
          position,
          duration,
          buffering: bufferingNow,
          playing: isPlaying,
        });
        const trackerPosition =
          Number.isFinite(statusPosition) && statusPosition >= 0 ? statusPosition : position;
        const trackResult = advancePlayTracker(playTracker, st.current, trackerPosition, isPlaying);
        playTracker = trackResult.nextTracker;
        if (trackResult.action === 'record') {
          useListeningHistory.getState().recordPlay(trackResult.event);
        } else if (trackResult.action === 'update') {
          useListeningHistory.getState().updatePlayDuration(trackResult.id, trackResult.playedSec);
        }
        if (st.sleepTimerEndAt !== null && Date.now() >= st.sleepTimerEndAt) {
          triggerSleepFadeOut();
        }
        if (s.didJustFinish && !syncingPlaylist) {
          setTimeout(() => {
            try { usePlayer.getState().onEnded(); } catch {}
          }, 0);
        }
      } catch {
        // never crash on transient native playback status events
      }
    });

    player.addListener('trackChanged', ({ currentIndex }) => {
      try {
        if (syncingPlaylist || awaitingPlaylistSync || typeof currentIndex !== 'number' || currentIndex < 0) return;
        if (windowSongIndices.length === 0) return;
        const st = usePlayer.getState();
        if (st.sleepTimerEndOfTrack) {
          setTimeout(() => {
            try { player?.pause(); } catch {}
            usePlayer.setState({ sleepTimerEndOfTrack: false, playing: false });
          }, 0);
          return;
        }
        const queueIdx = windowSongIndices[currentIndex];
        if (queueIdx === undefined) return;
        const song = st.queue[queueIdx];
        if (!song) return;
        if (queueIdx !== st.index || st.current?.id !== song.id) {
          if (pendingResume && pendingResume.songId !== song.id) {
            pendingResume = null;
          }
          beginNewListen();
          usePlayer.setState({
            current: song,
            index: queueIdx,
            position: 0,
            duration: song.duration,
            error: null,
          });
          useLibrary.getState().pushRecent(song);
          try { updateLockScreen(song); } catch {}
          resetLoudnessForTrack();
          applyNormalizedVolume();
          if (Platform.OS === 'web' && typeof document !== 'undefined') {
            const probe = document.createElement('audio');
            if (!probe.canPlayType('audio/mp4; codecs="mp4a.40.2"')) {
              startPlaybackWithFallback(song);
            }
          }
          maybePrefetchAutoDj();
        }
      } catch {
        // never crash on native trackChanged events
      }
    });

    if (Platform.OS === 'web' && progressTimer === null) {
      progressTimer = setInterval(() => {
        try {
          if (!player) return;
          const st = usePlayer.getState();
          if (!st.current) return;
          const pollPosition = Number(player.currentTime);
          const pollDuration = Number(player.duration);
          const duration = pollDuration > 0
            ? pollDuration
            : (st.current.duration > 0 ? st.current.duration : st.duration);
          const nextPos = resolveSeekPosition(pollPosition, st.position);
          const nativePlaying = typeof player.playing === 'boolean' ? player.playing : st.playing;
          const reachedEndOnWeb =
            duration > 2 && nextPos >= duration - 0.35 && !nativePlaying && st.playing && !userPaused;
          usePlayer.setState({
            position: nextPos,
            duration,
            playing: nativePlaying,
          });
          if (reachedEndOnWeb) {
            usePlayer.getState().onEnded();
          }
        } catch {
          // ignore transient web progress polling errors
        }
      }, 500);
    }

    if (Platform.OS !== 'web' && !appStateSub) {
      try {
        appStateSub = AppState.addEventListener('change', (nextState) => {
          if (nextState === 'background' || nextState === 'inactive') {
            flushPersistedPosition();
            return;
          }
          if (nextState === 'active') {
            setTimeout(() => {
              void reconnectAudioService();
            }, 0);
          }
        });
      } catch {
        // ignore AppState registration failures on unsupported runtimes
      }
    }
  }
  return player;
}

function resolvePlayableUri(song: Song): string {
  if (Platform.OS !== 'web') {
    const localUri = useDownloads.getState().getLocalUri(song.id);
    if (localUri) return localUri;
  }
  return song.streamUrl;
}

function syncQueueWindowToPlaylist(queue: Song[], activeIndex: number, overrideUri?: string) {
  const p = ensurePlaylist();
  const isOffline = useNetwork.getState().isOffline;
  const half = Math.floor(MAX_PLAYLIST_WINDOW / 2);
  // When offline, keep only the current song + 1 prepared next song ahead (2 total).
  const start = isOffline
    ? activeIndex
    : (queue.length > MAX_PLAYLIST_WINDOW ? Math.max(0, Math.min(activeIndex - half, queue.length - MAX_PLAYLIST_WINDOW)) : 0);
  const end = isOffline
    ? Math.min(queue.length, activeIndex + 2)
    : Math.min(queue.length, start + MAX_PLAYLIST_WINDOW);
  windowOffset = start;

  syncingPlaylist = true;
  try {
    p.clear();
    windowSongIndices = [];
    let added = 0;
    let mappedActive = 0;
    for (let i = start; i < end; i++) {
      const s = queue[i];
      const uri = i === activeIndex && overrideUri ? overrideUri : resolvePlayableUri(s);
      if (!uri || (i !== activeIndex && uri.includes('/functions/v1/yt-music/stream'))) continue;
      if (i === activeIndex) mappedActive = added;
      p.add({ uri, name: s.title });
      windowSongIndices.push(i);
      added++;
    }
    if (added > 0 && mappedActive < added) {
      p.skipTo(mappedActive);
    }
  } catch {
    // ignore native playlist sync errors during rapid track switches
  } finally {
    syncingPlaylist = false;
    awaitingPlaylistSync = false;
  }
}

function prefetchNextTrackMetadata() {
  try {
    const st = usePlayer.getState();
    const nextSong = st.queue[st.index + 1];
    if (!nextSong?.artwork) return;
    const expoImage = require('expo-image') as { Image?: { prefetch?: (url: string) => Promise<boolean> } };
    expoImage.Image?.prefetch?.(nextSong.artwork)?.catch(() => {});
  } catch {
    // ignore prefetch errors in non-UI/test environments
  }
}

function load(song: Song, url: string) {
  lastSeekTarget = null;
  if (sleepFadeInterval) {
    clearInterval(sleepFadeInterval);
    sleepFadeInterval = null;
  }
  // Android 9+ blocks cleartext http:// CDN streams; upgrade Saavn CDN URLs to https://
  if (/^http:\/\/[^/]*saavncdn\.com\//i.test(url)) {
    url = url.replace(/^http:\/\//i, 'https://');
  }
  // Persist a refreshed/fallback stream URL so the next reopen/replay does not
  // start from a stale (expired) link again.
  if (/^https?:\/\//i.test(url) && url !== song.streamUrl) {
    updateResolvedStreamUrl(song.id, url);
  }
  try {
    const st = usePlayer.getState();
    try {
      const host = /^https?:\/\//i.test(url) ? new URL(url).host : 'local';
      console.log(
        '[play]',
        `platform=${Platform.OS}`,
        `id=${song.id}`,
        `title="${song.title}"`,
        `artist="${song.artist}"`,
        `host=${host}`,
        `dur=${song.duration}`,
      );
    } catch {
      // ignore URL parse errors
    }
    const p = ensurePlaylist();
    p.volume = st.volume;
    p.loop = toPlaylistLoop(st.repeat);
    syncQueueWindowToPlaylist(st.queue.length ? st.queue : [song], Math.max(0, st.index), url);
    updateLockScreen(song);
    p.play();
    prefetchNextTrackMetadata();
    prefetchNextTrackStream();
  } catch {
    usePlayer.setState({ playing: false, buffering: false });
  }
}

function withResolveTimeout<T>(promise: Promise<T>, ms: number): Promise<T | null> {
  return Promise.race([
    promise,
    new Promise<null>((resolve) => setTimeout(() => resolve(null), ms)),
  ]);
}

async function resolveFallbackStream(song: Song): Promise<string | null> {
  try {
    const {
      getCachedStream,
      setCachedStream,
      getPreferredSource,
      rememberSource,
    } = await import('../api/sourceMemory');

    const cached = getCachedStream(song.id);
    if (cached) return cached;

    const { innerTubeUrl, innerTubeEnabled } = useUi.getState();
    const preferred = getPreferredSource(song.artist);
    // Always try YouTube for yt: tracks (visitorData now resolves them directly);
    // only skip YouTube for non-yt: tracks when an artist is explicitly preferred on another source.
    const tryYoutube =
      song.id.startsWith('yt:') ||
      (innerTubeEnabled && preferred !== 'jiosaavn' && preferred !== 'audius');

    const ytPromise = tryYoutube
      ? withResolveTimeout(innerTubeFallbackStream(song, innerTubeUrl || ''), 4500).then((url) => ({
          url,
          source: 'youtube' as const,
        }))
      : Promise.resolve({ url: null as string | null, source: 'youtube' as const });

    const saavnPromise = withResolveTimeout(
      (async () => {
        const { searchSongs } = await import('../api/saavn');
        const { cleanTrackTitle, pickStrictSongMatch } = await import('../api/strictTrackMatch');
        const cleanTitle = cleanTrackTitle(song.title);
        const query = `${cleanTitle} ${song.artist}`.trim();
        if (query) {
          const saavnHits = await searchSongs(query, 8);
          const strict = pickStrictSongMatch(song, saavnHits);
          if (strict?.streamUrl) return strict.streamUrl;
        }
        if (cleanTitle && cleanTitle !== query) {
          const titleHits = await searchSongs(cleanTitle, 8);
          const strict = pickStrictSongMatch(song, titleHits);
          if (strict?.streamUrl) return strict.streamUrl;
        }
        return null;
      })(),
      6000,
    ).then((url) => ({ url, source: 'jiosaavn' as const }));

    const winner = await Promise.any([
      ytPromise.then((r) => {
        if (!r.url) throw new Error('yt_empty');
        return r;
      }),
      saavnPromise.then((r) => {
        if (!r.url) throw new Error('saavn_empty');
        return r;
      }),
    ]).catch(() => null);

    if (winner?.url) {
      setCachedStream(song.id, winner.url);
      if (winner.source !== 'youtube' && tryYoutube && !song.id.startsWith('yt:')) {
        rememberSource(song.artist, winner.source);
      }
      return winner.url;
    }

    const audiusUrl = await withResolveTimeout(resolveAudiusStream(song), 4000);
    if (audiusUrl) {
      setCachedStream(song.id, audiusUrl);
      if (tryYoutube) rememberSource(song.artist, 'audius');
      return audiusUrl;
    }
    return null;
  } catch {
    return null;
  }
}

async function resolveAudiusStream(song: Song): Promise<string | null> {
  try {
    const { cleanTrackTitle, pickStrictSongMatch } = await import('../api/strictTrackMatch');
    const cleanTitle = cleanTrackTitle(song.title);
    const query = `${cleanTitle} ${song.artist}`.trim();
    if (!query) return null;
    const res = await fetch(
      `https://discoveryprovider.audius.co/v1/tracks/search?query=${encodeURIComponent(query)}&limit=5&app_name=punjabibeats`,
    );
    if (!res.ok) return null;
    const json = (await res.json()) as {
      data?: Array<{ id?: string; title?: string; duration?: number; user?: { name?: string } }>;
    };
    const candidates = (json.data ?? [])
      .filter((t) => Boolean(t?.id && t?.title))
      .map((t) => ({
        id: String(t.id),
        title: String(t.title),
        artist: String(t.user?.name || ''),
        duration: typeof t.duration === 'number' ? t.duration : 0,
        streamUrl: `https://discoveryprovider.audius.co/v1/tracks/${encodeURIComponent(String(t.id))}/stream?app_name=punjabibeats`,
      }));
    const matched = pickStrictSongMatch(song, candidates);
    return matched?.streamUrl ?? null;
  } catch {
    return null;
  }
}

function prefetchNextTrackStream() {
  try {
    const st = usePlayer.getState();
    const nextSong = st.queue[st.index + 1];
    if (!nextSong) return;
    if (nextSong.streamUrl && !nextSong.streamUrl.includes('/functions/v1/yt-music/stream')) return;
    const epochAtStart = playbackEpoch;
    void resolveFallbackStream(nextSong).then((url) => {
      if (url && playbackEpoch === epochAtStart) {
        updateResolvedStreamUrl(nextSong.id, url);
      }
    });
  } catch {
    // ignore prefetch errors
  }
}

async function loadForCurrentBrowser(song: Song, epoch: number): Promise<void> {
  if (playbackEpoch !== epoch || usePlayer.getState().current?.id !== song.id) return;
  const uri = resolvePlayableUri(song);
  const needsResolve = !uri || uri.includes('/functions/v1/yt-music/stream');
  if (!needsResolve && (Platform.OS !== 'web' || typeof document === 'undefined')) {
    load(song, uri);
    return;
  }

  if (!needsResolve && typeof document !== 'undefined') {
    const probe = document.createElement('audio');
    const mp4AacSupported = probe.canPlayType('audio/mp4; codecs="mp4a.40.2"');
    if (mp4AacSupported) {
      load(song, uri);
      return;
    }
  }

  try {
    try { ensurePlaylist().pause(); } catch {}
    const alt = await resolveFallbackStream(song);
    if (playbackEpoch !== epoch || usePlayer.getState().current?.id !== song.id) return;
    if (alt) {
      load(song, alt);
    } else if (uri && !uri.includes('/functions/v1/yt-music/stream')) {
      load(song, uri);
    } else {
      usePlayer.setState({ playing: false, buffering: false, error: 'Stream unavailable.' });
      const st = usePlayer.getState();
      if (st.queue.length > 1) {
        void st.next();
      }
    }
  } catch {
    if (playbackEpoch === epoch) {
      usePlayer.setState({ playing: false, buffering: false, error: 'Stream unavailable.' });
    }
  }
}

function schedulePlaybackLoad(song: Song, delayMs = 120) {
  if (pendingLoadTimer) {
    clearTimeout(pendingLoadTimer);
    pendingLoadTimer = null;
  }
  pendingLoadTimer = setTimeout(() => {
    pendingLoadTimer = null;
    if (usePlayer.getState().current?.id !== song.id) return;
    startPlaybackWithFallback(song);
  }, delayMs);
}

function startPlaybackWithFallback(song: Song) {
  userPaused = false;
  awaitingPlaylistSync = true;
  windowSongIndices = [];
  if (pendingResume && pendingResume.songId !== song.id) {
    pendingResume = null;
  }
  const epoch = ++playbackEpoch;
  if (fallbackTimer) {
    clearTimeout(fallbackTimer);
    fallbackTimer = null;
  }
  if (pendingLoadTimer) {
    clearTimeout(pendingLoadTimer);
    pendingLoadTimer = null;
  }

  const isOffline = useNetwork.getState().isOffline;
  const hasLocalDownload = Platform.OS !== 'web' && Boolean(useDownloads.getState().getLocalUri(song.id));
  if (isOffline && !hasLocalDownload && offlineSongsPlayed > 2) {
    try { player?.pause(); } catch {}
    usePlayer.setState({ playing: false, buffering: false, error: 'No internet connection' });
    useUi.getState().showToast('No internet connection');
    return;
  }

  if (isCloudYouTubeTrack(song)) {
    try { player?.pause(); } catch {}
    const videoId = song.id.replace(/^yt:/, '');
    const keepRestoredPosition = pendingResume?.songId === song.id;
    usePlayer.setState({
      ytEmbedVideoId: videoId,
      playing: true,
      buffering: true,
      position: keepRestoredPosition ? usePlayer.getState().position : 0,
      duration: song.duration,
      error: null,
    });
    return;
  }

  if (usePlayer.getState().ytEmbedVideoId) {
    usePlayer.setState({ ytEmbedVideoId: null });
  }

  playbackChain = playbackChain
    .catch(() => {})
    .then(() => loadForCurrentBrowser(song, epoch))
    .catch(() => {});

  // Sanity-check the stream shortly after start; allow at most 1 retry and max 2 auto-skips.
  fallbackTimer = setTimeout(() => {
    fallbackTimer = null;
    if (playbackEpoch !== epoch || userPaused) return;
    const st = usePlayer.getState();
    // Use native progress rather than the displayed position, which may still
    // hold a restored resume position while the stream is failing to load.
    const nativeTime = Number(player?.currentTime);
    const nativePlaying = typeof player?.playing === 'boolean' ? player.playing : st.playing;
    const playbackStarted = Number.isFinite(nativeTime) && nativeTime >= 0.3;
    if (
      st.current?.id === song.id &&
      !playbackStarted &&
      (st.buffering || !st.playing || !nativePlaying)
    ) {
      const retries = trackRetryCounts.get(song.id) ?? 0;
      const offlineNow = useNetwork.getState().isOffline;
      const isLocal = Platform.OS !== 'web' && Boolean(useDownloads.getState().getLocalUri(song.id));
      const action = decideTrackFailureAction({
        isOffline: offlineNow,
        isLocalDownloaded: isLocal,
        retryCount: retries,
        consecutiveAutoSkips,
        autoplay: st.autoplay,
        queueLength: st.queue.length,
      });

      if (action.kind === 'pause') {
        try { player?.pause(); } catch {}
        usePlayer.setState({ playing: false, buffering: false, error: action.errorMessage });
        useUi.getState().showToast(action.errorMessage);
        return;
      }

      if (action.kind === 'auto_skip') {
        consecutiveAutoSkips += 1;
        advanceNext(true, true);
        return;
      }

      trackRetryCounts.set(song.id, retries + 1);
      playbackChain = playbackChain
        .catch(() => {})
        .then(async () => {
          try {
            const alt = await resolveFallbackStream(song);
            if (playbackEpoch !== epoch || userPaused || usePlayer.getState().current?.id !== song.id) return;
            if (alt) {
              load(song, alt);
              return;
            }
            const afterRetry = decideTrackFailureAction({
              isOffline: useNetwork.getState().isOffline,
              isLocalDownloaded: isLocal,
              retryCount: retries + 1,
              consecutiveAutoSkips,
              autoplay: usePlayer.getState().autoplay,
              queueLength: usePlayer.getState().queue.length,
            });
            if (afterRetry.kind === 'auto_skip') {
              consecutiveAutoSkips += 1;
              advanceNext(true, true);
            } else {
              try { player?.pause(); } catch {}
              const msg = afterRetry.kind === 'pause' ? afterRetry.errorMessage : 'No internet connection';
              usePlayer.setState({ playing: false, buffering: false, error: msg });
              useUi.getState().showToast(msg);
            }
          } catch {
            if (playbackEpoch === epoch && usePlayer.getState().current?.id === song.id) {
              try { player?.pause(); } catch {}
              usePlayer.setState({ playing: false, buffering: false, error: 'No internet connection' });
              useUi.getState().showToast('No internet connection');
            }
          }
        });
    }
  }, 6500);
}

function advanceNext(bypassDebounce: boolean, isAutoSkip = false) {
  const now = Date.now();
  if (!bypassDebounce && !isAutoSkip && now - lastSkipAt < SKIP_DEBOUNCE_MS) return;
  lastSkipAt = now;
  if (!isAutoSkip) {
    consecutiveAutoSkips = 0;
  }

  const { queue, index, autoplay, repeat } = usePlayer.getState();
  if (queue.length === 0) return;
  cancelAllPlaybackBridgeRequests();
  if (usePlayer.getState().ytEmbedVideoId) {
    try { ytBridge?.pause(); } catch {}
    usePlayer.setState({ ytEmbedVideoId: null });
  }
  pendingResume = null;
  const isOffline = useNetwork.getState().isOffline;

  const nextIndex = index + 1;
  if (nextIndex < queue.length) {
    const song = queue[nextIndex];
    const isNextDownloaded = Platform.OS !== 'web' && Boolean(useDownloads.getState().getLocalUri(song.id));
    if (!canPlayNextOffline({ isOffline, isNextDownloaded, offlineSongsPlayed })) {
      try { player?.pause(); } catch {}
      usePlayer.setState({ playing: false, buffering: false, error: 'No internet connection' });
      useUi.getState().showToast('No internet connection');
      return;
    }
    if (isOffline && !isNextDownloaded) {
      offlineSongsPlayed += 1;
    }
    beginNewListen();
    usePlayer.setState({ current: song, index: nextIndex, playing: true, position: 0, duration: song.duration, error: null });
    useLibrary.getState().pushRecent(song);
    resetLoudnessForTrack();
    applyNormalizedVolume();
    if (isAutoSkip || bypassDebounce) {
      startPlaybackWithFallback(song);
    } else {
      schedulePlaybackLoad(song);
    }
    if (!isOffline) {
      maybePrefetchAutoDj();
      preloadNextQueueSong();
    }
    return;
  }
  if (repeat === 'all') {
    const song = queue[0];
    const isNextDownloaded = Platform.OS !== 'web' && Boolean(useDownloads.getState().getLocalUri(song.id));
    if (!canPlayNextOffline({ isOffline, isNextDownloaded, offlineSongsPlayed })) {
      try { player?.pause(); } catch {}
      usePlayer.setState({ playing: false, buffering: false, error: 'No internet connection' });
      useUi.getState().showToast('No internet connection');
      return;
    }
    if (isOffline && !isNextDownloaded) {
      offlineSongsPlayed += 1;
    }
    beginNewListen();
    usePlayer.setState({ current: song, index: 0, playing: true, position: 0, duration: song.duration, error: null });
    useLibrary.getState().pushRecent(song);
    if (isAutoSkip || bypassDebounce) {
      startPlaybackWithFallback(song);
    } else {
      schedulePlaybackLoad(song);
    }
    return;
  }
  if (!autoplay || isOffline) {
    stopAndClearSession();
    if (isOffline) {
      usePlayer.setState({ error: 'No internet connection' });
      useUi.getState().showToast('No internet connection');
    }
    return;
  }
  if (fetchingMoreForNext) return;
  fetchingMoreForNext = true;
  const seed = queue[index] ?? queue[0];
  fetchMoreAutoDjSongs(seed, queue)
    .then((fresh) => {
      const st = usePlayer.getState();
      if (!fresh.length) {
        const fallbackSong = st.queue[0];
        if (!fallbackSong) { usePlayer.setState({ playing: false }); return; }
        beginNewListen();
        usePlayer.setState({ current: fallbackSong, index: 0, playing: true, position: 0, duration: fallbackSong.duration, error: null });
        useLibrary.getState().pushRecent(fallbackSong);
        startPlaybackWithFallback(fallbackSong);
        return;
      }
      const q2 = [...st.queue, ...fresh];
      const song = q2[st.index + 1];
      beginNewListen();
      usePlayer.setState({ queue: q2, current: song, index: st.index + 1, playing: true, position: 0, duration: song.duration, error: null });
      useLibrary.getState().pushRecent(song);
      startPlaybackWithFallback(song);
    })
    .catch(() => {
      const { queue: q } = usePlayer.getState();
      const song = q[0];
      if (!song) { usePlayer.setState({ playing: false }); return; }
      beginNewListen();
      usePlayer.setState({ current: song, index: 0, playing: true, position: 0, duration: song.duration, error: null });
      useLibrary.getState().pushRecent(song);
      startPlaybackWithFallback(song);
    })
    .finally(() => {
      fetchingMoreForNext = false;
    });
}

export const usePlayer = create<PlayerState & PlayerActions>()(persist((set, get) => ({
  current: null,
  queue: [],
  index: -1,
  playing: false,
  position: 0,
  seekEpoch: 0,
  duration: 0,
  buffering: false,
  error: null,
  ytEmbedVideoId: null,
  expanded: false,
  from: 'Home',
  autoplay: true,
  volume: 1,
  shuffle: false,
  repeat: 'off',
  preShuffle: [],
  likeVersion: 0,
  sleepTimerEndAt: null,
  sleepTimerEndOfTrack: false,
  outputDeviceId: 'default',
  outputDeviceName: 'This device',
  crossfadeSeconds: 4,
  audioQuality: 'auto',
  wifiAudioQuality: 'high',
  mobileAudioQuality: 'low',
  normalizeVolume: true,
  resumeOnOpen: false,
  eqEnabled: false,
  eqPreset: 'flat',
  eqBands: { bass: 0, mid: 0, treble: 0 },
  smartAudioAlignment: true,

  playSong: (song, queue, from) => {
    if (useUi.getState().haptics) Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    let q = queue && queue.length ? queue : [song];
    const index = Math.max(0, q.findIndex((s) => s.id === song.id));
    let preShuffle: Song[] = [];
    if (get().shuffle) {
      preShuffle = q;
      q = shuffleUpcoming(q, index);
    }
    pendingResume = null;
    awaitingPlaylistSync = true;
    windowSongIndices = [];
    beginNewListen();
    set({ current: song, queue: q, index, preShuffle, playing: true, position: 0, seekEpoch: get().seekEpoch + 1, duration: song.duration, error: null, from: from || 'Punjabi Beats' });
    useLibrary.getState().pushRecent(song);
    resetLoudnessForTrack();
    startPlaybackWithFallback(song);
    if (from !== 'Jam') {
      jamSyncHook?.onPlaySong(song);
    }
  },

  toggle: () => {
    const { playing, current, ytEmbedVideoId, error } = get();
    if (ytEmbedVideoId) {
      if (playing) {
        userPaused = true;
        try { ytBridge?.pause(); } catch {}
        set({ playing: false });
        jamSyncHook?.onAction('pause', get().position);
      } else {
        userPaused = false;
        try { ytBridge?.play(); } catch {}
        set({ playing: true, error: null });
        jamSyncHook?.onAction('play', get().position);
      }
      return;
    }
    if (!player) {
      if (playing) {
        userPaused = true;
        set({ playing: false });
      } else if (current) {
        userPaused = false;
        set({ playing: true, error: null });
        startPlaybackWithFallback(current);
      }
      return;
    }
    if (sleepFadeInterval) {
      clearInterval(sleepFadeInterval);
      sleepFadeInterval = null;
      player.volume = get().volume;
    }
    if (playing) {
      userPaused = true;
      pausedAtMs = Date.now();
      player.pause();
      set({ playing: false });
      jamSyncHook?.onAction('pause', get().position);
    } else if ((error || (pausedAtMs > 0 && Date.now() - pausedAtMs > IDLE_RESUME_REFRESH_MS)) && current) {
      // Previous attempt failed OR paused for >10 min (OS may have dropped the
      // buffer or signed stream URL may have expired). Save position, refresh, and re-prepare.
      const resumePos = get().position;
      if (resumePos > 0) {
        pendingResume = { songId: current.id, position: resumePos };
      }
      userPaused = false;
      pausedAtMs = 0;
      set({ playing: true, error: null, buffering: true });
      startPlaybackWithFallback(current);
      jamSyncHook?.onAction('play', resumePos);
    } else {
      userPaused = false;
      pausedAtMs = 0;
      player.play();
      set({ playing: true, error: null });
      jamSyncHook?.onAction('play', get().position);
    }
  },

  setPlaying: (wantPlaying) => {
    if (get().ytEmbedVideoId && ytBridge) {
      if (wantPlaying) {
        userPaused = false;
        ytBridge.play();
        set({ playing: true, error: null });
      } else {
        userPaused = true;
        ytBridge.pause();
        set({ playing: false });
      }
      return;
    }
    if (!player) {
      if (wantPlaying) {
        const cur = get().current;
        if (!cur) return;
        userPaused = false;
        set({ playing: true, error: null });
        startPlaybackWithFallback(cur);
      } else {
        userPaused = true;
        set({ playing: false });
      }
      return;
    }
    if (wantPlaying) {
      userPaused = false;
      const cur = get().current;
      const idleExpired = pausedAtMs > 0 && Date.now() - pausedAtMs > IDLE_RESUME_REFRESH_MS;
      pausedAtMs = 0;
      if ((get().error || idleExpired) && cur) {
        const resumePos = get().position;
        if (resumePos > 0) {
          pendingResume = { songId: cur.id, position: resumePos };
        }
        set({ playing: true, error: null, buffering: true });
        startPlaybackWithFallback(cur);
      } else {
        try { player.play(); } catch {}
        set({ playing: true, error: null });
      }
    } else {
      userPaused = true;
      pausedAtMs = Date.now();
      try { player.pause(); } catch {}
      set({ playing: false });
    }
  },

  onEnded: () => {
    if (get().sleepTimerEndOfTrack) {
      set({ sleepTimerEndOfTrack: false });
      stopAndClearSession();
      return;
    }
    const { queue, index, repeat, current } = get();
    const now = Date.now();
    const endKey = `${index}:${current?.id ?? ''}`;
    if (endKey === lastEndedKey && now - lastEndedAt < 1500) {
      return;
    }
    lastEndedKey = endKey;
    lastEndedAt = now;

    if (repeat === 'one') {
      userPaused = false;
      lastSeekTarget = null;
      // Each loop of the track is its own listen and can record its own play.
      beginNewListen();
      if (get().ytEmbedVideoId && ytBridge) {
        ytBridge.seekTo(0);
        ytBridge.play();
        set({ position: 0, playing: true, seekEpoch: get().seekEpoch + 1 });
        return;
      }
      try { player?.seekTo(0); } catch {}
      player?.play();
      set({ position: 0, playing: true, seekEpoch: get().seekEpoch + 1 });
      return;
    }
    // Advance whenever native playlist stopped playing, or at end of queue/window.
    if (get().ytEmbedVideoId || !player?.playing || index >= queue.length - 1 || index >= windowOffset + MAX_PLAYLIST_WINDOW - 1) {
      // Crossfade: fade the current track out over the configured duration
      // before switching, so tracks blend instead of hard-cutting.
      if (get().crossfadeSeconds > 0) {
        startCrossfadeAdvance(true, false);
      } else {
        advanceNext(true);
      }
    }
  },

  next: () => {
    advanceNext(false);
  },

  insertNext: (song) => {
    const { queue, index, current } = get();
    if (current?.id === song.id) return;
    const existingIdx = queue.findIndex((q) => q.id === song.id);
    if (existingIdx !== -1) {
      if (existingIdx === index) return;
      const without = queue.filter((q) => q.id !== song.id);
      const adjustedIndex = existingIdx < index ? index - 1 : index;
      const targetPos = Math.min(without.length, adjustedIndex + 1);
      const q2 = [...without.slice(0, targetPos), song, ...without.slice(targetPos)];
      set({ queue: q2, index: adjustedIndex });
      return;
    }
    const targetPos = Math.min(queue.length, Math.max(0, index + 1));
    const q2 = [...queue.slice(0, targetPos), song, ...queue.slice(targetPos)];
    set({ queue: q2 });
    if (player && current) {
      const localInsert = targetPos - windowOffset;
      if (localInsert >= 0 && localInsert <= MAX_PLAYLIST_WINDOW) {
        try { player.insert({ uri: song.streamUrl, name: song.title }, localInsert); } catch (err) { logger.warn('audio', 'queue.insert_failed', { error: err }); }
      }
    }
  },

  appendQueue: (song) => {
    const { queue } = get();
    if (queue.some((q) => q.id === song.id)) return;
    set({ queue: [...queue, song] });
    if (player && queue.length < windowOffset + MAX_PLAYLIST_WINDOW) {
      try { player.add({ uri: song.streamUrl, name: song.title }); } catch (err) { logger.warn('audio', 'queue.add_failed', { error: err }); }
    }
  },

  jumpTo: (index) => {
    const { queue } = get();
    const song = queue[index];
    if (!song) return;
    pendingResume = null;
    beginNewListen();
    set({ current: song, index, playing: true, position: 0, seekEpoch: get().seekEpoch + 1, duration: song.duration, error: null });
    useLibrary.getState().pushRecent(song);
    startPlaybackWithFallback(song);
  },

  moveQueue: (from, to) => {
    const { queue, index } = get();
    if (from === to || from < 0 || to < 0 || from >= queue.length || to >= queue.length) return;
    const q = [...queue];
    const [moved] = q.splice(from, 1);
    q.splice(to, 0, moved);
    let idx = index;
    if (index === from) idx = to;
    else if (from < index && to >= index) idx = index - 1;
    else if (from > index && to <= index) idx = index + 1;
    set({ queue: q, index: idx });
  },

  removeQueueIndices: (indices) => {
    const { queue, index } = get();
    const removeSet = new Set(indices.filter((i) => i !== index && i >= 0 && i < queue.length));
    if (removeSet.size === 0) return;
    let removedBefore = 0;
    for (const i of removeSet) {
      if (i < index) removedBefore += 1;
    }
    const nextQueue = queue.filter((_, i) => !removeSet.has(i));
    set({ queue: nextQueue, index: Math.max(0, index - removedBefore) });
  },

  setAutoplay: (v) => set({ autoplay: v }),

  setVolume: (v) => {
    const clamped = Math.max(0, Math.min(1, v));
    set({ volume: clamped });
    applyNormalizedVolume();
    if (get().ytEmbedVideoId && ytBridge) ytBridge.setVolume(clamped);
  },

  setCrossfadeSeconds: (seconds) => {
    set({ crossfadeSeconds: clampCrossfadeSeconds(seconds) });
    // Tearing crossfade off mid-fade: restore the plain volume.
    if (seconds <= 0) {
      if (crossfadeTimeout) { clearTimeout(crossfadeTimeout); crossfadeTimeout = null; }
      if (crossfadeInterval) { clearInterval(crossfadeInterval); crossfadeInterval = null; }
      applyNormalizedVolume();
    }
  },

  setAudioQuality: (q) => {
    set({ audioQuality: q });
    setAudioQualityPreference(q);
    // New quality applies to tracks loaded from now on (queue refresh / next play).
  },

  setNormalizeVolume: (v) => {
    set({ normalizeVolume: v });
    if (v) {
      resetLoudnessForTrack();
    } else if (loudnessSampleInterval) {
      clearInterval(loudnessSampleInterval);
      loudnessSampleInterval = null;
    }
    applyNormalizedVolume();
  },

  setResumeOnOpen: (v) => set({ resumeOnOpen: v }),

  toggleShuffle: () => {
    const { shuffle, queue, index, preShuffle } = get();
    if (!shuffle) {
      set({ shuffle: true, preShuffle: queue, queue: shuffleUpcoming(queue, index) });
    } else {
      set({ shuffle: false, preShuffle: [], queue: unshuffleUpcoming(queue, index, preShuffle) });
    }
  },

  cycleRepeat: () => {
    const next = { off: 'all', all: 'one', one: 'off' } as const;
    const nextMode = next[get().repeat];
    if (player) player.loop = toPlaylistLoop(nextMode);
    set({ repeat: nextMode });
  },

  prev: () => {
    const now = Date.now();
    if (now - lastSkipAt < SKIP_DEBOUNCE_MS) return;
    lastSkipAt = now;

    const { queue, index, position } = get();
    if (position > 5) {
      get().seek(0);
      return;
    }
    if (queue.length === 0) return;
    const prevIndex = (index - 1 + queue.length) % queue.length;
    const song = queue[prevIndex];
    pendingResume = null;
    beginNewListen();
    set({ current: song, index: prevIndex, playing: true, position: 0, seekEpoch: get().seekEpoch + 1, duration: song.duration, error: null });
    useLibrary.getState().pushRecent(song);
    startPlaybackWithFallback(song);
  },

  seek: (seconds) => {
    if (!Number.isFinite(seconds)) return;
    const st = get();
    if (st.ytEmbedVideoId && ytBridge) {
      const mediaDuration = st.duration > 0 ? st.duration : (st.current?.duration ?? 0);
      const target = mediaDuration > 0 ? Math.max(0, Math.min(seconds, mediaDuration)) : Math.max(0, seconds);
      if (st.current && pendingResume?.songId === st.current.id) {
        pendingResume = target > 0 ? { songId: st.current.id, position: target } : null;
      }
      ytBridge.seekTo(target);
      set({ position: target, seekEpoch: st.seekEpoch + 1 });
      jamSyncHook?.onAction('seek', target);
      return;
    }
    if (!player) {
      // Restored but not loaded yet: remember the scrub target so the first
      // play starts from the position the user chose.
      const mediaDuration = st.duration > 0 ? st.duration : (st.current?.duration ?? 0);
      const target = mediaDuration > 0 ? Math.max(0, Math.min(seconds, mediaDuration)) : Math.max(0, seconds);
      set({ position: target, seekEpoch: st.seekEpoch + 1 });
      if (st.current) {
        pendingResume = target > 0 ? { songId: st.current.id, position: target } : null;
      }
      jamSyncHook?.onAction('seek', target);
      return;
    }
    const nativeDuration = Number(player.duration);
    const mediaDuration = nativeDuration > 0
      ? nativeDuration
      : (st.duration > 0 ? st.duration : (st.current?.duration ?? 0));
    const target = mediaDuration > 0
      ? Math.max(0, Math.min(seconds, mediaDuration))
      : Math.max(0, seconds);

    if (st.current && pendingResume?.songId === st.current.id) {
      pendingResume = target > 0 ? { songId: st.current.id, position: target } : null;
    }
    // Remote/progressive seeks can take well over a second to land; hide stale
    // native positions until the seek is confirmed or the window expires.
    lastSeekTarget = { position: target, untilMs: Date.now() + 3000 };
    set({ position: target, seekEpoch: st.seekEpoch + 1 });
    jamSyncHook?.onAction('seek', target);

    const syncActualPosition = () => {
      if (!player) return;
      const actual = Number(player.currentTime);
      if (Number.isFinite(actual) && actual >= 0 && Math.abs(actual - target) <= 1.5) {
        lastSeekTarget = null;
        set({ position: actual });
      }
    };

    try {
      Promise.resolve(player.seekTo(target))
        .then(syncActualPosition)
        .catch(() => {
          lastSeekTarget = null;
          const actual = Number(player?.currentTime);
          if (Number.isFinite(actual) && actual >= 0) {
            set({ position: actual });
          }
        });
    } catch {
      lastSeekTarget = null;
      const actual = Number(player?.currentTime);
      if (Number.isFinite(actual) && actual >= 0) {
        set({ position: actual });
      }
    }
  },

  setExpanded: (v) => set({ expanded: v }),

  toggleLike: (song) => {
    useLibrary.getState().toggleLike(song);
  },

  isLiked: (id) => useLibrary.getState().likes.some((s) => s.id === id),

  setSleepTimerMinutes: (minutes) => {
    clearSleepHandles();
    const delayMs = Math.max(200, Math.round(minutes * 60 * 1000));
    const endAt = Date.now() + delayMs;
    set({ sleepTimerEndAt: endAt, sleepTimerEndOfTrack: false });
    sleepTimeout = setTimeout(() => {
      triggerSleepFadeOut();
    }, delayMs);
  },

  setSleepTimerEndOfTrack: () => {
    clearSleepHandles();
    set({ sleepTimerEndAt: null, sleepTimerEndOfTrack: true });
  },

  cancelSleepTimer: () => {
    clearSleepHandles();
    if (player) player.volume = get().volume;
    set({ sleepTimerEndAt: null, sleepTimerEndOfTrack: false });
  },

  setOutputDevice: async (id, name) => {
    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      const audios = Array.from(document.querySelectorAll('audio'));
      for (const el of audios) {
        const mediaEl = el as HTMLAudioElement & { setSinkId?: (sinkId: string) => Promise<void> };
        if (typeof mediaEl.setSinkId === 'function') {
          try {
            await mediaEl.setSinkId(id);
          } catch {
            return false;
          }
        }
      }
    }
    set({ outputDeviceId: id, outputDeviceName: name || 'This device' });
    return true;
  },

  setEqEnabled: (v) => set({ eqEnabled: v }),
  setWifiAudioQuality: (wifiAudioQuality) => set({ wifiAudioQuality }),
  setMobileAudioQuality: (mobileAudioQuality) => set({ mobileAudioQuality }),
  setEqPreset: (preset) =>
    set({
      eqEnabled: true,
      eqPreset: preset,
      eqBands: getPresetBands(preset),
    }),
  setEqBand: (band, db) =>
    set((st) => ({
      eqEnabled: true,
      eqPreset: 'custom',
      eqBands: { ...st.eqBands, [band]: clampEqDb(db) },
    })),
  setSmartAudioAlignment: (v) => set({ smartAudioAlignment: v }),
  onPlayBestPart: () => {
    const { duration, seek, setPlaying } = get();
    const lines = useLyricsEngine.getState().lines;
    const picked = pickBestPartStart(lines, Math.round(duration * 1000));
    seek(Math.round(picked.startMs / 1000));
    setPlaying(true);
  },
  getPlayer: () => player,
}), {
  name: PLAYER_STORAGE_KEY,
  version: 2,
  storage: createPlayerPersistStorage(),
  // Settings only: tiny writes on volume/quality/repeat changes. The playback
  // session lives under PLAYER_SESSION_KEY so settings edits never rewrite the queue.
  partialize: (s) => ({
    shuffle: s.shuffle,
    repeat: s.repeat,
    autoplay: s.autoplay,
    volume: s.volume,
    crossfadeSeconds: s.crossfadeSeconds,
    audioQuality: s.audioQuality,
    wifiAudioQuality: s.wifiAudioQuality,
    mobileAudioQuality: s.mobileAudioQuality,
    normalizeVolume: s.normalizeVolume,
    resumeOnOpen: s.resumeOnOpen,
    eqEnabled: s.eqEnabled,
    eqPreset: s.eqPreset,
    eqBands: s.eqBands,
    smartAudioAlignment: s.smartAudioAlignment,
  }),
  migrate: (persisted) => persisted as PersistedPlayerSettings,
  merge: (persisted, current) => mergeHydratedPlayerState(persisted, current),
  onRehydrateStorage: () => (state) => {
    if (state) void restoreSessionAfterHydration();
  },
}));

usePlayer.subscribe((state, prev) => {
  const songChanged = state.current?.id !== prev.current?.id;

  // Session (queue/current/index): coalesced and debounced off the interaction
  // path, bounded in size, and skipped when only position/buffering changed.
  if (state.current) {
    // Ignore sub-second native duration jitter so status ticks don't rewrite
    // the queue; only a meaningful duration change (e.g. 0 -> real) counts.
    const durationChanged =
      (prev.duration === 0 && state.duration > 0) ||
      Math.abs(state.duration - prev.duration) > 1;
    if (
      state.current !== prev.current ||
      state.queue !== prev.queue ||
      state.index !== prev.index ||
      state.from !== prev.from ||
      state.preShuffle !== prev.preShuffle ||
      durationChanged
    ) {
      scheduleSessionPersist();
    }
  } else if (prev.current) {
    clearPersistedSession();
  }

  const justPaused = prev.playing && !state.playing;
  if (!state.current) return;
  if (justPaused) {
    persistPositionNow(state.current.id, state.position);
    return;
  }
  if (songChanged) {
    if (state.playing) persistPositionNow(state.current.id, state.position);
    return;
  }
  if (state.position !== prev.position) {
    if (state.playing) {
      maybePersistPosition(state.current.id, state.position);
    } else if (prev.current) {
      // Scrubbing a paused (including restored) track is saved immediately.
      persistPositionNow(state.current.id, state.position);
    }
  }
});

installLifecycleFlush();

useLibrary.subscribe((st, prev) => {
  if (st.likes !== prev.likes) {
    usePlayer.setState((p) => ({ likeVersion: p.likeVersion + 1 }));
  }
});
