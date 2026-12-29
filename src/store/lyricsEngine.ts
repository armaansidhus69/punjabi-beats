import { create } from 'zustand';
import { fetchLyricsFromLrclib } from '../api/lyrics';
import type { Song } from '../api/saavn';
import { useNetwork } from './network';
import {
  buildTrackFingerprint,
  findActiveLyricIndex,
  parseLrcWithOffset,
  type LyricLine,
  type LyricsEngineState,
} from './lyricsEngineLogic';

const NEGATIVE_CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const negativeCache = new Map<string, number>();
const memoryCache = new Map<string, { status: 'synced' | 'plain'; lines: LyricLine[]; offsetMs: number }>();

let activeAbort: AbortController | null = null;
let debounceTimer: ReturnType<typeof setTimeout> | null = null;

interface LyricsEngineStore extends LyricsEngineState {
  currentTrack: Song | null;
  loadForTrack: (song: Song | null) => void;
  syncToPosition: (currentTimeMs: number) => void;
  nudgeOffset: (deltaMs: number) => void;
  retry: () => void;
}

async function runFetch(song: Song, set: (partial: Partial<LyricsEngineStore>) => void, get: () => LyricsEngineStore) {
  const fp = buildTrackFingerprint({
    id: song.id,
    title: song.title,
    artist: song.artist,
    album: song.album,
    durationSec: song.duration,
  });

  const cached = memoryCache.get(fp);
  if (cached) {
    set({
      status: cached.status,
      lines: cached.lines,
      offsetMs: cached.offsetMs,
      activeIndex: -1,
      error: undefined,
    });
    return;
  }

  const negAt = negativeCache.get(fp);
  if (negAt && Date.now() - negAt < NEGATIVE_CACHE_TTL_MS) {
    set({ status: 'not_found', lines: [], activeIndex: -1, error: undefined });
    return;
  }

  if (useNetwork.getState().isOffline) {
    set({ status: 'offline', lines: [], activeIndex: -1, error: 'Offline' });
    return;
  }

  if (activeAbort) activeAbort.abort();
  const ac = new AbortController();
  activeAbort = ac;
  const timeout = setTimeout(() => ac.abort(), 5000);

  set({ status: 'loading', lines: [], activeIndex: -1, error: undefined });

  try {
    const res = await fetchLyricsFromLrclib(song);
    if (ac.signal.aborted || get().currentTrack?.id !== song.id) return;

    if (res?.synced) {
      const parsed = parseLrcWithOffset(res.synced);
      memoryCache.set(fp, { status: 'synced', lines: parsed.lines, offsetMs: parsed.offsetMs });
      set({
        status: 'synced',
        lines: parsed.lines,
        offsetMs: parsed.offsetMs,
        activeIndex: -1,
        error: undefined,
      });
    } else if (res?.plain) {
      const plainLines: LyricLine[] = res.plain
        .split(/\r?\n/)
        .map((t: string) => ({ timeMs: 0, text: t.trim() }))
        .filter((l: LyricLine) => l.text.length > 0);
      memoryCache.set(fp, { status: 'plain', lines: plainLines, offsetMs: 0 });
      set({ status: 'plain', lines: plainLines, offsetMs: 0, activeIndex: -1, error: undefined });
    } else {
      negativeCache.set(fp, Date.now());
      set({ status: 'not_found', lines: [], activeIndex: -1, error: undefined });
    }
  } catch (err) {
    if (!ac.signal.aborted) {
      set({
        status: 'not_found',
        lines: [],
        activeIndex: -1,
        error: err instanceof Error ? err.message : 'Lyrics unavailable',
      });
    }
  } finally {
    clearTimeout(timeout);
  }
}

export const useLyricsEngine = create<LyricsEngineStore>((set, get) => ({
  status: 'idle',
  lines: [],
  activeIndex: -1,
  offsetMs: 0,
  error: undefined,
  currentTrack: null,

  loadForTrack: (song) => {
    if (debounceTimer) clearTimeout(debounceTimer);
    if (activeAbort) activeAbort.abort();
    set({ currentTrack: song });
    if (!song) {
      set({ status: 'idle', lines: [], activeIndex: -1, offsetMs: 0, error: undefined });
      return;
    }
    debounceTimer = setTimeout(() => {
      void runFetch(song, set, get);
    }, 150);
  },

  syncToPosition: (currentTimeMs) => {
    const { status, lines, offsetMs, activeIndex } = get();
    if (status !== 'synced' || lines.length === 0) return;
    const nextIdx = findActiveLyricIndex(lines, currentTimeMs, offsetMs);
    if (nextIdx !== activeIndex) {
      set({ activeIndex: nextIdx });
    }
  },

  nudgeOffset: (deltaMs) => {
    set((st) => ({ offsetMs: st.offsetMs + deltaMs }));
  },

  retry: () => {
    const { currentTrack } = get();
    if (!currentTrack) return;
    const fp = buildTrackFingerprint({
      id: currentTrack.id,
      title: currentTrack.title,
      artist: currentTrack.artist,
      album: currentTrack.album,
      durationSec: currentTrack.duration,
    });
    negativeCache.delete(fp);
    void runFetch(currentTrack, set, get);
  },
}));

// Auto-retry when connectivity is restored while a track is active
useNetwork.subscribe((st, prev) => {
  if (prev.isOffline && !st.isOffline) {
    const engine = useLyricsEngine.getState();
    if (engine.currentTrack && (engine.status === 'offline' || engine.status === 'idle')) {
      engine.retry();
    }
  }
});
