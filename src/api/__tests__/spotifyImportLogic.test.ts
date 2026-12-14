import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { runResumableBatches, type IndexedMatchResult } from '../resumableMatcher.ts';
import type { SpotifyTrack } from '../spotify.ts';
import {
  buildSpotifyImportBuckets,
  computeCheckpointNextIndex,
  createInitialSpotifySession,
  tracksToCsvRows,
} from '../../store/spotifyImportLogic.ts';

function makeTrack(n: number): SpotifyTrack {
  return {
    title: `Song ${n}`,
    artist: `Artist ${n}`,
    artists: [`Artist ${n}`],
    durationSec: 180 + (n % 30),
  };
}

describe('spotifyImportLogic checkpoint & resume', () => {
  it('computes checkpoint nextIndex and partitions matched/needsReview/notFound/alreadyInLibrary buckets', () => {
    const tracks = [makeTrack(1), makeTrack(2), makeTrack(3), makeTrack(4)];
    const session = createInitialSpotifySession(
      'https://open.spotify.com/playlist/37i9dQZF1DX0XUsuxWHRQd',
      '37i9dQZF1DX0XUsuxWHRQd',
      'playlist',
      'Test Mix',
      tracks,
      false,
    );
    assert.equal(session.total, 4);
    assert.equal(session.nextIndex, 0);

    const partial: Array<IndexedMatchResult | null> = [
      {
        index: 0,
        result: {
          spotify: tracks[0],
          status: 'matched',
          song: { id: 's1', title: 'Song 1', artist: 'Artist 1', album: '', duration: 181, artwork: '', streamUrl: 'u' },
          candidates: [],
        },
      },
      {
        index: 1,
        result: { spotify: tracks[1], status: 'needs_review', candidates: [] },
      },
      null,
      null,
    ];

    assert.equal(computeCheckpointNextIndex(partial), 2);
    const buckets = buildSpotifyImportBuckets(partial, new Set([0]));
    assert.equal(buckets.alreadyInLibrary.length, 1);
    assert.equal(buckets.matched.length, 0);
    assert.equal(buckets.needsReview.length, 1);
    assert.equal(buckets.notFound.length, 0);
  });

  it('resumes from ~50% checkpoint without re-querying completed tracks and recovers from 429', async () => {
    const tracks = Array.from({ length: 6 }, (_, i) => makeTrack(i + 1));
    const queried: string[] = [];
    let fail429Once = true;

    const firstHalfResults: Array<IndexedMatchResult | null> = tracks.map((t, idx) =>
      idx < 3
        ? {
            index: idx,
            result: {
              spotify: t,
              status: 'matched',
              song: { id: `id-${idx}`, title: t.title, artist: t.artist, album: '', duration: t.durationSec, artwork: '', streamUrl: 'u' },
              candidates: [],
            },
          }
        : null,
    );

    assert.equal(computeCheckpointNextIndex(firstHalfResults), 3);

    const outcome = await runResumableBatches({
      rows: tracksToCsvRows(tracks),
      existingResults: firstHalfResults,
      batchSize: 2,
      batchDelayMs: 0,
      retryDelaysMs: [10],
      sleepFn: async () => {},
      searchFn: async (q) => {
        queried.push(q);
        if (q.includes('Song 5') && fail429Once) {
          fail429Once = false;
          throw new Error('HTTP 429 rate limit');
        }
        const n = q.match(/Song (\d+)/)?.[1] || '0';
        return [{ id: `id-${n}`, title: `Song ${n}`, artist: `Artist ${n}`, album: '', duration: 180, artwork: '', streamUrl: 'u' }];
      },
    });

    assert.equal(outcome.status, 'completed');
    // Only songs 4, 5, 6 should have been queried (plus 1 retry for Song 5 429)
    assert.equal(queried.some((q) => q.includes('Song 1') || q.includes('Song 2') || q.includes('Song 3')), false);
    assert.equal(queried.filter((q) => q.includes('Song 5')).length, 2);
    assert.equal(computeCheckpointNextIndex(outcome.results), 6);
  });
});
