import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { CsvTrackRow } from '../csv.ts';
import type { Song } from '../saavn.ts';
import {
  buildOrderedPlaylistSongs,
  runResumableBatches,
  searchWithRetry,
  type IndexedMatchResult,
} from '../resumableMatcher.ts';

function makeSong(id: string, title: string, artist: string): Song {
  return {
    id,
    title,
    artist,
    album: 'Album',
    duration: 180,
    artwork: '',
    streamUrl: `https://example.test/${id}.mp3`,
  };
}

function makeRows(count: number): CsvTrackRow[] {
  return Array.from({ length: count }, (_, index) => ({
    index,
    track: {
      title: `Track ${index + 1}`,
      artist: `Artist ${index + 1}`,
      artists: [`Artist ${index + 1}`],
      durationSec: 180,
    },
  }));
}

const noSleep = async () => {};

describe('searchWithRetry', () => {
  it('retries HTTP 429 rate limits and returns result when recovery succeeds', async () => {
    let attempts = 0;
    const sleeps: number[] = [];
    const songs = await searchWithRetry(
      'Track 1 Artist 1',
      8,
      async () => {
        attempts++;
        if (attempts < 3) throw new Error('HTTP 429');
        return [makeSong('s1', 'Track 1', 'Artist 1')];
      },
      { retryDelaysMs: [10, 20, 30], sleepFn: async (ms) => { sleeps.push(ms); } },
    );
    assert.equal(attempts, 3);
    assert.deepEqual(sleeps, [10, 20]);
    assert.equal(songs.length, 1);
  });
});

describe('runResumableBatches', () => {
  it('processes a 1600-row sample in small batches without skipping any row', async () => {
    const rows = makeRows(1600);
    const batchDoneCounts: number[] = [];

    const outcome = await runResumableBatches({
      rows,
      batchSize: 5,
      batchDelayMs: 0,
      sleepFn: noSleep,
      searchFn: async (query) => {
        const num = query.match(/Track (\d+)/)?.[1];
        if (!num) return [];
        const n = Number(num);
        if (n % 20 === 0) return []; // 80 not found
        if (n % 10 === 0) return [{ ...makeSong(`rev-${n}`, `Track ${n}`, 'Different Singer'), duration: 240 }]; // 80 needs review
        return [makeSong(`ok-${n}`, `Track ${n}`, `Artist ${n}`)];
      },
      onBatch: (results) => {
        batchDoneCounts.push(results.filter(Boolean).length);
      },
    });

    assert.equal(outcome.status, 'completed');
    assert.equal(batchDoneCounts.length, 320); // 1600 / 5
    assert.equal(outcome.results.filter(Boolean).length, 1600);
    const matched = outcome.results.filter((r) => r?.result.status === 'matched').length;
    const review = outcome.results.filter((r) => r?.result.status === 'needs_review').length;
    const notFound = outcome.results.filter((r) => r?.result.status === 'not_found').length;
    assert.equal(matched, 1440);
    assert.equal(review, 80);
    assert.equal(notFound, 80);
  });

  it('pauses on exhausted rate limit without marking the failed song as not_found, then resumes cleanly', async () => {
    const rows = makeRows(6);
    let failRow3 = true;

    const first = await runResumableBatches({
      rows,
      batchSize: 3,
      batchDelayMs: 0,
      retryDelaysMs: [1, 1],
      sleepFn: noSleep,
      searchFn: async (query) => {
        if (failRow3 && query.includes('Track 3')) {
          throw new Error('HTTP 429');
        }
        const n = Number(query.match(/Track (\d+)/)?.[1] ?? 0);
        return [makeSong(`s-${n}`, `Track ${n}`, `Artist ${n}`)];
      },
    });

    assert.equal(first.status, 'paused');
    assert.ok(first.error && /rate limit|paused/i.test(first.error));
    // Track 3 (index 2) was NOT silently marked not_found
    assert.equal(first.results[2], null);

    failRow3 = false;
    const second = await runResumableBatches({
      rows,
      existingResults: first.results,
      batchSize: 3,
      batchDelayMs: 0,
      sleepFn: noSleep,
      searchFn: async (query) => {
        const n = Number(query.match(/Track (\d+)/)?.[1] ?? 0);
        return [makeSong(`s-${n}`, `Track ${n}`, `Artist ${n}`)];
      },
    });

    assert.equal(second.status, 'completed');
    assert.equal(second.results.filter(Boolean).length, 6);
    assert.equal(second.results[2]?.result.status, 'matched');
  });

  it('supports manual pause after a batch and resumes without re-querying finished tracks', async () => {
    const rows = makeRows(8);
    const queried: string[] = [];
    let pause = false;

    const pausedRun = await runResumableBatches({
      rows,
      batchSize: 4,
      batchDelayMs: 0,
      sleepFn: noSleep,
      shouldPause: () => pause,
      searchFn: async (query) => {
        queried.push(query);
        const n = Number(query.match(/Track (\d+)/)?.[1] ?? 0);
        return [makeSong(`s-${n}`, `Track ${n}`, `Artist ${n}`)];
      },
      onBatch: (results) => {
        if (results.filter(Boolean).length >= 4) pause = true;
      },
    });

    assert.equal(pausedRun.status, 'paused');
    assert.equal(pausedRun.results.filter(Boolean).length, 4);
    assert.equal(queried.length, 4);

    const resumed = await runResumableBatches({
      rows,
      existingResults: pausedRun.results,
      batchSize: 4,
      batchDelayMs: 0,
      sleepFn: noSleep,
      searchFn: async (query) => {
        queried.push(query);
        const n = Number(query.match(/Track (\d+)/)?.[1] ?? 0);
        return [makeSong(`s-${n}`, `Track ${n}`, `Artist ${n}`)];
      },
    });

    assert.equal(resumed.status, 'completed');
    assert.equal(queried.length, 8);
  });
});

describe('buildOrderedPlaylistSongs', () => {
  it('saves matched and picked needs-review songs in exact original playlist order', () => {
    const song0 = makeSong('id-0', 'Track 1', 'Artist 1');
    const song1 = makeSong('id-1', 'Track 2', 'Artist 2');
    const song2 = makeSong('id-2', 'Track 3', 'Artist 3');
    const rows = makeRows(3);

    const results: Array<IndexedMatchResult | null> = [
      { index: 0, result: { spotify: rows[0].track, status: 'matched', song: song0, candidates: [song0] } },
      { index: 1, result: { spotify: rows[1].track, status: 'needs_review', candidates: [song1] } },
      { index: 2, result: { spotify: rows[2].track, status: 'matched', song: song2, candidates: [song2] } },
    ];

    const saved = buildOrderedPlaylistSongs(results, {}, { 1: song1 });
    assert.deepEqual(saved.map((s) => s.id), ['id-0', 'id-1', 'id-2']);
  });
});
