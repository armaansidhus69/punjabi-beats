import type { CsvTrackRow } from './csv.ts';
import type { Song } from './saavn.ts';
import {
  matchSpotifyTrack,
  type SearchSongsFn,
  type TrackMatchResult,
} from './spotifyMatcher.ts';

export interface IndexedMatchResult {
  index: number;
  result: TrackMatchResult;
  issue?: string;
}

export interface RetryOptions {
  retryDelaysMs?: number[];
  sleepFn?: (ms: number) => Promise<void>;
  shouldPause?: () => boolean;
}

const DEFAULT_RETRY_DELAYS = [600, 1500, 3500];
const defaultSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export function isRateLimitOrTransientError(err: unknown): boolean {
  if (!(err instanceof Error)) return true;
  return /429|rate.?limit|too many|50[0234]|network|failed to fetch|timeout|econn|etimedout|all_mirrors_down|http \d{3}/i.test(
    err.message,
  );
}

/** Wraps searchFn with exponential backoff retries on rate limits or transient network errors. */
export async function searchWithRetry(
  query: string,
  limit: number,
  searchFn: SearchSongsFn,
  options: RetryOptions = {},
): Promise<Song[]> {
  const delays = options.retryDelaysMs ?? DEFAULT_RETRY_DELAYS;
  const sleep = options.sleepFn ?? defaultSleep;

  let lastErr: unknown;
  for (let attempt = 0; attempt <= delays.length; attempt++) {
    if (options.shouldPause?.()) {
      throw new Error('PAUSED_BY_USER');
    }
    try {
      return await searchFn(query, limit);
    } catch (err) {
      lastErr = err;
      if (attempt < delays.length && isRateLimitOrTransientError(err)) {
        await sleep(delays[attempt]);
        continue;
      }
      throw err;
    }
  }
  throw lastErr;
}

export interface RunBatchesOptions {
  rows: CsvTrackRow[];
  existingResults?: Array<IndexedMatchResult | null>;
  searchFn: SearchSongsFn;
  batchSize?: number;
  batchDelayMs?: number;
  retryDelaysMs?: number[];
  sleepFn?: (ms: number) => Promise<void>;
  shouldPause?: () => boolean;
  onBatch?: (results: Array<IndexedMatchResult | null>) => void;
}

export interface RunBatchesOutcome {
  status: 'completed' | 'paused';
  results: Array<IndexedMatchResult | null>;
  error?: string;
}

/**
 * Processes rows in small batches, persisting/reporting per batch, retrying rate limits,
 * and pausing cleanly without silently skipping any failed track.
 */
export async function runResumableBatches({
  rows,
  existingResults,
  searchFn,
  batchSize = 5,
  batchDelayMs = 150,
  retryDelaysMs = DEFAULT_RETRY_DELAYS,
  sleepFn = defaultSleep,
  shouldPause = () => false,
  onBatch,
}: RunBatchesOptions): Promise<RunBatchesOutcome> {
  const results: Array<IndexedMatchResult | null> =
    existingResults && existingResults.length === rows.length
      ? [...existingResults]
      : new Array<IndexedMatchResult | null>(rows.length).fill(null);

  const retryingSearch: SearchSongsFn = (q, limit = 8) =>
    searchWithRetry(q, limit, searchFn, { retryDelaysMs, sleepFn, shouldPause });

  const pendingIndices: number[] = [];
  for (let i = 0; i < rows.length; i++) {
    if (!results[i]) pendingIndices.push(i);
  }

  for (let offset = 0; offset < pendingIndices.length; offset += batchSize) {
    if (shouldPause()) {
      return { status: 'paused', results };
    }

    const batch = pendingIndices.slice(offset, offset + batchSize);
    let batchError: string | undefined;
    let firstErrorIdx = Infinity;
    let userPaused = false;

    await Promise.all(
      batch.map(async (idx) => {
        if (shouldPause()) {
          userPaused = true;
          return;
        }

        const row = rows[idx];
        if (row.issue || !row.track.title) {
          results[idx] = {
            index: idx,
            result: { spotify: row.track, status: 'not_found', candidates: [] },
            issue: row.issue || `Missing Track Name on row ${idx + 2}`,
          };
          return;
        }

        try {
          const match = await matchSpotifyTrack(row.track, retryingSearch, { throwOnError: true });
          results[idx] = { index: idx, result: match };
        } catch (err) {
          if (err instanceof Error && err.message === 'PAUSED_BY_USER') {
            userPaused = true;
            return;
          }
          if (idx < firstErrorIdx) {
            firstErrorIdx = idx;
            const msg = err instanceof Error ? err.message : 'Rate limit or network error';
            batchError = `Paused at song #${idx + 1} (${row.track.title}): ${msg}. Tap Resume to retry.`;
          }
        }
      }),
    );

    onBatch?.([...results]);

    if (userPaused) {
      return { status: 'paused', results };
    }
    if (batchError) {
      return { status: 'paused', results, error: batchError };
    }

    if (offset + batchSize < pendingIndices.length && batchDelayMs > 0) {
      await sleepFn(batchDelayMs);
    }
  }

  return { status: 'completed', results };
}

/** Collects final playable songs in original playlist order (deduped by Song ID). */
export function buildOrderedPlaylistSongs(
  results: Array<IndexedMatchResult | null>,
  excludedMatched: Record<number, boolean>,
  pickedReview: Record<number, Song>,
): Song[] {
  const ordered: Song[] = [];
  const seen = new Set<string>();

  for (let i = 0; i < results.length; i++) {
    const entry = results[i];
    if (!entry) continue;

    let chosen: Song | undefined;
    if (entry.result.status === 'matched') {
      if (!excludedMatched[entry.index]) chosen = entry.result.song;
    } else if (entry.result.status === 'needs_review') {
      chosen = pickedReview[entry.index];
    }

    if (chosen && !seen.has(chosen.id)) {
      seen.add(chosen.id);
      ordered.push(chosen);
    }
  }

  return ordered;
}
