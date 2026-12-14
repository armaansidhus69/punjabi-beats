import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import {
  partitionSaveAgainstLibrary,
} from '../api/libraryDedupe';
import {
  buildOrderedPlaylistSongs,
  runResumableBatches,
  type IndexedMatchResult,
} from '../api/resumableMatcher';
import { searchSongsWithFallback } from '../api/engineFallback';
import type { Song } from '../api/saavn';
import { fetchSpotifyPlaylist, type SpotifyResourceKind, type SpotifyTrack } from '../api/spotify';
import { matchSpotifyTrack } from '../api/spotifyMatcher';
import {
  buildSpotifyImportBuckets,
  computeCheckpointNextIndex,
  createInitialSpotifySession,
  tracksToCsvRows,
  type SpotifyImportBuckets,
  type SpotifyImportStatus,
} from './spotifyImportLogic';

export type { SpotifyImportBuckets, SpotifyImportStatus };

interface SpotifyImportState {
  sourceUrl: string;
  playlistId: string;
  kind: SpotifyResourceKind;
  playlistName: string;
  total: number;
  maybeTruncated: boolean;
  tracks: SpotifyTrack[];
  results: Array<IndexedMatchResult | null>;
  nextIndex: number;
  buckets: SpotifyImportBuckets;
  status: SpotifyImportStatus;
  error: string | null;
  excludedMatched: Record<number, boolean>;
  pickedReview: Record<number, Song>;
  libraryDuplicateIndices: number[];
  savedSummary: { name: string; savedCount: number; skippedLibraryCount: number } | null;
  modalOpen: boolean;
  fetchingLink: boolean;
  linkError: string | null;
  draftUrl: string;
}

interface SpotifyImportActions {
  openModal: () => void;
  closeModal: () => void;
  setDraftUrl: (url: string) => void;
  startFromLink: (url: string, platformOS: string) => Promise<boolean>;
  startNew: (
    sourceUrl: string,
    playlistId: string,
    kind: SpotifyResourceKind,
    playlistName: string,
    tracks: SpotifyTrack[],
    maybeTruncated: boolean,
  ) => void;
  restartMatching: () => Promise<void>;
  runMatching: () => Promise<void>;
  pause: () => void;
  retryTrack: (index: number) => Promise<void>;
  setPlaylistName: (name: string) => void;
  toggleMatched: (index: number) => void;
  replaceMatchedSong: (index: number, song: Song) => void;
  toggleReviewCandidate: (index: number, song: Song) => void;
  selectAllReviewTop: () => void;
  clearReviewPicks: () => void;
  applyLibraryDedupeOnSave: (librarySet: Set<string>) => { toSave: Song[]; skippedCount: number };
  markSaved: (summary: { name: string; savedCount: number; skippedLibraryCount: number }) => void;
  clearSession: () => void;
  getSongsToSave: () => Song[];
}

let pauseRequested = false;
let activeRunId = 0;

const EMPTY_BUCKETS: SpotifyImportBuckets = {
  matched: [],
  needsReview: [],
  notFound: [],
  alreadyInLibrary: [],
};

