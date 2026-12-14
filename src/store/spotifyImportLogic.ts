import type { CsvTrackRow } from '../api/csv.ts';
import type { IndexedMatchResult } from '../api/resumableMatcher.ts';
import type { SpotifyResourceKind, SpotifyTrack } from '../api/spotify.ts';

export type SpotifyImportStatus = 'idle' | 'running' | 'paused' | 'completed';

export interface SpotifyImportBuckets {
  matched: IndexedMatchResult[];
  needsReview: IndexedMatchResult[];
  notFound: IndexedMatchResult[];
  alreadyInLibrary: IndexedMatchResult[];
}

export interface SpotifySessionSeed {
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
}

export function tracksToCsvRows(tracks: SpotifyTrack[]): CsvTrackRow[] {
  return tracks.map((track, index) => ({ index, track }));
}

export function computeCheckpointNextIndex(results: Array<IndexedMatchResult | null>): number {
  let done = 0;
  for (let i = 0; i < results.length; i++) {
    if (results[i]) done++;
  }
  return done;
}

export function buildSpotifyImportBuckets(
  results: Array<IndexedMatchResult | null>,
  libraryDuplicateIndices?: Set<number>,
): SpotifyImportBuckets {
  const matched: IndexedMatchResult[] = [];
  const needsReview: IndexedMatchResult[] = [];
  const notFound: IndexedMatchResult[] = [];
  const alreadyInLibrary: IndexedMatchResult[] = [];

  for (const r of results) {
    if (!r) continue;
    if (libraryDuplicateIndices?.has(r.index)) {
      alreadyInLibrary.push(r);
      continue;
    }
    if (r.result.status === 'matched') matched.push(r);
    else if (r.result.status === 'needs_review') needsReview.push(r);
    else notFound.push(r);
  }

  return { matched, needsReview, notFound, alreadyInLibrary };
}

export function createInitialSpotifySession(
  sourceUrl: string,
  playlistId: string,
  kind: SpotifyResourceKind,
  playlistName: string,
  tracks: SpotifyTrack[],
  maybeTruncated: boolean,
): SpotifySessionSeed {
  return {
    sourceUrl,
    playlistId,
    kind,
    playlistName,
    total: tracks.length,
    maybeTruncated,
    tracks,
    results: new Array<IndexedMatchResult | null>(tracks.length).fill(null),
    nextIndex: 0,
    buckets: { matched: [], needsReview: [], notFound: [], alreadyInLibrary: [] },
    status: 'paused',
    error: null,
  };
}
