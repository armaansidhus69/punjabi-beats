import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import type { Song } from '../api/saavn';
import { fetchLyricsFromLrclib, type LyricsResult } from '../api/lyrics';

/** Fetches LRCLIB lyrics backed by persistent AsyncStorage cache. */
export function fetchLyricsCached(song: Song): Promise<LyricsResult> {
  return fetchLyricsFromLrclib(song, { storage: AsyncStorage });
}

const MAX_OFFSET_MS = 10000;

export function formatOffsetMs(offsetMs: number): string {
  if (offsetMs === 0) return '0 ms';
  const sign = offsetMs > 0 ? '+' : '-';
  return `${sign}${Math.abs(offsetMs)} ms`;
}

interface LyricsOffsetState {
  offsets: Record<string, number>;
  stepOffset: (songId: string, deltaMs: number) => void;
  resetOffset: (songId: string) => void;
}

/** Persisted per-song lyrics timing offsets in 100 ms steps. */
export const useLyricsOffsets = create<LyricsOffsetState>()(
  persist(
    (set, get) => ({
      offsets: {},
      stepOffset: (songId, deltaMs) => {
        const cur = get().offsets[songId] ?? 0;
        const next = Math.max(-MAX_OFFSET_MS, Math.min(MAX_OFFSET_MS, Math.round((cur + deltaMs) / 100) * 100));
        const copy = { ...get().offsets };
        if (next === 0) delete copy[songId];
        else copy[songId] = next;
        set({ offsets: copy });
      },
      resetOffset: (songId) => {
        if (!(songId in get().offsets)) return;
        const copy = { ...get().offsets };
        delete copy[songId];
        set({ offsets: copy });
      },
    }),
    {
      name: 'pb-lyrics-offsets',
      storage: createJSONStorage(() => AsyncStorage),
    },
  ),
);
