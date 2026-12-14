import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import type { CsvTrackRow } from '../api/csv';
import { searchSongsWithFallback } from '../api/engineFallback';
import type { Song } from '../api/saavn';
import {
  buildOrderedPlaylistSongs,
  runResumableBatches,
  type IndexedMatchResult,
} from '../api/resumableMatcher';

export type CsvImportStatus = 'idle' | 'running' | 'paused' | 'completed';

interface CsvImportState {
  playlistName: string;
  fileName: string;
  rows: CsvTrackRow[];
  results: Array<IndexedMatchResult | null>;
  status: CsvImportStatus;
  error: string | null;
  excludedMatched: Record<number, boolean>;
  pickedReview: Record<number, Song>;
  savedPlaylistId: boolean;
}

interface CsvImportActions {
  startNew: (name: string, fileName: string, rows: CsvTrackRow[]) => void;
  runMatching: () => Promise<void>;
  pause: () => void;
  setPlaylistName: (name: string) => void;
  toggleMatched: (index: number) => void;
  toggleReviewCandidate: (index: number, song: Song) => void;
  clearSession: () => void;
  getSongsToSave: () => Song[];
}

let pauseRequested = false;
let activeRunId = 0;

export const useCsvImport = create<CsvImportState & CsvImportActions>()(
  persist(
    (set, get) => ({
      playlistName: '',
      fileName: '',
      rows: [],
      results: [],
      status: 'idle',
      error: null,
      excludedMatched: {},
      pickedReview: {},
      savedPlaylistId: false,

      startNew: (name, fileName, rows) => {
        pauseRequested = false;
        activeRunId++;
        set({
          playlistName: name,
          fileName,
          rows,
          results: new Array<IndexedMatchResult | null>(rows.length).fill(null),
          status: 'paused',
          error: null,
          excludedMatched: {},
          pickedReview: {},
          savedPlaylistId: false,
        });
      },

      pause: () => {
        pauseRequested = true;
        if (get().status === 'running') {
          set({ status: 'paused' });
        }
      },

      runMatching: async () => {
        const st = get();
        if (!st.rows.length || st.status === 'running') return;
        pauseRequested = false;
        const runId = ++activeRunId;
        set({ status: 'running', error: null });

        const outcome = await runResumableBatches({
          rows: st.rows,
          existingResults: st.results,
          searchFn: searchSongsWithFallback,
          batchSize: 10,
          batchDelayMs: 40,
          shouldPause: () => pauseRequested || activeRunId !== runId,
          onBatch: (results) => {
            if (activeRunId !== runId) return;
            set({ results });
          },
        });

        if (activeRunId !== runId) return;
        set({
          results: outcome.results,
          status: outcome.status,
          error: outcome.error ?? null,
        });
      },

      setPlaylistName: (playlistName) => set({ playlistName }),

      toggleMatched: (index) =>
        set((st) => ({
          excludedMatched: { ...st.excludedMatched, [index]: !st.excludedMatched[index] },
        })),

      toggleReviewCandidate: (index, song) =>
        set((st) => {
          if (st.pickedReview[index]?.id === song.id) {
            const next = { ...st.pickedReview };
            delete next[index];
            return { pickedReview: next };
          }
          return { pickedReview: { ...st.pickedReview, [index]: song } };
        }),

      clearSession: () => {
        pauseRequested = true;
        activeRunId++;
        set({
          playlistName: '',
          fileName: '',
          rows: [],
          results: [],
          status: 'idle',
          error: null,
          excludedMatched: {},
          pickedReview: {},
          savedPlaylistId: false,
        });
      },

      getSongsToSave: () => {
        const st = get();
        return buildOrderedPlaylistSongs(st.results, st.excludedMatched, st.pickedReview);
      },
    }),
    {
      name: 'pb-csv-import',
      storage: createJSONStorage(() => AsyncStorage),
      partialize: (st) => ({
        playlistName: st.playlistName,
        fileName: st.fileName,
        rows: st.rows,
        results: st.results.map((r) =>
          r && r.result.status === 'matched'
            ? { ...r, result: { ...r.result, candidates: [] } }
            : r,
        ),
        // If app closed mid-run, restore as paused so user can tap Resume cleanly
        status: st.status === 'running' ? 'paused' : st.status,
        error: st.error,
        excludedMatched: st.excludedMatched,
        pickedReview: st.pickedReview,
      }),
    },
  ),
);