export const useSpotifyImport = create<SpotifyImportState & SpotifyImportActions>()(
  persist(
    (set, get) => ({
      sourceUrl: '',
      playlistId: '',
      kind: 'playlist',
      playlistName: '',
      total: 0,
      maybeTruncated: false,
      tracks: [],
      results: [],
      nextIndex: 0,
      buckets: EMPTY_BUCKETS,
      status: 'idle',
      error: null,
      excludedMatched: {},
      pickedReview: {},
      libraryDuplicateIndices: [],
      savedSummary: null,
      modalOpen: false,
      fetchingLink: false,
      linkError: null,
      draftUrl: '',

      openModal: () => set({ modalOpen: true, linkError: null }),
      closeModal: () => set({ modalOpen: false }),
      setDraftUrl: (draftUrl) => set({ draftUrl }),

      startFromLink: async (url, platformOS) => {
        set({ fetchingLink: true, linkError: null });
        try {
          const loaded = await fetchSpotifyPlaylist(url, { platformOS });
          if (!loaded.tracks.length) {
            set({ fetchingLink: false, linkError: 'This Spotify link has no tracks.' });
            return false;
          }
          get().startNew(url.trim(), loaded.id, loaded.kind ?? 'playlist', loaded.name, loaded.tracks, loaded.maybeTruncated);
          set({ fetchingLink: false, linkError: null, draftUrl: '' });
          void get().runMatching();
          return true;
        } catch (e) {
          set({
            fetchingLink: false,
            linkError: e instanceof Error ? e.message : 'Could not import Spotify link.',
          });
          return false;
        }
      },

      startNew: (sourceUrl, playlistId, kind, playlistName, tracks, maybeTruncated) => {
        pauseRequested = false;
        activeRunId++;
        const seed = createInitialSpotifySession(sourceUrl, playlistId, kind, playlistName, tracks, maybeTruncated);
        set({
          ...seed,
          excludedMatched: {},
          pickedReview: {},
          libraryDuplicateIndices: [],
          savedSummary: null,
          fetchingLink: false,
          linkError: null,
          draftUrl: '',
        });
      },

      pause: () => {
        pauseRequested = true;
        if (get().status === 'running') {
          set({ status: 'paused' });
        }
      },

      restartMatching: async () => {
        const st = get();
        if (!st.tracks.length) return;
        pauseRequested = false;
        activeRunId++;
        const emptyResults = new Array<IndexedMatchResult | null>(st.tracks.length).fill(null);
        set({
          results: emptyResults,
          nextIndex: 0,
          buckets: EMPTY_BUCKETS,
          status: 'paused',
          error: null,
          excludedMatched: {},
          pickedReview: {},
          libraryDuplicateIndices: [],
          savedSummary: null,
        });
        await get().runMatching();
      },

      runMatching: async () => {
        const st = get();
        if (!st.tracks.length || st.status === 'running') return;
        pauseRequested = false;
        const runId = ++activeRunId;
        set({ status: 'running', error: null });

        const rows = tracksToCsvRows(st.tracks);
        const outcome = await runResumableBatches({
          rows,
          existingResults: st.results,
          searchFn: searchSongsWithFallback,
          batchSize: 6,
          batchDelayMs: 60,
          shouldPause: () => pauseRequested || activeRunId !== runId,
          onBatch: (results) => {
            if (activeRunId !== runId) return;
            const dupSet = new Set(get().libraryDuplicateIndices);
            set({
              results,
              nextIndex: computeCheckpointNextIndex(results),
              buckets: buildSpotifyImportBuckets(results, dupSet),
            });
          },
        });

        if (activeRunId !== runId) return;
        const dupSet = new Set(get().libraryDuplicateIndices);
        set({
          results: outcome.results,
          nextIndex: computeCheckpointNextIndex(outcome.results),
          buckets: buildSpotifyImportBuckets(outcome.results, dupSet),
          status: outcome.status,
          error: outcome.error ?? null,
        });
      },

      setPlaylistName: (playlistName) => set({ playlistName }),

      retryTrack: async (index) => {
        const track = get().tracks[index];
        if (!track) return;
        const fresh = await matchSpotifyTrack(track, searchSongsWithFallback);
        set((st) => {
          const results = [...st.results];
          results[index] = { index, result: fresh };
          const nextExcluded = { ...st.excludedMatched };
          const nextPicked = { ...st.pickedReview };
          if (fresh.status === 'matched') {
            delete nextExcluded[index];
            delete nextPicked[index];
          }
          return {
            results,
            excludedMatched: nextExcluded,
            pickedReview: nextPicked,
            nextIndex: computeCheckpointNextIndex(results),
            buckets: buildSpotifyImportBuckets(results, new Set(st.libraryDuplicateIndices)),
          };
        });
      },

      toggleMatched: (index) =>
        set((st) => ({
          excludedMatched: { ...st.excludedMatched, [index]: !st.excludedMatched[index] },
        })),

      replaceMatchedSong: (index, song) =>
        set((st) => {
          const results = st.results.map((r) =>
            r && r.index === index ? { ...r, result: { ...r.result, song } } : r,
          );
          const nextExcluded = { ...st.excludedMatched };
          delete nextExcluded[index];
          return {
            results,
            excludedMatched: nextExcluded,
            buckets: buildSpotifyImportBuckets(results, new Set(st.libraryDuplicateIndices)),
          };
        }),

      toggleReviewCandidate: (index, song) =>
        set((st) => {
          if (st.pickedReview[index]?.id === song.id) {
            const next = { ...st.pickedReview };
            delete next[index];
            return { pickedReview: next };
          }
          return { pickedReview: { ...st.pickedReview, [index]: song } };
        }),

      selectAllReviewTop: () =>
        set((st) => {
          const next = { ...st.pickedReview };
          for (const item of st.buckets.needsReview) {
            if (!next[item.index] && item.result.candidates[0]) {
              next[item.index] = item.result.candidates[0];
            }
          }
          return { pickedReview: next };
        }),

      clearReviewPicks: () => set({ pickedReview: {} }),

      applyLibraryDedupeOnSave: (librarySet) => {
        const st = get();
        const { toSave, duplicateIndices } = partitionSaveAgainstLibrary(
          st.results,
          st.excludedMatched,
          st.pickedReview,
          librarySet,
        );
        const dupArray = Array.from(duplicateIndices);
        set({
          libraryDuplicateIndices: dupArray,
          buckets: buildSpotifyImportBuckets(st.results, duplicateIndices),
        });
        return { toSave, skippedCount: dupArray.length };
      },

      markSaved: (savedSummary) => set({ savedSummary }),

      clearSession: () => {
        pauseRequested = true;
        activeRunId++;
        set({
          sourceUrl: '',
          playlistId: '',
          kind: 'playlist',
          playlistName: '',
          total: 0,
          maybeTruncated: false,
          tracks: [],
          results: [],
          nextIndex: 0,
          buckets: EMPTY_BUCKETS,
          status: 'idle',
          error: null,
          excludedMatched: {},
          pickedReview: {},
          libraryDuplicateIndices: [],
          savedSummary: null,
          fetchingLink: false,
          linkError: null,
          draftUrl: '',
        });
      },

      getSongsToSave: () => {
        const st = get();
        if (!st.libraryDuplicateIndices.length) {
          return buildOrderedPlaylistSongs(st.results, st.excludedMatched, st.pickedReview);
        }
        const skipSet = new Set(st.libraryDuplicateIndices);
        const filtered = st.results.map((r) => (r && skipSet.has(r.index) ? null : r));
        return buildOrderedPlaylistSongs(filtered, st.excludedMatched, st.pickedReview);
      },
    }),
    {
      name: 'pb-spotify-import',
      storage: createJSONStorage(() => AsyncStorage),
      partialize: (st) => ({
        sourceUrl: st.sourceUrl,
        playlistId: st.playlistId,
        kind: st.kind,
        playlistName: st.playlistName,
        total: st.total,
        maybeTruncated: st.maybeTruncated,
        tracks: st.tracks,
        nextIndex: st.nextIndex,
        results: st.results.map((r) =>
          r && r.result.status === 'matched' && r.result.matchReason !== 'duration_override'
            ? { ...r, result: { ...r.result, candidates: [] } }
            : r,
        ),
        // Restore interrupted runs as paused so user sees Resume / Restart / Discard on reopen
        status: st.status === 'running' ? 'paused' : st.status,
        error: st.error,
        excludedMatched: st.excludedMatched,
        pickedReview: st.pickedReview,
        libraryDuplicateIndices: st.libraryDuplicateIndices,
        savedSummary: st.savedSummary,
      }),
      onRehydrateStorage: () => (state) => {
        if (!state) return;
        state.nextIndex = computeCheckpointNextIndex(state.results);
        state.buckets = buildSpotifyImportBuckets(
          state.results,
          new Set(state.libraryDuplicateIndices ?? []),
        );
      },
    },
  ),
);
